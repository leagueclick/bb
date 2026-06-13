import { useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { Logo } from "./Logo";
import { SearchBar } from "./SearchBar";

interface User {
  id: string;
  username: string;
}

function fmtTimer(sec: number) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return [h, m, s].map((n) => String(n).padStart(2, "0")).join(":");
}

interface HeaderProps {
  user: User | null;
  session: number;
  onLogout: () => void;
}

export function Header({ user, session, onLogout }: HeaderProps) {
  const [menu, setMenu] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const isSearchPage = location.pathname === "/search";

  return (
    <header className="bb-header">
      <div className="bb-wrap bb-header-inner">
        <Logo size={22} link />
        {!isSearchPage && (
          <div className="bb-header-search">
            <SearchBar size="sm" onSubmit={(q) => q && navigate(`/search?q=${encodeURIComponent(q)}`)} />
          </div>
        )}
        <div className="bb-header-right">
          <div className="bb-session" title="Session length">
            <span className="bb-session-dot" />
            <span className="bb-session-time">{fmtTimer(session)}</span>
          </div>
          <div className="bb-sep" />
          {user ? (
            <div className="bb-user" onClick={() => setMenu((m) => !m)}>
              <span className="bb-user-name">{user.username}</span>
              <svg width="11" height="11" viewBox="0 0 12 12" className="bb-user-caret">
                <path d="M2 4l4 4 4-4" stroke="currentColor" strokeWidth="1.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {menu && (
                <div className="bb-menu" onClick={(e) => e.stopPropagation()}>
                  <Link to="/list" onClick={() => setMenu(false)}>My list</Link>
                  <button onClick={() => { setMenu(false); onLogout(); }}>Log out</button>
                </div>
              )}
            </div>
          ) : (
            <Link to="/login" className="bb-link-btn">Log in</Link>
          )}
        </div>
      </div>
    </header>
  );
}
