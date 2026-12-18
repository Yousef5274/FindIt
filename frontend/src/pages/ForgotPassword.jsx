// Forgot password: university email + student ID + a new password.
// 5 wrong tries lock the reset for 15 minutes. Every old sign-in ends after a reset.
import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import "../Login.css";

const DOMAIN = import.meta.env.VITE_UNIVERSITY_DOMAIN || "aiu.edu.eg";

export default function ForgotPassword() {
    const { user } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const [form, setForm] = useState({ email: location.state?.email || "", studentId: "", newPassword: "", confirm: "" });
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);

    if (user) return <Navigate to="/" replace />;

    const change = e => setForm(f => ({ ...f, [e.target.name]: e.target.value }));

    const submit = async e => {
        e.preventDefault();
        setError(null);
        const email = form.email.trim();

        if (!email.toLowerCase().endsWith(DOMAIN)) {
            setError(`Use your university email (…@${DOMAIN}).`);
            return;
        }
        if (form.newPassword !== form.confirm) {
            setError("The two passwords are not the same.");
            return;
        }

        setBusy(true);
        try {
            await api("/auth/forgot-password", {
                method: "POST",
                body: { email, studentId: form.studentId.trim(), newPassword: form.newPassword }
            });
            navigate("/login", { replace: true, state: { email, notice: "Password changed. Sign in with your new password." } });
        } catch (err) {
            setError(err.errors?.length > 1 ? err.errors.join(" ") : err.message);
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="login-page">
            <div className="login-visual">
                <div className="login-brand">
                    <div className="login-logo">F</div>
                    <div>
                        <h2>FindIt<span>.</span></h2>
                        <p>SHERLOCK CAMPUS</p>
                    </div>
                </div>

                <div className="visual-content">
                    <span className="visual-label">✦ ACCOUNT RECOVERY</span>
                    <h1>Forgot it?<br /><span>Get back in.</span></h1>
                    <p>Prove the account is yours with your student ID, then choose a new password.</p>
                    <div className="visual-features">
                        <div>✓ Your university email + student ID</div>
                        <div>✓ 5 wrong tries lock the reset for 15 minutes</div>
                        <div>✓ Every old sign-in ends when the password changes</div>
                    </div>
                </div>

                <div className="visual-footer">© 2026 FindIt — Sherlock Campus</div>
            </div>

            <div className="login-form-section">
                <div className="login-form">
                    <div className="mobile-brand">
                        <div className="login-logo">F</div>
                        <h2>FindIt<span>.</span></h2>
                    </div>

                    <span className="welcome-label">ACCOUNT RECOVERY</span>
                    <h1>Forgot password.</h1>
                    <p className="form-description">Enter your university email, your student ID and a new password.</p>

                    <form onSubmit={submit}>
                        <label htmlFor="email">University email</label>
                        <input id="email" name="email" type="email" value={form.email} onChange={change} placeholder={`student@${DOMAIN}`} required autoComplete="email" />

                        <label htmlFor="studentId">Student ID</label>
                        <input id="studentId" name="studentId" value={form.studentId} onChange={change} placeholder="The number on your student card" required minLength={4} maxLength={20} />

                        <label htmlFor="newPassword">New password</label>
                        <input id="newPassword" name="newPassword" type="password" value={form.newPassword} onChange={change} placeholder="8+ characters: upper, lower case and a number" required minLength={8} autoComplete="new-password" />

                        <label htmlFor="confirm">Repeat new password</label>
                        <input id="confirm" name="confirm" type="password" value={form.confirm} onChange={change} placeholder="Type it again" required minLength={8} autoComplete="new-password" />

                        {error && <div className="login-error" role="alert">{error}</div>}

                        <button type="submit" className="login-submit" disabled={busy}>
                            {busy ? "Please wait…" : "Change password"} <span>→</span>
                        </button>
                    </form>

                    <div className="login-divider"><span>NO STUDENT ID SAVED?</span></div>

                    <div className="security-note">
                        <span>♧</span>
                        <p>Go to the Main Gate Security Office with your student card. Staff accounts: ask a supervisor.</p>
                    </div>

                    <p className="login-bottom">
                        Remembered it? <Link className="link-button" to="/login" state={{ email: form.email }}>Sign in</Link>
                    </p>
                </div>
            </div>
        </div>
    );
}
