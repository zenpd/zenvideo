import { useEffect, useMemo, useRef, useState } from "react";
import Icon from "../icons.jsx";
import { api } from "../api.js";
import { ACTIVE, duration, hasEstimatedWordTiming, host, relativeTime } from "../format.js";
import { useJobs } from "../hooks.js";
import { navigate } from "../router.js";
import { Empty, PageHead, StatusBadge, Tabs } from "../ui.jsx";
import GuideAgent from "../GuideAgent.jsx";

const FILTERS = {
  all: () => true,
  ready: (j) => j.status === "done",
  progress: (j) => ACTIVE.has(j.status) || j.status === "review" || j.status === "running",
  failed: (j) => j.status === "failed",
};

const DECK_STATUS = {
  running: ["b-violet", "Generating"],
  review: ["b-yellow", "To review"],
  done: ["b-green", "Ready"],
  failed: ["b-red", "Failed"],
};

function VideoCard({ job, index }) {
  const [preview, setPreview] = useState(false);
  const videoRef = useRef(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!preview || !video || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return undefined;
    video.currentTime = 0;
    const playback = video.play();
    playback?.catch((error) => {
      if (error.name !== "NotAllowedError") console.error("Could not preview video", error);
    });
    return () => {
      video.pause();
      video.currentTime = 0;
    };
  }, [preview]);

  return (
    <li className="rise" style={{ animationDelay: `${Math.min(index, 10) * 40}ms` }}>
      <a className={`vcard hoverable${preview ? " preview-active" : ""}`} href={`#/videos/${job.id}`}
        onMouseEnter={() => setPreview(true)} onMouseLeave={() => setPreview(false)}
        onFocus={() => setPreview(true)} onBlur={() => setPreview(false)}>
        <span className="vcard-media">
          {job.status === "done" ? (
            <>
              <img src={api.fileUrl(job.id, "poster.jpg")} alt="" loading="lazy" />
              <video ref={videoRef} className="video-preview" src={api.fileUrl(job.id, "final.mp4")} muted loop playsInline preload="none" />
            </>
          ) : <Icon name="video" size={34} />}
        </span>
        <span className="vcard-body">
          <span style={{ font: "700 16px/22px var(--font)" }}>{job.title}</span>
          <span className="meta">{host(job.url)} · {relativeTime(job.created)}</span>
          <span className="row" style={{ justifyContent: "space-between", marginTop: 4 }}>
            <StatusBadge status={job.status} />
            <span className="row meta" style={{ gap: 6 }}><Icon name="clock" size={15} />{duration(job.duration)}</span>
          </span>
          {hasEstimatedWordTiming(job) && <span className="badge b-yellow plain timing-badge">Estimated word timing</span>}
        </span>
      </a>
    </li>
  );
}

function DeckCard({ deck, index }) {
  const [statusClass, statusLabel] = DECK_STATUS[deck.status] || ["b-blue", deck.status];
  const origin = deck.source_video ? `From video "${deck.source_title}"` : deck.url ? host(deck.url)
    : deck.documents ? `From ${deck.documents} document${deck.documents === 1 ? "" : "s"}` : "From narration";
  const output = (deck.output || "pptx") === "pptx" ? "Pitch deck"
    : deck.output === "pdf" ? "PDF document" : "Word document";

  return (
    <li className="rise" style={{ animationDelay: `${Math.min(index, 10) * 40}ms` }}>
      <a className="vcard hoverable" href={`#/decks/${deck.id}`}>
        <span className="vcard-media">
          {deck.pages ? <img src={api.deckShotUrl(deck.id, "01.png")} alt="" loading="lazy" />
            : <Icon name={output === "Pitch deck" ? "presentation" : "fileText"} size={34} />}
        </span>
        <span className="vcard-body">
          <span style={{ font: "700 16px/22px var(--font)" }}>{deck.title}</span>
          <span className="meta">{origin} · {relativeTime(deck.created)}</span>
          <span className="row" style={{ justifyContent: "space-between", marginTop: 4 }}>
            <span className={`badge ${statusClass}`}>{statusLabel}</span>
            <span className="row meta" style={{ gap: 6 }}>
              <Icon name={output === "Pitch deck" ? "palette" : "fileText"} size={15} />{output}
            </span>
          </span>
        </span>
      </a>
    </li>
  );
}

export default function LibraryPage({ search, setSearch, view = "videos" }) {
  const { jobs, error } = useJobs();
  const [decks, setDecks] = useState(null);
  const [deckError, setDeckError] = useState(null);
  const [filter, setFilter] = useState("all");
  useEffect(() => {
    const load = () => api.decks().then((items) => {
      setDecks(items);
      setDeckError(null);
    }).catch((e) => setDeckError(e.message));
    load();
    const timer = setInterval(load, 4000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    setFilter("all");
  }, [view]);

  const isDecks = view === "decks";
  const items = isDecks ? decks : jobs;
  const loadError = isDecks ? deckError : error;
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (items || []).filter(FILTERS[filter]).filter((item) => !q || (
      isDecks ? `${item.title} ${item.url || ""} ${item.source_title || ""}`
        : `${item.title} ${item.url || ""}`
    ).toLowerCase().includes(q));
  }, [items, filter, isDecks, search]);
  const count = (key) => (items || []).filter(FILTERS[key]).length;
  const selectView = (value) => navigate(value === "decks" ? "/decks" : "/videos");

  return (
    <>
      <PageHead
        title="Library"
        subtitle={isDecks ? "Every pitch deck and document you've generated."
          : "Every video you've created, with its script and verification results."}
        actions={<button type="button" className="btn btn-primary btn-lg" onClick={() => navigate(isDecks ? "/decks/new" : "/new")}>
          <Icon name="plus" />{isDecks ? "New deck" : "New video"}
        </button>}
      />
      <div style={{ marginBottom: 16 }}>
        <Tabs label="Library type" value={view} onChange={selectView} tabs={[
          { value: "videos", label: "Videos" },
          { value: "decks", label: "Decks" },
        ]} />
      </div>
      <GuideAgent page={isDecks ? "decks" : "library"}
        context={isDecks
          ? { decks: decks || [], loading: !decks && !deckError, error: deckError }
          : { hasJobs: Boolean(jobs?.length), visibleCount: visible.length }} />
      <div className="row" style={{ marginBottom: 20, flexWrap: "wrap", gap: 16 }}>
        <Tabs label={`Filter ${isDecks ? "decks" : "videos"}`} value={filter} onChange={setFilter} tabs={[
          { value: "all", label: `All ${jobs ? count("all") : ""}` },
          { value: "ready", label: `Ready ${jobs ? count("ready") : ""}` },
          { value: "progress", label: `In progress ${jobs ? count("progress") : ""}` },
          { value: "failed", label: `Failed ${jobs ? count("failed") : ""}` },
        ]} />
        <div className="input-wrap" style={{ marginLeft: "auto", width: 320, maxWidth: "100%" }}>
          <Icon name="search" size={18} />
          <label htmlFor="lib-search" className="sr-only">Filter by name or source</label>
          <input id="lib-search" className="input" type="search" placeholder="Filter by name or source" value={search}
            onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      {loadError && <p className="error-text">Couldn't load {isDecks ? "decks" : "videos"}: {loadError}</p>}
      {!items && !loadError && (
        <div className="cards">{[0, 1, 2].map((i) => <div key={i} className="skeleton" style={{ height: 260 }} />)}</div>
      )}
      {items && visible.length === 0 && (
        <section className="panel">
          <Empty title={items.length ? `No ${isDecks ? "decks" : "videos"} match`
            : isDecks ? "No decks yet" : "No videos yet"}
            body={items.length ? "Try a different filter or search."
              : isDecks ? "Pitch decks you create appear here." : "Videos you create appear here."}
            action={!items.length && <button type="button" className="btn btn-primary" onClick={() => navigate(isDecks ? "/decks/new" : "/new")}>
              <Icon name="plus" />{isDecks ? "New deck" : "New video"}
            </button>} />
        </section>
      )}
      <ul className="cards" style={{ listStyle: "none", margin: 0, padding: 0 }} aria-label={isDecks ? "Decks" : "Videos"}>
        {visible.map((item, i) => (
          isDecks ? <DeckCard key={item.id} deck={item} index={i} />
            : <VideoCard key={item.id} job={item} index={i} />
        ))}
      </ul>
    </>
  );
}
