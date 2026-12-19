import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { ArrowRight, BarChart3, CalendarDays, Check, ChevronRight, Eye, EyeOff, Menu, Moon, Play, ShieldCheck, Smartphone, Sparkles, Sun, Youtube, X } from "lucide-react";
import Dashboard from "./components/Dashboard";
import LegalPage from "./components/LegalPage";\nimport SharedConversation from "./components/SharedConversation";
import { isSupabaseConfigured, setRememberSession, supabase } from "./lib/supabase";

type Theme = "light" | "dark" | "system";
type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }> };
const getTheme = (user: Session["user"] | null): Theme => {
  const value = user?.user_metadata?.metroschedule_theme;
  return value === "dark" || value === "system" || value === "light" ? value : "light";
};
const isInstalled = () => window.matchMedia("(display-mode: standalone)").matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
function Brand() { return <a className="ms-brand" href="/" aria-label="MetroSchedule home"><img className="ms-brand-icon" src="/icons/icon.svg" alt="" aria-hidden="true"/><span>metro<span>schedule</span></span></a>; }
function ThemeChoice({value,onChange}:{value:Theme;onChange:(v:Theme)=>void}) {
  const choices:[Theme,string,string,typeof Sun][]=[["light","Light","Bright, clean workspace",Sun],["dark","Dark","A focused, low-light workspace",Moon],["system","System","Follow your device settings",Smartphone]];
  return <div className="ms-theme-options">{choices.map(([id,label,description,Icon])=><button type="button" key={id} onClick={()=>onChange(id)} className={value===id?"ms-theme-option selected":"ms-theme-option"} aria-pressed={value===id}><span className="ms-theme-preview"><Icon size={20}/></span><span><b>{label}</b><small>{description}</small></span><span className="ms-theme-check">{value===id&&<Check size={14}/>}</span></button>)}</div>;
}
function App() {
  const [databaseStatus,setDatabaseStatus]=useState<"checking"|"connected"|"offline"|"missing">(isSupabaseConfigured?"checking":"missing");
  const [session,setSession]=useState<Session|null>(null);
  const [sessionReady,setSessionReady]=useState(false);
  const [authMode,setAuthMode]=useState<"signin"|"signup">("signup");
  const [email,setEmail]=useState(""); const [password,setPassword]=useState(""); const [showPassword,setShowPassword]=useState(false);
  const [rememberMe,setRememberMe]=useState(true); const [googleLoading,setGoogleLoading]=useState(false); const [authMessage,setAuthMessage]=useState("");
  const [page,setPage]=useState<"home"|"auth">(()=>{try{return sessionStorage.getItem("metroschedule_google_auth_pending")==="true"?"auth":"home";}catch{return "home";}}); const [mobileMenu,setMobileMenu]=useState(false);
  const [theme,setTheme]=useState<Theme>("light"); const [onboardingStep,setOnboardingStep]=useState<"theme"|"install"|null>(null);
  const [installPrompt,setInstallPrompt]=useState<InstallPromptEvent|null>(null); const [installed,setInstalled]=useState(false); const [installBusy,setInstallBusy]=useState(false);
  useEffect(()=>{
    if(!isSupabaseConfigured||!supabase){setSessionReady(true);return;}
    const url=import.meta.env.VITE_SUPABASE_URL as string; const key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;
    fetch(`${url}/auth/v1/settings`,{headers:{apikey:key}}).then(r=>setDatabaseStatus(r.ok?"connected":"offline")).catch(()=>setDatabaseStatus("offline"));
    // Subscribe before reading the initial session so an OAuth SIGNED_IN event
    // cannot be overwritten by a slower getSession() response returning null.
    let authEventReceived = false;
    const {data:listener}=supabase.auth.onAuthStateChange((event,next)=>{
      authEventReceived = true;
      if(event==="SIGNED_IN" && next){
        let pending=false;
        try{pending=sessionStorage.getItem("metroschedule_google_auth_pending")==="true";sessionStorage.removeItem("metroschedule_google_auth_pending");}catch{}
        if(pending){setAuthMessage("Account successfully created. Opening your workspace…");setPage("auth");}
      }
      setSession(next);
      setSessionReady(true);
    });
    supabase.auth.getSession().then(({data,error})=>{
      if (error) console.error("Could not restore Supabase session:", error);
      if (!authEventReceived){
        setSession(data.session);
        if(data.session){try{if(sessionStorage.getItem("metroschedule_google_auth_pending")==="true"){sessionStorage.removeItem("metroschedule_google_auth_pending");setAuthMessage("Account successfully created. Opening your workspace…");}}catch{}}
      }
      setSessionReady(true);
    }).catch(error=>{
      console.error("Supabase session initialisation failed:", error);
      setSessionReady(true);
    });
    return ()=>listener.subscription.unsubscribe();
  },[]);
  useEffect(()=>{
    const capture=(event:Event)=>{event.preventDefault();setInstallPrompt(event as InstallPromptEvent);};
    const installedHandler=()=>{setInstalled(true);setInstallPrompt(null);};
    window.addEventListener("beforeinstallprompt",capture); window.addEventListener("appinstalled",installedHandler);
    setInstalled(isInstalled());
    if("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js").catch(()=>undefined);
    return ()=>{window.removeEventListener("beforeinstallprompt",capture);window.removeEventListener("appinstalled",installedHandler);};
  },[]);
  useEffect(()=>{
    if(!session)return;
    const saved=getTheme(session.user);setTheme(saved);
    const complete=session.user.user_metadata?.metroschedule_onboarding_complete===true;
    setOnboardingStep(complete?null:"theme");
    setInstalled(isInstalled()||session.user.user_metadata?.metroschedule_installed===true);
  },[session?.user.id]);
  useEffect(()=>{
    const media=window.matchMedia("(prefers-color-scheme: dark)");
    const apply=()=>{const resolved=theme==="system"?(media.matches?"dark":"light"):theme;document.documentElement.dataset.theme=resolved;document.documentElement.style.colorScheme=resolved;const meta=document.querySelector('meta[name="theme-color"]');meta?.setAttribute("content",resolved==="dark"?"#101827":"#f7f9fc");};
    apply();media.addEventListener("change",apply);return ()=>media.removeEventListener("change",apply);
  },[theme]);
  async function persistMetadata(data:Record<string,unknown>){
    if(!supabase)return false;
    const {data:updated,error}=await supabase.auth.updateUser({data});
    if(error){setAuthMessage(error.message);return false;}
    if(updated.user&&session)setSession({...session,user:updated.user});
    return true;
  }
  async function chooseTheme(value:Theme){
    setTheme(value);
    if(session&&supabase){const {data,error}=await supabase.auth.updateUser({data:{metroschedule_theme:value}});if(error)setAuthMessage("Theme selected for this session, but could not be saved: "+error.message);else if(data.user)setSession({...session,user:data.user});}
  }
  async function finishTheme(){if(!await persistMetadata({metroschedule_theme:theme,metroschedule_onboarding_step:"install"}))return;setOnboardingStep("install");}
  async function installApp(){
    if(installPrompt){setInstallBusy(true);try{await installPrompt.prompt();const choice=await installPrompt.userChoice;if(choice.outcome==="accepted"){setInstalled(true);setInstallPrompt(null);}}finally{setInstallBusy(false);}return;}
    if(isInstalled()){setInstalled(true);return;}
    if(/iphone|ipad|ipod/i.test(navigator.userAgent)){return;}
  }
  async function finishInstall(){
    const ok=await persistMetadata({metroschedule_theme:theme,metroschedule_installed:true,metroschedule_onboarding_complete:true,metroschedule_onboarding_step:null});
    if(ok)setOnboardingStep(null);
  }
  async function handleAuth(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(!supabase)return;setAuthMessage("");setRememberSession(rememberMe);
    const result=authMode==="signup"?await supabase.auth.signUp({email,password}):await supabase.auth.signInWithPassword({email,password});
    if(result.error){setAuthMessage(result.error.message.toLowerCase().includes("email not confirmed")?"Email confirmation is enabled in Supabase. Check your inbox to finish creating your account.":result.error.message);return;}
    if(authMode==="signup"&&!result.data.session){setAuthMessage("Account created. Check your email to confirm your address, then sign in.");return;}
    setAuthMessage("Account ready. Preparing your workspace…");
  }
  async function handleGoogle(){
    if(!supabase){setAuthMessage("Authentication is not configured.");return;}setGoogleLoading(true);setRememberSession(true);setAuthMessage("");
    try{sessionStorage.setItem("metroschedule_google_auth_pending","true");}catch{}
    const {error}=await supabase.auth.signInWithOAuth({provider:"google",options:{redirectTo:window.location.origin,queryParams:{access_type:"offline",prompt:"select_account"}}});
    if(error){try{sessionStorage.removeItem("metroschedule_google_auth_pending");}catch{}setAuthMessage(error.message);setGoogleLoading(false);}
  }
  if(window.location.pathname.replace(/\\/$/,"")==="/share")return <SharedConversation/>;\n  if (window.location.pathname.replace(/\/$/, "") === "/share") return <SharedConversation/>;\n  const youtubeResult=new URLSearchParams(window.location.search).get("youtube");
  const legalPath=window.location.pathname.replace(/\/$/,"");
  if(legalPath==="/privacy"||legalPath==="/terms")return <LegalPage type={legalPath==="/privacy"?"privacy":"terms"}/>;
  if(!sessionReady)return <div className="ms-boot"><Brand/><span>Preparing your workspace…</span></div>;
  if(session&&onboardingStep){
    const ios=/iphone|ipad|ipod/i.test(navigator.userAgent);
    const canInstall=Boolean(installPrompt);
    return <main className="ms-onboarding"><header><Brand/><span>ACCOUNT SETUP · {onboardingStep==="theme"?"01 / 02":"02 / 02"}</span></header><section className="ms-onboarding-card"><div className="ms-onboarding-progress"><i className={onboardingStep==="theme"?"active":""}/><i className={onboardingStep==="install"?"active":""}/></div>{onboardingStep==="theme"?<><span className="ms-kicker">MAKE IT YOURS</span><h1>Choose your workspace theme.</h1><p className="ms-lead">You can change this anytime in Settings.</p><ThemeChoice value={theme} onChange={chooseTheme}/><button className="ms-btn-primary ms-btn-wide" onClick={finishTheme}>Continue <ArrowRight size={17}/></button></>:<><span className="ms-onboarding-icon"><Smartphone size={25}/></span><span className="ms-kicker">YOUR WORKSPACE, ONE TAP AWAY</span><h1>Add MetroSchedule to your home screen.</h1><p className="ms-lead">Install the app for quick access and a focused, app-like experience.</p>{ios?<div className="ms-install-guide"><b>On iPhone or iPad</b><ol><li>Open this page in Safari.</li><li>Tap the Share button.</li><li>Choose <b>Add to Home Screen</b>, then tap Add.</li></ol></div>:canInstall?<button className="ms-btn-primary ms-btn-wide" onClick={installApp} disabled={installBusy}>{installBusy?"Opening install…":"Install MetroSchedule"} <ArrowRight size={17}/></button>:<div className="ms-install-guide"><b>Install from your browser</b><p>Open your browser menu and look for “Install app” or “Add to Home screen”. If this browser doesn't support installation, you can continue on the web.</p></div>}<button className="ms-btn-primary ms-btn-wide" onClick={finishInstall}>{installed?"Continue to workspace":ios?"I've added it — continue":canInstall?"I've installed it — continue":"Continue to MetroSchedule"} <ArrowRight size={17}/></button><p className="ms-onboarding-foot">You can also install MetroSchedule later from your browser menu.</p></>}</section><footer>METROSCHEDULE · YOUR CHANNEL. YOUR SCHEDULE.</footer></main>;
  }
  if(session)return <><div className="ms-auth-message" role="status" aria-live="polite">{authMessage.startsWith("Account successfully created")?authMessage:""}</div><Dashboard session={session} databaseStatus={databaseStatus} youtubeResult={youtubeResult} theme={theme} onThemeChange={chooseTheme}/></>;
  if(page==="auth")return <main className="ms-auth-page"><header><Brand/><button className="ms-text-btn" onClick={()=>setPage("home")}>Back to home</button></header><div className="ms-auth-layout"><section className="ms-auth-aside"><span className="ms-kicker">YOUR YOUTUBE WORKSPACE</span><h1>Plan your videos.<br/><em>Publish with purpose.</em></h1><p>One calm workspace for planning, scheduling and understanding your YouTube channel.</p><div className="ms-auth-points"><span><Check/> A clear publishing calendar</span><span><Check/> AI-assisted content planning</span><span><Check/> Channel analytics in one place</span></div></section><section className="ms-auth-card"><span className="ms-kicker">{authMode==="signup"?"START YOUR WORKSPACE":"WELCOME BACK"}</span><h2>{authMode==="signup"?"Create your account":"Sign in to MetroSchedule"}</h2><p>{authMode==="signup"?"Get your YouTube workflow organised.":"Pick up where you left off."}</p><button className="ms-google-btn" onClick={handleGoogle} disabled={googleLoading}><b>G</b>{googleLoading?"Connecting…":"Continue with Google"}</button><div className="ms-auth-divider"><span>OR USE EMAIL</span></div><form onSubmit={handleAuth}><label>Email address<input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" required/></label><label>Password<div className="ms-password"><input type={showPassword?"text":"password"} value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 8 characters" minLength={8} autoComplete={authMode==="signup"?"new-password":"current-password"} required/><button type="button" onClick={()=>setShowPassword(v=>!v)} aria-label={showPassword?"Hide password":"Show password"}>{showPassword?<EyeOff size={17}/>:<Eye size={17}/>}</button></div></label>{authMode==="signin"&&<label className="ms-remember"><input type="checkbox" checked={rememberMe} onChange={e=>setRememberMe(e.target.checked)}/> Remember me</label>}<button className="ms-btn-primary ms-btn-wide" type="submit">{authMode==="signup"?"Create account":"Sign in"} <ArrowRight size={17}/></button></form>{authMessage&&<div className="ms-auth-message" role="status">{authMessage}</div>}<div className="ms-auth-switch">{authMode==="signup"?"Already have an account?":"New to MetroSchedule?"}<button onClick={()=>{setAuthMode(authMode==="signup"?"signin":"signup");setAuthMessage("");}}>{authMode==="signup"?"Sign in":"Create account"}</button></div><small className="ms-auth-legal">By continuing, you agree to our <a href="/terms">Terms</a> and <a href="/privacy">Privacy Policy</a>.</small></section></div></main>;
  return <main className="ms-marketing"><header className="ms-marketing-nav"><Brand/><nav className={mobileMenu?"open":""}><a href="#features" onClick={()=>setMobileMenu(false)}>Features</a><a href="#workflow" onClick={()=>setMobileMenu(false)}>How it works</a><a href="#analytics" onClick={()=>setMobileMenu(false)}>Analytics</a></nav><div className="ms-nav-actions"><button className="ms-text-btn" onClick={()=>{setAuthMode("signin");setPage("auth");}}>Sign in</button><button className="ms-btn-primary" onClick={()=>{setAuthMode("signup");setPage("auth");}}>Get started <ArrowRight size={15}/></button></div><button className="ms-mobile-menu" onClick={()=>setMobileMenu(v=>!v)} aria-label="Toggle navigation">{mobileMenu?<X/>:<Menu/>}</button></header><section className="ms-hero"><div className="ms-hero-copy"><span className="ms-kicker"><i/> BUILT FOR CONSISTENT CREATORS</span><h1>Your next upload<br/>starts <em>with a plan.</em></h1><p>Plan, create and schedule your YouTube content from one clear workspace. Spend less time juggling tools and more time making videos that matter.</p><div className="ms-hero-actions"><button className="ms-btn-primary" onClick={()=>{setAuthMode("signup");setPage("auth");}}>Start your workspace <ArrowRight size={17}/></button><a href="#workflow"><Play size={15}/> See how it works</a></div><div className="ms-hero-proof"><span><ShieldCheck size={16}/> Your channel stays yours</span><span><Check size={16}/> Built around your workflow</span></div></div><div className="ms-product-preview"><div className="ms-preview-window"><div className="ms-preview-top"><span><i/> <i/> <i/></span><b className="ms-preview-brand"><img src="/icons/icon.svg" alt="" aria-hidden="true"/>metro<span>schedule</span></b><small>YOUR WORKSPACE</small></div><div className="ms-preview-body"><aside><div className="active"><ActivityIcon/> Overview</div><div><CalendarDays/> Schedule</div><div><BarChart3/> Analytics</div><div><Sparkles/> AI Studio</div></aside><section><small>CHANNEL OVERVIEW</small><h3>Your channel at a glance</h3><div className="ms-preview-stats"><div><small>Views</small><b>24.8k</b><i>↑ 12.4%</i></div><div><small>Subscribers</small><b>8,420</b><i>↑ 4.8%</i></div><div><small>Videos</small><b>36</b><i>In your library</i></div></div><div className="ms-preview-chart"><div><b>Publishing activity</b><small>LAST 7 DAYS</small></div><div className="ms-preview-bars">{[36,58,43,76,52,90,68].map((n,i)=><i key={i} style={{height:n+"%"}}/>)}</div></div><div className="ms-preview-next"><span><CalendarDays/> NEXT UP</span><b>New video · Friday, 4:00 PM</b><small>Scheduled and ready for publishing</small></div></section></div></div><div className="ms-float-note"><span><Check size={14}/></span><div><b>Schedule organised</b><small>Your next upload is in the queue.</small></div></div></div></section><section className="ms-trust-strip"><span>ONE WORKSPACE FOR YOUR YOUTUBE WORKFLOW</span><b>PLAN</b><i/><b>CREATE</b><i/><b>SCHEDULE</b><i/><b>UNDERSTAND</b></section><section className="ms-section" id="features"><div className="ms-section-heading"><span className="ms-kicker">LESS ADMIN. MORE CREATING.</span><h2>Everything around your<br/><em>next great video.</em></h2><p>Keep the moving parts of your channel connected, organised and easier to manage.</p></div><div className="ms-feature-grid"><article><span><CalendarDays/></span><h3>Plan with clarity</h3><p>Keep ideas, upcoming videos and publishing dates together in one organised workspace.</p></article><article><span><Youtube/></span><h3>Publish on schedule</h3><p>Connect your YouTube channel and prepare videos for scheduled publishing.</p></article><article id="analytics"><span><BarChart3/></span><h3>Understand your channel</h3><p>Review available channel performance and analytics over the timeframe you choose.</p></article><article><span><Sparkles/></span><h3>Make ideas actionable</h3><p>Use AI Studio to shape topics into structured video plans and scripts.</p></article></div></section><section className="ms-workflow" id="workflow"><div><span className="ms-kicker">A SIMPLER ROUTINE</span><h2>From idea to<br/><em>scheduled upload.</em></h2><p>MetroSchedule brings the steps around publishing into one place, so you can focus on the work that belongs in front of the camera.</p><button className="ms-btn-primary" onClick={()=>{setAuthMode("signup");setPage("auth");}}>Build your workflow <ArrowRight size={16}/></button></div><ol><li><span>01</span><div><b>Connect your channel</b><p>Authorise the YouTube channel you own or manage.</p></div></li><li><span>02</span><div><b>Prepare your content</b><p>Organise video details, ideas and publishing dates.</p></div></li><li><span>03</span><div><b>Schedule and review</b><p>Queue uploads and check your channel's available performance data.</p></div></li></ol></section><section className="ms-final-cta"><span className="ms-kicker">MAKE YOUR NEXT UPLOAD COUNT</span><h2>A clearer way to<br/><em>show up consistently.</em></h2><button className="ms-btn-primary" onClick={()=>{setAuthMode("signup");setPage("auth");}}>Get started with MetroSchedule <ArrowRight size={16}/></button></section><footer className="ms-marketing-footer"><Brand/><span>YOUR CHANNEL. YOUR SCHEDULE.</span><nav><a href="/privacy">Privacy</a><a href="/terms">Terms</a></nav><small>© {new Date().getFullYear()} MetroSchedule</small></footer></main>;
}
function ActivityIcon(){return <Sparkles size={14}/>;}
export default App;
