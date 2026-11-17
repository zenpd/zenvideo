import { useState } from "react";
import Icon from "./icons.jsx";
import { selectGuideNudge } from "./guideAgent.js";

const DISMISSED_KEY = "zen-guide-dismissed";

function readDismissed() {
  try {
    return new Set(JSON.parse(sessionStorage.getItem(DISMISSED_KEY) || "[]"));
  } catch {
    return new Set();
  }
}

export default function GuideAgent({ page, context }) {
  const [dismissed, setDismissed] = useState(readDismissed);
  const nudge = selectGuideNudge(page, context);
  if (!nudge || dismissed.has(nudge.id)) return null;

  const dismiss = () => {
    const next = new Set(dismissed);
    next.add(nudge.id);
    setDismissed(next);
    try {
      sessionStorage.setItem(DISMISSED_KEY, JSON.stringify([...next]));
    } catch {
      // Dismissal still applies for this page session when storage is unavailable.
    }
  };

  return (
    <aside className={`guide-agent guide-agent-${nudge.tone}`} aria-label="ZenGuide contextual guidance" aria-live="polite">
      <span className="guide-agent-icon" aria-hidden="true"><Icon name="sparkles" size={17} /></span>
      <div className="guide-agent-content">
        <strong>ZenGuide · {nudge.title}</strong>
        <p>{nudge.message}</p>
        <span className="guide-agent-local">Context-aware suggestion · you stay in control</span>
        {nudge.action && <a className="btn btn-ghost guide-agent-action" href={nudge.action.href}>{nudge.action.label}</a>}
      </div>
      <button type="button" className="icon-btn guide-agent-dismiss" onClick={dismiss} aria-label="Dismiss this ZenGuide suggestion">
        <Icon name="x" size={16} />
      </button>
    </aside>
  );
}
