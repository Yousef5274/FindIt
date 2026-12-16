// API client: every call to the backend goes through here.
// The backend address comes from VITE_API_URL (see .env.example).
const API = (import.meta.env.VITE_API_URL || "http://localhost:5000/api").replace(/\/$/, "");
export const API_ORIGIN = new URL(API).origin;

const TOKEN_KEY = "findit_token";

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = token => (token ? localStorage.setItem(TOKEN_KEY, token) : localStorage.removeItem(TOKEN_KEY));

export class ApiError extends Error {
    constructor(status, message, errors) {
        super(message);
        this.status = status;
        this.errors = errors || [];
    }
}

function headers(extra = {}) {
    const token = getToken();
    return token ? { ...extra, Authorization: `Bearer ${token}` } : extra;
}

// api("/reports", { method: "POST", body: {...} })   JSON
// api("/reports/lost", { method: "POST", form })      multipart (photos)
export async function api(path, { method = "GET", body, form, query } = {}) {
    const url = new URL(API + path);
    Object.entries(query || {}).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, value);
    });

    let response;
    try {
        response = await fetch(url, {
            method,
            headers: headers(body ? { "Content-Type": "application/json" } : {}),
            body: form || (body ? JSON.stringify(body) : undefined)
        });
    } catch {
        throw new ApiError(0, "Cannot reach the FindIt server. Check your connection and try again.");
    }

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        // the session ended (logout elsewhere, role change, idle timeout)
        if (response.status === 401 && getToken() && path !== "/auth/login") {
            setToken(null);
            window.dispatchEvent(new Event("findit:signed-out"));
        }

        const fieldErrors = data.errors?.map(e => e.msg || e.message).filter(Boolean);
        // 413 comes from the hosting itself (over 4.5 MB per request), without a JSON body
        const fallback = response.status === 413 ? "The upload is too large. Use fewer or smaller photos." : "Something went wrong.";
        throw new ApiError(response.status, data.message || fieldErrors?.[0] || fallback, fieldErrors);
    }

    return data;
}

// Public photo URLs are stored as /uploads/...; old demo photos are full URLs.
export const fileUrl = url => (!url ? null : /^https?:/.test(url) ? url : API_ORIGIN + url);

// Protected files (original ID photos, dispute evidence) need the token: load them as blobs.
export async function blobUrl(path) {
    const response = await fetch(API + path, { headers: headers() });
    if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new ApiError(response.status, data.message || "Could not open the file.");
    }
    return URL.createObjectURL(await response.blob());
}

export async function download(path, query) {
    const url = new URL(API + path);
    Object.entries(query || {}).forEach(([key, value]) => value && url.searchParams.set(key, value));
    const response = await fetch(url, { headers: headers() });

    if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new ApiError(response.status, data.message || "Download failed.");
    }

    const name = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") || "")?.[1] || "findit-export";
    const link = document.createElement("a");
    link.href = URL.createObjectURL(await response.blob());
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 2000);
}
