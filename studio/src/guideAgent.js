import { selectNudge } from "../../packages/zen-guide/src/index.js";

const stageLabel = (key) => ({
  script: "script",
  review: "review",
  narration: "narration",
  recording: "recording",
  render: "render",
  check: "sync check",
}[key] || "current");

function signal(type, key, subject, detail, recommendation, extra = {}) {
  return { type, key, subject, detail, recommendation, ...extra };
}

export function toZenGuideContext(page, context = {}) {
  const signals = [];

  if (page === "new") {
    if (context.checkState === "error") {
      signals.push(signal("error", "app-unreachable", "App connection", "Zen Studio could not reach the entered address.",
        "Check the address and confirm the app is running and accessible, then run Check app again."));
    } else if (!context.url?.trim()) {
      signals.push(signal("input", "app-address-missing", "App address", "No app address has been entered.",
        "Enter the address of the app you want to demonstrate."));
    } else if (!context.urlValid) {
      signals.push(signal("input", "app-address-invalid", "App address", "The address is not a valid http:// or https:// URL.",
        "Enter a full app address before continuing."));
    } else if (!context.azureReady) {
      signals.push(signal("input", "script-service-unavailable", "Script drafting",
        "The script drafting service is not configured.",
        "Ask the server administrator to configure Azure OpenAI."));
    } else if ((context.transcriptWords || 0) < 5) {
      signals.push(signal("input", "transcript-too-short", "Narration",
        "At least five words are needed to draft a script.",
        "Add narration and any stage directions you want the recording to follow."));
    } else if ((context.sectionsWithoutActions || 0) > 0) {
      const count = context.sectionsWithoutActions;
      signals.push(signal("attention", "transcript-actions", "Transcript structure",
        `${count} section${count === 1 ? " has" : "s have"} no detected stage direction.`,
        "Add actions where the recording should interact with the app. Narration-only sections are also valid."));
    } else {
      signals.push(signal("ready", "inputs-ready", "Your video inputs",
        "The app address and narration are ready.",
        "Generate a draft to review; recording will not start until you confirm it."));
    }
  }

  if (page === "job") {
    const job = context.job;
    if (job?.status === "failed") {
      signals.push(signal("error", "job-failed", `${stageLabel(job.stage)} stage`,
        "This workflow stage did not complete.",
        "Read the recovery guidance and activity details before choosing Retry."));
    } else if (job?.status === "review") {
      signals.push(signal("review", "job-review", "Drafted steps", "",
        "Check that the actions match the app. Recording starts only after you confirm.",
        { count: job.summary?.segments?.length || 0, itemLabel: "segment" }));
    } else if (job?.status === "done") {
      signals.push(signal("completed", "job-complete", "Video",
        job.check?.passed ? "The sync check passed." : "Review the sync check results.",
        job.check?.passed ? "Preview it, then download the files you need." : "Check the sync results before sharing."));
    } else if (job?.status === "drafting") {
      signals.push(signal("in_progress", "job-drafting", "Script drafting",
        "The script is being prepared.",
        "You will review the draft before recording starts."));
    } else if (job?.status === "queued") {
      signals.push(signal("queued", "job-queued", "Video production", "",
        "This video will continue when the recorder is available."));
    } else if (job?.status === "producing") {
      signals.push(signal("in_progress", `job-${job.stage || "production"}`, stageLabel(job.stage),
        "The current production stage is running.",
        "Follow the stage tracker; no action is needed right now."));
    }
  }

  if (page === "dashboard") {
    const jobs = context.jobs || [];
    const failed = jobs.find((job) => job.status === "failed");
    const review = jobs.find((job) => job.status === "review");
    const active = jobs.find((job) => ["drafting", "queued", "producing"].includes(job.status));
    if (failed) {
      signals.push(signal("error", "dashboard-failed", failed.title,
        "A recent workflow failed.",
        "Open it to inspect the failure details and recovery steps."));
    } else if (review) {
      signals.push(signal("review", "dashboard-review", review.title,
        "A draft is waiting for review.",
        "Check the drafted steps; recording will not start until you confirm."));
    } else if (active) {
      const state = active.status === "producing" ? "in production" : active.status === "queued" ? "queued" : "being drafted";
      signals.push(signal(active.status === "queued" ? "queued" : "in_progress",
        `dashboard-${active.status}`, active.title,
        `This workflow is ${state}.`,
        "Open it to follow its current status."));
    }
  }

  if (page === "library" && context.hasJobs && context.visibleCount === 0) {
    signals.push(signal("empty", "library-no-results", "The current Library view", "",
      "Clear the search or choose another status filter."));
  }

  if (page === "decks" && !context.loading) {
    if (context.error) {
      signals.push(signal("error", "decks-load-failed", "Pitch decks",
        "Zen Studio could not load the deck list.",
        "Check the server connection, then refresh this page."));
    } else {
      const decks = context.decks || [];
      const failed = decks.find((deck) => deck.status === "failed");
      const review = decks.find((deck) => deck.status === "review");
      const running = decks.find((deck) => deck.status === "running");
      if (failed) {
        signals.push(signal("error", `deck-failed-${failed.id}`, failed.title || "Pitch deck",
          "A deck could not be generated.",
          "Open it to read the error details and decide whether to try again.",
          { action: { href: `#/decks/${failed.id}`, label: "Open deck" } }));
      } else if (review) {
        signals.push(signal("review", `deck-review-${review.id}`, review.title || "Pitch deck",
          "This deck is waiting for your review.",
          "Open it to review the slides and approve or request changes.",
          { action: { href: `#/decks/${review.id}`, label: "Review deck" } }));
      } else if (running) {
        signals.push(signal("in_progress", `deck-running-${running.id}`, running.title || "Pitch deck",
          "This deck is being generated.",
          "Open it to follow progress; you can keep working while it runs.",
          { action: { href: `#/decks/${running.id}`, label: "View progress" } }));
      } else if (!decks.length) {
        signals.push(signal("empty", "decks-empty", "Pitch decks", "",
          "Start with an app link, documents, or narration.",
          { message: "No pitch decks yet. Start with an app link, documents, or narration.",
            action: { href: "#/decks/new", label: "Create a deck" } }));
      }
    }
  }

  if (page === "newdeck" && !context.sourceLoading) {
    if (context.busy) {
      signals.push(signal("in_progress", "deck-starting", "Deck generation",
        "Your request is being prepared.",
        "You will be taken to its progress page when it starts."));
    } else if (context.deckOutput && context.designError) {
      signals.push(signal("error", "deck-designs-unavailable", "Deck designs",
        "Zen Studio could not load the available designs.",
        "Check the server connection, then reload this page."));
    } else if (context.url && !context.urlValid) {
      signals.push(signal("input", "deck-url-invalid", "App link",
        "The address is not a valid http:// or https:// URL.",
        "Enter a full app address, or remove it if you are using documents or narration instead."));
    } else if (!context.hasSource) {
      signals.push(signal("input", "deck-source-missing", "Deck source",
        "No app link, documents, or long-enough narration has been provided.",
        "Add an app link, upload a document, or write at least 20 words of narration or notes."));
    } else if (context.customBriefMissing) {
      signals.push(signal("input", "deck-custom-brief-missing", "Custom instructions",
        "The custom audience option needs instructions.",
        "Add instructions for the deck, or choose a different audience."));
    } else if (context.deckOutput && context.designLoading) {
      signals.push(signal("in_progress", "deck-designs-loading", "Deck designs",
        "The available designs are still loading.",
        "Wait for the design choices to appear, then select one."));
    } else if (context.deckOutput && !context.choice) {
      signals.push(signal("input", "deck-design-missing", "Deck design",
        "No design is selected.",
        "Choose a design before generating the deck."));
    } else {
      signals.push(signal("ready", "deck-inputs-ready", context.deckOutput ? "Your deck inputs" : "Your document inputs",
        "The source material and required options are ready.",
        `Review the brief${context.deckOutput ? " and selected design" : ""}, then choose Generate when you are ready.`));
    }
  }

  if (page === "deck") {
    if (context.error) {
      signals.push(signal("error", "deck-load-failed", "Pitch deck",
        "Zen Studio could not load this deck.",
        "Check the server connection, then return to the deck list and try again."));
    } else if (context.running && context.deck) {
      signals.push(signal("in_progress", `deck-running-${context.deck.id}`, context.deck.title || "Pitch deck",
        "The deck is being generated or revised.",
        "Wait for the current step to finish; this page will update automatically."));
    } else if (context.deck) {
      const deck = context.deck;
      if (deck.status === "failed") {
        signals.push(signal("error", `deck-failed-${deck.id}`, deck.title || "Pitch deck",
          "Generation did not complete.",
          "Read the error details on this page. For a link-based deck, you can explore the app again before retrying."));
      } else if (deck.status === "running") {
        signals.push(signal("in_progress", `deck-running-${deck.id}`, deck.title || "Pitch deck",
          "The deck is being generated or revised.",
          "Wait for the current step to finish; this page will update automatically."));
      } else if (deck.status === "review") {
        signals.push(signal("review", `deck-review-${deck.id}`, deck.title || "Pitch deck", "",
          "Review the slides, add comments if needed, and approve the deck when you are satisfied.",
          { ...(deck.preview?.length ? { count: deck.preview.length, itemLabel: "slide" } : {}) }));
      } else if (deck.status === "done") {
        const document = deck.output && deck.output !== "pptx";
        signals.push(signal("completed", `deck-complete-${deck.id}`, document ? "Document" : "Pitch deck",
          document ? "Your document is ready." : "Your deck is approved and ready.",
          document ? "Download the document or read its report on this page."
            : "Download the approved deck or choose another design on this page."));
      }
    }
  }

  if (page === "archive" && context.daysLeft != null && context.daysLeft <= 7) {
    signals.push(signal("expiring", "archive-expiring", "The soonest-expiring archive item", "",
      "Restore it if you want to keep it.", { daysRemaining: context.daysLeft }));
  }

  if (page === "settings" && context.azureReady === false) {
    signals.push(signal("input", "settings-script-service", "Script drafting",
      "Azure OpenAI is not configured on this server.",
      "Add the server settings shown on this page to enable script drafting."));
  }

  if (page === "recorder" && !context.loading) {
    if (context.supported === false) {
      signals.push(signal("attention", "recorder-unavailable", "Manual screen capture",
        "This server does not support manual screen capture.",
        "Use the scripted browser recorder for app walkthroughs.",
        { action: { href: "#/new", label: "Open New video" } }));
    } else if (context.error) {
      signals.push(signal("error", "recorder-device-check", "Capture devices",
        "Zen Studio could not check the capture devices.",
        "Check the server connection, then refresh this page."));
    } else if (!context.ready && !context.recording) {
      signals.push(signal("input", "recorder-no-devices", "Capture devices",
        "Screen recording needs a supported display capture device and a microphone.",
        "Connect both devices, then refresh this page."));
    }
  }

  return { appId: "zen-studio", surfaceId: page, signals };
}

export function selectGuideNudge(page, context = {}) {
  return selectNudge(toZenGuideContext(page, context));
}
