// FR 17: competing claims. Claimants upload evidence; the assigned supervisor
// reviews answers + evidence and records a decision with notes.
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, blobUrl } from "../lib/api.js";
import { shrinkImage } from "../lib/image.js";
import { isSupervisor, useAuth } from "../lib/auth.jsx";
import { useAction, useApi } from "../lib/useApi.js";
import { Empty, ErrorNote, Loading, PageHeading, Photo, StatusPill, SuccessNote, formatDateTime } from "../components/ui.jsx";

export function DisputeList() {
    const { user } = useAuth();
    const [status, setStatus] = useState(isSupervisor(user) ? "open" : "");
    const list = useApi("/disputes", { status });

    return (
        <div className="content">
            <PageHeading eyebrow="FR 17" title="Disputes" subtitle={isSupervisor(user) ? "Two or more claimants passed the ownership check for one item. Decide from the evidence." : "Items that more than one person claimed. Add evidence before the deadline."} />
            {isSupervisor(user) && (
                <div className="tabs">
                    {[["open", "Open"], ["decided", "Decided"], ["", "All"]].map(([k, l]) => <button key={l} className={status === k ? "chosen" : ""} onClick={() => setStatus(k)}>{l}</button>)}
                </div>
            )}
            <ErrorNote error={list.error} onRetry={list.reload} />
            {list.loading ? <Loading /> : !list.data?.disputes?.length ? <Empty icon="⚖" title="No disputes" /> : (
                <div className="report-list">
                    {list.data.disputes.map(d => (
                        <Link className="report-row" key={d.id} to={`/disputes/${d.id}`}>
                            <Photo src={d.primary_image} className="report-row-thumb" />
                            <div className="report-row-main">
                                <h3>{isSupervisor(user) ? d.item_name : `${d.category} item`}</h3>
                                <p>{d.claimants} claimant(s) · {d.evidence_count} evidence file(s){d.assigned_to_name && isSupervisor(user) ? ` · assigned to ${d.assigned_to_name}` : ""}</p>
                                <small>{d.status === "open" ? `Evidence deadline ${formatDateTime(d.evidence_deadline)}` : `Decided ${formatDateTime(d.decided_at)}`}</small>
                            </div>
                            <StatusPill status={d.status} />
                            <span className="row-arrow">→</span>
                        </Link>
                    ))}
                </div>
            )}
        </div>
    );
}

function EvidenceButton({ disputeId, evidence }) {
    const [error, setError] = useState(null);
    const open = async () => {
        try {
            const url = await blobUrl(`/disputes/${disputeId}/evidence/${evidence.id}`);
            window.open(url, "_blank", "noopener");
        } catch (e) { setError(e); }
    };
    return (
        <div className="evidence-row">
            <span>{evidence.kind === "pdf" ? "📄" : "🖼"} {evidence.note || "(no note)"}</span>
            <small>{formatDateTime(evidence.created_at)}</small>
            {evidence.has_file && <button className="small-outline" onClick={open}>Open file</button>}
            {error && <small className="text-danger">{error.message}</small>}
        </div>
    );
}

export function DisputeDetail() {
    const { id } = useParams();
    const { user } = useAuth();
    const view = useApi(`/disputes/${id}`);
    const act = useAction();
    const [note, setNote] = useState("");
    const [file, setFile] = useState(null);
    const [winner, setWinner] = useState("");
    const [notes, setNotes] = useState("");

    if (view.loading) return <div className="content"><Loading /></div>;
    if (view.error) return <div className="content"><ErrorNote error={view.error} /></div>;
    const d = view.data.dispute;

    const upload = async e => {
        e.preventDefault();
        const send = async () => {
            const form = new FormData();
            if (note) form.append("note", note);
            if (file) {
                const small = await shrinkImage(file); // PDFs are sent as they are
                if (small.size > 4 * 1024 * 1024) throw new Error("The file must be 4 MB or less.");
                form.append("file", small);
            }
            return api(`/disputes/${id}/evidence`, { method: "POST", form });
        };
        if (await act.run(send)) {
            setNote(""); setFile(null); e.target.reset(); view.reload(true);
        }
    };
    const decide = async () => {
        if (await act.run(() => api(`/disputes/${id}/decision`, { method: "POST", body: { winnerClaimId: winner, notes } }))) view.reload(true);
    };

    if (!isSupervisor(user)) {
        return (
            <div className="content">
                <Link className="back-button" to="/disputes">← Disputes</Link>
                <PageHeading eyebrow="DISPUTE" title={`${d.category} item`} action={<StatusPill status={d.status} />}
                    subtitle={d.status === "open" ? `Upload evidence before ${formatDateTime(d.evidence_deadline)}. A security supervisor decides.` : ""} />
                <SuccessNote>{act.message}</SuccessNote>
                <ErrorNote error={act.error} />
                {d.status === "decided" && (
                    <div className={`note ${d.outcome === "won" ? "note-success" : "note-error"}`}>
                        <b>{d.outcome === "won" ? "The supervisor decided the item is yours." : "The supervisor decided the item belongs to another claimant."}</b>
                        {d.decision_notes && <p>{d.decision_notes}</p>}
                        {d.outcome === "won" && <Link to="/handovers">Arrange the handover →</Link>}
                    </div>
                )}
                <div className="handover-layout">
                    <section className="panel">
                        <Photo src={d.primary_image} className="gallery-main" />
                    </section>
                    {d.status === "open" && (
                        <form className="panel settings-form" onSubmit={upload}>
                            <h2>Add evidence</h2>
                            <p className="muted">A purchase receipt, a photo of you with the item, a matching charger or box… (photo, or a PDF of 4 MB at most).</p>
                            <textarea rows={3} value={note} onChange={e => setNote(e.target.value)} placeholder="Describe your evidence" maxLength={1000} />
                            <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={e => setFile(e.target.files[0] || null)} />
                            <button className="primary-button" disabled={act.busy || (!file && note.trim().length < 5)}>Upload evidence</button>
                        </form>
                    )}
                    <section className="panel">
                        <h2>My evidence</h2>
                        {d.evidence.length === 0 ? <p className="muted">None yet.</p> : d.evidence.map(e => <EvidenceButton key={e.id} disputeId={id} evidence={e} />)}
                    </section>
                </div>
            </div>
        );
    }

    return (
        <div className="content">
            <Link className="back-button" to="/disputes">← Disputes</Link>
            <PageHeading eyebrow={`ASSIGNED TO ${(d.assigned_to_name || "—").toUpperCase()}`} title={d.item_name} action={<StatusPill status={d.status} />}
                subtitle={d.status === "open" ? `Evidence deadline ${formatDateTime(d.evidence_deadline)}` : `Decided ${formatDateTime(d.decided_at)}`} />
            <SuccessNote>{act.message}</SuccessNote>
            <ErrorNote error={act.error} />

            <div className="handover-layout">
                <section className="panel">
                    <Photo src={d.primary_image} className="gallery-main" />
                    <p className="detail-description">{d.description}</p>
                    <div className="secret-box"><b>🔒 Finder's hidden detail</b><span>{d.finder_detail || "None"}</span></div>
                </section>

                <section className="panel wide">
                    <h2>Claimants</h2>
                    {d.claims.map((c, i) => (
                        <div key={c.id} className={`claimant ${d.winner_claim_id === c.id ? "winner" : ""}`}>
                            <div className="claimant-head">
                                <b>Claimant {String.fromCharCode(65 + i)} — {c.claimant_name}</b>
                                <span className="muted">{c.claimant_email} · {c.faculty || "—"}</span>
                                <StatusPill status={c.status} />
                                <span className="muted">Risk {c.risk_score}</span>
                            </div>
                            <p><b>Answer:</b> “{c.answer}”</p>
                            {d.evidence.filter(e => e.claim_id === c.id).map(e => <EvidenceButton key={e.id} disputeId={id} evidence={e} />)}
                            {d.evidence.every(e => e.claim_id !== c.id) && <p className="muted small">No evidence uploaded.</p>}
                        </div>
                    ))}

                    {d.status === "open" ? (
                        <div className="decision-box">
                            <h2>Decision</h2>
                            <select value={winner} onChange={e => setWinner(e.target.value)}>
                                <option value="">Who owns the item?</option>
                                {d.claims.map((c, i) => <option key={c.id} value={c.id}>Claimant {String.fromCharCode(65 + i)} — {c.claimant_name}</option>)}
                            </select>
                            <textarea rows={3} value={notes} onChange={e => setNotes(e.target.value)} placeholder="Reasons (shown to the claimants)" maxLength={2000} />
                            <button className="primary-button" disabled={!winner || notes.trim().length < 5 || act.busy} onClick={decide}>Record decision & notify everyone</button>
                        </div>
                    ) : (
                        <div className="note note-success"><b>Decision:</b> {d.decision_notes}</div>
                    )}
                </section>
            </div>
        </div>
    );
}
