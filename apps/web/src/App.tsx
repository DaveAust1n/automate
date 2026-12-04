import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { CalendarDays, Clock3, LayoutDashboard, Link2, MessageCircle, Plus, Settings, Youtube } from "lucide-react";
import { isSupabaseConfigured, supabase } from "./lib/supabase";

const nav = [
  { label: "Overview", icon: LayoutDashboard, active: true },
  { label: "Schedule", icon: CalendarDays },
  { label: "Connections", icon: Link2 },
  { label: "Settings", icon: Settings }
];

function App() {
  const [databaseStatus, setDatabaseStatus] = useState<"checking" | "connected" | "offline" | "missing">(
    isSupabaseConfigured ? "checking" : "missing"
  );
  const [session, setSession] = useState<Session | null>(null);
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signup");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authMessage, setAuthMessage] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [connectionMessage, setConnectionMessage] = useState("");

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    const url = import.meta.env.VITE_SUPABASE_URL as string;
    const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;
    fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } })
      .then((response) => setDatabaseStatus(response.ok ? "connected" : "offline"))
      .catch(() => setDatabaseStatus("offline"));

    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    setAuthMessage("");
    const result = authMode === "signup"
      ? await supabase.auth.signUp({ email, password })
      : await supabase.auth.signInWithPassword({ email, password });

    if (result.error) {
      setAuthMessage(result.error.message);
      return;
    }
    if (authMode === "signup" && !result.data.session) {
      setAuthMessage("Account created. Check your email to confirm your address, then sign in.");
    } else {
      setAuthMessage("Signed in successfully.");
    }
  }

  async function connectYouTube() {
    if (!session?.access_token) {
      setConnectionMessage("Sign in to MetroSchedule first.");
      return;
    }
    const apiUrl = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "");
    if (!apiUrl) {
      setConnectionMessage("The API service URL has not been configured yet.");
      return;
    }
    setConnecting(true);
    setConnectionMessage("");
    try {
      const response = await fetch(`${apiUrl}/auth/youtube/start`, {
        method: "POST",
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      const payload = await response.json() as { authorizationUrl?: string; error?: string };
      if (!response.ok || !payload.authorizationUrl) {
        throw new Error(payload.error ?? "Could not start YouTube connection.");
      }
      window.location.assign(payload.authorizationUrl);
    } catch (error) {
      setConnectionMessage(error instanceof Error ? error.message : "YouTube connection failed.");
      setConnecting(false);
    }
  }

  const youtubeResult = new URLSearchParams(window.location.search).get("youtube");

  return (
    <div className="shell">
      <aside className="sidebar">
        <a className="brand" href="#"><span className="brand-mark">M</span><span>metro<span className="brand-light">schedule</span></span></a>
        <div className="workspace-label">WORKSPACE</div>
        <nav>{nav.map(({ label, icon: Icon, active }) => <a className={active ? "nav-link active" : "nav-link"} href="#" key={label}><Icon size={18}/>{label}</a>)}</nav>
        <div className="sidebar-bottom"><div className="help-card"><div className="help-icon"><MessageCircle size={18}/></div><strong>Schedule by chat</strong><p>Connect WhatsApp to manage your publishing calendar with messages.</p><button className="button button-small">Connect WhatsApp</button></div><div className="profile"><div className="avatar">M</div><div><strong>{session?.user.email ?? "My workspace"}</strong><span>Free beta</span></div></div></div>
      </aside>
      <main className="main">
        <header className="topbar"><div className="breadcrumb">Workspace <span>/</span> Overview</div><div className="top-actions"><span className="beta-pill">BETA</span><span className="date-label">{databaseStatus === "connected" ? "Database connected" : databaseStatus === "checking" ? "Connecting database…" : databaseStatus === "missing" ? "Database not configured" : "Database unavailable"}</span><div className="avatar small">M</div></div></header>
        <section className="content">
          <div className="welcome-row"><div><p className="eyebrow">YOUR PUBLISHING HQ</p><h1>Good afternoon.</h1><p className="muted">Your next video is one plan away. Let's get it scheduled.</p></div><button className="button"><Plus size={17}/> Schedule a video</button></div>
          <div className="connect-banner"><div className="youtube-icon"><Youtube size={25}/></div><div className="banner-copy"><strong>{session ? "Connect your YouTube channel" : "Create your MetroSchedule account"}</strong><p>{session ? "Authorise your channel to load your videos and analytics." : "Sign in or create an account before connecting your YouTube channel."}</p></div>
            {session ? <button className="button button-outline" onClick={connectYouTube} disabled={connecting}>{connecting ? "Connecting…" : "Connect channel"} <Link2 size={15}/></button> :
              <form className="auth-form" onSubmit={handleAuth}>
                <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="Email address" autoComplete="email" required />
                <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Password (8+ characters)" autoComplete={authMode === "signup" ? "new-password" : "current-password"} minLength={8} required />
                <button className="button" type="submit">{authMode === "signup" ? "Create account" : "Sign in"}</button>
                <button className="auth-toggle" type="button" onClick={() => { setAuthMode(authMode === "signup" ? "signin" : "signup"); setAuthMessage(""); }}>{authMode === "signup" ? "Already registered? Sign in" : "New here? Create an account"}</button>
                {authMessage && <span className="auth-message">{authMessage}</span>}
              </form>}
            {connectionMessage && <p className="auth-message">{connectionMessage}</p>}
          </div>
          {youtubeResult && <p className="connection-result">{youtubeResult === "connected" ? "YouTube channel connected successfully." : `YouTube connection status: ${youtubeResult}. You can try again from this page.`}</p>}
          <div className="section-heading"><div><h2>At a glance</h2><p className="muted">Your publishing activity</p></div><span className="date-label">This month</span></div>
          <div className="stats-grid"><article className="stat-card"><span>Scheduled videos</span><strong>—</strong><small>Connect YouTube to get started</small></article><article className="stat-card"><span>Published this month</span><strong>—</strong><small>Your recent uploads will appear here</small></article><article className="stat-card"><span>Next publish</span><strong className="stat-empty">Nothing yet</strong><small><Clock3 size={13}/> Your upcoming release</small></article></div>
          <div className="section-heading schedule-heading"><div><h2>Upcoming schedule</h2><p className="muted">Your next scheduled YouTube releases</p></div><a href="#">View calendar <span>→</span></a></div>
          <div className="empty-state"><div className="empty-icon"><CalendarDays size={25}/></div><h3>Your calendar is clear</h3><p>Once you schedule a video, it will show up here. Connect your YouTube channel to begin.</p><button className="button button-outline"><Plus size={16}/> Create your first schedule</button></div>
          <footer>METROSCHEDULE <span>·</span> YOUR CHANNEL. YOUR SCHEDULE. JUST WHATSAPP.</footer>
        </section>
      </main>
    </div>
  );
}
export default App;
