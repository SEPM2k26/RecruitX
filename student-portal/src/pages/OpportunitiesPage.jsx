import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bookmark, BriefcaseBusiness, ExternalLink, MapPin, RefreshCw, Search, Sparkles } from 'lucide-react';
import { opportunityApi, profileApi, asList } from '../api/student.js';
import { errorMessage } from '../api/client.js';
import { EmptyState, ErrorNotice, Loading } from '../components/Feedback.jsx';
import { PageHeading, Pill } from '../components/UI.jsx';

const trackingStatuses = ['saved', 'applied', 'interviewing', 'offer', 'rejected'];
const statusLabels = { saved: 'Saved', applied: 'Applied', interviewing: 'Interviewing', offer: 'Offer', rejected: 'Not selected', dismissed: 'Hidden' };
const formatDate = (date) => date ? new Date(date).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : 'Date not provided';
const hasSkill = (text, skill) => ` ${String(text || '').toLowerCase().replace(/[^a-z0-9+#.]+/g, ' ').trim()} `.includes(` ${String(skill).toLowerCase().trim()} `);

function OpportunityCard({ item, profileSkills, onTrack, busy, tracker = false }) {
  const description = item.description || '';
  const matches = profileSkills.filter((skill) => skill && hasSkill(`${item.title} ${item.description} ${item.employmentType}`, skill));
  const [notes, setNotes] = useState(item.myNotes || '');
  return <article className="card p-5 md:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><p className="text-[10px] font-extrabold uppercase tracking-[.14em] text-brand">{item.companyName} <span className="px-1 text-[#c5cbc5]">·</span> {item.sourceName || item.provider}</p><h2 className="mt-1 text-lg font-extrabold text-ink">{item.title}</h2></div>{item.myStatus && <Pill tone={item.myStatus === 'offer' ? 'green' : item.myStatus === 'applied' || item.myStatus === 'interviewing' ? 'blue' : 'yellow'}>{statusLabels[item.myStatus] || item.myStatus}</Pill>}</div>
    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted"><span className="inline-flex items-center gap-1"><MapPin size={13}/>{item.location || 'Location not listed'}</span>{item.workplaceType && <span>{item.workplaceType}</span>}{item.employmentType && <span>{item.employmentType}</span>}{item.salaryText&&<span className="font-bold text-brand-dark">{item.salaryText}</span>}<span>Posted / updated {formatDate(item.publishedAt)}</span></div>
    {matches.length > 0 && <p className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-brand"><Sparkles size={14}/> Matches your profile skills: {matches.slice(0, 5).join(', ')}</p>}
    {description && <details className="mt-3"><summary className="cursor-pointer text-xs font-bold text-brand">Read role details</summary><p className="mt-2 max-h-52 overflow-y-auto whitespace-pre-line text-xs leading-5 text-muted">{description}</p></details>}
    {tracker && <div className="mt-4 grid gap-2 sm:grid-cols-[180px_1fr_auto]"><label className="text-[11px] font-bold text-muted">Application stage<select aria-label={`Application stage for ${item.title}`} className="field mt-1 py-2 text-sm" value={item.myStatus} onChange={e=>onTrack(item.id,e.target.value,notes)}>{(item.myStatus==='dismissed'?['saved','dismissed']:trackingStatuses).map(status=><option key={status} value={status}>{statusLabels[status]}</option>)}</select></label><label className="text-[11px] font-bold text-muted">Private note<input className="field mt-1 py-2 text-sm" maxLength={1000} placeholder="Optional reminder for yourself" value={notes} onChange={e=>setNotes(e.target.value)}/></label><button className="btn btn-secondary mt-auto py-2 text-xs" disabled={busy} onClick={()=>onTrack(item.id,item.myStatus,notes)}>{busy?<RefreshCw size={14} className="animate-spin"/>:'Save note'}</button></div>}
    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4"><a className="btn btn-primary py-2 text-xs" href={item.originalUrl} target="_blank" rel="noopener noreferrer">View and apply on company site <ExternalLink size={14}/></a>{!tracker&&<><button className="btn btn-secondary py-2 text-xs" disabled={busy} onClick={()=>onTrack(item.id,item.myStatus==='saved'?'applied':'saved')}><Bookmark size={14}/>{item.myStatus==='saved'?'Mark applied':'Save for later'}</button><button className="rounded-lg px-2 py-1 text-xs font-semibold text-muted hover:bg-paper" disabled={busy} onClick={()=>onTrack(item.id,'dismissed')}>Hide listing</button></>}</div>
    {tracker && item.myStatus==='dismissed' && <p className="mt-2 text-[11px] font-semibold text-muted">Hidden from Discover. Choose Saved above to restore it.</p>}
    {tracker && item.myStatus!=='dismissed' && (!item.listingActive || !item.sourceActive) && <p className="mt-2 text-[11px] font-semibold text-amber-700">This listing has closed, was removed from its source, or its source is paused. Your tracking history is kept.</p>}
  </article>;
}

export default function OpportunitiesPage() {
  const [tab, setTab] = useState('discover');
  const [filters, setFilters] = useState({ q: '', location: '', workplaceType: '', employmentType: '' });
  const [draftFilters, setDraftFilters] = useState({ q: '', location: '', workplaceType: '', employmentType: '' });
  const [page, setPage] = useState(1);
  const [listings, setListings] = useState([]);
  const [tracker, setTracker] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [profileSkills, setProfileSkills] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [opportunities, tracked] = await Promise.all([
        opportunityApi.list({ ...filters, page, limit: 20 }), opportunityApi.tracker(),
      ]);
      setListings(asList(opportunities)); setPagination(opportunities?.pagination || { page: 1, pages: 1, total: 0 }); setTracker(asList(tracked));
    } catch (err) { setError(errorMessage(err, 'Could not load off-campus opportunities.')); }
    finally { setLoading(false); }
  }, [filters, page]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { profileApi.get().then((data) => { const profile = data?.student || data?.profile || data; setProfileSkills(Array.isArray(profile?.skills) ? profile.skills : []); }).catch(() => {}); }, []);

  const updateTracking = async (id, status, notes) => {
    setBusyId(id); setError(''); setNotice('');
    try { await opportunityApi.track(id, status, notes); setNotice(status === 'dismissed' ? 'Listing hidden.' : 'Your tracker is up to date.'); await load(); }
    catch (err) { setError(errorMessage(err, 'Could not update your opportunity tracker.')); }
    finally { setBusyId(''); }
  };
  const stats = useMemo(() => ({ saved: tracker.filter(item=>item.myStatus==='saved').length, applied: tracker.filter(item=>['applied','interviewing','offer','rejected'].includes(item.myStatus)).length }), [tracker]);
  const activeTracker = tracker.filter(item=>item.myStatus!=='dismissed');
  const hiddenTracker = tracker.filter(item=>item.myStatus==='dismissed');

  return <div>
    <PageHeading eyebrow="Beyond campus drives" title="Off-campus opportunities" description="Browse openings collected from approved company career boards. Applications happen on the employer’s site; RecruitX never sends your profile or resume to them." action={<div className="flex gap-2"><Pill tone="yellow">{pagination.total} live listings</Pill><button className="btn btn-secondary py-2 text-xs" onClick={load} disabled={loading}><RefreshCw size={14} className={loading?'animate-spin':''}/> Refresh</button></div>} />
    <div className="mb-5 flex flex-wrap gap-2"><button className={`btn py-2 text-xs ${tab==='discover'?'btn-primary':'btn-secondary'}`} onClick={()=>setTab('discover')}><Search size={14}/> Discover</button><button className={`btn py-2 text-xs ${tab==='tracker'?'btn-primary':'btn-secondary'}`} onClick={()=>setTab('tracker')}><BriefcaseBusiness size={14}/> My tracker <span className="rounded-full bg-white/70 px-2 py-0.5">{stats.saved+stats.applied}</span></button></div>
    {error&&<div className="mb-4"><ErrorNotice message={error} onRetry={load}/></div>}{notice&&<p role="status" className="mb-4 rounded-xl bg-green-50 p-3 text-sm text-green-800">{notice}</p>}
    {tab==='discover'&&<form className="card mb-5 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_auto]" onSubmit={event=>{event.preventDefault();setFilters(draftFilters);setPage(1);}}><label className="text-[11px] font-bold text-muted">Role, company, or keyword<input className="field mt-1 py-2 text-sm" value={draftFilters.q} onChange={e=>setDraftFilters({...draftFilters,q:e.target.value})} placeholder="e.g. frontend developer"/></label><label className="text-[11px] font-bold text-muted">Location<input className="field mt-1 py-2 text-sm" value={draftFilters.location} onChange={e=>setDraftFilters({...draftFilters,location:e.target.value})} placeholder="City or country"/></label><label className="text-[11px] font-bold text-muted">Workplace<select className="field mt-1 py-2 text-sm" value={draftFilters.workplaceType} onChange={e=>setDraftFilters({...draftFilters,workplaceType:e.target.value})}><option value="">Any</option><option>Remote</option><option>Hybrid</option><option>On-site</option></select></label><label className="text-[11px] font-bold text-muted">Role type<select className="field mt-1 py-2 text-sm" value={draftFilters.employmentType} onChange={e=>setDraftFilters({...draftFilters,employmentType:e.target.value})}><option value="">Any</option><option value="intern">Internship</option><option value="full-time">Full-time</option><option value="contract">Contract</option></select></label><button className="btn btn-primary mt-auto py-2 text-xs" type="submit"><Search size={14}/> Search</button></form>}
    {loading ? <Loading label="Finding current opportunities…"/> : tab==='discover' ? listings.length===0 ? <EmptyState title="No matching opportunities yet" detail="Try changing the filters, or check back after the placement team adds more company sources."/> : <><div className="space-y-4">{listings.map(item=><OpportunityCard key={item.id} item={item} profileSkills={profileSkills} onTrack={updateTracking} busy={busyId===item.id}/>)}</div>{pagination.pages>1&&<div className="mt-5 flex items-center justify-center gap-3"><button className="btn btn-secondary py-2 text-xs" disabled={page<=1} onClick={()=>setPage(p=>p-1)}>Previous</button><span className="text-xs font-semibold text-muted">Page {page} of {pagination.pages}</span><button className="btn btn-secondary py-2 text-xs" disabled={page>=pagination.pages} onClick={()=>setPage(p=>p+1)}>Next</button></div>}</>
      : tracker.length===0 ? <EmptyState title="Your tracker is empty" detail="Save a role or mark an application from Discover to keep your off-campus search organized."/> : <div className="space-y-4">{activeTracker.map(item=><OpportunityCard key={item.id} item={item} profileSkills={profileSkills} onTrack={updateTracking} busy={busyId===item.id} tracker/>)}{hiddenTracker.length>0&&<section className="mt-7"><h2 className="mb-3 text-sm font-extrabold text-muted">Hidden listings ({hiddenTracker.length})</h2><div className="space-y-4">{hiddenTracker.map(item=><OpportunityCard key={item.id} item={item} profileSkills={profileSkills} onTrack={updateTracking} busy={busyId===item.id} tracker/>)}</div></section>}</div>}
    <p className="mt-6 text-center text-[11px] leading-5 text-muted">Listings link to external employer pages. Always confirm role details, deadlines, and application requirements on the employer’s website. RecruitX does not submit applications.</p>
  </div>;
}
