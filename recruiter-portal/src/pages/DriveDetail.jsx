import { useEffect, useMemo, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import api from '../api';

const APP_STATUS = ['Applied', 'Shortlisted', 'Aptitude', 'Technical Interview', 'HR Interview', 'Selected', 'Rejected', 'Waitlisted'];
const DRIVE_STATUS = ['active', 'closed', 'draft', 'cancelled'];

export default function DriveDetail() {
  const { id } = useParams();
  const [drive, setDrive] = useState(null);
  const [apps, setApps] = useState(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [openingResume, setOpeningResume] = useState({});
  const [filters, setFilters] = useState({ query: '', branch: '', status: '', minCgpa: '', skills: '', eligible: '' });
  const load = () => {
    api.get(`/recruiter/drives/${id}`).then((r) => setDrive(r.data.data)).catch((e) => setError(e.response?.data?.message || 'Drive not found'));
    api.get(`/recruiter/drives/${id}/applicants`).then((r) => setApps(r.data.data)).catch((e) => setError(e.response?.data?.message || 'Failed to load applicants'));
  };
  useEffect(() => { load(); }, [id]);
  const setDriveStatus = async (status) => { setMsg(''); try { await api.patch(`/recruiter/drives/${id}/status`, { status }); setMsg('Drive status updated.'); load(); } catch (e) { setError(e.response?.data?.message || 'Failed to update drive status'); } };
  const setAppStatus = async (appId, status) => { setMsg(''); try { await api.patch(`/recruiter/applications/${appId}/status`, { status }); setMsg('Decision updated and the student has been notified.'); load(); } catch (e) { setError(e.response?.data?.message || 'Failed to update application'); } };
  const viewResume = async (studentId, studentName) => {
    setOpeningResume((p) => ({ ...p, [studentId]: true }));
    try { const res = await api.get(`/recruiter/students/${studentId}/resume`, { responseType: 'blob' }); const blob = new Blob([res.data], { type: res.headers['content-type'] || 'application/pdf' }); const url = window.URL.createObjectURL(blob); window.open(url, '_blank'); setTimeout(() => window.URL.revokeObjectURL(url), 60000); }
    catch (err) { alert(err.response?.data?.message || `Resume not available for ${studentName || 'this student'}.`); }
    finally { setOpeningResume((p) => ({ ...p, [studentId]: false })); }
  };
  const applicantRows = useMemo(() => (apps || []).map((application) => {
    const student = application.student || {};
    const branchAllowed = !drive?.eligibleBranches?.length || drive.eligibleBranches.includes(student.branch);
    const eligible = branchAllowed && Number(student.cgpa) >= Number(drive?.minCGPA || 0)
      && Number(student.backlogs || 0) <= Number(drive?.maxBacklogs || 0)
      && (!drive?.graduationYear || Number(student.graduationYear) === Number(drive.graduationYear));
    return { ...application, isEligible: eligible };
  }), [apps, drive]);
  const branches = [...new Set((apps || []).map((a) => a.student?.branch).filter(Boolean))].sort();
  const filteredApps = applicantRows.filter((a) => {
    const student = a.student || {};
    const query = filters.query.trim().toLowerCase();
    const skillTerms = filters.skills.trim().toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);
    const skills = Array.isArray(student.skills) ? student.skills.map(String).join(' ').toLowerCase() : String(student.skills || '').toLowerCase();
    return (!query || `${student.name || ''} ${student.email || ''} ${student.registrationNumber || ''}`.toLowerCase().includes(query))
      && (!filters.branch || student.branch === filters.branch) && (!filters.status || a.status === filters.status)
      && (!filters.minCgpa || Number(student.cgpa) >= Number(filters.minCgpa))
      && (!filters.eligible || String(a.isEligible) === filters.eligible)
      && (!skillTerms.length || skillTerms.every((term) => skills.includes(term)));
  });
  if (error) return <div><p className="mb-3 font-bold text-marker-red">{error}</p><Link to="/drives" className="text-pen-blue underline">← Back to drives</Link></div>;
  if (!drive || !apps) return <p className="text-pencil-faint">Loading…</p>;
  const isInternship = drive.driveType === 'internship';
  return <div className="space-y-5">
    <Link to="/drives" className="text-pen-blue underline">← Back to drives</Link>
    <div className="card-hand flex flex-wrap items-center justify-between gap-4"><div><div className="mb-1 flex flex-wrap items-center gap-2"><h1 className="font-heading text-3xl font-bold">{drive.jobRole}</h1><span className={`badge-hand ${isInternship ? 'bg-highlighter-blue text-pencil' : 'bg-highlighter-yellow text-pencil'}`}>{isInternship ? '💼 Internship Drive' : '🎯 Placement Drive'}</span></div><p className="text-pencil-light">{drive.package} · {drive.location} · deadline {drive.applicationDeadline || '—'}</p><p className="text-sm text-pencil-faint">Min CGPA {Number(drive.minCGPA)} · Max backlogs {drive.maxBacklogs} · Batch {drive.graduationYear || '—'}</p><div className="mt-2 flex flex-wrap gap-1">{(drive.eligibleBranches || []).map((b) => <span key={b} className="badge-hand bg-highlighter-yellow">{b}</span>)}</div></div><div className="text-right"><label className="mb-1 block font-bold" htmlFor="dstatus">Drive status</label><select id="dstatus" className="input-hand" value={drive.status || 'active'} onChange={(e) => setDriveStatus(e.target.value)}>{DRIVE_STATUS.map((s) => <option key={s} value={s}>{s}</option>)}</select></div></div>
    {msg && <p role="status" className="font-bold text-pen-blue">{msg}</p>}
    <div className="card-hand"><div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div><h2 className="font-heading text-xl font-bold">Applicant shortlist</h2><p className="text-xs text-pencil-faint">Filter applicants, review eligibility, and track each decision stage.</p></div><span className="badge-hand bg-highlighter-yellow">{filteredApps.length} of {apps.length}</span></div>
      <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <input aria-label="Search applicants" className="input-hand" placeholder="Name, email, reg. no." value={filters.query} onChange={e=>setFilters({...filters,query:e.target.value})}/>
        <select aria-label="Filter by branch" className="input-hand" value={filters.branch} onChange={e=>setFilters({...filters,branch:e.target.value})}><option value="">All branches</option>{branches.map(branch=><option key={branch}>{branch}</option>)}</select>
        <select aria-label="Filter by stage" className="input-hand" value={filters.status} onChange={e=>setFilters({...filters,status:e.target.value})}><option value="">All stages</option>{APP_STATUS.map(status=><option key={status}>{status}</option>)}</select>
        <input aria-label="Minimum CGPA" className="input-hand" type="number" min="0" max="10" step="0.1" placeholder="Minimum CGPA" value={filters.minCgpa} onChange={e=>setFilters({...filters,minCgpa:e.target.value})}/>
        <input aria-label="Required skills" className="input-hand" placeholder="Skills (comma separated)" value={filters.skills} onChange={e=>setFilters({...filters,skills:e.target.value})}/>
        <select aria-label="Filter by eligibility" className="input-hand" value={filters.eligible} onChange={e=>setFilters({...filters,eligible:e.target.value})}><option value="">All eligibility</option><option value="true">Eligible</option><option value="false">Review criteria</option></select>
      </div>
      {apps.length === 0 ? <p className="text-pencil-faint">No applications yet.</p> : filteredApps.length === 0 ? <p className="text-pencil-faint">No applicants match these filters.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[1050px] text-left"><thead><tr className="border-b-3 border-pencil font-heading"><th className="py-2 pr-3">Student</th><th className="py-2 pr-3">Branch</th><th className="py-2 pr-3">CGPA</th><th className="py-2 pr-3">Batch · backlogs</th><th className="py-2 pr-3">Skills · criteria</th><th className="py-2 pr-3">Reg. no</th><th className="py-2 pr-3">Resume</th><th className="py-2 pr-3">Decision stage</th></tr></thead><tbody>{filteredApps.map((a) => <tr key={a.id} className="border-b border-erased hover:bg-paper-dark"><td className="py-2 pr-3"><div className="font-bold">{a.student?.name || 'Unknown'}</div><div className="text-sm text-pencil-faint">{a.student?.email}</div></td><td className="py-2 pr-3">{a.student?.branch || '—'}</td><td className="py-2 pr-3 font-bold">{a.student?.cgpa ?? '—'}</td><td className="py-2 pr-3">{a.student?.graduationYear || '—'} · {a.student?.backlogs ?? '—'}</td><td className="py-2 pr-3"><div className="max-w-56 truncate text-xs">{Array.isArray(a.student?.skills) ? a.student.skills.join(', ') : '—'}</div><span className={`mt-1 inline-block text-xs font-bold ${a.isEligible?'text-green-700':'text-amber-700'}`}>{a.isEligible?'✓ Meets drive criteria':'Review criteria'}</span></td><td className="py-2 pr-3">{a.student?.registrationNumber || '—'}</td><td className="py-2 pr-3">{a.student?.hasResume || a.student?.resumeDownloadUrl || a.student?.resumeUrl ? <button type="button" onClick={() => viewResume(a.student.id, a.student.name)} disabled={openingResume[a.student.id]} className="btn-hand inline-flex items-center gap-1 bg-postit px-2.5 py-1 text-xs font-bold text-pencil shadow-hand-xs hover:bg-highlighter-yellow">{openingResume[a.student.id] ? 'Loading…' : '📄 View Resume'}</button> : <span className="text-xs italic text-pencil-faint">No resume</span>}</td><td className="py-2 pr-3"><select aria-label={`Decision for ${a.student?.name || 'applicant'}`} className="input-hand py-1" value={a.status || 'Applied'} onChange={(e) => setAppStatus(a.id, e.target.value)}>{APP_STATUS.map((s) => <option key={s} value={s}>{s}</option>)}</select></td></tr>)}</tbody></table></div>}
    </div>
  </div>;
}
