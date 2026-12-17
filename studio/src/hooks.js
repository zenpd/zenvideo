import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api.js";
import { ACTIVE } from "./format.js";

export function useJobs() {
  const [jobs, setJobs] = useState(null);
  const [error, setError] = useState(null);

  const refresh = useCallback(() => {
    api.jobs().then((j) => {
      setJobs(j);
      setError(null);
    }).catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const busy = jobs?.some((j) => ACTIVE.has(j.status));
  useEffect(() => {
    if (!busy) return undefined;
    const t = setInterval(refresh, 3000);
    return () => clearInterval(t);
  }, [busy, refresh]);

  return { jobs, error, refresh };
}

export function useJob(id) {
  const [job, setJob] = useState(null);
  const [logs, setLogs] = useState([]);
  const [error, setError] = useState(null);
  const lastPhase = useRef("");

  const refresh = useCallback(() => {
    api.job(id).then((j) => {
      setJob(j);
      setError(null);
    }).catch((e) => setError(e.message));
  }, [id]);

  useEffect(() => {
    setJob(null);
    setLogs([]);
    lastPhase.current = "";
    refresh();
    const source = new EventSource(api.eventsUrl(id));
    source.addEventListener("log", (e) => setLogs((l) => [...l, e.data]));
    source.addEventListener("job", (e) => {
      const live = JSON.parse(e.data);
      if (!live) return;
      const phase = `${live.status}:${live.stage}:${JSON.stringify(live.stages)}:${JSON.stringify(live.deck)}`;
      if (phase !== lastPhase.current) {
        lastPhase.current = phase;
        refresh();
      } else {
        setJob((j) => (j ? { ...j, progress: live.progress } : j));
      }
    });
    return () => source.close();
  }, [id, refresh]);

  return { job, logs, error, refresh, setJob };
}

/** A video opened from a search result (#/videos/<id>?t=90) starts playing at that second, once. Returns the ref for
 * the <video>, which may appear later (after the job loads). The search click is a user gesture in this page, so the
 * browser lets it play with sound. */
export function useStartAt() {
  const ref = useRef(null);
  const done = useRef("");
  useEffect(() => {
    const query = window.location.hash.split("?")[1] || "";
    const t = Number(new URLSearchParams(query).get("t"));
    const v = ref.current;
    if (!v || !Number.isFinite(t) || t <= 0 || done.current === window.location.hash) return undefined;
    done.current = window.location.hash;
    const go = () => {
      v.currentTime = t;
      v.play().catch(() => { /* autoplay blocked: the video waits at that moment for the play button */ });
    };
    if (v.readyState >= 1) go();
    else v.addEventListener("loadedmetadata", go, { once: true });
    v.scrollIntoView({ block: "center", behavior: "smooth" });
    return undefined;
  });
  return ref;
}
