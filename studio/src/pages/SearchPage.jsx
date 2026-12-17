import { useEffect, useRef, useState } from "react";
import Icon from "../icons.jsx";
import { api } from "../api.js";
import { navigate, query } from "../router.js";
import { Empty, PageHead } from "../ui.jsx";

const SUGGESTIONS = ["home loan", "EMI", "purchase order", "RAG", "phishing"];
const MIN_SEARCHING_MS = 450;   // keep "Searching…" on screen long enough to be seen, even when the answer is instant

/** The caption text with the searched words marked. */
function Highlight({ text, q }) {
  const words = q.trim().split(/\s+/).filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!words.length) return text;
  const re = new RegExp(`(${words.join("|")})`, "gi");
  return text.split(re).map((part, i) => (i % 2 ? <mark key={i} className="hit">{part}</mark> : part));
}

/** A preview of the passage: plays only from clip_start to clip_end, and starts again from clip_start. */
function Clip({ r }) {
  const ref = useRef(null);
  const onPlay = () => {
    const v = ref.current;
    if (v && (v.currentTime < r.clip_start - 0.5 || v.currentTime >= r.clip_end - 0.1)) v.currentTime = r.clip_start;
  };
  const onTime = () => {
    const v = ref.current;
    if (v && v.currentTime >= r.clip_end) v.pause();
  };
  return (
    <video ref={ref} className="player search-clip" controls preload="metadata" poster={r.poster_url || undefined}
      src={`${r.video_url}#t=${r.clip_start},${r.clip_end}`} onPlay={onPlay} onTimeUpdate={onTime}
      aria-label={`Clip from ${r.title}, ${r.clip}`} />
  );
}

function Suggestions({ skip = "", pick }) {
  return (
    <div className="row" style={{ flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
      {SUGGESTIONS.filter((s) => s.toLowerCase() !== skip.trim().toLowerCase()).map((s) => (
        <button key={s} type="button" className="btn" onClick={() => pick(s)}>{s}</button>
      ))}
    </div>
  );
}

export default function SearchPage() {
  const [q, setQ] = useState(query().q || "");
  const [asked, setAsked] = useState(query().q || "");
  const [state, setState] = useState({ status: "idle" });
  const [attempt, setAttempt] = useState(0);
  const typing = useRef(null);

  useEffect(() => {
    const onHash = () => {
      const now = query().q || "";
      setAsked(now);
      if (document.activeElement?.id !== "video-search") setQ(now);
    };
    window.addEventListener("hashchange", onHash);
    return () => { window.removeEventListener("hashchange", onHash); clearTimeout(typing.current); };
  }, []);

  useEffect(() => {
    if (!asked.trim()) { setState({ status: "idle" }); return undefined; }
    let live = true;
    const began = Date.now();
    setState((s) => ({ status: "loading", data: s.data }));   // keep the last results (dimmed) while searching
    const settle = (next) => setTimeout(() => live && setState(next), Math.max(0, MIN_SEARCHING_MS - (Date.now() - began)));
    api.search(asked).then((data) => settle({ status: "ok", data }))
      .catch((e) => settle({ status: "error", message: e.message }));
    return () => { live = false; };
  }, [asked, attempt]);

  const go = (text, replace = false) => {
    const t = text.trim();
    navigate(t ? `/search?q=${encodeURIComponent(t)}` : "/search", { replace });
  };
  const pick = (s) => { setQ(s); go(s); };
  const onType = (e) => {
    const v = e.target.value;
    setQ(v);
    clearTimeout(typing.current);                 // search as you type, once typing pauses
    typing.current = setTimeout(() => go(v, true), 400);
  };
  const submit = (e) => {
    e.preventDefault();
    clearTimeout(typing.current);
    if (q.trim() === asked.trim()) setAttempt((n) => n + 1);   // same words again: search again
    else go(q);
  };
  const play = (r) => navigate(`${r.open}?t=${r.t}`);
  const loading = state.status === "loading";
  const data = state.data;

  return (
    <>
      <PageHead title="Search inside videos"
        subtitle="Find the moment a word or topic is said, preview that part, and play the video from there."
        crumbs={[{ label: "Home", to: "/" }, { label: "Search" }]} />

      <form className="row search-bar" role="search" onSubmit={submit} style={{ marginBottom: 12, gap: 12 }}>
        <div className="input-wrap" style={{ flex: 1, minWidth: 0 }}>
          <Icon name="search" size={18} />
          <label htmlFor="video-search" className="sr-only">Word or phrase said in the video</label>
          <input id="video-search" className="input" type="search" placeholder='e.g. "home loan"' value={q} autoFocus
            autoComplete="off" onChange={onType} />
        </div>
        <button type="submit" className="btn btn-primary" disabled={!q.trim() || loading} style={{ minWidth: 130 }}>
          {loading ? <><span className="spinner sm" aria-hidden="true" />Searching…</> : <><Icon name="search" size={16} />Search</>}
        </button>
      </form>

      <div className="search-status" role="status" aria-live="polite">
        {loading && <><span className="spinner sm" aria-hidden="true" />Searching every video for “{asked.trim()}”…</>}
        {state.status === "ok" && data.count > 0 && (
          <span>Found “{data.query}” in <b>{data.count} place{data.count === 1 ? "" : "s"}</b> across {data.videos} video
            {data.videos === 1 ? "" : "s"}{data.searched ? ` (${data.searched} videos searched)` : ""}.</span>
        )}
        {state.status === "ok" && data.count === 0 && <span>No match found for “{data.query}”.</span>}
      </div>
      {loading && <div className="progress indeterminate" style={{ marginBottom: 16 }} aria-hidden="true"><span /></div>}

      {state.status === "idle" && (
        <section className="panel">
          <Empty icon="search" title="Search what the videos say"
            body="Type a word or phrase. Every finished video's narration is searched, screen demos and animated videos alike."
            action={<Suggestions pick={pick} />} />
        </section>
      )}

      {loading && !data && <div className="stack">{[0, 1].map((i) => <div key={i} className="skeleton" style={{ height: 200 }} />)}</div>}

      {state.status === "error" && (
        <section className="panel">
          <Empty icon="search" title="Search isn't working right now"
            body={`The search couldn't reach the Zen Studio server (${state.message}). Check that the server is running, then try again.`}
            action={<button type="button" className="btn btn-primary" onClick={() => setAttempt((n) => n + 1)}>Try again</button>} />
        </section>
      )}

      {state.status === "ok" && data.count === 0 && (
        <section className="panel">
          <Empty icon="search" title="Match not available"
            body={`“${data.query}” isn't said in any of the ${data.searched || ""} finished videos. Try fewer words, another word for the same thing, or numbers written as words (e.g. "eight point seven five").`}
            action={<Suggestions skip={data.query} pick={pick} />} />
        </section>
      )}

      {data && data.count > 0 && (loading || state.status === "ok") && (
        <ol className="stack" style={{ listStyle: "none", margin: 0, padding: 0, opacity: loading ? 0.45 : 1, transition: "opacity 150ms" }}
          aria-label="Search results" aria-busy={loading}>
          {data.results.map((r, i) => (
            <li key={`${r.kind}-${r.id}-${r.t}`} className="panel rise search-result" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
              <Clip r={r} />
              <div className="stack" style={{ gap: 10, minWidth: 0 }}>
                <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                  <span className="tag">{r.kind === "animated" ? "Animated video" : "Screen demo"}</span>
                  {!r.phrase && <span className="meta">all the words are said in this part</span>}
                </div>
                <h2 className="section-title" style={{ fontSize: 19, margin: 0 }}>{r.title}</h2>
                {r.about && <p className="search-about">{r.about}</p>}
                <p className="search-text"><span className="search-label">What's said</span>“<Highlight text={r.text} q={data.query} />”</p>
                {r.said_at?.length > 0 && (
                  <p className="meta" style={{ margin: 0 }}>
                    “{data.query}” is said at {r.said_at.join(", ")}. The clip starts where this topic starts.
                  </p>
                )}
                <div className="row" style={{ gap: 10, flexWrap: "wrap", marginTop: "auto" }}>
                  <button type="button" className="btn btn-primary" onClick={() => play(r)}>
                    <Icon name="play" size={16} />Play from {r.at}
                  </button>
                  <span className="meta">Topic clip {r.clip}</span>
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
