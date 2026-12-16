// FR 5: track my reports (edit, close with a reason, reopen once, add photos)
// and FR 10/11: see the matches found for a lost report and confirm or reject them.
import { useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { api } from "../../lib/api.js";
import { REQUEST_LIMIT, TOO_BIG_TOGETHER, shrinkAll, totalSize } from "../../lib/image.js";
import { useAction, useApi } from "../../lib/useApi.js";
import { Empty, ErrorNote, Loading, Modal, PageHeading, Photo, StatusPill, SuccessNote, formatDate, formatDateTime, timeRange } from "../../components/ui.jsx";

export function MyReports() {
    const mine = useApi("/reports/mine");
    const [filter, setFilter] = useState("active");
    const reports = (mine.data?.reports || []).filter(r =>
        filter === "all" ? true : filter === "active" ? ["open", "matched", "claimed"].includes(r.status) : !["open", "matched", "claimed"].includes(r.status));

    return (
        <div className="content">
            <PageHeading eyebrow="YOUR ACTIVITY" title="My Reports" subtitle="Lost reports stay open 30 days; you can reopen an expired one once."
                action={<div className="button-row"><Link className="secondary-button" to="/report/found">＋ Found</Link><Link className="primary-button" to="/report/lost">＋ Lost</Link></div>} />
            <div className="tabs">
                {[["active", "Active"], ["done", "Closed & recovered"], ["all", "All"]].map(([key, label]) => (
                    <button key={key} className={filter === key ? "chosen" : ""} onClick={() => setFilter(key)}>{label}</button>
                ))}
            </div>
            <ErrorNote error={mine.error} onRetry={mine.reload} />
            {mine.loading ? <Loading /> : reports.length === 0 ? (
                <Empty icon="▤" title="Nothing here" text="Reports you submit appear here." />
            ) : (
                <div className="report-list">
                    {reports.map(r => (
                        <Link className="report-row" key={r.id} to={`/reports/${r.id}`}>
                            <Photo src={r.primary_image} className="report-row-thumb" />
                            <div className="report-row-main">
                                <h3>{r.item_name}</h3>
                                <p>{r.category} · {r.building || r.location} · {formatDate(r.event_date)}</p>
                                <small>{r.report_type === "lost" && ["open", "matched"].includes(r.status) ? `Open until ${formatDate(r.expires_at)}` : `Reported ${formatDate(r.created_at)}`}</small>
                            </div>
                            <StatusPill status={r.report_type}>{r.report_type === "lost" ? "Lost" : "Found"}</StatusPill>
                            <StatusPill status={r.status} />
                            <span className="row-arrow">→</span>
                        </Link>
                    ))}
                </div>
            )}
        </div>
    );
}

function MatchList({ report }) {
    const matches = useApi(`/reports/${report.id}/matches`);
    const [why, setWhy] = useState(null);
    const act = useAction();
    const navigate = useNavigate();

    const open = async id => setWhy((await api(`/matches/${id}`)).match);
    const confirm = async id => {
        const r = await act.run(() => api(`/matches/${id}/confirm`, { method: "POST" }));
        if (r) navigate(`/items/${r.match.next.claimReportId}?match=${id}`);
    };
    const reject = async id => { if (await act.run(() => api(`/matches/${id}/reject`, { method: "POST" }))) matches.reload(true); };

    const list = (matches.data?.matches || []).filter(m => m.status !== "rejected");
    return (
        <section className="panel">
            <div className="section-heading">
                <div>
                    <h2>{report.report_type === "lost" ? "Possible matches" : "Lost reports that may be this item"}</h2>
                    <p>Ranked by photo, text, place & time, serial numbers and attributes. Strong matches (75%+) alert you at once.</p>
                </div>
            </div>
            <ErrorNote error={matches.error || act.error} />
            {matches.loading ? <Loading /> : list.length === 0 ? (
                <Empty icon="◈" title="No matches yet" text="We check every new found item automatically and will notify you." />
            ) : (
                <div className="match-list">
                    {list.map(m => (
                        <article className="match-row" key={m.id}>
                            <Photo src={m.primary_image} className="report-row-thumb" />
                            <div className="report-row-main">
                                <h3>{m.item_name || `${m.category} item`} <span className="score">{Math.round(m.score)}%</span></h3>
                                <p>{m.category} · {m.building || "Campus"} · {formatDate(m.event_date)}</p>
                                <small>{m.explanation}</small>
                            </div>
                            <button className="small-outline" onClick={() => open(m.id)}>Why?</button>
                            {report.report_type === "lost" && m.status === "suggested" && ["open", "matched"].includes(report.status) && (
                                <>
                                    <button className="small-outline" disabled={act.busy} onClick={() => reject(m.id)}>Not mine</button>
                                    <button className="primary-button small" disabled={act.busy} onClick={() => confirm(m.id)}>This is mine →</button>
                                </>
                            )}
                            {report.report_type === "lost" && m.status === "accepted" && <Link className="primary-button small" to={`/items/${m.found_report_id}?match=${m.id}`}>Claim →</Link>}
                        </article>
                    ))}
                </div>
            )}
            {why && (
                <Modal title={`Why this matched — ${Math.round(why.score)}%`} onClose={() => setWhy(null)}>
                    <p>{why.explanation}</p>
                    <div className="factor-list">
                        {Object.entries(why.match_details?.factors || {}).map(([name, value]) => (
                            <div key={name} className="factor">
                                <span>{name.replace("_", " & ")}</span>
                                <div className="bar"><i style={{ width: `${value == null ? 0 : Math.round(value * 100)}%` }} /></div>
                                <b>{value == null ? "n/a" : `${Math.round(value * 100)}%`}</b>
                            </div>
                        ))}
                    </div>
                </Modal>
            )}
        </section>
    );
}

export function ReportDetail() {
    const { id } = useParams();
    const location = useLocation();
    const navigate = useNavigate();
    const view = useApi(`/reports/${id}`);
    const act = useAction();
    const [modal, setModal] = useState(null);
    const [reason, setReason] = useState("");
    const [edit, setEdit] = useState({});
    const [secret, setSecret] = useState("");

    if (view.loading) return <div className="content"><Loading /></div>;
    if (view.error) return <div className="content"><ErrorNote error={view.error} /></div>;
    const r = view.data.report;
    if (r.viewer === "public") { navigate(`/items/${id}`, { replace: true }); return null; }

    const active = ["open", "matched"].includes(r.status);
    const done = async promise => { if (await promise) { setModal(null); view.reload(true); } };

    const addPhotos = async e => {
        const picked = Array.from(e.target.files || []);
        e.target.value = "";
        await done(act.run(async () => {
            const files = await shrinkAll(picked);
            if (totalSize(files) > REQUEST_LIMIT) throw new Error(TOO_BIG_TOGETHER);
            const data = new FormData();
            files.forEach(f => data.append("images", f));
            return api(`/reports/${id}/images`, { method: "POST", form: data });
        }));
    };

    return (
        <div className="content">
            <button className="back-button" onClick={() => navigate("/reports")}>← My reports</button>
            <SuccessNote>{location.state?.created}</SuccessNote>
            <SuccessNote>{act.message}</SuccessNote>
            <ErrorNote error={act.error} />

            <div className="detail-layout">
                <div className="gallery">
                    <Photo src={r.images?.[0]?.image_url} className="gallery-main" />
                    <div className="gallery-thumbs">
                        {(r.images || []).slice(1).map(p => <Photo key={p.id} src={p.image_url} />)}
                        {active && (r.images || []).length < 5 && (
                            <label className="thumb-add" title="Add photos">＋<input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={addPhotos} hidden /></label>
                        )}
                    </div>
                </div>
                <div className="detail-panel">
                    <div className="button-row">
                        <StatusPill status={r.report_type}>{r.report_type === "lost" ? "Lost report" : "Found report"}</StatusPill>
                        <StatusPill status={r.status} />
                    </div>
                    <h1>{r.item_name}</h1>
                    <p className="detail-description">{r.description}</p>
                    <div className="detail-facts">
                        <p><b>Category</b><span>{r.category}</span></p>
                        {r.color && <p><b>Colour</b><span>{r.color}</span></p>}
                        {r.brand && <p><b>Brand</b><span>{r.brand}</span></p>}
                        <p><b>Where</b><span>{[r.building, r.floor, r.location].filter(Boolean).join(" · ")}</span></p>
                        <p><b>When</b><span>{formatDate(r.event_date)} {timeRange(r.event_time_from, r.event_time_to) || ""}</span></p>
                        {r.custody && <p><b>Item is</b><span>{r.custody === "at_desk" ? "at the security desk" : "with you"}</span></p>}
                        {r.report_type === "lost" && active && <p><b>Open until</b><span>{formatDate(r.expires_at)}</span></p>}
                        {r.close_reason && <p><b>Closed because</b><span>{r.close_reason}</span></p>}
                        {r.recovered_at && <p><b>Recovered</b><span>{formatDateTime(r.recovered_at)}</span></p>}
                    </div>
                    <div className="secret-box">
                        <b>🔒 Hidden detail</b>
                        <span>{r.hidden_detail || "None yet"}</span>
                        {active && <button className="small-outline" onClick={() => { setSecret(""); setModal("secret"); }}>{r.hidden_detail ? "Change" : "Add"}</button>}
                    </div>
                    <div className="button-row">
                        {active && <button className="small-outline" onClick={() => { setEdit({ itemName: r.item_name, color: r.color || "", brand: r.brand || "", description: r.description }); setModal("edit"); }}>Edit details</button>}
                        {active && <button className="small-outline text-danger" onClick={() => { setReason(""); setModal("close"); }}>Close report</button>}
                        {r.status === "expired" && r.reopen_count === 0 && <button className="primary-button small" disabled={act.busy} onClick={() => done(act.run(() => api(`/reports/${id}/reopen`, { method: "POST" })))}>Reopen for 30 more days</button>}
                    </div>
                </div>
            </div>

            {r.report_type === "lost" && ["open", "matched", "claimed"].includes(r.status) && <MatchList report={r} />}
            {r.report_type === "found" && (
                <section className="panel">
                    <h2>What happens next</h2>
                    <ol className="steps">
                        <li>Students who lost something similar are alerted automatically.</li>
                        <li>A claimant must describe the hidden detail; a security officer checks the answer.</li>
                        <li>{r.custody === "at_desk" ? "The security desk releases it after checking the owner's ID." : "You get a notification and a chat opens; you meet at a safe place and scan each other's QR codes."}</li>
                        <li>You earn 50 points (75 for high-value items) when the handover is complete.</li>
                    </ol>
                    <Link className="small-outline" to="/handovers">My handovers →</Link>
                </section>
            )}

            {modal === "close" && (
                <Modal title="Close this report" onClose={() => setModal(null)}>
                    <p>Tell us why — e.g. "I found it myself".</p>
                    <select value={reason} onChange={e => setReason(e.target.value)}>
                        <option value="">Choose a reason</option>
                        <option>I found it myself</option>
                        <option>It was returned to me outside FindIt</option>
                        <option>It is no longer needed</option>
                        <option>I reported it by mistake</option>
                    </select>
                    <div className="button-row end">
                        <button className="small-outline" onClick={() => setModal(null)}>Cancel</button>
                        <button className="primary-button small" disabled={!reason || act.busy} onClick={() => done(act.run(() => api(`/reports/${id}/close`, { method: "PATCH", body: { reason } })))}>Close report</button>
                    </div>
                </Modal>
            )}
            {modal === "edit" && (
                <Modal title="Edit report" onClose={() => setModal(null)}>
                    {[["itemName", "Item name"], ["color", "Colour"], ["brand", "Brand"]].map(([key, label]) => (
                        <label key={key} className="field"><span className="field-name">{label}</span><input value={edit[key]} onChange={e => setEdit(s => ({ ...s, [key]: e.target.value }))} /></label>
                    ))}
                    <label className="field"><span className="field-name">Description</span><textarea rows={4} value={edit.description} onChange={e => setEdit(s => ({ ...s, description: e.target.value }))} /></label>
                    <div className="button-row end">
                        <button className="small-outline" onClick={() => setModal(null)}>Cancel</button>
                        <button className="primary-button small" disabled={act.busy} onClick={() => done(act.run(() => api(`/reports/${id}`, { method: "PATCH", body: edit })))}>Save</button>
                    </div>
                </Modal>
            )}
            {modal === "secret" && (
                <Modal title="Hidden detail" onClose={() => setModal(null)}>
                    <p>Something only the real owner knows. It is stored encrypted and only security officers can read it.</p>
                    <input value={secret} onChange={e => setSecret(e.target.value)} maxLength={300} placeholder="A sticker of a cat inside the cover" />
                    <div className="button-row end">
                        <button className="small-outline" onClick={() => setModal(null)}>Cancel</button>
                        <button className="primary-button small" disabled={secret.trim().length < 3 || act.busy} onClick={() => done(act.run(() => api(`/reports/${id}/hidden-detail`, { method: "PATCH", body: { hiddenDetail: secret } })))}>Save</button>
                    </div>
                </Modal>
            )}
        </div>
    );
}
