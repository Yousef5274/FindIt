// My claims (FR 12), handover plans and QR codes (FR 13).
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../../lib/api.js";
import { useAction, useApi } from "../../lib/useApi.js";
import { Empty, ErrorNote, Loading, PageHeading, Photo, StatusPill, SuccessNote, formatDate, formatDateTime } from "../../components/ui.jsx";
import { QrImage, QrScanner } from "../../components/Qr.jsx";

const CLAIM_TEXT = {
    pending: "A security officer is checking your answer.",
    approved: "Approved — arrange the handover within 48 hours.",
    completed: "Done — the item is back with you.",
    rejected: "Not approved.",
    disputed: "Someone else also answered correctly — a supervisor will decide. Upload evidence.",
    cancelled: "Cancelled."
};

export function MyClaims() {
    const claims = useApi("/claims/mine");
    return (
        <div className="content">
            <PageHeading eyebrow="OWNERSHIP CHECKS" title="My Claims" subtitle="Item details are shown only after your claim is approved." />
            <ErrorNote error={claims.error} onRetry={claims.reload} />
            {claims.loading ? <Loading /> : !claims.data?.claims?.length ? (
                <Empty icon="◈" title="No claims yet" text="Find your item and answer its question to claim it." action={<Link className="primary-button" to="/find">Find items</Link>} />
            ) : (
                <div className="report-list">
                    {claims.data.claims.map(c => (
                        <article className="report-row" key={c.id}>
                            <Photo src={c.primary_image} className="report-row-thumb" />
                            <div className="report-row-main">
                                <h3>{c.item_name || `${c.category} item`}</h3>
                                <p>{c.category} · {c.building || "Campus"} · claimed {formatDate(c.created_at)}</p>
                                <small>{CLAIM_TEXT[c.status]} {c.review_notes ? `Note: ${c.review_notes}` : ""}</small>
                            </div>
                            <StatusPill status={c.status} />
                            {c.handover_id && c.handover_status === "pending" && <Link className="primary-button small" to={`/handovers/${c.handover_id}`}>Handover →</Link>}
                            {c.chat_id && <Link className="small-outline" to={`/messages/${c.chat_id}`}>Chat</Link>}
                            {c.dispute_id && <Link className="primary-button small" to={`/disputes/${c.dispute_id}`}>Add evidence →</Link>}
                        </article>
                    ))}
                </div>
            )}
        </div>
    );
}

export function Handovers() {
    const list = useApi("/handovers");
    return (
        <div className="content">
            <PageHeading eyebrow="SAFE RETURNS" title="QR Handovers" subtitle="Each side shows a QR code that changes every minute; the other side (or an officer) scans it. Handovers expire after 48 hours." />
            <ErrorNote error={list.error} onRetry={list.reload} />
            {list.loading ? <Loading /> : !list.data?.handovers?.length ? (
                <Empty icon="▣" title="No handovers" text="When a claim on your item (or your claim) is approved, the handover appears here." />
            ) : (
                <div className="report-list">
                    {list.data.handovers.map(h => (
                        <Link className="report-row" key={h.id} to={`/handovers/${h.id}`}>
                            <Photo src={h.primary_image} className="report-row-thumb" />
                            <div className="report-row-main">
                                <h3>{h.item_name}</h3>
                                <p>You are the {h.my_role} · {METHOD_LABEL[h.method]}{h.meeting_point ? ` · ${h.meeting_point}` : ""}</p>
                                <small>{h.status === "pending" ? `Expires ${formatDateTime(h.expires_at)}` : h.completed_at ? `Completed ${formatDateTime(h.completed_at)}` : ""}</small>
                            </div>
                            <StatusPill status={h.status} />
                            <span className="row-arrow">→</span>
                        </Link>
                    ))}
                </div>
            )}
        </div>
    );
}

export const METHOD_LABEL = { desk: "Security desk", safe_zone: "Safe zone", in_person: "In person" };

function TokenCard({ handoverId, onScanned }) {
    const [token, setToken] = useState(null);
    const [error, setError] = useState(null);
    const [left, setLeft] = useState(60);

    const load = useCallback(async () => {
        try {
            const t = await api(`/handovers/${handoverId}/token`);
            setToken(t);
            setError(null);
            if (t.alreadyScanned) onScanned?.();
        } catch (e) {
            setError(e);
        }
    }, [handoverId, onScanned]);

    useEffect(() => { load(); }, [load]);
    useEffect(() => {
        if (!token) return undefined;
        const timer = setInterval(() => {
            const seconds = Math.max(0, Math.round((new Date(token.expiresAt) - Date.now()) / 1000));
            setLeft(seconds);
            if (seconds <= 0) load();
        }, 1000);
        return () => clearInterval(timer);
    }, [token, load]);

    if (error) return <ErrorNote error={error} />;
    if (!token) return <Loading />;
    return (
        <div className="qr-card">
            <QrImage value={token.token} />
            <code className="token-text">{token.token}</code>
            <div className="countdown"><i style={{ width: `${(left / 60) * 100}%` }} /></div>
            <small>New code in {left}s — screenshots stop working after a minute.</small>
            {token.alreadyScanned && <StatusPill status="completed">Your code was scanned ✓</StatusPill>}
        </div>
    );
}

export function HandoverDetail() {
    const { id } = useParams();
    const plan = useApi(`/handovers/${id}`);
    const act = useAction();
    const [choice, setChoice] = useState(null);
    const reload = plan.reload;
    const scanned = useCallback(() => reload(true), [reload]);

    // refresh the status while the other side scans
    useEffect(() => {
        const timer = setInterval(() => reload(true), 8000);
        return () => clearInterval(timer);
    }, [reload]);

    const run = act.run;
    const onCode = useCallback(async code => {
        const r = await run(() => api("/handovers/scan", { method: "POST", body: { code } }));
        if (r) reload(true);
    }, [run, reload]);

    if (plan.loading) return <div className="content"><Loading /></div>;
    if (plan.error) return <div className="content"><ErrorNote error={plan.error} /></div>;
    const h = plan.data.handover;
    const pending = h.status === "pending";
    const other = h.myRole === "owner" ? "finder" : "owner";
    const otherScanned = h.myRole === "owner" ? h.finderScanned : h.ownerScanned;
    const method = choice || { method: h.method, meetingPoint: h.meetingPoint || "" };

    const save = async () => {
        const r = await act.run(() => api(`/handovers/${id}/method`, { method: "PATCH", body: method }));
        if (r) { setChoice(null); reload(true); }
    };

    return (
        <div className="content">
            <Link className="back-button" to="/handovers">← Handovers</Link>
            <PageHeading eyebrow={`YOU ARE THE ${h.myRole.toUpperCase()}`} title={h.itemName}
                subtitle={pending ? `Complete before ${formatDateTime(h.expiresAt)} or it is cancelled and the item goes back to matching.` : `This handover is ${h.status}.`}
                action={<StatusPill status={h.status} />} />
            <SuccessNote>{act.message}</SuccessNote>
            <ErrorNote error={act.error} />

            {h.status === "completed" && (
                <div className="note note-success"><b>🎉 Handover complete.</b> {h.myRole === "finder" ? "Your points have been added — thank you, Sherlock!" : "Enjoy having it back!"}</div>
            )}

            <div className="handover-layout">
                <section className="panel">
                    <h2>1 · Where to meet</h2>
                    {h.isHighValue && <p className="muted">High-value item: security desk or a CCTV safe zone only.</p>}
                    {pending && h.finderInvolved ? (
                        <>
                            <div className="choice-row">
                                {h.allowedMethods.map(m => (
                                    <label key={m} className={`choice ${method.method === m ? "chosen" : ""}`}>
                                        <input type="radio" checked={method.method === m} onChange={() => setChoice({ method: m, meetingPoint: m === "safe_zone" ? h.safeZones[0] : "" })} />
                                        {METHOD_LABEL[m]}
                                    </label>
                                ))}
                            </div>
                            {method.method === "safe_zone" && (
                                <select value={method.meetingPoint} onChange={e => setChoice({ ...method, meetingPoint: e.target.value })}>
                                    {h.safeZones.map(z => <option key={z}>{z}</option>)}
                                </select>
                            )}
                            {method.method === "in_person" && (
                                <input value={method.meetingPoint} onChange={e => setChoice({ ...method, meetingPoint: e.target.value })} placeholder="A public place on campus (no phone numbers)" maxLength={150} />
                            )}
                            {choice && <button className="primary-button small" disabled={act.busy} onClick={save}>Save plan</button>}
                        </>
                    ) : (
                        <p><b>{METHOD_LABEL[h.method]}</b>{h.meetingPoint ? ` — ${h.meetingPoint}` : ""}</p>
                    )}
                    {!h.finderInvolved && <p className="muted">This item is at the security desk. Bring your university ID and show your QR code to the officer.</p>}
                </section>

                {pending && (
                    <section className="panel">
                        <h2>2 · Show your code</h2>
                        <p className="muted">{h.finderInvolved ? `Let the ${other} (or an officer) scan it.` : "Show it to the officer at the desk."}</p>
                        <TokenCard handoverId={id} onScanned={scanned} />
                    </section>
                )}

                {pending && h.finderInvolved && (
                    <section className="panel">
                        <h2>3 · Scan the {other}'s code</h2>
                        {otherScanned ? <p className="note note-success">✓ The {other}'s code is scanned.</p> : <QrScanner onCode={onCode} busy={act.busy} />}
                        <ul className="check-list">
                            <li className={h.ownerScanned ? "done" : ""}>Owner's code scanned</li>
                            <li className={h.finderScanned ? "done" : ""}>Finder's code scanned</li>
                        </ul>
                    </section>
                )}
            </div>
        </div>
    );
}
