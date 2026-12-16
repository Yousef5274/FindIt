// Security Supervisor portal: analytics (FR 18), staff & access (FR 20),
// retention & disposal (FR 19), flagged chats (FR 7.3) and the audit log (FR 20.3).
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, download } from "../../lib/api.js";
import { ROLE_LABEL, useAuth } from "../../lib/auth.jsx";
import { useAction, useApi } from "../../lib/useApi.js";
import { Empty, ErrorNote, Loading, Modal, PageHeading, Pager, Photo, StatCard, StatusPill, SuccessNote, formatDate, formatDateTime } from "../../components/ui.jsx";

const EXPORTS = [["recovery-weekly", "Recovery per week"], ["recovery-semester", "Recovery per semester"], ["hotspots", "Loss hotspots"], ["ageing", "Unclaimed ageing"]];

export function Analytics() {
    const [period, setPeriod] = useState("week");
    const [range, setRange] = useState({ from: "", to: "" });
    const summary = useApi("/analytics/summary");
    const recovery = useApi("/analytics/recovery", { period, ...range });
    const hotspots = useApi("/analytics/hotspots", range);
    const ageing = useApi("/analytics/ageing");
    const [exportError, setExportError] = useState(null);

    const exportFile = async (name, format) => {
        setExportError(null);
        try { await download(`/analytics/export/${name}`, { format, ...range }); } catch (e) { setExportError(e); }
    };

    const t = recovery.data?.totals || {};
    const rows = recovery.data?.rows || [];
    const maxReported = Math.max(1, ...rows.map(r => r.reported));
    const h = hotspots.data;
    const ag = ageing.data;
    const maxAge = Math.max(1, ...(ag?.buckets || []).map(b => b.items));

    return (
        <div className="content">
            <PageHeading eyebrow="FR 18" title="Analytics" subtitle="Recovery rate, loss hotspots and ageing of unclaimed items."
                action={<div className="button-row">
                    <label className="inline-field">From<input type="date" value={range.from} onChange={e => setRange(r => ({ ...r, from: e.target.value }))} /></label>
                    <label className="inline-field">To<input type="date" value={range.to} onChange={e => setRange(r => ({ ...r, to: e.target.value }))} /></label>
                </div>} />
            <ErrorNote error={recovery.error || hotspots.error || exportError} />

            <section className="stats-grid stats-4">
                <StatCard icon="%" value={t.recovery_rate != null ? `${t.recovery_rate}%` : "—"} label="Recovery rate" />
                <StatCard icon="◷" value={t.median_hours != null ? `${t.median_hours} h` : "—"} label="Median time to recovery" />
                <StatCard icon="⌕" value={t.lost_reports} label="Lost reports" />
                <StatCard icon="✓" value={t.recovered} label="Recovered" />
            </section>
            {summary.data && (
                <p className="muted">Right now: {summary.data.summary.open_lost} open lost · {summary.data.summary.open_found} open found · {summary.data.summary.pending_claims} claims to verify · {summary.data.summary.desk_stored} items at the desk.</p>
            )}

            <section className="panel">
                <div className="section-heading">
                    <h2>Recovery per {period}</h2>
                    <div className="tabs compact">
                        <button className={period === "week" ? "chosen" : ""} onClick={() => setPeriod("week")}>Week</button>
                        <button className={period === "semester" ? "chosen" : ""} onClick={() => setPeriod("semester")}>Semester</button>
                    </div>
                </div>
                {recovery.loading ? <Loading /> : rows.length === 0 ? <p className="muted">No lost reports in this period.</p> : (
                    <div className="bar-chart">
                        {rows.map(r => (
                            <div className="bar-col" key={r.period} title={`${r.reported} reported, ${r.recovered} recovered`}>
                                <div className="bar-stack" style={{ height: `${(r.reported / maxReported) * 100}%` }}>
                                    <i style={{ height: `${r.reported ? (r.recovered / r.reported) * 100 : 0}%` }} />
                                </div>
                                <b>{r.recovery_rate ?? 0}%</b>
                                <small>{period === "week" ? formatDate(r.period).replace(/ \d{4}$/, "") : r.period}</small>
                            </div>
                        ))}
                    </div>
                )}
                <p className="legend"><span className="sw reported" /> reported <span className="sw recovered" /> recovered</p>
            </section>

            <section className="panel">
                <h2>Loss hotspots — building × hour</h2>
                {hotspots.loading ? <Loading /> : !h?.cells?.length ? <p className="muted">No lost reports with a time in this period.</p> : (
                    <div className="heatmap-wrap">
                        <table className="heatmap">
                            <thead><tr><th></th>{h.hours.filter(x => x >= 7 && x <= 22).map(x => <th key={x}>{x}</th>)}</tr></thead>
                            <tbody>{h.buildings.map(b => (
                                <tr key={b}><th>{b}</th>{h.hours.filter(x => x >= 7 && x <= 22).map(x => {
                                    const n = h.cells.find(c => c.building === b && c.hour === x)?.losses || 0;
                                    return <td key={x} style={{ background: n ? `rgba(40,114,240,${0.15 + 0.85 * (n / h.max)})` : undefined }} title={`${b}, ${x}:00 — ${n} loss(es)`}>{n || ""}</td>;
                                })}</tr>
                            ))}</tbody>
                        </table>
                        <div className="top-places">
                            <b>Top places</b>
                            {h.topPlaces.map((p, i) => <p key={p.building}>{i + 1}. {p.building} <span>{p.losses}</span></p>)}
                        </div>
                    </div>
                )}
            </section>

            <div className="handover-layout">
                <section className="panel">
                    <h2>Unclaimed items by age</h2>
                    {ageing.loading ? <Loading /> : (ag?.buckets || []).map(b => (
                        <div className="factor" key={b.bucket}>
                            <span>{b.bucket}</span>
                            <div className="bar"><i style={{ width: `${(b.items / maxAge) * 100}%` }} /></div>
                            <b>{b.items}</b>
                        </div>
                    ))}
                    <small className="muted">{ag?.total ?? 0} unclaimed found items in total.</small>
                </section>
                <section className="panel wide">
                    <h2>Oldest unclaimed</h2>
                    <table className="data-table">
                        <thead><tr><th>Item</th><th>Days</th><th>Where</th></tr></thead>
                        <tbody>{(ag?.oldest || []).map(o => <tr key={o.id}><td>{o.item_name}<br /><small>{o.category}</small></td><td>{o.days_unclaimed}</td><td>{o.label_code ? `${o.label_code} · ${o.shelf_location}` : o.custody === "at_desk" ? "desk" : "with finder"}</td></tr>)}</tbody>
                    </table>
                </section>
            </div>

            <section className="panel">
                <h2>Export (FR 18.4)</h2>
                <div className="export-grid">
                    {EXPORTS.map(([name, label]) => (
                        <div key={name} className="export-card">
                            <b>{label}</b>
                            <div className="button-row">
                                <button className="small-outline" onClick={() => exportFile(name, "csv")}>CSV</button>
                                <button className="small-outline" onClick={() => exportFile(name, "pdf")}>PDF</button>
                            </div>
                        </div>
                    ))}
                </div>
            </section>
        </div>
    );
}

export function Users() {
    const { user: me } = useAuth();
    const [params, setParams] = useSearchParams();
    const query = { search: params.get("search") || "", role: params.get("role") || "", locked: params.get("review") ? "true" : "", page: params.get("page") || 1 };
    const list = useApi("/governance/users", query);
    const [search, setSearch] = useState(query.search);
    const [edit, setEdit] = useState(null);
    const act = useAction();
    const set = (k, v) => { const n = new URLSearchParams(params); if (v) n.set(k, v); else n.delete(k); if (k !== "page") n.delete("page"); setParams(n); };

    const change = async (path, body) => {
        if (await act.run(() => api(path, { method: "PATCH", body }))) { setEdit(null); list.reload(true); }
    };

    return (
        <div className="content">
            <PageHeading eyebrow="FR 20" title="Staff & access" subtitle="Assign roles and review locked accounts. A role change signs the user out everywhere." />
            <SuccessNote>{act.message}</SuccessNote>
            <ErrorNote error={act.error || list.error} />
            <div className="filter-panel">
                <form className="inline-search" onSubmit={e => { e.preventDefault(); set("search", search); }}>
                    <input className="search-input" value={search} onChange={e => setSearch(e.target.value)} placeholder="Name or email" />
                    <button className="small-outline">Search</button>
                </form>
                <select aria-label="Role" value={query.role} onChange={e => set("role", e.target.value)}>
                    <option value="">All roles</option>
                    {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                <label className="check"><input type="checkbox" checked={Boolean(query.locked)} onChange={e => set("review", e.target.checked ? "1" : "")} /> In review only</label>
            </div>
            {list.loading ? <Loading /> : (
                <>
                    <table className="data-table">
                        <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Last active</th><th></th></tr></thead>
                        <tbody>{(list.data?.users || []).map(u => (
                            <tr key={u.id}>
                                <td>{u.full_name}<br /><small>{u.faculty}</small></td>
                                <td>{u.email}</td>
                                <td>{ROLE_LABEL[u.role]}</td>
                                <td>{!u.is_active ? <StatusPill status="closed">deleted</StatusPill> : u.review_locked ? <StatusPill status="disputed">in review</StatusPill> : u.login_locked ? <StatusPill status="pending">login locked</StatusPill> : <StatusPill status="completed">active</StatusPill>}</td>
                                <td>{u.last_active_at ? formatDateTime(u.last_active_at) : "—"}</td>
                                <td>{u.id !== me.id && u.is_active && <button className="small-outline" onClick={() => setEdit(u)}>Manage</button>}</td>
                            </tr>
                        ))}</tbody>
                    </table>
                    <Pager page={list.data?.page} totalPages={list.data?.totalPages} onPage={p => set("page", p)} />
                </>
            )}
            {edit && (
                <Modal title={edit.full_name} onClose={() => setEdit(null)}>
                    <p className="muted">{edit.email}</p>
                    <label className="field"><span className="field-name">Role</span>
                        <select defaultValue={edit.role} onChange={e => change(`/governance/users/${edit.id}/role`, { role: e.target.value })}>
                            {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                        </select>
                    </label>
                    <div className="button-row">
                        {edit.review_locked
                            ? <button className="primary-button small" onClick={() => change(`/governance/users/${edit.id}/review-lock`, { locked: false })}>Unlock after review</button>
                            : <button className="small-outline text-danger" onClick={() => change(`/governance/users/${edit.id}/review-lock`, { locked: true })}>Lock for review</button>}
                    </div>
                    <ErrorNote error={act.error} />
                </Modal>
            )}
        </div>
    );
}

export function Retention() {
    const categories = useApi("/governance/categories");
    const [status, setStatus] = useState("pending");
    const requests = useApi("/governance/disposals", { status });
    const act = useAction();
    const [days, setDays] = useState({});
    const [notes, setNotes] = useState({});

    const save = async name => { if (await act.run(() => api(`/governance/categories/${encodeURIComponent(name)}`, { method: "PATCH", body: { retentionDays: Number(days[name]) } }))) categories.reload(true); };
    const run = async () => { if (await act.run(() => api("/governance/retention/run", { method: "POST" }))) requests.reload(true); };
    const decide = async (id, approve) => { if (await act.run(() => api(`/governance/disposals/${id}/decision`, { method: "POST", body: { approve, note: notes[id] } }))) requests.reload(true); };

    return (
        <div className="content">
            <PageHeading eyebrow="FR 19" title="Retention & disposal" subtitle="How long each category stays at the desk, and approval of donations / disposals." action={<button className="primary-button" disabled={act.busy} onClick={run}>Run retention check now</button>} />
            <SuccessNote>{act.message}</SuccessNote>
            <ErrorNote error={act.error} />
            <div className="handover-layout">
                <section className="panel">
                    <h2>Retention periods</h2>
                    {categories.loading ? <Loading /> : (
                        <table className="data-table">
                            <thead><tr><th>Category</th><th>Days</th><th></th></tr></thead>
                            <tbody>{(categories.data?.categories || []).map(c => (
                                <tr key={c.name}>
                                    <td>{c.name}{c.is_high_value && <small> · high value</small>}</td>
                                    <td><input className="days-input" type="number" min={1} max={3650} value={days[c.name] ?? c.retention_days} onChange={e => setDays(d => ({ ...d, [c.name]: e.target.value }))} /></td>
                                    <td>{days[c.name] && Number(days[c.name]) !== c.retention_days && <button className="small-outline" onClick={() => save(c.name)}>Save</button>}</td>
                                </tr>
                            ))}</tbody>
                        </table>
                    )}
                </section>
                <section className="panel wide">
                    <div className="section-heading">
                        <h2>Disposal requests</h2>
                        <div className="tabs compact">{["pending", "approved", "rejected"].map(s => <button key={s} className={status === s ? "chosen" : ""} onClick={() => setStatus(s)}>{s}</button>)}</div>
                    </div>
                    {requests.loading ? <Loading /> : !requests.data?.requests?.length ? <Empty icon="⌛" title={`No ${status} requests`} text="Items past their retention period are queued here by the daily check." /> : requests.data.requests.map(q => (
                        <div className="disposal-row" key={q.id}>
                            <Photo src={q.primary_image} className="report-row-thumb" />
                            <div>
                                <b>{q.item_name}</b> <small className="muted">{q.category}</small>
                                <p className="muted">{q.label_code} · {q.shelf_location} · stored since {formatDate(q.stored_since)}</p>
                                <p>Proposed: <b>{q.kind}</b>{q.note ? ` — ${q.note}` : ""}{q.decided_by_name ? ` · ${q.status} by ${q.decided_by_name}` : ""}</p>
                            </div>
                            {q.status === "pending" && (
                                <div className="disposal-actions">
                                    <input placeholder="Note (optional)" value={notes[q.id] || ""} onChange={e => setNotes(n => ({ ...n, [q.id]: e.target.value }))} maxLength={500} />
                                    <div className="button-row">
                                        <button className="small-outline" disabled={act.busy} onClick={() => decide(q.id, false)}>Keep</button>
                                        <button className="primary-button small" disabled={act.busy} onClick={() => decide(q.id, true)}>Approve {q.kind}</button>
                                    </div>
                                </div>
                            )}
                        </div>
                    ))}
                </section>
            </div>
        </div>
    );
}

export function Flags() {
    const flags = useApi("/chats/flags");
    return (
        <div className="content">
            <PageHeading eyebrow="FR 7.3" title="Flagged chats" subtitle="Reports and blocks raised by students. Message text stays private; contact the people involved if needed." />
            <ErrorNote error={flags.error} />
            {flags.loading ? <Loading /> : !flags.data?.flags?.length ? <Empty icon="⚑" title="No flagged chats" /> : (
                <table className="data-table">
                    <thead><tr><th>When</th><th>Action</th><th>Raised by</th><th>About</th><th>Reason</th></tr></thead>
                    <tbody>{flags.data.flags.map(f => (
                        <tr key={f.id}><td>{formatDateTime(f.created_at)}</td><td><StatusPill status={f.action === "block" ? "rejected" : "pending"}>{f.action}</StatusPill></td><td>{f.reporter_name}<br /><small>{f.reporter_email}</small></td><td>{f.reported_name}<br /><small>{f.reported_email}</small></td><td>{f.reason || "—"}</td></tr>
                    ))}</tbody>
                </table>
            )}
        </div>
    );
}

export function Audit() {
    const [filters, setFilters] = useState({ action: "", dateFrom: "", dateTo: "", page: 1 });
    const log = useApi("/governance/audit", filters);
    const [open, setOpen] = useState(null);
    const set = (k, v) => setFilters(f => ({ ...f, [k]: v, page: k === "page" ? v : 1 }));

    return (
        <div className="content">
            <PageHeading eyebrow="FR 20.3" title="Audit log" subtitle="Every sign-in, decision, scan, export and data access. Entries cannot be edited or deleted." />
            <div className="filter-panel">
                <input className="search-input" value={filters.action} onChange={e => set("action", e.target.value)} placeholder="Action, e.g. claim.approve or handover" />
                <label className="inline-field">From<input type="date" value={filters.dateFrom} onChange={e => set("dateFrom", e.target.value)} /></label>
                <label className="inline-field">To<input type="date" value={filters.dateTo} onChange={e => set("dateTo", e.target.value)} /></label>
            </div>
            <ErrorNote error={log.error} />
            {log.loading ? <Loading /> : (
                <>
                    <table className="data-table clickable">
                        <thead><tr><th>When</th><th>Who</th><th>Action</th><th>On</th><th>IP</th></tr></thead>
                        <tbody>{(log.data?.entries || []).map(e => (
                            <tr key={e.id} onClick={() => setOpen(e)}>
                                <td>{formatDateTime(e.created_at)}</td>
                                <td>{e.actor_name || "system"}<br /><small>{e.actor_role ? ROLE_LABEL[e.actor_role] : ""}</small></td>
                                <td><code>{e.action}</code></td>
                                <td>{e.entity_type}{e.entity_id ? <small> {e.entity_id.slice(0, 8)}…</small> : null}</td>
                                <td><small>{e.ip_address || "—"}</small></td>
                            </tr>
                        ))}</tbody>
                    </table>
                    <Pager page={log.data?.page} totalPages={log.data?.totalPages} onPage={p => set("page", p)} />
                </>
            )}
            {open && (
                <Modal title={open.action} onClose={() => setOpen(null)}>
                    <pre className="json">{JSON.stringify({ details: open.details, before: open.before_value, after: open.after_value }, null, 2)}</pre>
                </Modal>
            )}
        </div>
    );
}
