// FR 2 (lost), FR 3 (found) and FR 14.1 (desk intake) share one form.
// When a photo is picked it is checked at once (blur / darkness, FR 3.3) and
// colour, brand and category are suggested from it (FR 4.2).
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../../lib/api.js";
import { REQUEST_LIMIT, TOO_BIG_TOGETHER, shrinkAll, totalSize } from "../../lib/image.js";
import { useApi } from "../../lib/useApi.js";
import { ErrorNote } from "../../components/ui.jsx";
import { BUILDINGS } from "./Find.jsx";
import "../../Report.css";

const FLOORS = ["Basement", "Ground Floor", "First Floor", "Second Floor", "Third Floor", "Outdoor"];
const today = () => new Date().toISOString().slice(0, 10);

const COPY = {
    lost: { eyebrow: "LOST REPORT", title: "Report a lost item", hint: "We compare it with every found item — now and for 30 days — and alert you when one matches.", where: "Where did you lose it?", submit: "Submit lost report" },
    found: { eyebrow: "FOUND REPORT", title: "Report a found item", hint: "Thank you! The owner proves it's theirs before seeing any detail. You earn points when it gets home.", where: "Where did you find it?", submit: "Submit found report" },
    desk: { eyebrow: "SECURITY DESK", title: "Log a handed-in item", hint: "The item gets a tamper-evident label and is matched with open lost reports at once.", where: "Where was it found?", submit: "Log item & print label" }
};

export default function ReportForm({ kind: fixedKind, onDone }) {
    const params = useParams();
    const kind = fixedKind || (params.type === "found" ? "found" : "lost");
    const copy = COPY[kind];
    const navigate = useNavigate();
    const categories = useApi("/reports/categories");

    const blank = { itemName: "", category: "", color: "", brand: "", description: "", location: "", building: "", floor: "", eventDate: today(), timeFrom: "", timeTo: "", hiddenDetail: "", custody: "with_finder", shelf: "" };
    const [form, setForm] = useState(blank);
    const [photos, setPhotos] = useState([]);
    const [check, setCheck] = useState(null);
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);

    useEffect(() => { setForm(blank); setPhotos([]); setCheck(null); setError(null); }, [kind]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => () => photos.forEach(p => URL.revokeObjectURL(p.preview)), [photos]);

    const change = e => setForm(f => ({ ...f, [e.target.name]: e.target.value }));

    const pick = async e => {
        const picked = Array.from(e.target.files || []);
        e.target.value = "";
        setError(null);
        if (photos.length + picked.length > 5) return setError({ message: "Up to 5 photos." });
        if (picked.some(f => !/^image\/(jpeg|png|webp)$/.test(f.type))) return setError({ message: "Photos must be JPG, PNG or WEBP." });
        const files = await shrinkAll(picked);
        if (files.some(f => f.size > 5 * 1024 * 1024)) return setError({ message: "Each photo must be 5 MB or less." });
        if (totalSize([...photos.map(p => p.file), ...files]) > REQUEST_LIMIT) return setError({ message: TOO_BIG_TOGETHER });

        const added = files.map(file => ({ file, preview: URL.createObjectURL(file), status: "checking" }));
        setPhotos(old => [...old, ...added]);

        for (const photo of added) {
            const data = new FormData();
            data.append("images", photo.file);
            try {
                const result = await api("/images/analyze", { method: "POST", form: data });
                setPhotos(old => old.map(p => (p === photo ? { ...p, status: result.quality.ok ? "ok" : "bad", note: result.quality.note } : p)));
                if (result.quality.ok) setCheck(c => c || result);
            } catch {
                setPhotos(old => old.map(p => (p === photo ? { ...p, status: "ok" } : p)));
            }
        }
    };

    const remove = photo => setPhotos(old => old.filter(p => p !== photo));
    const applySuggestion = (field, value) => setForm(f => ({ ...f, [field]: value }));

    const submit = async e => {
        e.preventDefault();
        setError(null);
        if (photos.some(p => p.status === "bad")) return setError({ message: "Remove or retake the photos marked in red first." });
        if (kind !== "lost" && photos.length === 0) return setError({ message: "Add at least one photo of the item." });

        const data = new FormData();
        Object.entries(form).forEach(([key, value]) => {
            if (key === "custody" && kind !== "found") return;
            if (key === "shelf" && kind !== "desk") return;
            if (value !== "") data.append(key, value);
        });
        if (!form.location) data.set("location", form.building || "Campus");
        photos.forEach(p => data.append("images", p.file));

        setBusy(true);
        try {
            const path = kind === "lost" ? "/reports/lost" : kind === "found" ? "/reports/found" : "/desk/items";
            const result = await api(path, { method: "POST", form: data });
            if (onDone) onDone(result);
            else navigate(`/reports/${result.report.id}`, { state: { created: result.message } });
        } catch (err) {
            setError(err);
            window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
        } finally {
            setBusy(false);
        }
    };

    const suggestions = check && [
        check.color && form.color !== check.color && ["color", check.color, "Colour"],
        check.brand && form.brand !== check.brand && ["brand", check.brand, "Brand"],
        check.category && form.category !== check.category && ["category", check.category, "Category"]
    ].filter(Boolean);

    return (
        <div className="content report-content">
            <div className="report-heading">
                <span className="report-eyebrow">{copy.eyebrow}</span>
                <h1>{copy.title}</h1>
                <p>{copy.hint}</p>
                {!fixedKind && (
                    <div className="tabs">
                        <Link className={kind === "lost" ? "chosen" : ""} to="/report/lost">I lost something</Link>
                        <Link className={kind === "found" ? "chosen" : ""} to="/report/found">I found something</Link>
                    </div>
                )}
            </div>

            <form className="report-form" onSubmit={submit} noValidate={false}>
                <section className="report-section">
                    <div className="section-number">01</div>
                    <div className="report-section-content">
                        <h2>Photos</h2>
                        <p className="section-description">{kind === "lost" ? "Optional, but a photo of the item (or one like it) improves matching." : "Required. Clear, bright photos; ID cards are blurred automatically."} Up to 5; large photos are made smaller before upload.</p>
                        <label className="upload-area">
                            <span className="upload-icon">↑</span>
                            <strong>Click to add photos</strong>
                            <small>JPG, PNG or WEBP</small>
                            <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={pick} />
                        </label>
                        {photos.length > 0 && (
                            <div className="photo-checks">
                                {photos.map((p, i) => (
                                    <figure key={p.preview} className={`photo-check ${p.status}`}>
                                        <img src={p.preview} alt={`Photo ${i + 1}`} />
                                        <figcaption>{p.status === "checking" ? "Checking…" : p.status === "bad" ? p.note : "✓ Looks good"}</figcaption>
                                        <button type="button" className="icon-button" aria-label="Remove photo" onClick={() => remove(p)}>✕</button>
                                    </figure>
                                ))}
                            </div>
                        )}
                        {suggestions?.length > 0 && (
                            <div className="note suggestion">
                                <b>From your photo:</b>
                                {suggestions.map(([field, value, label]) => (
                                    <button type="button" key={field} className="chip" onClick={() => applySuggestion(field, value)}>{label}: {value} — use</button>
                                ))}
                            </div>
                        )}
                    </div>
                </section>

                <section className="report-section">
                    <div className="section-number">02</div>
                    <div className="report-section-content">
                        <h2>The item</h2>
                        <div className="report-grid">
                            <div className="report-field full-width">
                                <label htmlFor="itemName">Item name *</label>
                                <input id="itemName" name="itemName" value={form.itemName} onChange={change} placeholder="Wireless headphones" required maxLength={100} />
                            </div>
                            <div className="report-field">
                                <label htmlFor="category">Category *</label>
                                <select id="category" name="category" value={form.category} onChange={change} required>
                                    <option value="">Select category</option>
                                    {(categories.data?.categories || []).map(c => <option key={c.name} value={c.name}>{c.name}{c.is_high_value ? " (high value)" : ""}</option>)}
                                </select>
                            </div>
                            <div className="report-field">
                                <label htmlFor="color">Colour</label>
                                <input id="color" name="color" value={form.color} onChange={change} placeholder="Black" maxLength={50} />
                            </div>
                            <div className="report-field">
                                <label htmlFor="brand">Brand</label>
                                <input id="brand" name="brand" value={form.brand} onChange={change} placeholder="Sony" maxLength={50} />
                            </div>
                            <div className="report-field full-width">
                                <label htmlFor="description">Description *</label>
                                <textarea id="description" name="description" value={form.description} onChange={change} rows={4} required minLength={10} maxLength={1000} placeholder="What does it look like? Size, condition, what is attached to it…" />
                            </div>
                        </div>
                    </div>
                </section>

                <section className="report-section">
                    <div className="section-number">03</div>
                    <div className="report-section-content">
                        <h2>{copy.where}</h2>
                        <div className="report-grid">
                            <div className="report-field">
                                <label htmlFor="building">Building *</label>
                                <select id="building" name="building" value={form.building} onChange={change} required>
                                    <option value="">Select building</option>
                                    {BUILDINGS.map(b => <option key={b}>{b}</option>)}
                                </select>
                            </div>
                            <div className="report-field">
                                <label htmlFor="floor">Floor</label>
                                <select id="floor" name="floor" value={form.floor} onChange={change}>
                                    <option value="">Select floor</option>
                                    {FLOORS.map(f => <option key={f}>{f}</option>)}
                                </select>
                            </div>
                            <div className="report-field">
                                <label htmlFor="location">Exact spot</label>
                                <input id="location" name="location" value={form.location} onChange={change} placeholder="Reading area, 2nd row" maxLength={150} />
                            </div>
                            <div className="report-field">
                                <label htmlFor="eventDate">Date *</label>
                                <input id="eventDate" type="date" name="eventDate" value={form.eventDate} onChange={change} required max={today()} />
                            </div>
                            <div className="report-field">
                                <label htmlFor="timeFrom">From (time)</label>
                                <input id="timeFrom" type="time" name="timeFrom" value={form.timeFrom} onChange={change} />
                            </div>
                            <div className="report-field">
                                <label htmlFor="timeTo">To (time)</label>
                                <input id="timeTo" type="time" name="timeTo" value={form.timeTo} onChange={change} />
                            </div>
                        </div>
                    </div>
                </section>

                <section className="report-section">
                    <div className="section-number">04</div>
                    <div className="report-section-content">
                        <h2>Privacy & custody</h2>
                        <div className="report-field full-width hidden-detail">
                            <label htmlFor="hiddenDetail">{kind === "lost" ? "Hidden detail only you know" : "A detail only the owner would know"}</label>
                            <p>{kind === "lost"
                                ? "Stored encrypted and never shown publicly. It helps the security officer confirm the item is yours."
                                : "Something you noticed that is NOT in the description (a scratch, a sticker, what is inside). Claimants must describe it."}</p>
                            <input id="hiddenDetail" name="hiddenDetail" value={form.hiddenDetail} onChange={change} maxLength={300} placeholder="A small X-shaped scratch on the left side…" />
                        </div>
                        {kind === "found" && (
                            <div className="report-field full-width">
                                <label>Where is the item now?</label>
                                <div className="choice-row">
                                    <label className={`choice ${form.custody === "with_finder" ? "chosen" : ""}`}>
                                        <input type="radio" name="custody" value="with_finder" checked={form.custody === "with_finder"} onChange={change} />
                                        I am keeping it <small>You hand it over with QR codes</small>
                                    </label>
                                    <label className={`choice ${form.custody === "at_desk" ? "chosen" : ""}`}>
                                        <input type="radio" name="custody" value="at_desk" checked={form.custody === "at_desk"} onChange={change} />
                                        I left it at the security desk <small>The desk hands it over</small>
                                    </label>
                                </div>
                            </div>
                        )}
                        {kind === "desk" && (
                            <div className="report-field">
                                <label htmlFor="shelf">Shelf location *</label>
                                <input id="shelf" name="shelf" value={form.shelf} onChange={change} placeholder="Shelf A-3" required maxLength={50} pattern="[A-Za-z0-9 ._/\-]{1,50}" />
                            </div>
                        )}
                    </div>
                </section>

                {error && <ErrorNote error={error} />}

                <div className="report-actions">
                    <button type="button" className="cancel-report" onClick={() => navigate(-1)}>Cancel</button>
                    <button type="submit" className="submit-report" disabled={busy || photos.some(p => p.status === "checking")}>{busy ? "Saving…" : `${copy.submit} →`}</button>
                </div>
            </form>
        </div>
    );
}
