// FR 6: search found items by category, place and date (names/brands stay hidden),
// and FR 12: claim one by answering the hidden-detail question first.
import { useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api } from "../../lib/api.js";
import { useAction, useApi } from "../../lib/useApi.js";
import { Empty, ErrorNote, ItemCard, Loading, PageHeading, Pager, Photo, StatusPill, formatDate } from "../../components/ui.jsx";

export const BUILDINGS = ["Main Building", "Library", "Cafeteria", "Lecture Hall", "Laboratories", "Sports Area", "Parking Area", "Student Affairs", "Main Gate", "Dormitories"];

export function FindItems() {
    const [params, setParams] = useSearchParams();
    const query = Object.fromEntries(params.entries());
    const results = useApi("/reports", query);
    const categories = useApi("/reports/categories");

    const set = (key, value) => {
        const next = new URLSearchParams(params);
        if (value) next.set(key, value); else next.delete(key);
        if (key !== "page") next.delete("page");
        setParams(next);
    };

    return (
        <div className="content">
            <PageHeading eyebrow="FOUND ON CAMPUS" title="Find Items" subtitle="Filter found items by category, building and date. Item names and brands are hidden so only the real owner can describe them." />

            <div className="filter-panel">
                <select aria-label="Category" value={query.category || ""} onChange={e => set("category", e.target.value)}>
                    <option value="">All categories</option>
                    {(categories.data?.categories || []).map(c => <option key={c.name}>{c.name}</option>)}
                </select>
                <select aria-label="Building" value={query.building || ""} onChange={e => set("building", e.target.value)}>
                    <option value="">All buildings</option>
                    {BUILDINGS.map(b => <option key={b}>{b}</option>)}
                </select>
                <label className="inline-field">From<input type="date" value={query.dateFrom || ""} onChange={e => set("dateFrom", e.target.value)} /></label>
                <label className="inline-field">To<input type="date" value={query.dateTo || ""} onChange={e => set("dateTo", e.target.value)} /></label>
                <button className="small-outline" onClick={() => setParams(new URLSearchParams())}>Clear filters</button>
            </div>

            <ErrorNote error={results.error} onRetry={results.reload} />
            {results.loading ? <Loading /> : (
                <>
                    <div className="results-line">{results.data?.total ?? 0} item(s) found</div>
                    {results.data?.reports?.length ? (
                        <div className="items-grid">
                            {results.data.reports.map(item => <ItemCard key={item.id} item={item} to={`/items/${item.id}`} />)}
                        </div>
                    ) : (
                        <Empty title="No items found" text="Try other filters — or report your lost item and we'll alert you when a match is handed in." action={<Link className="primary-button" to="/report/lost">Report a lost item</Link>} />
                    )}
                    <Pager page={results.data?.page} totalPages={results.data?.totalPages} onPage={p => set("page", String(p))} />
                </>
            )}
        </div>
    );
}

export function ItemDetail() {
    const { id } = useParams();
    const [search] = useSearchParams();
    const matchId = search.get("match");
    const navigate = useNavigate();
    const item = useApi(`/reports/${id}`);
    const claim = useApi(item.data && item.data.report.viewer === "public" ? `/reports/${id}/claim` : null);
    const [answer, setAnswer] = useState("");
    const submit = useAction();
    const [result, setResult] = useState(null);

    if (item.loading) return <div className="content"><Loading /></div>;
    if (item.error) return <div className="content"><ErrorNote error={item.error} /></div>;

    const report = item.data.report;
    const photos = report.images || [];
    const existing = claim.data?.existingClaim;

    const send = async e => {
        e.preventDefault();
        const data = await submit.run(() => api("/claims", { method: "POST", body: { reportId: id, matchId: matchId || undefined, answer } }));
        if (data) setResult(data);
    };

    return (
        <div className="content">
            <button className="back-button" onClick={() => navigate(-1)}>← Back</button>
            <div className="detail-layout">
                <div className="gallery">
                    <Photo src={photos[0]?.image_url || report.primary_image} alt={`${report.category} item`} className="gallery-main" />
                    {photos.length > 1 && <div className="gallery-thumbs">{photos.slice(1).map(p => <Photo key={p.id} src={p.image_url} />)}</div>}
                    {photos.some(p => p.is_blurred) && <p className="muted small">Parts of this photo are blurred to protect personal information.</p>}
                </div>

                <div className="detail-panel">
                    <StatusPill status={report.report_type}>{report.report_type === "found" ? "Found item" : "Lost item"}</StatusPill>
                    <h1>{report.item_name || `${report.category} item`}</h1>
                    <div className="detail-facts">
                        <p><b>Category</b><span>{report.category}</span></p>
                        <p><b>Where</b><span>{report.building || report.location || "Campus"}</span></p>
                        <p><b>When</b><span>{formatDate(report.event_date)}</span></p>
                        <p><b>Status</b><span><StatusPill status={report.status} /></span></p>
                    </div>

                    {report.viewer !== "public" ? (
                        <div className="note">This is your own report. <Link to={`/reports/${id}`}>Manage it →</Link></div>
                    ) : result ? (
                        <div className={`note ${result.claim.status === "rejected" ? "note-error" : "note-success"}`}>
                            <b>{result.claim.status === "rejected" ? "Claim not accepted" : result.claim.status === "disputed" ? "Sent to a supervisor" : "Claim submitted"}</b>
                            <p>{result.message}</p>
                            {result.claim.status === "disputed" && <Link to="/disputes">Upload evidence →</Link>}
                            {result.claim.status === "pending" && <Link to="/claims">Track my claims →</Link>}
                        </div>
                    ) : existing ? (
                        <div className="note">You already claimed this item — status: <StatusPill status={existing.status} />. <Link to="/claims">My claims →</Link></div>
                    ) : !["open", "matched"].includes(report.status) ? (
                        <div className="note">This item can no longer be claimed.</div>
                    ) : (
                        <form onSubmit={send} className="claim-form">
                            <span className="field-label">Is this yours? Prove it first.</span>
                            <p className="detail-description">{claim.data?.question || "Describe something about this item that is not in the listing."}</p>
                            <textarea value={answer} onChange={e => setAnswer(e.target.value)} rows={4} minLength={3} maxLength={300} required placeholder="e.g. a scratch, a sticker, what is inside it…" />
                            <small className="muted">A wrong answer is rejected and logged. 3 failed claims lock your account for review.</small>
                            <ErrorNote error={submit.error} />
                            <button className="primary-button full-button" disabled={submit.busy}>{submit.busy ? "Checking…" : "Submit claim"}</button>
                        </form>
                    )}
                </div>
            </div>
        </div>
    );
}
