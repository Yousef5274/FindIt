// FindIt frontend: three portals on one router.
//   Student             /  /find  /report/:type  /reports  /claims  /handovers  /messages  /rewards
//   Security Officer    /desk/*
//   Security Supervisor /desk/*  /disputes  /analytics  /governance/*
// Every page talks to the backend API (src/lib/api.js); nothing is stored locally except the sign-in token.
import { Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./lib/auth.jsx";
import Layout from "./components/Layout.jsx";
import { Loading } from "./components/ui.jsx";
import Login from "./pages/Login.jsx";
import ForgotPassword from "./pages/ForgotPassword.jsx";
import Home from "./pages/student/Home.jsx";
import { FindItems, ItemDetail } from "./pages/student/Find.jsx";
import ReportForm from "./pages/student/ReportForm.jsx";
import { MyReports, ReportDetail } from "./pages/student/MyReports.jsx";
import { HandoverDetail, Handovers, MyClaims } from "./pages/student/Recovery.jsx";
import Messages from "./pages/student/Messages.jsx";
import Rewards from "./pages/student/Rewards.jsx";
import { Help, Notifications, Settings } from "./pages/Account.jsx";
import { DisputeDetail, DisputeList } from "./pages/Disputes.jsx";
import { DeskHome, Intake, Inventory, Release, VerifyClaims } from "./pages/desk/Desk.jsx";
import { Analytics, Audit, Flags, Retention, Users } from "./pages/supervisor/Supervisor.jsx";
import "./App.css";
import "./portal.css";

function RequireUser() {
    const { user, ready } = useAuth();
    const location = useLocation();
    if (!ready) return <div className="boot"><Loading text="Starting FindIt…" /></div>;
    if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
    return <Outlet />;
}

function RequireRole({ roles }) {
    const { user } = useAuth();
    if (!roles.includes(user.role)) return <Navigate to={user.role === "student" ? "/" : "/desk"} replace />;
    return <Outlet />;
}

function HomeFor() {
    const { user } = useAuth();
    return user.role === "student" ? <Home /> : <Navigate to="/desk" replace />;
}

function NotFound() {
    return <div className="content"><div className="empty-state"><span>?</span><h3>Page not found</h3></div></div>;
}

export default function App() {
    return (
        <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />

            <Route element={<RequireUser />}>
                <Route element={<Layout />}>
                    <Route index element={<HomeFor />} />

                    <Route element={<RequireRole roles={["student"]} />}>
                        <Route path="find" element={<FindItems />} />
                        <Route path="items/:id" element={<ItemDetail />} />
                        <Route path="report/:type" element={<ReportForm />} />
                        <Route path="reports" element={<MyReports />} />
                        <Route path="reports/:id" element={<ReportDetail />} />
                        <Route path="claims" element={<MyClaims />} />
                        <Route path="handovers" element={<Handovers />} />
                        <Route path="handovers/:id" element={<HandoverDetail />} />
                        <Route path="messages" element={<Messages />} />
                        <Route path="messages/:id" element={<Messages />} />
                        <Route path="rewards" element={<Rewards />} />
                    </Route>

                    <Route element={<RequireRole roles={["student", "supervisor"]} />}>
                        <Route path="disputes" element={<DisputeList />} />
                        <Route path="disputes/:id" element={<DisputeDetail />} />
                    </Route>

                    <Route element={<RequireRole roles={["guard", "supervisor"]} />}>
                        <Route path="desk" element={<DeskHome />} />
                        <Route path="desk/intake" element={<Intake />} />
                        <Route path="desk/inventory" element={<Inventory />} />
                        <Route path="desk/claims" element={<VerifyClaims />} />
                        <Route path="desk/handovers" element={<Release />} />
                    </Route>

                    <Route element={<RequireRole roles={["supervisor"]} />}>
                        <Route path="analytics" element={<Analytics />} />
                        <Route path="governance/users" element={<Users />} />
                        <Route path="governance/retention" element={<Retention />} />
                        <Route path="governance/flags" element={<Flags />} />
                        <Route path="governance/audit" element={<Audit />} />
                    </Route>

                    <Route path="notifications" element={<Notifications />} />
                    <Route path="settings" element={<Settings />} />
                    <Route path="help" element={<Help />} />
                    <Route path="*" element={<NotFound />} />
                </Route>
            </Route>
        </Routes>
    );
}
