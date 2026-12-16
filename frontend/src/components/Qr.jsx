// QR code display + camera scanner for the handover tokens (FR 13.3, 13.4).
import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";

export function QrImage({ value, size = 240 }) {
    const [src, setSrc] = useState(null);
    useEffect(() => {
        if (value) QRCode.toDataURL(value, { width: size, margin: 1, errorCorrectionLevel: "M" }).then(setSrc);
    }, [value, size]);
    return src ? <img className="qr-image" src={src} width={size} height={size} alt="Handover QR code" /> : <div className="qr-image placeholder" style={{ width: size, height: size }} />;
}

// Uses the browser's BarcodeDetector where available (Chrome, Edge, Android);
// the code can always be typed or pasted instead.
export function QrScanner({ onCode, busy }) {
    const video = useRef(null);
    const handler = useRef(onCode);
    useEffect(() => { handler.current = onCode; }, [onCode]);
    const [camera, setCamera] = useState(false);
    const [error, setError] = useState(null);
    const [text, setText] = useState("");
    const supported = typeof window !== "undefined" && "BarcodeDetector" in window;

    useEffect(() => {
        if (!camera) return undefined;
        let stream;
        let stopped = false;
        let timer;

        (async () => {
            try {
                stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
                video.current.srcObject = stream;
                await video.current.play();
                const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
                const tick = async () => {
                    if (stopped) return;
                    try {
                        const codes = await detector.detect(video.current);
                        if (codes[0]?.rawValue) {
                            setCamera(false);
                            handler.current(codes[0].rawValue);
                            return;
                        }
                    } catch { /* frame not ready */ }
                    timer = setTimeout(tick, 300);
                };
                tick();
            } catch {
                setError("Could not open the camera. Type the code under the QR instead.");
                setCamera(false);
            }
        })();

        return () => {
            stopped = true;
            clearTimeout(timer);
            stream?.getTracks().forEach(t => t.stop());
        };
    }, [camera]);

    return (
        <div className="scanner">
            {camera ? (
                <div className="scanner-video">
                    <video ref={video} muted playsInline />
                    <button className="small-outline" onClick={() => setCamera(false)}>Stop camera</button>
                </div>
            ) : supported && (
                <button className="primary-button" type="button" onClick={() => { setError(null); setCamera(true); }}>📷 Scan with camera</button>
            )}
            {error && <p className="muted small">{error}</p>}
            <form className="scanner-manual" onSubmit={e => { e.preventDefault(); if (text.trim()) onCode(text.trim()); }}>
                <input value={text} onChange={e => setText(e.target.value)} placeholder="…or paste the code (FI1.…)" aria-label="Handover code" />
                <button className="small-outline" disabled={busy || !text.trim()}>Submit code</button>
            </form>
        </div>
    );
}
