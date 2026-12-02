const { randomUUID, createHash } = require('crypto');
const database = require('../config/postgres');

const inflight = new Map();
const text = (value, max = 20000) => String(value || '').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/\s+/g, ' ').trim().slice(0, max);
const cleanDate = (value) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};
const workplace = (value, location = '') => {
  const normalized = String(value || '').toLowerCase();
  if (normalized.includes('remote') || /remote/i.test(location)) return 'Remote';
  if (normalized.includes('hybrid') || /hybrid/i.test(location)) return 'Hybrid';
  if (normalized.includes('onsite') || normalized.includes('on-site') || normalized.includes('on site')) return 'On-site';
  return null;
};
const cleanUrl = (value) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.toString().slice(0, 2000) : null;
  } catch { return null; }
};
const canonicalUrl = (value) => {
  const cleaned = cleanUrl(value);
  if (!cleaned) return null;
  const url = new URL(cleaned);
  url.hostname = url.hostname.toLowerCase().replace(/^www\./, '');
  for (const key of [...url.searchParams.keys()]) {
    if (/^(utm_.+|ref|source|gh_src|lever-source)$/i.test(key)) url.searchParams.delete(key);
  }
  url.searchParams.sort();
  url.hash = '';
  if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/$/, '');
  return url.toString().slice(0, 2000);
};
const listingId = (sourceId, externalId) => `opp_${createHash('sha256').update(`${sourceId}:${externalId}`).digest('hex').slice(0, 40)}`;

async function fetchListings(source) {
  const fetchJson = async (url) => {
    const response = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'RecruitX-Opportunity-Hub/1.0' },
      signal: AbortSignal.timeout(15000),
      redirect: 'error',
    });
    if (!response.ok) throw new Error(`${source.provider} returned HTTP ${response.status}`);
    const declaredLength = Number(response.headers.get('content-length') || 0);
    if (declaredLength > 20 * 1024 * 1024) throw new Error('Source response exceeded the 20 MB safety limit');
    const reader = response.body?.getReader();
    if (!reader) throw new Error('Source returned an empty response');
    const chunks = [];
    let totalBytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > 20 * 1024 * 1024) {
        await reader.cancel();
        throw new Error('Source response exceeded the 20 MB safety limit');
      }
      chunks.push(Buffer.from(value));
    }
    try { return JSON.parse(Buffer.concat(chunks, totalBytes).toString('utf8')); }
    catch { throw new Error('Source returned invalid JSON'); }
  };
  let entries;
  if (source.provider === 'greenhouse') {
    const payload = await fetchJson(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(source.boardSlug)}/jobs?content=true`);
    entries = payload?.jobs;
  } else {
    const host = source.provider === 'lever_eu' ? 'api.eu.lever.co' : 'api.lever.co';
    entries = [];
    const limit = 100;
    for (let skip = 0; ; skip += limit) {
      if (skip > 10000) throw new Error('Lever board exceeded the 10,000 listing safety limit; no listings were changed');
      const batch = await fetchJson(`https://${host}/v0/postings/${encodeURIComponent(source.boardSlug)}?mode=json&limit=${limit}&skip=${skip}`);
      if (!Array.isArray(batch)) throw new Error('Lever returned an unexpected job list format');
      if (entries.length + batch.length > 10000) throw new Error('Lever board exceeded the 10,000 listing safety limit; no listings were changed');
      entries.push(...batch);
      if (batch.length < limit) break;
    }
  }
  if (!Array.isArray(entries)) throw new Error('Source returned an unexpected job list format');
  return entries.map((job) => {
    if (source.provider === 'greenhouse') {
      const location = job.location?.name || '';
      return {
        externalId: String(job.id || '').slice(0, 255),
        title: text(job.title, 500), companyName: source.companyName,
        location: text(location, 255), workplaceType: workplace('', location),
        employmentType: null, salaryText: null, description: text(job.content, 20000),
        originalUrl: cleanUrl(job.absolute_url), publishedAt: cleanDate(job.updated_at),
      };
    }
    const location = job.categories?.location || '';
    return {
      externalId: String(job.id || '').slice(0, 255),
      title: text(job.text, 500), companyName: source.companyName,
      location: text(location, 255), workplaceType: workplace(job.workplaceType, location),
      employmentType: text(job.categories?.commitment, 100),
      salaryText: text(job.salaryDescriptionPlain || job.salaryDescription || (job.salaryRange?.min != null
        ? `${job.salaryRange.min}${job.salaryRange.max != null ? `–${job.salaryRange.max}` : '+'} ${job.salaryRange.currency || ''} ${job.salaryRange.interval || ''}`
        : ''), 300),
      description: text(job.descriptionPlain || job.description, 20000),
      originalUrl: cleanUrl(job.hostedUrl || job.applyUrl), publishedAt: cleanDate(job.createdAt),
    };
  }).filter((job) => job.externalId && job.title && job.originalUrl);
}

async function syncSource(sourceId) {
  if (inflight.has(sourceId)) return inflight.get(sourceId);
  const task = (async () => {
    const { rows } = await database.query('SELECT * FROM public.opportunity_sources WHERE id = $1', [sourceId]);
    const source = rows[0];
    if (!source) throw Object.assign(new Error('Opportunity source not found'), { status: 404 });
    if (!source.is_active) throw Object.assign(new Error('Enable this source before syncing'), { status: 409 });
    try {
      const listings = await fetchListings({ ...source, boardSlug: source.board_slug, companyName: source.company_name });
      const uniqueRecords = new Map();
      for (const job of listings) uniqueRecords.set(job.externalId, {
        id: listingId(source.id, job.externalId), external_id: job.externalId,
        title: job.title, company_name: job.companyName, location: job.location,
        workplace_type: job.workplaceType, employment_type: job.employmentType,
        salary_text: job.salaryText, description: job.description, original_url: job.originalUrl, published_at: job.publishedAt,
        canonical_url: canonicalUrl(job.originalUrl),
      });
      const records = [...uniqueRecords.values()];
      await database.withTransaction(async (client) => {
        await client.query('UPDATE public.offcampus_opportunities SET is_active = FALSE, updated_at = NOW() WHERE source_id = $1', [source.id]);
        if (records.length) {
          await client.query(
            `INSERT INTO public.offcampus_opportunities (
               id, source_id, external_id, title, company_name, location, workplace_type,
               employment_type, salary_text, description, original_url, canonical_url, published_at, is_active, first_seen_at, last_seen_at, updated_at
             )
             SELECT x.id, $1, x.external_id, x.title, x.company_name, x.location, x.workplace_type,
                    x.employment_type, x.salary_text, x.description, x.original_url, x.canonical_url, x.published_at, TRUE, NOW(), NOW(), NOW()
             FROM jsonb_to_recordset($2::jsonb) AS x(
               id text, external_id text, title text, company_name text, location text,
               workplace_type text, employment_type text, salary_text text, description text, original_url text,
               canonical_url text, published_at timestamptz
             )
             ON CONFLICT (source_id, external_id) DO UPDATE SET
               title = EXCLUDED.title, company_name = EXCLUDED.company_name, location = EXCLUDED.location,
               workplace_type = EXCLUDED.workplace_type, employment_type = EXCLUDED.employment_type,
               salary_text = EXCLUDED.salary_text, description = EXCLUDED.description, original_url = EXCLUDED.original_url,
               canonical_url = EXCLUDED.canonical_url,
               published_at = EXCLUDED.published_at, is_active = TRUE, last_seen_at = NOW(), updated_at = NOW()`,
            [source.id, JSON.stringify(records)],
          );
        }
        await client.query(
          `UPDATE public.opportunity_sources SET last_synced_at = NOW(), last_attempt_at = NOW(),
             last_error = NULL, last_job_count = $2, updated_at = NOW() WHERE id = $1`,
          [source.id, records.length],
        );
      });
      return { sourceId: source.id, companyName: source.company_name, count: records.length, success: true };
    } catch (error) {
      await database.query(
        'UPDATE public.opportunity_sources SET last_attempt_at = NOW(), last_error = $2, updated_at = NOW() WHERE id = $1',
        [source.id, String(error.message || 'Sync failed').slice(0, 1000)],
      );
      throw error;
    }
  })().finally(() => inflight.delete(sourceId));
  inflight.set(sourceId, task);
  return task;
}

async function syncAllSources() {
  const { rows } = await database.query('SELECT id FROM public.opportunity_sources WHERE is_active = TRUE ORDER BY created_at');
  const results = [];
  for (const source of rows) {
    try { results.push(await syncSource(source.id)); }
    catch (error) { results.push({ sourceId: source.id, success: false, message: error.message }); }
  }
  return { total: results.length, succeeded: results.filter((result) => result.success).length, results };
}

module.exports = { syncSource, syncAllSources };
