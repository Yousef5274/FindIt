// useApi("/reports/mine") -> { data, error, loading, reload }
import { useCallback, useEffect, useState } from "react";
import { api } from "./api.js";

export function useApi(path, query) {
    const [state, setState] = useState({ data: null, error: null, loading: Boolean(path) });
    const key = JSON.stringify(query || {});

    const load = useCallback(async (quiet = false) => {
        if (!path) return;
        if (!quiet) setState(s => ({ ...s, loading: true, error: null }));
        try {
            const data = await api(path, { query: JSON.parse(key) });
            setState({ data, error: null, loading: false });
        } catch (error) {
            setState(s => ({ data: s.data, error, loading: false }));
        }
    }, [path, key]);

    useEffect(() => {
        load();
    }, [load]);

    return { ...state, reload: load };
}

// Runs an action (POST/PATCH...) and keeps its busy/error/success state.
export function useAction() {
    const [state, setState] = useState({ busy: false, error: null, message: null });

    const run = useCallback(async (fn, successMessage) => {
        setState({ busy: true, error: null, message: null });
        try {
            const result = await fn();
            setState({ busy: false, error: null, message: successMessage === undefined ? result?.message || null : successMessage });
            return result;
        } catch (error) {
            setState({ busy: false, error, message: null });
            return null;
        }
    }, []);

    const clear = useCallback(() => setState({ busy: false, error: null, message: null }), []);

    return { ...state, run, clear };
}
