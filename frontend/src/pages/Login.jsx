// Sign in / sign up with a university email (FR 1.1 - 1.4).
import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../lib/auth.jsx";
import "../Login.css";

const DOMAIN = import.meta.env.VITE_UNIVERSITY_DOMAIN || "aiu.edu.eg";

export default function Login() {
    const { user, signIn, register } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const [mode, setMode] = useState("signin");
    const [form, setForm] = useState({ fullName: "", email: location.state?.email || "", password: "", studentId: "", faculty: "" });
    const notice = mode === "signin" ? location.state?.notice : null; // e.g. "Password changed."
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);

    if (user) return <Navigate to={location.state?.from || "/"} replace />;

    const change = e => setForm(f => ({ ...f, [e.target.name]: e.target.value }));

    const submit = async e => {
        e.preventDefault();
        setError(null);

        if (!form.email.toLowerCase().trim().endsWith(DOMAIN)) {
            setError(`Use your university email (…@${DOMAIN}).`);
            return;
        }

        setBusy(true);
        try {
            if (mode === "signin") {
                await signIn(form.email.trim(), form.password);
            } else {
                await register({ fullName: form.fullName.trim(), email: form.email.trim(), password: form.password, studentId: form.studentId.trim(), faculty: form.faculty.trim() || undefined });
            }
            navigate(location.state?.from || "/", { replace: true });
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
                    <span className="visual-label">✦ SMART CAMPUS LOST & FOUND</span>
                    <h1>Lost today.<br /><span>Found tomorrow.</span></h1>
                    <p>Report what you lost or found, get matched automatically, prove it's yours with a hidden detail, and hand it over safely with two QR codes.</p>
                    <div className="visual-features">
                        <div>✓ Smart photo + text matching</div>
                        <div>✓ Ownership check before any detail is shown</div>
                        <div>✓ QR handover at the security desk or a safe zone</div>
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

                    <span className="welcome-label">{mode === "signin" ? "WELCOME BACK" : "JOIN FINDIT"}</span>
                    <h1>{mode === "signin" ? "Sign in." : "Create your account."}</h1>
                    <p className="form-description">
                        {mode === "signin" ? "Sign in with your university account to continue." : `Only university emails (…@${DOMAIN}) can sign up.`}
                    </p>

                    {notice && <div className="note note-success" role="status">{notice}</div>}

                    <form onSubmit={submit}>
                        {mode === "register" && (
                            <>
                                <label htmlFor="fullName">Full name</label>
                                <input id="fullName" name="fullName" value={form.fullName} onChange={change} placeholder="Sara Hassan" required minLength={3} autoComplete="name" />
                                <label htmlFor="studentId">Student ID</label>
                                <input id="studentId" name="studentId" value={form.studentId} onChange={change} placeholder="The number on your student card" required minLength={4} maxLength={20} pattern="[A-Za-z0-9-]{4,20}" title="4-20 letters, numbers or dashes" />
                                <label htmlFor="faculty">Faculty (optional)</label>
                                <input id="faculty" name="faculty" value={form.faculty} onChange={change} placeholder="Engineering" />
                            </>
                        )}

                        <label htmlFor="email">University email</label>
                        <input id="email" name="email" type="email" value={form.email} onChange={change} placeholder={`student@${DOMAIN}`} required autoComplete="email" />

                        <label htmlFor="password">Password</label>
                        <input id="password" name="password" type="password" value={form.password} onChange={change} placeholder={mode === "signin" ? "Enter your password" : "8+ characters, letters and numbers"} required minLength={mode === "signin" ? 1 : 8} autoComplete={mode === "signin" ? "current-password" : "new-password"} />

                        {mode === "signin" && (
                            <p className="forgot-link">
                                <Link className="link-button" to="/forgot-password" state={{ email: form.email }}>Forgot password?</Link>
                            </p>
                        )}

                        {error && <div className="login-error" role="alert">{error}</div>}

                        <button type="submit" className="login-submit" disabled={busy}>
                            {busy ? "Please wait…" : mode === "signin" ? "Sign In" : "Create Account"} <span>→</span>
                        </button>
                    </form>

                    <div className="login-divider"><span>SECURE CAMPUS ACCESS</span></div>

                    <div className="security-note">
                        <span>♧</span>
                        <p>5 wrong passwords lock the account for 15 minutes. Staff sessions end after 30 minutes idle.</p>
                    </div>

                    <p className="login-bottom">
                        {mode === "signin" ? "New to FindIt? " : "Already have an account? "}
                        <button type="button" className="link-button" onClick={() => { setMode(mode === "signin" ? "register" : "signin"); setError(null); }}>
                            {mode === "signin" ? "Create an account" : "Sign in"}
                        </button>
                    </p>
                </div>
            </div>
        </div>
    );
}
