import { useCallback, useEffect, useState } from 'react';
import { Activity, Building2, CircleAlert, Pencil, Plus, RefreshCw, X } from 'lucide-react';
import api from '../api/axios';

const providerNames = { greenhouse: 'Greenhouse', lever: 'Lever · Global', lever_eu: 'Lever · Europe' };

export default function OpportunitySources() {
  const [sources, setSources] = useState([]);
  const [form, setForm] = useState({ provider: 'greenhouse', boardSlug: '', companyName: '' });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState(null);
  const [editForm, setEditForm] = useState({ companyName: '', boardSlug: '' });
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { const { data } = await api.get('/admin/opportunity-sources'); setSources(data.data || []); }
    catch (err) { setError(err.response?.data?.message || 'Could not load opportunity sources.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const addSource = async (event) => {
    event.preventDefault(); setBusy('add'); setError(''); setNotice('');
    try { await api.post('/admin/opportunity-sources', form); setForm({ ...form, boardSlug: '', companyName: '' }); setNotice('Career board added. Sync it to import current listings.'); await load(); }
    catch (err) { setError(err.response?.data?.message || 'Could not add this source. Check the provider and board ID.'); }
    finally { setBusy(''); }
  };
  const sync = async (id = '') => {
    setBusy(id || 'all'); setError(''); setNotice('');
    try {
      const { data } = id ? await api.post(`/admin/opportunity-sources/${id}/sync`) : await api.post('/admin/opportunity-sources/sync');
      const result = data.data;
      setNotice(id ? data.message : `Sync finished: ${result.succeeded} of ${result.total} active sources updated.`);
      await load();
    } catch (err) { setError(err.response?.data?.message || 'Could not sync sources.'); }
    finally { setBusy(''); }
  };
  const toggle = async (source) => {
    setBusy(source.id); setError(''); setNotice('');
    try {
      await api.patch(`/admin/opportunity-sources/${source.id}`, { isActive: !source.isActive });
      let syncIssue = '';
      if (!source.isActive) {
        try { await api.post(`/admin/opportunity-sources/${source.id}/sync`); }
        catch (err) { syncIssue = `Source enabled, but sync failed: ${err.response?.data?.message || 'try Sync again shortly'}`; }
      }
      await load();
      if (syncIssue) setError(syncIssue);
      else setNotice(`${source.companyName} ${source.isActive ? 'paused' : 'enabled and synced'}.`);
    }
    catch (err) { setError(err.response?.data?.message || 'Could not update source.'); }
    finally { setBusy(''); }
  };
  const saveEdit = async (event) => {
    event.preventDefault(); if (!editing) return;
    setBusy(editing.id); setError(''); setNotice('');
    try {
      await api.patch(`/admin/opportunity-sources/${editing.id}`, editForm);
      let syncIssue = '';
      if (editing.isActive) {
        try { await api.post(`/admin/opportunity-sources/${editing.id}/sync`); }
        catch (err) { syncIssue = `Source details saved, but sync failed: ${err.response?.data?.message || 'try Sync again shortly'}`; }
      }
      setEditing(null); await load();
      if (syncIssue) setError(syncIssue); else setNotice('Source details updated.');
    } catch (err) { setError(err.response?.data?.message || 'Could not update this source.'); }
    finally { setBusy(''); }
  };
  const liveCount = sources.reduce((sum, source) => sum + Number(source.activeJobCount || 0), 0);

  return <div>
    <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}><div><h1 className="page-title">Off-campus opportunities</h1><p className="page-subtitle">Manage approved company career boards and listing imports</p></div><button className="btn btn-primary" onClick={() => sync()} disabled={!!busy}><RefreshCw size={15} className={busy==='all'?'animate-spin':''}/> Sync all sources</button></div>
    {error && <div className="card" role="alert" style={{ padding: 12, marginBottom: 16, color: '#b42318' }}>{error}</div>}{notice && <div className="card" role="status" style={{ padding: 12, marginBottom: 16, color: '#166534' }}>{notice}</div>}
    <div className="stats-grid" style={{ marginBottom: 24 }}><div className="stat-card"><div className="stat-icon" style={{ background: '#6366f122' }}><Building2 size={22} color="#6366f1"/></div><div className="stat-info"><div className="stat-value">{sources.length}</div><div className="stat-label">Registered sources</div></div></div><div className="stat-card"><div className="stat-icon" style={{ background: '#10b98122' }}><Activity size={22} color="#10b981"/></div><div className="stat-info"><div className="stat-value">{liveCount}</div><div className="stat-label">Current listings</div></div></div></div>
    <div className="grid-2" style={{ alignItems: 'start', marginBottom: 24 }}>
      <form className="card" onSubmit={addSource}>
        <div className="card-title">Add a company career board</div><p style={{ color: 'var(--text-muted)', fontSize: 12, marginBottom: 16 }}>Add only approved public boards. RecruitX uses the provider’s listing API and sends students to the employer to apply.</p>
        <label className="form-label">Provider<select className="form-input" value={form.provider} onChange={e=>setForm({...form,provider:e.target.value})}><option value="greenhouse">Greenhouse</option><option value="lever">Lever · Global</option><option value="lever_eu">Lever · Europe</option></select></label>
        <label className="form-label">Board ID<input className="form-input" required maxLength={120} pattern="[a-zA-Z0-9_-]+" value={form.boardSlug} onChange={e=>setForm({...form,boardSlug:e.target.value.trim()})} placeholder="e.g. acme"/><span style={{ display: 'block', marginTop: 4, fontSize: 11, color: 'var(--text-muted)' }}>Use the board name from the company’s careers URL. For example, boards.greenhouse.io/acme uses “acme”.</span></label>
        <label className="form-label">Company name<input className="form-input" required minLength={2} maxLength={255} value={form.companyName} onChange={e=>setForm({...form,companyName:e.target.value})} placeholder="Company shown to students"/></label>
        <button className="btn btn-primary" disabled={busy==='add'}><Plus size={15}/>{busy==='add'?'Adding…':'Add source'}</button>
      </form>
      <div className="card"><div className="card-title">How this source works</div><ol style={{ paddingLeft: 20, color: 'var(--text-muted)', fontSize: 13, lineHeight: 1.8 }}><li>Register a company’s Greenhouse or Lever board.</li><li>RecruitX fetches public listings every six hours and when an admin runs a sync.</li><li>Listings missing from a successful sync are marked closed.</li><li>Students open the original company page to apply. Their private profile and resume are never sent by RecruitX.</li></ol><p style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 10 }}>RecruitX only contacts the fixed provider APIs; the board ID is never used to request an arbitrary URL.</p></div>
    </div>
    <div className="card"><div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, gap: 10 }}><div className="card-title" style={{ margin: 0 }}>Registered sources ({sources.length})</div><button className="btn btn-secondary btn-sm" onClick={load} disabled={loading}><RefreshCw size={14} className={loading?'animate-spin':''}/> Refresh</button></div>
      {loading ? <div className="loading"><div className="spinner"/></div> : sources.length === 0 ? <div className="empty-state"><p>No career boards added yet</p></div> : <div className="table-wrapper"><table><thead><tr><th>Company</th><th>Provider / board</th><th>Status</th><th>Listings</th><th>Last sync</th><th>Actions</th></tr></thead><tbody>{sources.map(source=><tr key={source.id}><td style={{ fontWeight: 600 }}>{source.companyName}</td><td><span className="badge badge-info">{providerNames[source.provider] || source.provider}</span><span style={{ marginLeft: 8, fontSize: 12 }}>{source.boardSlug}</span></td><td><span className={`badge ${source.isActive?'badge-success':'badge-muted'}`}>{source.isActive?'Active':'Paused'}</span></td><td>{source.activeJobCount} active <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>(last import: {source.lastJobCount})</span></td><td><span style={{ fontSize: 12 }}>{source.lastSyncedAt?new Date(source.lastSyncedAt).toLocaleString():'Not synced yet'}</span>{source.lastError&&<p style={{ display: 'flex', gap: 5, alignItems: 'center', color: '#b42318', fontSize: 11, marginTop: 4 }}><CircleAlert size={13}/>{source.lastError}</p>}</td><td><div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}><button className="btn btn-primary btn-sm" disabled={!!busy||!source.isActive} onClick={()=>sync(source.id)}><RefreshCw size={13} className={busy===source.id?'animate-spin':''}/> Sync</button><button className="btn btn-secondary btn-sm" disabled={!!busy} onClick={()=>toggle(source)}>{source.isActive?'Pause':'Enable'}</button><button className="btn btn-secondary btn-sm" disabled={!!busy} onClick={()=>{setEditing(source);setEditForm({companyName:source.companyName,boardSlug:source.boardSlug});}}><Pencil size={13}/> Edit</button></div></td></tr>)}</tbody></table></div>}
    </div>
    {editing&&<form className="card" style={{ marginTop: 20 }} onSubmit={saveEdit}><div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}><div><div className="card-title">Edit {editing.companyName}</div><p style={{ color: 'var(--text-muted)', fontSize: 12 }}>{providerNames[editing.provider]}</p></div><button type="button" className="btn btn-secondary btn-sm" aria-label="Close edit form" onClick={()=>setEditing(null)}><X size={14}/></button></div><div className="grid-2" style={{ gap: 12 }}><label className="form-label">Board ID<input className="form-input" required maxLength={120} pattern="[a-zA-Z0-9_-]+" value={editForm.boardSlug} onChange={e=>setEditForm({...editForm,boardSlug:e.target.value.trim()})}/></label><label className="form-label">Company name<input className="form-input" required minLength={2} maxLength={255} value={editForm.companyName} onChange={e=>setEditForm({...editForm,companyName:e.target.value})}/></label></div><button className="btn btn-primary" disabled={!!busy}><Pencil size={14}/>{busy===editing.id?'Saving and syncing…':'Save source'}</button></form>}
  </div>;
}
