import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { ArrowLeft, ArrowRight, X } from "lucide-react";

type TourStep = { title: string; body: string; selector?: string };

const steps: TourStep[] = [
  {
    title: "Welcome to BOOMIN",
    body: "Your workspace for planning, creating, publishing and understanding your YouTube channel. This quick tour takes under a minute — take the look around, or skip it anytime.",
  },
  {
    title: "Your dashboard",
    selector: ".ms-page-head",
    body: "Every page keeps the same calm layout: the page title here, your channel tools up top, and your workspace content below. Use the sidebar on the left to move between studios.",
  },
  {
    title: "Connect your channel",
    selector: "[data-tour='channel']",
    body: "Connect a YouTube channel you own or manage, then use “Sync YouTube data” to import your videos and analytics. Until a channel is connected, this card guides you through it.",
  },
  {
    title: "AI Studio",
    selector: "[data-tour='nav-ai']",
    body: "Brainstorm video ideas, research what is working on YouTube, and turn topics into structured plans and scripts with an AI assistant that knows your channel context.",
  },
  {
    title: "Schedule uploads",
    selector: "[data-tour='nav-schedule']",
    body: "Upload a video privately and choose a release time. BOOMIN stores it securely and publishes it to YouTube at exactly the moment you pick — no alarms required.",
  },
  {
    title: "Track performance",
    selector: "[data-tour='nav-analytics']",
    body: "See views, watch time and subscriber changes for the period you select, plus deeper reports such as traffic sources, geography and audience demographics.",
  },
  {
    title: "Settings and help",
    selector: "[data-tour='nav-settings']",
    body: "Manage your profile, workspace appearance, password and YouTube connection here. You can replay this tour anytime with “Take a tour” at the bottom of the sidebar.",
  },
];

export default function ProductTour({ name, onFinish }: { name?: string; onFinish: () => void }) {
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const step = steps[index] ?? steps[0]!;
  const last = index === steps.length - 1;

  const measure = useCallback(() => {
    const current = steps[index];
    const el = current?.selector ? document.querySelector<HTMLElement>(current.selector) : null;
    setRect(el ? el.getBoundingClientRect() : null);
  }, [index]);

  useEffect(() => {
    const current = steps[index];
    if (current?.selector) {
      const el = document.querySelector<HTMLElement>(current.selector);
      el?.scrollIntoView({ block: "center", behavior: "smooth" });
    }
    measure();
  }, [index, measure]);

  useEffect(() => {
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [measure]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onFinish();
      else if (event.key === "ArrowRight" && !last) setIndex(i => Math.min(i + 1, steps.length - 1));
      else if (event.key === "ArrowLeft") setIndex(i => Math.max(i - 1, 0));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [last, onFinish]);

  const width = 380, pad = 8, margin = 14;
  const cardHeight = cardRef.current?.offsetHeight ?? 230;
  const cardStyle: CSSProperties = { width: `min(${width}px, calc(100vw - 24px))`, left: "50%", top: "50%", transform: "translate(-50%,-50%)" };
  let spotStyle: CSSProperties | undefined;
  if (rect) {
    let left = rect.left + rect.width / 2 - width / 2;
    left = Math.max(12, Math.min(left, window.innerWidth - width - 12));
    let top = rect.bottom + margin;
    if (top + cardHeight > window.innerHeight - 12) top = rect.top - cardHeight - margin;
    top = Math.max(12, top);
    cardStyle.left = Math.round(left);
    cardStyle.top = Math.round(top);
    delete cardStyle.transform;
    spotStyle = { left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 };
  }

  const body = index === 0 && name ? `Hi ${name}! ${step.body}` : step.body;

  return (
    <>
      <div className="ms-tour-backdrop" style={rect ? undefined : { background: "rgba(9,14,26,.55)" }} />
      {rect && <div className="ms-tour-spot" style={spotStyle} />}
      <div className="ms-tour-card" style={cardStyle} ref={cardRef} role="dialog" aria-modal="true" aria-label={step.title}>
        <div className="ms-tour-top">
          <span className="ms-tour-count">Step {index + 1} of {steps.length}</span>
          <button type="button" className="ms-tour-close" onClick={onFinish} aria-label="Skip tour"><X size={16} /></button>
        </div>
        <h3>{step.title}</h3>
        <p>{body}</p>
        <div className="ms-tour-bar" aria-hidden="true"><span style={{ width: `${((index + 1) / steps.length) * 100}%` }} /></div>
        <div className="ms-tour-actions">
          <button type="button" className="ms-tour-skip" onClick={onFinish}>Skip tour</button>
          <div className="ms-tour-nav">
            <button type="button" className="ms-tour-back" onClick={() => setIndex(i => Math.max(i - 1, 0))} disabled={index === 0}>
              <ArrowLeft size={15} /> Back
            </button>
            <button type="button" className="ms-primary" onClick={() => (last ? onFinish() : setIndex(i => i + 1))}>
              {last ? "Finish" : "Next"} <ArrowRight size={15} />
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
