import { useState, useEffect, useRef, useCallback } from "react";
import { Routes, Route, useLocation } from "react-router-dom";
import { Header } from "./components/Header";
import { Footer } from "./components/Footer";
import { Landing } from "./pages/Landing";
import { LoginPage } from "./pages/LoginPage";
import { CategoryPage } from "./pages/CategoryPage";
import { VideoPage } from "./pages/VideoPage";
import { MyList } from "./pages/MyList";
import { SearchPage } from "./pages/SearchPage";
import { api } from "./api";
import { AgeGate } from "./components/AgeGate";
import "./bb.css";

interface User {
  id: string;
  username: string;
}

const STORAGE_KEY = "bb_user";

function useUser() {
  const [user, setUser] = useState<User | null>(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored ? JSON.parse(stored) : null;
  });

  const login = (u: User) => {
    setUser(u);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(u));
  };

  const logout = () => {
    setUser(null);
    localStorage.removeItem(STORAGE_KEY);
  };

  return { user, login, logout };
}

const SESSION_KEY = "bb_session";
const SESSION_EXPIRY_MS = 60 * 60 * 1000; // 1 hour

function useSession(active: boolean) {
  const [seconds, setSeconds] = useState(0);
  const elapsedRef = useRef(0);
  const resumedAtRef = useRef<number | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const resetSession = useCallback(() => {
    elapsedRef.current = 0;
    resumedAtRef.current = Date.now();
    setSeconds(0);
  }, []);

  const flush = useCallback(() => {
    if (resumedAtRef.current != null) {
      elapsedRef.current += Math.floor(
        (Date.now() - resumedAtRef.current) / 1000
      );
      resumedAtRef.current = null;
    }
  }, []);

  const persist = useCallback(() => {
    localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({
        elapsed: elapsedRef.current,
        resumedAt: resumedAtRef.current,
        lastSeen: Date.now(),
      })
    );
  }, []);

  const startInterval = useCallback(() => {
    if (intervalRef.current != null) return;
    intervalRef.current = setInterval(() => {
      const now = Date.now();
      const display =
        elapsedRef.current +
        (resumedAtRef.current != null
          ? Math.floor((now - resumedAtRef.current) / 1000)
          : 0);
      setSeconds(display);
      persist();
    }, 1000);
  }, [persist]);

  const stopInterval = useCallback(() => {
    if (intervalRef.current != null) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!active) {
      stopInterval();
      localStorage.removeItem(SESSION_KEY);
      elapsedRef.current = 0;
      resumedAtRef.current = null;
      setSeconds(0);
      return;
    }

    // Restore or initialize session
    const stored = localStorage.getItem(SESSION_KEY);
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        const lastSeen = parsed.lastSeen ?? 0;
        if (Date.now() - lastSeen > SESSION_EXPIRY_MS) {
          // Session expired — start fresh
          resetSession();
        } else {
          elapsedRef.current = parsed.elapsed ?? 0;
          resumedAtRef.current = Date.now();
          setSeconds(elapsedRef.current);
        }
      } catch {
        resetSession();
      }
    } else {
      resetSession();
    }
    persist();

    // Only start interval if tab is currently visible
    if (!document.hidden) {
      startInterval();
    }

    const onVisibility = () => {
      if (document.hidden) {
        flush();
        stopInterval();
        persist();
      } else {
        // Check if session expired while tab was hidden
        const raw = localStorage.getItem(SESSION_KEY);
        if (raw) {
          try {
            const parsed = JSON.parse(raw);
            if (Date.now() - (parsed.lastSeen ?? 0) > SESSION_EXPIRY_MS) {
              resetSession();
              persist();
              startInterval();
              return;
            }
          } catch {
            // fall through
          }
        }
        resumedAtRef.current = Date.now();
        persist();
        startInterval();
      }
    };

    const onBeforeUnload = () => {
      flush();
      persist();
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("beforeunload", onBeforeUnload);

    return () => {
      stopInterval();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [active, flush, persist, resetSession, startInterval, stopInterval]);

  return seconds;
}

const GATE_KEY = "bb_age_gate";

export function App() {
  const { user, login, logout } = useUser();
  const session = useSession(true);
  const location = useLocation();
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [gateAccepted, setGateAccepted] = useState(
    () => localStorage.getItem(GATE_KEY) === "1"
  );

  // Load liked IDs on user change
  useEffect(() => {
    if (user) {
      api.getUserLikes(user.id).then((vids) => {
        setLikedIds(new Set(vids.map((v) => v.id)));
      });
    } else {
      setLikedIds(new Set());
    }
  }, [user]);

  const toggleLike = useCallback((videoId: string) => {
    setLikedIds((prev) => {
      const next = new Set(prev);
      if (next.has(videoId)) next.delete(videoId);
      else next.add(videoId);
      return next;
    });
  }, []);

  const isLoginPage = location.pathname === "/login";

  if (!gateAccepted) {
    return (
      <AgeGate
        onAccept={() => {
          localStorage.setItem(GATE_KEY, "1");
          setGateAccepted(true);
        }}
      />
    );
  }

  return (
    <div className="bb-app">
      {!isLoginPage && <Header user={user} session={session} onLogout={logout} />}
      <main className="bb-main">
        <div className={"bb-wrap" + (isLoginPage ? " bb-wrap-auth" : "")}>
          <Routes>
            <Route path="/" element={<Landing user={user} likedIds={likedIds} />} />
            <Route path="/login" element={<LoginPage onLogin={login} />} />
            <Route path="/category/:name" element={<CategoryPage />} />
            <Route path="/video/:id" element={<VideoPage user={user} likedIds={likedIds} onToggleLike={toggleLike} />} />
            <Route path="/list" element={<MyList user={user} onToggleLike={toggleLike} />} />
            <Route path="/search" element={<SearchPage />} />
          </Routes>
        </div>
      </main>
      {!isLoginPage && <Footer />}
    </div>
  );
}
