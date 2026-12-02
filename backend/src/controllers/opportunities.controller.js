const { randomUUID } = require('crypto');
const { body, param } = require('express-validator');
const database = require('../config/postgres');
const students = require('../repositories/student.repository');
const { validate } = require('../middleware/validate.middleware');
const { syncSource, syncAllSources } = require('../services/opportunity-sync.service');

const PROVIDERS = ['greenhouse', 'lever', 'lever_eu'];
const TRACKING_STATUS = ['saved', 'applied', 'interviewing', 'offer', 'rejected', 'dismissed'];
const wrap = (fn) => async (req, res, next) => { try { await fn(req, res, next); } catch (error) { next(error); } };

async function currentStudent(req, res) {
  const user = req.user || {};
  let student = await students.findByAuthUserId(user.id);
  if (!student) student = await students.findById(user.id);
  if (!student && user.email) student = await students.findByEmail(user.email);
  if (!student) { res.status(404).json({ success: false, message: 'Student profile not found.' }); return null; }
  if (student.isActive === false) { res.status(403).json({ success: false, message: 'This student account is inactive.' }); return null; }
  return student;
}

const listOpportunities = wrap(async (req, res) => {
  const student = await currentStudent(req, res);
  if (!student) return;
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
  const values = [];
  const filters = ['o.is_active = TRUE', 's.is_active = TRUE'];
  const add = (clause, ...items) => {
    const parameters = items.map((value) => { values.push(value); return `$${values.length}`; });
    let index = 0;
    filters.push(clause.replace(/\?/g, () => parameters[index++]));
  };
  const query = String(req.query.q || '').trim().slice(0, 120);
  const location = String(req.query.location || '').trim().slice(0, 100);
  const workplace = String(req.query.workplaceType || '').trim().slice(0, 50);
  const employmentType = String(req.query.employmentType || '').trim().slice(0, 100);
  if (query) add(`(o.title ILIKE ? OR o.company_name ILIKE ? OR COALESCE(o.location, '') ILIKE ? OR COALESCE(o.description, '') ILIKE ?)`, ...Array(4).fill(`%${query}%`));
  if (location) add(`COALESCE(o.location, '') ILIKE ?`, `%${location}%`);
  if (workplace) add(`LOWER(COALESCE(o.workplace_type, '')) = LOWER(?)`, workplace);
  if (employmentType) add(`COALESCE(o.employment_type, '') ILIKE ?`, `%${employmentType}%`);
  if (req.query.sourceId) add(`o.source_id = ?`, String(req.query.sourceId).slice(0, 100));
  const where = filters.join(' AND ');
  const trackingIndex = values.length + 1;
  const limitIndex = trackingIndex + 1;
  const offsetIndex = limitIndex + 1;
  const canonical = "COALESCE(o.canonical_url, LOWER(REGEXP_REPLACE(o.original_url, '[?#].*$', '')))";
  const notDismissed = `NOT EXISTS (
    SELECT 1 FROM public.student_opportunity_tracking td
    JOIN public.offcampus_opportunities od ON od.id = td.opportunity_id
    WHERE td.student_id = $${trackingIndex} AND td.status = 'dismissed'
      AND COALESCE(od.canonical_url, LOWER(REGEXP_REPLACE(od.original_url, '[?#].*$', ''))) = ${canonical}
  )`;
  const count = await database.query(
    `SELECT COUNT(DISTINCT ${canonical})::int AS total FROM public.offcampus_opportunities o
     JOIN public.opportunity_sources s ON s.id = o.source_id
     LEFT JOIN public.student_opportunity_tracking t ON t.opportunity_id = o.id AND t.student_id = $${trackingIndex}
     WHERE ${where} AND ${notDismissed}`,
    [...values, student.id],
  );
  const pageValues = [...values, student.id, limit, (page - 1) * limit];
  const result = await database.query(
    `SELECT * FROM (
     SELECT DISTINCT ON (${canonical}) o.id, o.title, o.company_name AS "companyName", o.location,
            o.workplace_type AS "workplaceType", o.employment_type AS "employmentType",
            o.salary_text AS "salaryText", o.description, o.original_url AS "originalUrl", o.published_at AS "publishedAt",
            o.updated_at AS "updatedAt", s.provider, s.company_name AS "sourceName",
            t.status AS "myStatus", t.notes AS "myNotes"
     FROM public.offcampus_opportunities o
     JOIN public.opportunity_sources s ON s.id = o.source_id
     LEFT JOIN public.student_opportunity_tracking t ON t.opportunity_id = o.id AND t.student_id = $${trackingIndex}
     WHERE ${where} AND ${notDismissed}
     ORDER BY ${canonical}, (t.status IS NOT NULL) DESC, o.published_at DESC NULLS LAST, o.updated_at DESC
     ) dedup
     ORDER BY "publishedAt" DESC NULLS LAST, "updatedAt" DESC
     LIMIT $${limitIndex} OFFSET $${offsetIndex}`,
    pageValues,
  );
  return res.json({ success: true, data: result.rows, pagination: { page, limit, total: count.rows[0].total, pages: Math.ceil(count.rows[0].total / limit) } });
});

const listTrackedOpportunities = wrap(async (req, res) => {
  const student = await currentStudent(req, res);
  if (!student) return;
  const values = [student.id];
  let statusClause = '';
  if (req.query.status && TRACKING_STATUS.includes(String(req.query.status))) { values.push(req.query.status); statusClause = 'AND t.status = $2'; }
  const { rows } = await database.query(
    `SELECT o.id, o.title, o.company_name AS "companyName", o.location,
            o.workplace_type AS "workplaceType", o.employment_type AS "employmentType",
            o.salary_text AS "salaryText", o.original_url AS "originalUrl", o.is_active AS "listingActive",
            o.published_at AS "publishedAt", s.provider, s.is_active AS "sourceActive", t.status AS "myStatus",
            t.notes AS "myNotes", t.updated_at AS "trackedAt"
     FROM public.student_opportunity_tracking t
     JOIN public.offcampus_opportunities o ON o.id = t.opportunity_id
     JOIN public.opportunity_sources s ON s.id = o.source_id
     WHERE t.student_id = $1 ${statusClause}
     ORDER BY t.updated_at DESC`, values,
  );
  return res.json({ success: true, total: rows.length, data: rows });
});

const updateTracking = [
  param('id').trim().notEmpty().withMessage('Opportunity ID is required'),
  body('status').isIn(TRACKING_STATUS).withMessage(`Status must be one of: ${TRACKING_STATUS.join(', ')}`),
  body('notes').optional({ nullable: true }).isString().isLength({ max: 1000 }).withMessage('Notes must be 1000 characters or fewer'),
  validate,
  wrap(async (req, res) => {
    const student = await currentStudent(req, res);
    if (!student) return;
    const opportunity = await database.query('SELECT id FROM public.offcampus_opportunities WHERE id = $1', [req.params.id]);
    if (!opportunity.rowCount) return res.status(404).json({ success: false, message: 'Opportunity not found.' });
    const { rows } = await database.query(
      `INSERT INTO public.student_opportunity_tracking (id, student_id, opportunity_id, status, notes)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (student_id, opportunity_id) DO UPDATE SET
         status = EXCLUDED.status,
         notes = CASE WHEN $6::boolean THEN EXCLUDED.notes ELSE student_opportunity_tracking.notes END,
         updated_at = NOW()
       RETURNING id, opportunity_id AS "opportunityId", status, notes, updated_at AS "updatedAt"`,
      [`track_${randomUUID()}`, student.id, req.params.id, req.body.status, req.body.notes ?? null, req.body.notes !== undefined],
    );
    return res.json({ success: true, data: rows[0] });
  }),
];

const getSources = wrap(async (_req, res) => {
  const { rows } = await database.query(
    `SELECT s.id, s.provider, s.board_slug AS "boardSlug", s.company_name AS "companyName",
            s.is_active AS "isActive", s.last_synced_at AS "lastSyncedAt",
            s.last_attempt_at AS "lastAttemptAt", s.last_error AS "lastError", s.last_job_count AS "lastJobCount",
            (COUNT(o.id) FILTER (WHERE o.is_active = TRUE))::int AS "activeJobCount"
     FROM public.opportunity_sources s LEFT JOIN public.offcampus_opportunities o ON o.source_id = s.id
     GROUP BY s.id ORDER BY s.created_at DESC`,
  );
  return res.json({ success: true, data: rows });
});

const addSource = [
  body('provider').isIn(PROVIDERS).withMessage('Choose a supported career-board provider'),
  body('boardSlug').trim().matches(/^[a-zA-Z0-9_-]{1,120}$/).withMessage('Board ID can use letters, numbers, dashes, and underscores'),
  body('companyName').trim().isLength({ min: 2, max: 255 }).withMessage('Company name must be 2–255 characters'),
  validate,
  wrap(async (req, res) => {
    const { provider, boardSlug, companyName } = req.body;
    const id = `src_${randomUUID()}`;
    const { rows } = await database.query(
      `INSERT INTO public.opportunity_sources (id, provider, board_slug, company_name)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (provider, board_slug) DO UPDATE SET company_name = EXCLUDED.company_name,
         is_active = TRUE, updated_at = NOW()
       RETURNING id, provider, board_slug AS "boardSlug", company_name AS "companyName", is_active AS "isActive"`,
      [id, provider, boardSlug.toLowerCase(), companyName.trim()],
    );
    return res.status(201).json({ success: true, data: rows[0], message: 'Source added. Run a sync to import current openings.' });
  }),
];

const updateSource = [
  param('id').trim().notEmpty(),
  body('companyName').optional().trim().isLength({ min: 2, max: 255 }),
  body('boardSlug').optional().trim().matches(/^[a-zA-Z0-9_-]{1,120}$/),
  body('isActive').optional().isBoolean(),
  validate,
  wrap(async (req, res) => {
    if (req.body.companyName === undefined && req.body.boardSlug === undefined && req.body.isActive === undefined) return res.status(400).json({ success: false, message: 'No source changes were supplied.' });
    const current = await database.query('SELECT provider, board_slug FROM public.opportunity_sources WHERE id = $1', [req.params.id]);
    if (!current.rowCount) return res.status(404).json({ success: false, message: 'Source not found.' });
    const boardSlug = req.body.boardSlug?.toLowerCase() || null;
    if (boardSlug && boardSlug !== current.rows[0].board_slug) {
      const duplicate = await database.query(
        'SELECT 1 FROM public.opportunity_sources WHERE provider = $1 AND board_slug = $2 AND id <> $3',
        [current.rows[0].provider, boardSlug, req.params.id],
      );
      if (duplicate.rowCount) return res.status(409).json({ success: false, message: 'That provider board is already registered.' });
    }
    const { rows } = await database.query(
      `UPDATE public.opportunity_sources SET
         company_name = COALESCE($2, company_name), is_active = COALESCE($3, is_active),
         board_slug = COALESCE($4, board_slug), updated_at = NOW()
       WHERE id = $1
       RETURNING id, provider, board_slug AS "boardSlug", company_name AS "companyName", is_active AS "isActive"`,
      [req.params.id, req.body.companyName?.trim() || null, req.body.isActive === undefined ? null : req.body.isActive, boardSlug],
    );
    const boardChanged = boardSlug && boardSlug !== current.rows[0].board_slug;
    if (req.body.isActive === false || boardChanged) {
      await database.query('UPDATE public.offcampus_opportunities SET is_active = FALSE, updated_at = NOW() WHERE source_id = $1', [req.params.id]);
    }
    return res.json({ success: true, data: rows[0] });
  }),
];

const syncOneSource = wrap(async (req, res) => {
  const result = await syncSource(req.params.id);
  return res.json({ success: true, data: result, message: `Imported ${result.count} current openings.` });
});
const syncSources = wrap(async (_req, res) => {
  const result = await syncAllSources();
  return res.json({ success: true, data: result });
});

module.exports = {
  listOpportunities, listTrackedOpportunities, updateTracking,
  getSources, addSource, updateSource, syncOneSource, syncSources,
};
