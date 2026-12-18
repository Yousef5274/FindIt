// Forgot password: a one-time 6-digit code proves the account is yours.
// The code comes by email (when email is set up) or from the security desk,
// where an officer checks your student ID. Then you choose a new password.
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
    const [step, setStep] = useState("request"); // request -> reset
    const [form, setForm] = useState({ email: location.state?.email || "", code: "", newPassword: "", confirm: "" });
    const [info, setInfo] = useState(null);
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);

    if (user) return <Navigate to="/" replace />;

    const change = e => setForm(f => ({ ...f, [e.target.name]: e.target.value }));
    const email = form.email.trim();

    const checkEmail = () => {
        if (!email.toLowerCase().endsWith(DOMAIN)) {
            setError(`Use your university email (…@${DOMAIN}).`);
            return false;
        }
        return true;
    };

    const requestCode = async e => {
        e.preventDefault();
        setError(null);
        if (!checkEmail()) return;

        setBusy(true);
        try {
            const result = await api("/auth/forgot-password", { method: "POST", body: { email } });
            setInfo({ text: result.message, ok: result.emailEnabled });
            setStep("reset");
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(false);
        }
    };

    const resetPassword = async e => {
        e.preventDefault();
        setError(null);
        if (!checkEmail()) return;

        if (form.newPassword !== form.confirm) {
            setError("The two passwords are not the same.");
            return;
        }

        setBusy(true);
        try {
            await api("/auth/reset-password", {
                method: "POST",
                body: { email, code: form.code.trim(), newPassword: form.newPassword }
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
                    <p>A one-time 6-digit code proves the account is yours. It works for 15 minutes and stops after 5 wrong tries.</p>
                    <div className="visual-features">
                        <div>✓ Code by email to your university address</div>
                        <div>✓ Or from the security desk, with your student ID</div>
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
                    <h1>{step === "request" ? "Forgot password." : "Choose a new password."}</h1>
                    <p className="form-description">
                        {step === "request"
                            ? "Enter your university email and we'll send you a 6-digit code."
                            : "Enter the 6-digit code and your new password."}
                    </p>

                    {info && <div className={`note ${info.ok ? "note-success" : "note-action"}`} role="status">{info.text}</div>}

                    {step === "request" ? (
                        <form onSubmit={requestCode}>
                            <label htmlFor="email">University email</label>
                            <input id="email" name="email" type="email" value={form.email} onChange={change} placeholder={`student@${DOMAIN}`} required autoComplete="email" />

                            {error && <div className="login-error" role="alert">{error}</div>}

                            <button type="submit" className="login-submit" disabled={busy}>
                                {busy ? "Please wait…" : "Email me a code"} <span>→</span>
                            </button>
                            <p className="login-bottom">
                                <button type="button" className="link-button" onClick={() => { setError(null); setStep("reset"); }}>
                                    I already have a code from the security desk
                                </button>
                            </p>
                        </form>
                    ) : (
                        <form onSubmit={resetPassword}>
                            <label htmlFor="email">University email</label>
                            <input id="email" name="email" type="email" value={form.email} onChange={change} placeholder={`student@${DOMAIN}`} required autoComplete="email" />

                            <label htmlFor="code">6-digit code</label>
                            <input id="code" name="code" value={form.code} onChange={change} placeholder="123456" required inputMode="numeric" pattern="\d{6}" maxLength={6} autoComplete="one-time-code" />

                            <label htmlFor="newPassword">New password</label>
                            <input id="newPassword" name="newPassword" type="password" value={form.newPassword} onChange={change} placeholder="8+ characters: upper, lower case and a number" required minLength={8} autoComplete="new-password" />

                            <label htmlFor="confirm">Repeat new password</label>
                            <input id="confirm" name="confirm" type="password" value={form.confirm} onChange={change} placeholder="Type it again" required minLength={8} autoComplete="new-password" />

                            {error && <div className="login-error" role="alert">{error}</div>}

                            <button type="submit" className="login-submit" disabled={busy}>
                                {busy ? "Please wait…" : "Change password"} <span>→</span>
                            </button>
                            <p className="login-bottom">
                                <button type="button" className="link-button" onClick={() => { setError(null); setInfo(null); setStep("request"); }}>
                                    Send me a new code
                                </button>
                            </p>
                        </form>
                    )}

                    <div className="login-divider"><span>NO EMAIL?</span></div>

                    <div className="security-note">
                        <span>♧</span>
                        <p>Go to the Main Gate Security Office with your student ID. The officer gives you a 6-digit code to enter here.</p>
                    </div>

                    <p className="login-bottom">
                        Remembered it? <Link className="link-button" to="/login" state={{ email: form.email }}>Sign in</Link>
                    </p>
                </div>
            </div>
        </div>
    );
}
