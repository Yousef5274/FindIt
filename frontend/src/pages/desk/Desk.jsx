// Security Officer portal (FR 14, 15): desk overview, intake with labels,
// inventory, the claim verification queue and release by QR + ID check.
import { useCallback, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../../lib/api.js";
import { isSupervisor, useAuth } from "../../lib/auth.jsx";
import { useAction, useApi } from "../../lib/useApi.js";
import { Empty, ErrorNote, Loading, Modal, PageHeading, Pager, Photo, StatCard, StatusPill, SuccessNote, formatDate, formatDateTime, timeAgo } from "../../components/ui.jsx";
import { QrImage, QrScanner } from "../../components/Qr.jsx";
import ReportForm from "../student/ReportForm.jsx";
import { METHOD_LABEL } from "../student/Recovery.jsx";

export function DeskHome() {
    const { user } = useAuth();
    const summary = useApi("/analytics/summary");
    const queue = useApi("/desk/claims");
    const handovers = useApi("/desk/handovers");
    const s = summary.data?.summary || {};

    return (
        <div className="content">
            <PageHeading eyebrow="SECURITY DESK" title="Desk overview" subtitle="Everything waiting for the desk right now."
                action={<Link className="primary-button" to="/desk/intake">＋ Log handed-in item</Link>} />
            <ErrorNote error={summary.error} onRetry={summary.reload} />
            <section className="stats-grid stats-4">
                <StatCard icon="◈" value={s.pending_claims} label="Claims to verify" to="/desk/claims" />
                <StatCard icon="▣" value={s.pending_handovers} label="Pending handovers" to="/desk/handovers" />
                <StatCard icon="▤" value={s.desk_stored} label="Items on the shelves" to="/desk/inventory" />
                {isSupervisor(user)
                    ? <StatCard icon="⚖" value={s.open_disputes} label="Open disputes" to="/disputes" />
                    : <StatCard icon="✓" value={s.recovered_week} label="Recovered this week" />}
            </section>
            {isSupervisor(user) && (s.pending_disposals > 0 || s.accounts_in_review > 0) && (
                <div className="note note-action">
                    <b>Supervisor tasks:</b>
                    {s.pending_disposals > 0 && <Link to="/governance/retention">{s.pending_disposals} disposal request(s)</Link>}
                    {s.accounts_in_review > 0 && <Link to="/governance/users?review=1">{s.accounts_in_review} account(s) in review</Link>}
                </div>
            )}

            <div className="handover-layout">
                <section className="panel">
                    <div className="section-heading"><h2>Oldest claims waiting</h2><Link className="view-all" to="/desk/claims">Queue →</Link></div>
                    {queue.loading ? <Loading /> : !queue.data?.claims?.length ? <p className="muted">No claims waiting. ✓</p> : queue.data.claims.slice(0, 5).map(c => (
                        <Link key={c.id} className="mini-row" to={`/desk/claims?open=${c.id}`}>
                            <b>{c.item_name}</b><span>{c.claimant_name}</span><span className={`risk ${c.risk_level}`}>risk {c.risk_score}</span><small>{timeAgo(c.created_at)}</small>
                        </Link>
                    ))}
                </section>
                <section className="panel">
                    <div className="section-heading"><h2>Handovers at the desk</h2><Link className="view-all" to="/desk/handovers">Release →</Link></div>
                    {handovers.loading ? <Loading /> : !handovers.data?.handovers?.length ? <p className="muted">Nothing to release.</p> : handovers.data.handovers.slice(0, 5).map(h => (
                        <div key={h.id} className="mini-row">
                            <b>{h.item_name}</b><span>{h.owner_name}</span><span>{h.label_code || METHOD_LABEL[h.method]}</span><small>until {formatDateTime(h.expires_at)}</small>
                        </div>
                    ))}
                </section>
            </div>

            <ResetCodePanel />
        </div>
    );
}

// "Forgot password" at the desk: after checking the student's ID card, the officer
// creates a one-time code and reads it out. It is shown once and works 15 minutes.
function ResetCodePanel() {
    const { user } = useAuth();
    const [email, setEmail] = useState("");
    const [idChecked, setIdChecked] = useState(false);
    const [issued, setIssued] = useState(null);
    const act = useAction();

    const create = async e => {
        e.preventDefault();
        const r = await act.run(() => api("/auth/reset-codes", { method: "POST", body: { email: email.trim() } }), null);
        if (r) { setIssued(r); setEmail(""); setIdChecked(false); }
    };

    return (
        <section className="panel">
            <div className="section-heading"><h2>Password reset code</h2></div>
            <p className="muted">
                For a {isSupervisor(user) ? "student or staff member" : "student"} who forgot their password: check their ID card first,
                then read the code out to them. They enter it on the sign-in page under “Forgot password?”.
            </p>
            <ErrorNote error={act.error} />
            {issued ? (
                <div className="note note-success" role="status">
                    <p>Code for <b>{issued.user.fullName}</b> ({issued.user.email}, {issued.user.role}):</p>
                    <p className="reset-code">{issued.code}</p>
                    <p>Works until {formatDateTime(issued.expiresAt)} ({issued.minutes} minutes). It is shown only once.</p>
                    <button className="small-outline" onClick={() => { setIssued(null); act.clear(); }}>Done</button>
                </div>
            ) : (
                <form className="reset-form" onSubmit={create}>
                    <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="their university email" required />
                    <label className="check"><input type="checkbox" checked={idChecked} onChange={e => setIdChecked(e.target.checked)} /> I checked their university ID card</label>
                    <button type="submit" className="primary-button small" disabled={!idChecked || !email.trim() || act.busy}>
                        {act.busy ? "Creating…" : "Create reset code"}
                    </button>
                </form>
            )}
        </section>
    );
}

function printLabel(label) {
    const win = window.open("", "_blank", "width=420,height=520");
    if (!win) return;
    const img = document.querySelector(".label-card .qr-image")?.src || "";
    win.document.write(`<html><head><title>${label.labelCode}</title></head><body style="font-family:Arial;padding:16px">
        <div style="border:2px dashed #333;padding:16px;width:320px">
        <h2 style="margin:0">FindIt · Security Desk</h2>
        <img src="${img}" width="160" height="160" alt="" />
        <h1 style="letter-spacing:2px;margin:6px 0">${label.labelCode}</h1>
        <p>${label.category} — ${label.itemName}<br/>Shelf: <b>${label.shelf}</b><br/>Logged ${new Date(label.loggedAt).toLocaleString()}${label.loggedBy ? ` by ${label.loggedBy}` : ""}</p>
        <small>Tamper-evident: a changed code fails the check.</small></div>
        <script>window.onload=()=>window.print()</script></body></html>`);
    win.document.close();
}

function LabelCard({ label }) {
    return (
        <div className="label-card">
            <QrImage value={label.labelCode} size={150} />
            <div>
                <h2>{label.labelCode}</h2>
                <p>{label.category} · {label.itemName}</p>
                <p>Shelf <b>{label.shelf}</b></p>
                <StatusPill status={label.tamperEvident ? "completed" : "rejected"}>{label.tamperEvident ? "Label check OK" : "Label check FAILED"}</StatusPill>
                <button className="small-outline" onClick={() => printLabel(label)}>🖨 Print label</button>
            </div>
        </div>
    );
}

function MatchTable({ matches }) {
    if (!matches?.length) return <p className="muted">No open lost reports match this item yet. Owners will be alerted when they report it.</p>;
    return (
        <table className="data-table">
            <thead><tr><th>Score</th><th>Lost item</th><th>Owner</th><th>Where / when</th><th>Why</th></tr></thead>
            <tbody>{matches.map(m => (
                <tr key={m.id}><td><b>{Math.round(m.score)}%</b></td><td>{m.item_name}<br /><small>{[m.color, m.brand].filter(Boolean).join(" · ")}</small></td><td>{m.owner_first_name}</td><td>{m.building} · {formatDate(m.event_date)}</td><td><small>{m.explanation}</small></td></tr>
            ))}</tbody>
        </table>
    );
}

export function Intake() {
    const [result, setResult] = useState(null);
    if (result) {
        return (
            <div className="content">
                <PageHeading eyebrow="ITEM LOGGED" title={result.item.item_name} subtitle={result.message}
                    action={<button className="primary-button" onClick={() => setResult(null)}>＋ Log another item</button>} />
                <div className="handover-layout">
                    <section className="panel"><h2>Label (FR 14.2)</h2><LabelCard label={result.label} /></section>
                    <section className="panel wide"><h2>Possible owners (FR 14.3)</h2><MatchTable matches={result.matches} /></section>
                </div>
            </div>
        );
    }
    return <ReportForm kind="desk" onDone={setResult} />;
}

export function Inventory() {
    const [params, setParams] = useSearchParams();
    const query = { status: params.get("status") ?? "stored", search: params.get("search") || "", page: params.get("page") || 1 };
    const list = useApi("/desk/items", query);
    const [open, setOpen] = useState(null);
    const [search, setSearch] = useState(query.search);
    const set = (key, value) => { const n = new URLSearchParams(params); n.set(key, value); if (key !== "page") n.delete("page"); setParams(n); };

    return (
        <div className="content">
            <PageHeading eyebrow="SECURITY DESK" title="Inventory" subtitle="Everything handed in at the desk. Search by label, item, category or shelf." />
            <div className="filter-panel">
                <form className="inline-search" onSubmit={e => { e.preventDefault(); set("search", search); }}>
                    <input className="search-input" value={search} onChange={e => setSearch(e.target.value)} placeholder="FI-… label, item, shelf" />
                    <button className="small-outline">Search</button>
                </form>
                <select aria-label="Status" value={query.status} onChange={e => set("status", e.target.value)}>
                    <option value="stored">On the shelves</option>
                    <option value="released">Released</option>
                    <option value="donated">Donated</option>
                    <option value="disposed">Disposed</option>
                    <option value="">All</option>
                </select>
            </div>
            <ErrorNote error={list.error} onRetry={list.reload} />
            {list.loading ? <Loading /> : !list.data?.items?.length ? <Empty icon="▤" title="No items" /> : (
                <>
                    <table className="data-table clickable">
                        <thead><tr><th></th><th>Label</th><th>Item</th><th>Shelf</th><th>Stored</th><th>Claims</th><th>Status</th></tr></thead>
                        <tbody>{list.data.items.map(i => (
                            <tr key={i.id} onClick={() => setOpen(i.id)}>
                                <td><Photo src={i.primary_image} className="table-thumb" /></td>
                                <td><code>{i.label_code}</code></td>
                                <td>{i.item_name}<br /><small>{i.category}</small></td>
                                <td>{i.shelf_location}</td>
                                <td>{i.days_stored} days</td>
                                <td>{i.pending_claims || "—"}</td>
                                <td><StatusPill status={i.status} />{i.released_to_name && <small> to {i.released_to_name}</small>}</td>
                            </tr>
                        ))}</tbody>
                    </table>
                    <Pager page={list.data.page} totalPages={list.data.totalPages} onPage={p => set("page", p)} />
                </>
            )}
            {open && <ItemModal id={open} onClose={() => { setOpen(null); list.reload(true); }} />}
        </div>
    );
}

function ItemModal({ id, onClose }) {
    const view = useApi(`/desk/items/${id}`);
    const act = useAction();
    const [shelf, setShelf] = useState("");

    return (
        <Modal title="Desk item" onClose={onClose}>
            {view.loading ? <Loading /> : view.error ? <ErrorNote error={view.error} /> : (
                <>
                    <LabelCard label={view.data.label} />
                    <p className="detail-description">{view.data.item.description}</p>
                    <SuccessNote>{act.message}</SuccessNote>
                    <ErrorNote error={act.error} />
                    {view.data.item.status === "stored" && (
                        <form className="button-row" onSubmit={async e => { e.preventDefault(); if (await act.run(() => api(`/desk/items/${id}/shelf`, { method: "PATCH", body: { shelf } }))) view.reload(true); }}>
                            <input value={shelf} onChange={e => setShelf(e.target.value)} placeholder="Move to shelf…" maxLength={50} />
                            <button className="small-outline" disabled={!shelf.trim() || act.busy}>Move</button>
                        </form>
                    )}
                    <h3>Possible owners</h3>
                    <MatchTable matches={view.data.matches} />
                </>
            )}
        </Modal>
    );
}

export function VerifyClaims() {
    const [params] = useSearchParams();
    const queue = useApi("/desk/claims");
    const decisions = useApi("/desk/claims/decisions");
    const [selected, setSelected] = useState(params.get("open"));
    const [note, setNote] = useState("");
    const act = useAction();

    const claims = queue.data?.claims || [];
    const c = claims.find(x => x.id === selected) || claims[0];

    const decide = async approve => {
        const r = await act.run(() => api(`/desk/claims/${c.id}/decision`, { method: "POST", body: { approve, note } }));
        if (r) { setNote(""); setSelected(null); queue.reload(true); decisions.reload(true); }
    };

    return (
        <div className="content">
            <PageHeading eyebrow="FR 15" title="Verify claims" subtitle="Oldest first. Compare the claimant's answer with the hidden details, then decide with a short note." />
            <SuccessNote>{act.message}</SuccessNote>
            <ErrorNote error={act.error || queue.error} />
            {queue.loading ? <Loading /> : claims.length === 0 ? <Empty icon="✓" title="Queue is empty" text="New claims appear here and you are notified." /> : (
                <div className="verify-layout">
                    <div className="queue">
                        {claims.map(x => (
                            <button key={x.id} className={x.id === c.id ? "selected" : ""} onClick={() => { setSelected(x.id); act.clear(); }}>
                                <b>{x.item_name}</b>
                                <span>{x.claimant_name}</span>
                                <span className={`risk ${x.risk_level}`}>risk {x.risk_score}</span>
                                <small>{timeAgo(x.created_at)}</small>
                            </button>
                        ))}
                    </div>
                    <section className="panel verify-card">
                        <div className="verify-head">
                            <Photo src={c.primary_image} className="report-row-thumb" />
                            <div>
                                <h2>{c.item_name}</h2>
                                <p className="muted">{c.category} · {c.custody === "at_desk" ? `at the desk${c.label_code ? ` (${c.label_code}, ${c.shelf_location})` : ""}` : "with the finder"}</p>
                            </div>
                            <span className={`risk big ${c.risk_level}`}>Risk {c.risk_score}<small>{c.risk_level}</small></span>
                        </div>

                        <div className="compare">
                            <div className="compare-box answer"><small>CLAIMANT'S ANSWER</small><p>“{c.answer}”</p>
                                {c.answer_similarity != null && <span className="muted">Automatic check: {Math.round(c.answer_similarity * 100)}% overlap{c.answer_correct === true ? " — passed" : ""}</span>}</div>
                            <div className="compare-box"><small>FINDER'S HIDDEN DETAIL</small><p>{c.finder_hidden_detail || <i className="muted">none given</i>}</p></div>
                            <div className="compare-box"><small>FROM THE CLAIMANT'S LOST REPORT</small><p>{c.owner_hidden_detail || <i className="muted">{c.match_id ? "none given" : "claimed from search (no lost report)"}</i>}</p>
                                {c.lost_description && <span className="muted">{c.lost_item_name}: {c.lost_description}</span>}</div>
                        </div>

                        <div className="detail-facts">
                            <p><b>Claimant</b><span>{c.claimant_name} · {c.claimant_email}</span></p>
                            <p><b>Faculty</b><span>{c.claimant_faculty || "—"}</span></p>
                            <p><b>Account since</b><span>{formatDate(c.claimant_since)}</span></p>
                            <p><b>Rejected claims</b><span>{c.claimant_rejected_claims}</span></p>
                            {c.match_score != null && <p><b>Match score</b><span>{Math.round(c.match_score)}%</span></p>}
                            <p><b>Item description</b><span>{c.description}</span></p>
                        </div>

                        <textarea rows={3} value={note} onChange={e => setNote(e.target.value)} placeholder="Decision note (required) — e.g. 'Answer matches the scratch on the left cup.'" maxLength={1000} />
                        <div className="button-row end">
                            <button className="small-outline text-danger" disabled={note.trim().length < 5 || act.busy} onClick={() => decide(false)}>✕ Reject</button>
                            <button className="primary-button" disabled={note.trim().length < 5 || act.busy} onClick={() => decide(true)}>✓ Approve</button>
                        </div>
                    </section>
                </div>
            )}

            <section className="panel">
                <h2>Recent decisions</h2>
                <table className="data-table">
                    <thead><tr><th>When</th><th>Item</th><th>Claimant</th><th>Decision</th><th>By</th><th>Note</th></tr></thead>
                    <tbody>{(decisions.data?.decisions || []).map(d => (
                        <tr key={d.id}><td>{timeAgo(d.reviewed_at)}</td><td>{d.item_name}</td><td>{d.claimant_name}</td><td><StatusPill status={d.status} /></td><td>{d.reviewed_by_name || "automatic"}</td><td><small>{d.review_notes}</small></td></tr>
                    ))}</tbody>
                </table>
            </section>
        </div>
    );
}

export function Release() {
    const list = useApi("/desk/handovers");
    const [code, setCode] = useState(null);
    const [idChecked, setIdChecked] = useState(false);
    const act = useAction();
    const run = act.run;
    const reload = list.reload;

    const scanned = useCallback(value => { setCode(value); setIdChecked(false); }, []);
    const release = async () => {
        const r = await run(() => api("/desk/release", { method: "POST", body: { code, idChecked } }));
        if (r) { setCode(null); reload(true); }
    };
    const party = code?.split(".")[2] === "o" ? "owner" : code?.split(".")[2] === "f" ? "finder" : null;

    return (
        <div className="content">
            <PageHeading eyebrow="FR 14.4 · FR 13.4" title="Release & scan" subtitle="Scan the owner's QR code, check their university or government ID, then release. Codes change every minute." />
            <SuccessNote>{act.message}</SuccessNote>
            <ErrorNote error={act.error} />
            <div className="handover-layout">
                <section className="panel">
                    <h2>1 · Scan a code</h2>
                    {!code ? <QrScanner onCode={scanned} busy={act.busy} /> : (
                        <div className="scan-result">
                            <p><b>{party === "owner" ? "Owner's code" : party === "finder" ? "Finder's code" : "Code"}</b> read.</p>
                            <code className="token-text">{code}</code>
                            {party === "owner" && (
                                <label className="check big"><input type="checkbox" checked={idChecked} onChange={e => setIdChecked(e.target.checked)} /> I checked the owner's university or government ID</label>
                            )}
                            <div className="button-row">
                                <button className="small-outline" onClick={() => setCode(null)}>Scan again</button>
                                <button className="primary-button" disabled={act.busy || (party === "owner" && !idChecked)} onClick={release}>{party === "owner" ? "Release item" : "Confirm code"}</button>
                            </div>
                        </div>
                    )}
                </section>
                <section className="panel wide">
                    <h2>Waiting at the desk & safe zones</h2>
                    {list.loading ? <Loading /> : !list.data?.handovers?.length ? <p className="muted">Nothing waiting.</p> : (
                        <table className="data-table">
                            <thead><tr><th>Item</th><th>Owner</th><th>Where</th><th>Label / shelf</th><th>Scans</th><th>Expires</th></tr></thead>
                            <tbody>{list.data.handovers.map(h => (
                                <tr key={h.id}>
                                    <td>{h.item_name}<br /><small>{h.category}</small></td>
                                    <td>{h.owner_name}</td>
                                    <td>{METHOD_LABEL[h.method]}{h.meeting_point && h.method !== "desk" ? <><br /><small>{h.meeting_point}</small></> : null}</td>
                                    <td>{h.label_code ? <><code>{h.label_code}</code><br /><small>{h.shelf_location}</small></> : "—"}</td>
                                    <td>{h.owner_scanned ? "✓ owner" : "owner"}{h.finder_involved ? (h.finder_scanned ? " · ✓ finder" : " · finder") : ""}</td>
                                    <td>{formatDateTime(h.expires_at)}</td>
                                </tr>
                            ))}</tbody>
                        </table>
                    )}
                </section>
            </div>
        </div>
    );
}
