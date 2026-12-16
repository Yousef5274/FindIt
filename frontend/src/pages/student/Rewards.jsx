// FR 16: points, badges, semester leaderboard (first names only) and redemption.
import { useState } from "react";
import { api } from "../../lib/api.js";
import { useAuth } from "../../lib/auth.jsx";
import { useAction, useApi } from "../../lib/useApi.js";
import { ErrorNote, Loading, Modal, PageHeading, SuccessNote, formatDate } from "../../components/ui.jsx";

const BADGE_ICON = { medal: "🏅", award: "🏆", crown: "👑" };

export default function Rewards() {
    const { refresh } = useAuth();
    const me = useApi("/rewards/me");
    const board = useApi("/rewards/leaderboard");
    const items = useApi("/rewards/items");
    const [tab, setTab] = useState("badges");
    const [voucher, setVoucher] = useState(null);
    const act = useAction();

    if (me.loading) return <div className="content"><Loading /></div>;
    if (me.error) return <div className="content"><ErrorNote error={me.error} onRetry={me.reload} /></div>;
    const d = me.data;
    const earned = new Set(d.badges.map(b => b.name));
    const next = d.allBadges.find(b => !earned.has(b.name));

    const redeem = async item => {
        const r = await act.run(() => api(`/rewards/items/${item.id}/redeem`, { method: "POST" }), null);
        if (r) { setVoucher(r.redemption); me.reload(true); items.reload(true); refresh(); }
    };

    return (
        <div className="content">
            <PageHeading eyebrow="THANK YOU, SHERLOCK" title="Rewards" subtitle="Earn 50 points for each verified return (75 for high-value items) and spend them on campus perks." />

            <section className="reward-hero">
                <span>★</span>
                <div>
                    <small>YOUR BALANCE</small>
                    <h2>{d.points} <em>points</em></h2>
                    <p>{d.returns} verified return{d.returns === 1 ? "" : "s"}{d.rank ? ` · #${d.rank.rank} of ${d.rank.of} this semester` : ""}</p>
                </div>
                {next && <div className="level-tag">Next badge: {next.name} ({d.returns}/{next.returns_required})</div>}
            </section>

            <ErrorNote error={act.error} />

            <div className="tabs">
                {[["badges", "Badges"], ["shop", "Redeem"], ["board", "Leaderboard"], ["history", "History"]].map(([k, l]) => (
                    <button key={k} className={tab === k ? "chosen" : ""} onClick={() => setTab(k)}>{l}</button>
                ))}
            </div>

            {tab === "badges" && (
                <div className="badge-grid">
                    {d.allBadges.map(b => (
                        <div key={b.name} className={`badge-card ${earned.has(b.name) ? "" : "locked"}`}>
                            <span>{BADGE_ICON[b.icon] || "🎖"}</span>
                            <b>{b.name}</b>
                            <p>{b.description}</p>
                            <small>{earned.has(b.name) ? `Earned ${formatDate(d.badges.find(x => x.name === b.name).earned_at)}` : `${b.returns_required} returns`}</small>
                        </div>
                    ))}
                </div>
            )}

            {tab === "shop" && (items.loading ? <Loading /> : (
                <div className="badge-grid">
                    {(items.data?.rewards || []).map(item => (
                        <div key={item.id} className="badge-card">
                            <span>🎁</span>
                            <b>{item.name}</b>
                            <p>{item.description}</p>
                            <small>{item.cost_points} points · {item.stock} left</small>
                            <button className="primary-button small" disabled={act.busy || d.points < item.cost_points || item.stock < 1} onClick={() => redeem(item)}>
                                {d.points < item.cost_points ? `Need ${item.cost_points - d.points} more` : "Redeem"}
                            </button>
                        </div>
                    ))}
                </div>
            ))}

            {tab === "board" && (board.loading ? <Loading /> : (
                <section className="panel leaderboard">
                    <h2>Top finders · {board.data?.semester}</h2>
                    {(board.data?.leaders || []).map(l => (
                        <div key={l.rank}><b>#{l.rank}</b><span>{l.first_name} <small>{l.faculty}</small></span><span>{l.returns} returns</span><strong>{l.points} pts</strong></div>
                    ))}
                    {!board.data?.leaders?.length && <p className="muted">No returns yet this semester — be the first!</p>}
                </section>
            ))}

            {tab === "history" && (
                <section className="panel">
                    <h2>Points history</h2>
                    <table className="data-table">
                        <thead><tr><th>Date</th><th>What</th><th>Points</th></tr></thead>
                        <tbody>
                            {d.history.map(h => <tr key={h.id}><td>{formatDate(h.created_at)}</td><td>{h.reason}</td><td className={h.points > 0 ? "plus" : "minus"}>{h.points > 0 ? `+${h.points}` : h.points}</td></tr>)}
                        </tbody>
                    </table>
                    {d.redemptions.length > 0 && (
                        <>
                            <h2>My vouchers</h2>
                            <table className="data-table">
                                <thead><tr><th>Date</th><th>Reward</th><th>Code</th></tr></thead>
                                <tbody>{d.redemptions.map(r => <tr key={r.id}><td>{formatDate(r.created_at)}</td><td>{r.reward_name || r.name}</td><td><code>{r.voucher_code}</code></td></tr>)}</tbody>
                            </table>
                        </>
                    )}
                </section>
            )}

            {voucher && (
                <Modal title="Enjoy your reward!" onClose={() => setVoucher(null)}>
                    <p>Show this code at the counter:</p>
                    <code className="voucher">{voucher.voucher_code}</code>
                    <SuccessNote>{voucher.points_spent ? `${voucher.points_spent} points spent.` : null}</SuccessNote>
                </Modal>
            )}
        </div>
    );
}
