// Student overview: what needs attention, latest found items, my reports.
import { Link } from "react-router-dom";
import { useAuth } from "../../lib/auth.jsx";
import { useApi } from "../../lib/useApi.js";
import { Empty, ErrorNote, ItemCard, Loading, StatCard, StatusPill, formatDate } from "../../components/ui.jsx";

export default function Home() {
    const { user } = useAuth();
    const mine = useApi("/reports/mine");
    const found = useApi("/reports", { page: 1 });
    const claims = useApi("/claims/mine");
    const handovers = useApi("/handovers");

    const reports = mine.data?.reports || [];
    const activeHandovers = (handovers.data?.handovers || []).filter(h => h.status === "pending");
    const pendingClaims = (claims.data?.claims || []).filter(c => ["pending", "disputed"].includes(c.status));
    const matched = reports.filter(r => r.report_type === "lost" && r.status === "matched");

    return (
        <div className="content">
            <section className="hero">
                <div className="hero-content">
                    <span className="hero-label">✦ SHERLOCK CAMPUS</span>
                    <h1>Lost something?<br /><span>Let's find it together.</span></h1>
                    <p>Report a lost item and we keep checking every new found report for you. Found something? Report it and earn points when it gets home.</p>
                    <div className="hero-buttons">
                        <Link className="primary-button" to="/report/lost">⌕ I lost something</Link>
                        <Link className="secondary-button" to="/report/found">＋ I found something</Link>
                    </div>
                </div>
                <div className="hero-decoration">F</div>
            </section>

            {activeHandovers.length > 0 && (
                <div className="note note-action">
                    <b>▣ {activeHandovers.length} handover{activeHandovers.length > 1 ? "s" : ""} waiting.</b>
                    <span>Complete it within 48 hours or it is cancelled.</span>
                    <Link className="small-outline" to={`/handovers/${activeHandovers[0].id}`}>Open →</Link>
                </div>
            )}
            {matched.length > 0 && (
                <div className="note note-action">
                    <b>◈ We may have found your {matched[0].item_name}.</b>
                    <span>Check the match and claim it.</span>
                    <Link className="small-outline" to={`/reports/${matched[0].id}`}>See matches →</Link>
                </div>
            )}

            <section className="stats-grid stats-4">
                <StatCard icon="▤" value={reports.filter(r => ["open", "matched"].includes(r.status)).length} label="Open reports" to="/reports" />
                <StatCard icon="◈" value={pendingClaims.length} label="Claims in review" to="/claims" />
                <StatCard icon="▣" value={activeHandovers.length} label="Handovers to finish" to="/handovers" />
                <StatCard icon="★" value={user.points} label="Reputation points" to="/rewards" />
            </section>

            <section className="matches-section">
                <div className="section-heading">
                    <div>
                        <h2>Recently found on campus</h2>
                        <p>Names and brands are hidden — only the real owner can describe them.</p>
                    </div>
                    <Link className="view-all" to="/find">View all →</Link>
                </div>
                <ErrorNote error={found.error} onRetry={found.reload} />
                {found.loading ? <Loading /> : (
                    <div className="items-grid">
                        {(found.data?.reports || []).slice(0, 3).map(item => <ItemCard key={item.id} item={item} to={`/items/${item.id}`} />)}
                    </div>
                )}
            </section>

            <section className="saved-reports">
                <div className="section-heading">
                    <div>
                        <h2>My recent reports</h2>
                        <p>Lost reports stay open for 30 days and can be reopened once.</p>
                    </div>
                    <Link className="view-all" to="/reports">All reports →</Link>
                </div>
                {mine.loading ? <Loading /> : reports.length === 0 ? (
                    <Empty icon="▤" title="No reports yet" text="Your lost and found reports will appear here." />
                ) : reports.slice(0, 4).map(report => (
                    <Link className="saved-report-card" key={report.id} to={`/reports/${report.id}`}>
                        <strong>{report.item_name}</strong>
                        <StatusPill status={report.report_type}>{report.report_type === "lost" ? "Lost" : "Found"}</StatusPill>
                        <span>{report.category}</span>
                        <span>{formatDate(report.event_date)}</span>
                        <StatusPill status={report.status} />
                    </Link>
                ))}
            </section>
        </div>
    );
}
