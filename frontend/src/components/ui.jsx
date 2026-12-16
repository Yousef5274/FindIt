// Small shared building blocks (styles in App.css + portal.css).
import { Link } from "react-router-dom";
import { fileUrl } from "../lib/api.js";

const PLACEHOLDER = "https://images.unsplash.com/photo-1494438639946-1ebd1d20bf85?w=700";

export const formatDate = value => (value ? new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—");
export const formatDateTime = value => (value ? new Date(value).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");
export const timeAgo = value => {
    const minutes = Math.round((Date.now() - new Date(value)) / 60000);
    if (minutes < 1) return "just now";
    if (minutes < 60) return `${minutes} min ago`;
    if (minutes < 1440) return `${Math.round(minutes / 60)} h ago`;
    return formatDate(value);
};
export const timeRange = (from, to) => (from ? `${from.slice(0, 5)}${to ? `–${to.slice(0, 5)}` : ""}` : null);

export function PageHeading({ eyebrow, title, subtitle, action }) {
    return (
        <div className="page-heading">
            <div>
                {eyebrow && <span>{eyebrow}</span>}
                <h1>{title}</h1>
                {subtitle && <p>{subtitle}</p>}
            </div>
            {action}
        </div>
    );
}

export function Loading({ text = "Loading…" }) {
    return <div className="loading-state"><span className="spinner" aria-hidden="true" />{text}</div>;
}

export function ErrorNote({ error, onRetry }) {
    if (!error) return null;
    return (
        <div className="note note-error" role="alert">
            <span>{error.message || String(error)}</span>
            {error.errors?.length > 1 && <ul>{error.errors.map(e => <li key={e}>{e}</li>)}</ul>}
            {onRetry && <button className="small-outline" onClick={() => onRetry()}>Try again</button>}
        </div>
    );
}

export function SuccessNote({ children }) {
    return children ? <div className="note note-success" role="status">{children}</div> : null;
}

export function Empty({ icon = "⌕", title, text, action }) {
    return (
        <div className="empty-state">
            <span>{icon}</span>
            <h3>{title}</h3>
            {text && <p>{text}</p>}
            {action}
        </div>
    );
}

const STATUS_CLASS = {
    open: "found", matched: "matched", claimed: "matched", recovered: "resolved", closed: "closed", expired: "closed",
    pending: "matched", approved: "resolved", completed: "resolved", rejected: "lost", cancelled: "closed", disputed: "lost",
    stored: "found", released: "resolved", donated: "closed", disposed: "closed", decided: "resolved",
    lost: "lost", found: "found", suggested: "matched", accepted: "resolved"
};

export function StatusPill({ status, children }) {
    return <span className={`status-pill ${STATUS_CLASS[status] || ""}`}>{children || String(status || "").replace(/_/g, " ")}</span>;
}

export function Photo({ src, alt, className }) {
    return <img className={className} src={fileUrl(src) || PLACEHOLDER} alt={alt || "Item photo"} loading="lazy" onError={e => { e.currentTarget.src = PLACEHOLDER; }} />;
}

// A found-item card in search results: no item name / brand (FR 6.3).
export function ItemCard({ item, to, score, title }) {
    return (
        <article className="item-card">
            <div className="item-image">
                <Photo src={item.primary_image} alt={`${item.category} item`} />
                <StatusPill status={item.report_type || "found"}>{item.report_type === "lost" ? "Lost" : "Found"}</StatusPill>
                {score != null && <span className="match-badge">{Math.round(score)}% Match</span>}
            </div>
            <div className="item-details">
                <span className="category">{item.category}</span>
                <h3>{title || item.item_name || `${item.category} item`}</h3>
                <p className="item-location">⌖ {item.building || item.location || "Campus"}</p>
                <p className="item-date">◷ {formatDate(item.event_date)}</p>
                <Link className="details-button" to={to}>View Details <span>→</span></Link>
            </div>
        </article>
    );
}

export function Field({ label, hint, children, full }) {
    return (
        <label className={`field ${full ? "field-full" : ""}`}>
            <span className="field-name">{label}</span>
            {children}
            {hint && <small className="field-hint">{hint}</small>}
        </label>
    );
}

export function Modal({ title, onClose, children }) {
    return (
        <div className="modal-backdrop" onClick={e => e.target === e.currentTarget && onClose()}>
            <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
                <div className="modal-head">
                    <h2>{title}</h2>
                    <button className="icon-button" onClick={onClose} aria-label="Close">✕</button>
                </div>
                {children}
            </div>
        </div>
    );
}

export function Pager({ page, totalPages, onPage }) {
    if (!totalPages || totalPages <= 1) return null;
    return (
        <div className="pager">
            <button className="small-outline" disabled={page <= 1} onClick={() => onPage(page - 1)}>← Previous</button>
            <span>Page {page} of {totalPages}</span>
            <button className="small-outline" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>Next →</button>
        </div>
    );
}

export function StatCard({ icon, value, label, to }) {
    const body = (
        <>
            <div className="stat-icon">{icon}</div>
            <h2>{value ?? "—"}</h2>
            <p>{label}</p>
        </>
    );
    return to ? <Link className="stat-card stat-link" to={to}>{body}</Link> : <div className="stat-card">{body}</div>;
}
