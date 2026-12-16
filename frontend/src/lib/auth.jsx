// Who is signed in. The token lives in localStorage; the user comes from GET /auth/me.
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, getToken, setToken } from "./api.js";

const AuthContext = createContext(null);

export const ROLE_LABEL = { student: "Student", guard: "Security Officer", supervisor: "Security Supervisor" };
export const isStaff = user => user?.role === "guard" || user?.role === "supervisor";
export const isSupervisor = user => user?.role === "supervisor";

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null);
    const [ready, setReady] = useState(!getToken());

    const refresh = useCallback(async () => {
        if (!getToken()) {
            setUser(null);
            setReady(true);
            return null;
        }
        try {
            const data = await api("/auth/me");
            setUser(data.user);
            return data.user;
        } catch {
            setToken(null);
            setUser(null);
            return null;
        } finally {
            setReady(true);
        }
    }, []);

    useEffect(() => {
        refresh();
        const signedOut = () => setUser(null);
        window.addEventListener("findit:signed-out", signedOut);
        return () => window.removeEventListener("findit:signed-out", signedOut);
    }, [refresh]);

    const signIn = async (email, password) => {
        const data = await api("/auth/login", { method: "POST", body: { email, password } });
        setToken(data.token);
        return refresh();
    };

    const register = async form => {
        const data = await api("/auth/register", { method: "POST", body: form });
        setToken(data.token);
        return refresh();
    };

    const signOut = async () => {
        await api("/auth/logout", { method: "POST" }).catch(() => {});
        setToken(null);
        setUser(null);
    };

    return (
        <AuthContext.Provider value={{ user, ready, signIn, register, signOut, refresh, setUser }}>
            {children}
        </AuthContext.Provider>
    );
}

export const useAuth = () => useContext(AuthContext);
