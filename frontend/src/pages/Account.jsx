// Pages every user has: notifications (FR 8), settings/profile/deletion (FR 1, 8.3), help.
import { useState } from "react";
import { Link, useNavigate, useOutletContext } from "react-router-dom";
import { api } from "../lib/api.js";
import { ROLE_LABEL, isStaff, useAuth } from "../lib/auth.jsx";
import { useAction, useApi } from "../lib/useApi.js";
import { Empty, ErrorNote, Loading, Modal, PageHeading, SuccessNote, timeAgo } from "../components/ui.jsx";

const ICON = { match_strong: "◈", match_possible: "◇", claim_pending: "◈", claim_approved: "✓", claim_rejected: "✕", reward: "★", handover_complete: "▣", handover_expired: "⌛", dispute_opened: "⚖", dispute_decided: "⚖", report_expired: "⌛" };

function linkFor(n, user) {
    if (n.notification_type?.startsWith("dispute")) return "/disputes";
    if (n.notification_type?.startsWith("handover") || n.notification_type?.startsWith("claim_accepted")) return "/handovers";
    if (n.notification_type?.startsWith("claim")) return isStaff(user) ? "/desk/claims" : "/claims";
    if (n.notification_type === "reward") return "/rewards";
    if (n.notification_type === "account_review") return "/governance/users";
    if (n.notification_type === "chat_flag") return "/governance/flags";
    if (n.related_report_id) return isStaff(user) ? null : `/reports/${n.related_report_id}`;
    return null;
}

export function Notifications() {
    const { user } = useAuth();
    const outlet = useOutletContext();
    const [unreadOnly, setUnreadOnly] = useState(false);
    const list = useApi("/notifications", { unread: unreadOnly || undefined });
    const navigate = useNavigate();

    const open = async n => {
        if (!n.is_read) await api(`/notifications/${n.id}/read`, { method: "PATCH" }).catch(() => {});
        const to = linkFor(n, user);
        if (to) navigate(to); else list.reload(true);
    };
    const readAll = async () => {
        await api("/notifications/read-all", { method: "PATCH" });
        outlet?.setUnread(0);
        list.reload(true);
    };

    return (
        <div className="content">
            <PageHeading eyebrow="ALERTS" title="Notifications" subtitle="Strong matches always arrive at once, even in daily-digest mode."
                action={<div className="button-row">
                    <button className="small-outline" onClick={() => setUnreadOnly(u => !u)}>{unreadOnly ? "Show all" : "Unread only"}</button>
                    <button className="small-outline" onClick={readAll}>Mark all read</button>
                </div>} />
            <ErrorNote error={list.error} onRetry={list.reload} />
            {list.loading ? <Loading /> : !list.data?.notifications?.length ? (
                <Empty icon="♧" title="You're all caught up" />
            ) : (
                <div className="notification-list">
                    {list.data.notifications.map(n => (
                        <button key={n.id} className={`notification-row ${n.is_read ? "read" : ""}`} onClick={() => open(n)}>
                            <span className="notification-symbol">{ICON[n.notification_type] || "♧"}</span>
                            <div>
                                <b>{n.title}</b>
                                <p>{n.message}</p>
                                <small>{timeAgo(n.created_at)}</small>
                            </div>
                            {!n.is_read && <span className="unread-dot" />}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}

export function Settings() {
    const { user, setUser, signOut, refresh } = useAuth();
    const navigate = useNavigate();
    const [profile, setProfile] = useState({ displayName: user.display_name || "", faculty: user.faculty || "", studentId: "" });
    const [alerts, setAlerts] = useState({ alertMode: user.alert_mode, dailyDigest: user.daily_digest });
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [password, setPassword] = useState("");
    const act = useAction();

    const saveProfile = async e => {
        e.preventDefault();
        const body = { displayName: profile.displayName, faculty: profile.faculty };
        if (!user.student_id && profile.studentId.trim()) body.studentId = profile.studentId.trim();
        if (await act.run(() => api("/auth/me", { method: "PATCH", body }))) {
            setProfile(p => ({ ...p, studentId: "" }));
            refresh();
        }
    };
    const saveAlerts = async e => {
        e.preventDefault();
        const r = await act.run(() => api("/notifications/preferences", { method: "PATCH", body: alerts }));
        if (r) setUser(u => ({ ...u, alert_mode: r.preferences.alert_mode, daily_digest: r.preferences.daily_digest }));
    };
    const remove = async () => {
        const r = await act.run(() => api("/auth/me", { method: "DELETE", body: { password } }));
        if (r) { await signOut(); navigate("/login"); }
    };

    return (
        <div className="content">
            <PageHeading eyebrow="ACCOUNT" title="Settings" subtitle={`${user.email} · ${ROLE_LABEL[user.role]}`} />
            <SuccessNote>{act.message}</SuccessNote>
            <ErrorNote error={act.error} />

            <div className="settings-grid">
                <form className="panel settings-form" onSubmit={saveProfile}>
                    <h2>Profile</h2>
                    <p className="muted">Other students only ever see your first name and faculty.</p>
                    <label className="field"><span className="field-name">Display name</span><input value={profile.displayName} onChange={e => setProfile(p => ({ ...p, displayName: e.target.value }))} minLength={2} maxLength={50} required /></label>
                    <label className="field"><span className="field-name">Faculty</span><input value={profile.faculty} onChange={e => setProfile(p => ({ ...p, faculty: e.target.value }))} /></label>
                    {user.role === "student" && (user.student_id ? (
                        <label className="field"><span className="field-name">Student ID</span>
                            <input value={user.student_id} readOnly disabled />
                            <small className="field-hint">Used by “Forgot password?”. Only visible to you. To change it, ask the security desk.</small>
                        </label>
                    ) : (
                        <label className="field"><span className="field-name">Student ID</span>
                            <input value={profile.studentId} onChange={e => setProfile(p => ({ ...p, studentId: e.target.value }))} placeholder="The number on your student card" minLength={4} maxLength={20} pattern="[A-Za-z0-9-]{4,20}" title="4-20 letters, numbers or dashes" />
                            <small className="field-hint">Save it once so you can reset a forgotten password. It cannot be changed later.</small>
                        </label>
                    ))}
                    <button className="primary-button" disabled={act.busy}>Save profile</button>
                </form>

                <form className="panel settings-form" onSubmit={saveAlerts}>
                    <h2>How should we alert you?</h2>
                    <label className="field"><span className="field-name">Alert channel</span>
                        <select value={alerts.alertMode} onChange={e => setAlerts(a => ({ ...a, alertMode: e.target.value }))}>
                            <option value="in_app">In the app only</option>
                            <option value="email">Email</option>
                            <option value="push">Push notification</option>
                        </select>
                    </label>
                    <label className="check"><input type="checkbox" checked={alerts.dailyDigest} onChange={e => setAlerts(a => ({ ...a, dailyDigest: e.target.checked }))} /> Group non-urgent alerts into one daily digest</label>
                    <button className="primary-button" disabled={act.busy}>Save alerts</button>
                </form>

                {user.role === "student" && (
                    <div className="panel settings-form danger-zone">
                        <h2>Delete my account</h2>
                        <p className="muted">Your personal data is removed and your reports are anonymised. This cannot be undone.</p>
                        <button className="small-outline text-danger" onClick={() => setConfirmDelete(true)}>Delete account…</button>
                    </div>
                )}
            </div>

            {confirmDelete && (
                <Modal title="Delete your account?" onClose={() => setConfirmDelete(false)}>
                    <p>Enter your password to confirm. This cannot be undone.</p>
                    <input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" />
                    <ErrorNote error={act.error} />
                    <div className="button-row end">
                        <button className="small-outline" onClick={() => setConfirmDelete(false)}>Cancel</button>
                        <button className="primary-button small danger" disabled={!password || act.busy} onClick={remove}>Delete forever</button>
                    </div>
                </Modal>
            )}
        </div>
    );
}

export function Help() {
    const { user } = useAuth();
    const staff = isStaff(user);
    return (
        <div className="content">
            <PageHeading eyebrow="HELP & SAFETY" title="How FindIt keeps returns safe" />
            <div className="help-grid">
                {(staff ? [
                    ["▤", "Logging an item", "Photograph it, choose the category, write the shelf. Print the label and stick it on the bag — the check code shows if it was altered."],
                    ["◈", "Verifying a claim", "Compare the claimant's answer with the hidden details. Write a short note for every decision; it is shown to the claimant if rejected."],
                    ["▣", "Releasing an item", "Scan the owner's QR code and check a university or government ID before ticking the box. Codes change every minute."],
                    ["⚖", "Disputes", "When two people answer correctly a supervisor decides from the evidence. Losing a dispute does not count as a failed claim."]
                ] : [
                    ["⌕", "Lost something?", "Report it with a photo and a hidden detail only you know. We alert you when a matching item is handed in."],
                    ["✓", "Found something?", "Report it or leave it at the security desk. Never post the owner's name or ID number anywhere."],
                    ["◈", "Claiming", "Answer the question about the item. Wrong answers are logged; three failed claims lock the account for review."],
                    ["▣", "Handing over", "Meet at the security desk or a CCTV safe zone. Both of you scan each other's QR code — no code, no handover."],
                    ["✉", "Chatting", "Chats are anonymous. Phone numbers and emails are hidden. Report or block anyone who makes you uncomfortable."],
                    ["★", "Rewards", "Finders earn points for every verified return and can redeem them for campus perks."]
                ]).map(([icon, title, text]) => (
                    <div className="feature-card" key={title}>
                        <span className="large-feature-icon">{icon}</span>
                        <h3>{title}</h3>
                        <p>{text}</p>
                    </div>
                ))}
            </div>
            {!staff && <p className="muted center">Emergency or theft? Go to the Main Gate Security Office. <Link to="/report/lost">Report a lost item →</Link></p>}
        </div>
    );
}
