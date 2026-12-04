import { useEffect, useState } from "react";
import { CalendarDays, Clock3, LayoutDashboard, Link2, MessageCircle, Plus, Settings, Youtube } from "lucide-react";
import { isSupabaseConfigured } from "./lib/supabase";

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

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const url = import.meta.env.VITE_SUPABASE_URL as string;
    const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;
    fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } })
      .then((response) => setDatabaseStatus(response.ok ? "connected" : "offline"))
      .catch(() => setDatabaseStatus("offline"));
  }, []);

  return (
    <div className="shell">
      <aside className="sidebar">
        <a className="brand" href="#"><span className="brand-mark">M</span><span>metro<span className="brand-light">schedule</span></span></a>
        <div className="workspace-label">WORKSPACE</div>
        <nav>{nav.map(({ label, icon: Icon, active }) => <a className={active ? "nav-link active" : "nav-link"} href="#" key={label}><Icon size={18}/>{label}</a>)}</nav>
        <div className="sidebar-bottom"><div className="help-card"><div className="help-icon"><MessageCircle size={18}/></div><strong>Schedule by chat</strong><p>Connect WhatsApp to manage your publishing calendar with messages.</p><button className="button button-small">Connect WhatsApp</button></div><div className="profile"><div className="avatar">M</div><div><strong>My workspace</strong><span>Free beta</span></div></div></div>
      </aside>
      <main className="main">
        <header className="topbar"><div className="breadcrumb">Workspace <span>/</span> Overview</div><div className="top-actions"><span className="beta-pill">BETA</span><span className="date-label">{databaseStatus === "connected" ? "Database connected" : databaseStatus === "checking" ? "Connecting database…" : databaseStatus === "missing" ? "Database not configured" : "Database unavailable"}</span><div className="avatar small">M</div></div></header>
        <section className="content">
          <div className="welcome-row"><div><p className="eyebrow">YOUR PUBLISHING HQ</p><h1>Good afternoon.</h1><p className="muted">Your next video is one plan away. Let's get it scheduled.</p></div><button className="button"><Plus size={17}/> Schedule a video</button></div>
          <div className="connect-banner"><div className="youtube-icon"><Youtube size={25}/></div><div className="banner-copy"><strong>Connect your YouTube channel</strong><p>Link your channel to start planning and scheduling video releases.</p></div><button className="button button-outline">Connect channel <Link2 size={15}/></button></div>
          <div className="section-heading"><div><h2>At a glance</h2><p className="muted">Your publishing activity</p></div><span className="date-label">This month</span></div>
          <div className="stats-grid"><article className="stat-card"><span>Scheduled videos</span><strong>—</strong><small>Connect YouTube to get started</small></article><article className="stat-card"><span>Published this month</span><strong>—</strong><small>Your recent uploads will appear here</small></article><article className="stat-card"><span>Next publish</span><strong className="stat-empty">Nothing yet</strong><small><Clock3 size={13}/> Your upcoming release</small></article></div>
          <div className="section-heading schedule-heading"><div><h2>Upcoming schedule</h2><p className="muted">Your next scheduled YouTube releases</p></div><a href="#">View calendar <span>→</span></a></div>
          <div className="empty-state"><div className="empty-icon"><CalendarDays size={25}/></div><h3>Your calendar is clear</h3><p>Once you schedule a video, it will show up here. Connect your YouTube channel to begin.</p><button className="button button-outline"> <Plus size={16}/> Create your first schedule</button></div>
          <footer>METROSCHEDULE <span>·</span> YOUR CHANNEL. YOUR SCHEDULE. JUST WHATSAPP.</footer>
        </section>
      </main>
    </div>
  );
}
export default App;
