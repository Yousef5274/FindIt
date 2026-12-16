// The signed-in shell: sidebar with the pages of the user's portal + top bar.
// Students, Security Officers and Security Supervisors each get their own menu.
import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { api } from "../lib/api.js";
import { ROLE_LABEL, useAuth } from "../lib/auth.jsx";

const MENUS = {
    student: [
        ["MY CAMPUS", [
            ["/", "▦", "Overview"],
            ["/find", "⌕", "Find Items"],
            ["/report/lost", "＋", "Report Lost"],
            ["/report/found", "✓", "Report Found"],
            ["/reports", "▤", "My Reports"]
        ]],
        ["RECOVERY", [
            ["/claims", "◈", "My Claims"],
            ["/handovers", "▣", "QR Handovers"],
            ["/messages", "✉", "Messages"],
            ["/disputes", "⚖", "Disputes"],
            ["/rewards", "★", "Rewards"]
        ]]
    ],
    guard: [
        ["SECURITY DESK", [
            ["/desk", "▦", "Desk Overview"],
            ["/desk/intake", "＋", "Log Handed-in Item"],
            ["/desk/inventory", "▤", "Inventory"],
            ["/desk/claims", "◈", "Verify Claims"],
            ["/desk/handovers", "▣", "Release & Scan"]
        ]]
    ],
    supervisor: [
        ["SECURITY DESK", [
            ["/desk", "▦", "Desk Overview"],
            ["/desk/intake", "＋", "Log Handed-in Item"],
            ["/desk/inventory", "▤", "Inventory"],
            ["/desk/claims", "◈", "Verify Claims"],
            ["/desk/handovers", "▣", "Release & Scan"]
        ]],
        ["SUPERVISION", [
            ["/disputes", "⚖", "Disputes"],
            ["/analytics", "◔", "Analytics"],
            ["/governance/users", "♙", "Staff & Access"],
            ["/governance/retention", "⌛", "Retention & Disposal"],
            ["/governance/flags", "⚑", "Flagged Chats"],
            ["/governance/audit", "☰", "Audit Log"]
        ]]
    ]
};

const COMMON = ["ACCOUNT", [
    ["/notifications", "♧", "Notifications"],
    ["/settings", "⚙", "Settings"],
    ["/help", "?", "Help & Safety"]
]];

export default function Layout() {
    const { user, signOut } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const [unread, setUnread] = useState(0);
    const [menuOpen, setMenuOpen] = useState(false);

    // unread badge: refreshed on every page change and every minute
    useEffect(() => {
        let alive = true;
        const load = () => api("/notifications", { query: { unread: true } }).then(d => alive && setUnread(d.unread || 0)).catch(() => {});
        load();
        const timer = setInterval(load, 60000);
        return () => { alive = false; clearInterval(timer); };
    }, [location.pathname]);

    useEffect(() => setMenuOpen(false), [location.pathname]);

    const groups = [...MENUS[user.role], COMMON];
    const logout = async () => {
        await signOut();
        navigate("/login");
    };

    return (
        <div className={`app ${menuOpen ? "menu-open" : ""}`}>
            <aside className="sidebar">
                <NavLink className="brand brand-button" to={user.role === "student" ? "/" : "/desk"}>
                    <span className="brand-icon">F</span>
                    <span>
                        <b>Find<span className="brand-blue">It.</span></b>
                        <small>SHERLOCK CAMPUS</small>
                    </span>
                </NavLink>

                {groups.map(([title, links]) => (
                    <div className="nav-group" key={title}>
                        <div className="menu-title">{title}</div>
                        <nav className="navigation">
                            {links.map(([to, icon, label]) => (
                                <NavLink key={to} to={to} end={to === "/" || to === "/desk"} className={({ isActive }) => (isActive ? "active" : "")}>
                                    <span>{icon}</span>
                                    {label}
                                    {to === "/notifications" && unread > 0 && <em className="nav-count">{unread}</em>}
                                </NavLink>
                            ))}
                        </nav>
                    </div>
                ))}

                <div className="security-card">
                    <div className="security-icon">♧</div>
                    <h3>{user.role === "student" ? "Your Safety Matters" : "Desk procedure"}</h3>
                    <p>{user.role === "student"
                        ? "Never share your phone number. Hand over only by scanning both QR codes."
                        : "Always check a university or government ID before releasing an item."}</p>
                    <NavLink to="/help">Safety guidelines →</NavLink>
                </div>

                <button className="sidebar-logout" onClick={logout}>↪ Log out</button>
            </aside>

            <main className="main-content">
                <header className="topbar">
                    <button className="icon-button menu-toggle" aria-label="Open menu" onClick={() => setMenuOpen(o => !o)}>☰</button>
                    <div>
                        <p className="topbar-subtitle">{ROLE_LABEL[user.role].toUpperCase()} PORTAL</p>
                        <h3>Welcome, {user.display_name || user.full_name.split(" ")[0]}</h3>
                    </div>

                    <div className="profile">
                        <button className="notification top-notification" aria-label={`Notifications (${unread} unread)`} onClick={() => navigate("/notifications")}>
                            ♧
                            {unread > 0 && <i>{unread > 99 ? "99+" : unread}</i>}
                        </button>
                        <div className="avatar">{user.full_name.charAt(0).toUpperCase()}</div>
                        <div className="profile-info">
                            <strong>{user.full_name}</strong>
                            <span>{ROLE_LABEL[user.role]}{user.role === "student" ? ` · ${user.points} pts` : ""}</span>
                        </div>
                        <button className="logout-button" onClick={logout}>Log out</button>
                    </div>
                </header>

                <Outlet context={{ setUnread }} />

                <footer>
                    © 2026 FindIt — Sherlock Campus, Alamein International University.
                    <span>CSE251 Project</span>
                </footer>
            </main>
        </div>
    );
}
