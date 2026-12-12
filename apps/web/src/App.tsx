import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { CalendarDays, Clock3, Eye, EyeOff, LayoutDashboard, Link2, MessageCircle, Plus, Settings, Youtube, Sparkles } from "lucide-react";
import Dashboard from "./components/Dashboard";
import LegalPage from "./components/LegalPage";
import { isSupabaseConfigured, setRememberSession, supabase } from "./lib/supabase";

const nav = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "AI Studio", icon: Sparkles },
  { label: "Schedule", icon: CalendarDays },
  { label: "Connections", icon: Link2 },
  { label: "Settings", icon: Settings }
];

function App() {
  const [databaseStatus, setDatabaseStatus] = useState<"checking" | "connected" | "offline" | "missing">(
    isSupabaseConfigured ? "checking" : "missing"
  );
  const [session, setSession] = useState<Session | null>(null);
  const [activePage, setActivePage] = useState<"overview" | "ai">("overview");
  const [sessionReady, setSessionReady] = useState(false);
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signup");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [googleLoading, setGoogleLoading] = useState(false);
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

    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setSessionReady(true); });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setSessionReady(true);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    setAuthMessage("");
    setRememberSession(rememberMe);
    const result = authMode === "signup"
      ? await supabase.auth.signUp({ email, password })
      : await supabase.auth.signInWithPassword({ email, password });

    if (result.error) {
      if (result.error.message.toLowerCase().includes("email not confirmed")) {
        setAuthMessage("Email confirmation is still enabled in Supabase. Disable Confirm Email in Authentication settings to allow immediate sign-in.");
      } else {
        setAuthMessage(result.error.message);
      }
      return;
    }
    if (authMode === "signup" && !result.data.session) {
      setAuthMessage("Account created, but Supabase is still requiring email confirmation. Disable Confirm Email in Supabase to enable immediate access.");
    } else {
      setAuthMessage(authMode === "signup" ? "Account created. You're signed in." : "Signed in successfully.");
    }
  }


  async function handleGoogleSignIn() {
    if (!supabase) {
      setAuthMessage("Authentication is not configured yet.");
      return;
    }
    setGoogleLoading(true);
    setAuthMessage("");
    setRememberSession(true);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: window.location.origin,
        queryParams: { access_type: "offline", prompt: "select_account" },
      },
    });
    if (error) {
      setAuthMessage(error.message);
      setGoogleLoading(false);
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

  const legalPath = window.location.pathname.endsWith("/") ? window.location.pathname.slice(0, -1) : window.location.pathname;
  if (legalPath === "/privacy" || legalPath === "/terms") {
    return <LegalPage type={legalPath === "/privacy" ? "privacy" : "terms"} />;
  }

  if (!sessionReady) {
    return <div className="auth-loading"><span className="brand-mark">M</span><p>Preparing your workspace…</p></div>;
  }

  if (!session) {
    return (
      <main className="auth-screen">
        <div className="auth-glow auth-glow-one" /><div className="auth-glow auth-glow-two" />
        <header className="auth-header">
          <a className="brand" href="#"><span className="brand-mark">M</span><span>metro<span className="brand-light">schedule</span></span></a>
          <span className="auth-beta">PRIVATE BETA</span>
        </header>
        <section className="auth-layout">
          <div className="auth-intro">
            <p className="eyebrow">YOUR YOUTUBE WORKSPACE</p>
            <h1>Publish with a plan.<br /><span>Grow with clarity.</span></h1>
            <p className="auth-description">Plan your uploads, understand your channel and keep your publishing schedule moving — all from one workspace.</p>
            <div className="auth-feature-list">
              <div><span className="feature-check">✓</span><span><strong>One clear schedule</strong><small>Keep upcoming videos organised.</small></span></div>
              <div><span className="feature-check">✓</span><span><strong>Useful channel insights</strong><small>Understand what is working.</small></span></div>
              <div><span className="feature-check">✓</span><span><strong>WhatsApp-ready workflow</strong><small>Manage your plan from chat as features roll out.</small></span></div>
            </div>
          </div>
          <section className="auth-card">
            <div className="auth-card-top"><span className="auth-card-icon"><Youtube size={20}/></span><span className="auth-card-note">FREE BETA ACCESS</span></div>
            <h2>{authMode === "signup" ? "Create your account" : "Welcome back"}</h2>
            <p className="auth-card-subtitle">{authMode === "signup" ? "Enter your email and password to get started." : "Enter your email and password to continue."}</p>
            <button className="google-auth-button" type="button" onClick={handleGoogleSignIn} disabled={googleLoading}>
              <span className="google-g">G</span>{googleLoading ? "Redirecting to Google…" : "Continue with Google"}
            </button>
            <div className="auth-divider"><span>OR CONTINUE WITH EMAIL</span></div>
            <form className="auth-page-form" onSubmit={handleAuth}>
              <label htmlFor="auth-email">Email address</label>
              <input id="auth-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" autoComplete="email" required />
              <div className="password-label"><label htmlFor="auth-password">Password</label>{authMode === "signup" && <span>At least 8 characters</span>}</div>
              <div className="password-input-wrap"><input id="auth-password" type={showPassword ? "text" : "password"} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" autoComplete={authMode === "signup" ? "new-password" : "current-password"} minLength={8} required /><button className="password-visibility" type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? "Hide password" : "Show password"} title={showPassword ? "Hide password" : "Show password"}>{showPassword ? <EyeOff size={17}/> : <Eye size={17}/>}</button></div>
              {authMode === "signin" && <label className="remember-row"><input type="checkbox" checked={rememberMe} onChange={(event) => setRememberMe(event.target.checked)} /> <span>Remember me</span></label>}
              <button className="button auth-submit" type="submit">{authMode === "signup" ? "Create account" : "Sign in"} <span>→</span></button>
            </form>
            {authMessage && <p className="auth-message auth-page-message" role="status">{authMessage}</p>}
            <div className="auth-switch">{authMode === "signup" ? "Already have an account?" : "New to MetroSchedule?"} <button type="button" onClick={() => { setAuthMode(authMode === "signup" ? "signin" : "signup"); setAuthMessage(""); }}>{authMode === "signup" ? "Sign in" : "Create an account"}</button></div>
            <p className="auth-terms">Only connect YouTube channels you own or are authorised to manage.</p>
          </section>
        </section>
        <footer className="auth-footer">METROSCHEDULE <span>·</span> YOUR CHANNEL. YOUR SCHEDULE. JUST WHATSAPP.<nav className="auth-legal-links"><a href="/privacy">Privacy Policy</a><a href="/terms">Terms of Service</a></nav></footer>
      </main>
    );
  }

  return <Dashboard session={session} databaseStatus={databaseStatus} youtubeResult={youtubeResult}/>;
}
export default App;
