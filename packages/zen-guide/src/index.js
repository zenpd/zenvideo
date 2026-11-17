const RULES = [
  { type: "error", priority: 100, tone: "recovery", title: "Recovery" },
  { type: "input", priority: 90, tone: "correction", title: "Check" },
  { type: "review", priority: 80, tone: "confidence", title: "Review" },
  { type: "expiring", priority: 75, tone: "attention", title: "Attention" },
  { type: "attention", priority: 70, tone: "attention", title: "Context tip" },
  { type: "queued", priority: 60, tone: "status", title: "Status" },
  { type: "in_progress", priority: 50, tone: "status", title: "Status" },
  { type: "completed", priority: 40, tone: "completion", title: "Next step" },
  { type: "empty", priority: 30, tone: "instruction", title: "Suggestion" },
  { type: "ready", priority: 20, tone: "confidence", title: "You're on track" },
];

const RULE_BY_TYPE = new Map(RULES.map((rule) => [rule.type, rule]));
const isText = (value) => typeof value === "string" && value.trim().length > 0;
const isCount = (value) => Number.isInteger(value) && value >= 0;

function messageFor(signal) {
  if (isText(signal.message)) return signal.message.trim();

  const subject = isText(signal.subject) ? signal.subject.trim() : "This item";
  const recommendation = isText(signal.recommendation) ? signal.recommendation.trim() : "";
  const detail = isText(signal.detail) ? signal.detail.trim() : "";
  const next = recommendation ? ` ${recommendation}` : "";
  const extra = detail ? ` ${detail}` : "";

  switch (signal.type) {
    case "error":
      return `${subject} needs attention.${extra}${next || " Review the details before retrying."}`;
    case "input":
      return `${subject} needs an update.${extra}${next || " Check the field and try again."}`;
    case "review":
      return isCount(signal.count)
        ? `${signal.count} ${signal.itemLabel || "item"}${signal.count === 1 ? " is" : "s are"} waiting for your review.${next}`
        : `${subject} is waiting for your review.${next}`;
    case "expiring":
      return Number.isFinite(signal.daysRemaining)
        ? `${subject} will be removed in ${signal.daysRemaining} day${signal.daysRemaining === 1 ? "" : "s"}.${next || " Restore it if you want to keep it."}`
        : `${subject} is nearing its expiration.${next}`;
    case "attention":
      return `${subject}${extra}${next}`;
    case "queued":
      return `${subject} is queued.${next || " It will continue when the required resources are available."}`;
    case "in_progress":
      return `${subject} is in progress.${next || " No action is needed right now."}`;
    case "completed":
      return `${subject} is complete.${next || " Review the result and choose what to do next."}`;
    case "empty":
      return `${subject} has no matching items.${next || " Adjust the search or filters and try again."}`;
    case "ready":
      return `${subject} is ready.${next || " Continue when you are ready."}`;
    default:
      return "";
  }
}

function safeAction(action) {
  if (!action || !isText(action.label) || !isText(action.href)) return undefined;
  const href = action.href.trim();
  if (!/^(https?:\/\/|\/(?!\/)|#|\.\/|\.\.\/)/i.test(href)) return undefined;
  return { label: action.label.trim(), href };
}

/**
 * Select one contextual nudge from an application-neutral state snapshot.
 *
 * Integrations translate their own UI and workflow state into `signals`; this
 * engine ranks those signals and returns presentation data without accessing
 * the DOM, performing actions, or making network requests.
 */
export function selectNudge(context) {
  if (!context || !isText(context.appId) || !isText(context.surfaceId) || !Array.isArray(context.signals)) {
    return null;
  }

  const candidates = context.signals
    .filter((signal) => signal && RULE_BY_TYPE.has(signal.type))
    .map((signal, index) => ({ signal, index, rule: RULE_BY_TYPE.get(signal.type) }))
    .filter(({ signal }) => messageFor(signal))
    .sort((a, b) => {
      const priorityA = Number.isFinite(a.signal.priority) ? a.signal.priority : a.rule.priority;
      const priorityB = Number.isFinite(b.signal.priority) ? b.signal.priority : b.rule.priority;
      return priorityB - priorityA || a.index - b.index;
    });

  const candidate = candidates[0];
  if (!candidate) return null;

  const { signal, rule } = candidate;
  const key = isText(signal.key) ? signal.key.trim() : signal.type;
  return {
    id: `${context.appId.trim()}:${context.surfaceId.trim()}:${key}`,
    type: signal.type,
    tone: rule.tone,
    title: rule.title,
    message: messageFor(signal),
    action: safeAction(signal.action),
  };
}
