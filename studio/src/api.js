async function request(path, options = {}) {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) {
    let message = res.statusText;
    try {
      const body = await res.json();
      message = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
    } catch {
      /* non-JSON error body */
    }
    throw new Error(message);
  }
  return res.json();
}

const base = "/api/studio";
const post = (path, body) => request(base + path, { method: "POST", body: body ? JSON.stringify(body) : undefined });
const ppt = "/api/ppt";   // the PPT skill
const pptPost = (path, body) => request(ppt + path, { method: "POST", body: JSON.stringify(body || {}) });

export const api = {
  options: () => request(`${base}/options`),
  settings: () => request(`${base}/settings`),
  saveSettings: (body) => request(`${base}/settings`, { method: "PUT", body: JSON.stringify(body) }),
  checkUrl: (url) => post("/check-url", { url }),
  jobs: () => request(`${base}/jobs`),
  archiveJobs: () => request(`${base}/archive`),
  job: (id) => request(`${base}/jobs/${id}`),
  createJob: (body) => post("/jobs", body),
  saveScript: (id, yaml) => request(`${base}/jobs/${id}/script`, { method: "PUT", body: JSON.stringify({ yaml }) }),
  approve: (id) => post(`/jobs/${id}/approve`),
  retry: (id) => post(`/jobs/${id}/retry`),
  redraft: (id) => post(`/jobs/${id}/redraft`),
  narration: (id) => request(`${base}/jobs/${id}/narration`),
  remove: (id) => request(`${base}/jobs/${id}`, { method: "DELETE" }),
  // the PPT skill (/api/ppt): decks from a narration, transcript or notes
  deckTemplates: () => request(`${ppt}/templates`),
  briefOptions: () => request(`${ppt}/brief-options`),
  deckSampleUrl: (template) => `${ppt}/templates/${template}/sample`,
  decks: (video) => request(`${ppt}/decks${video ? `?video=${encodeURIComponent(video)}` : ""}`),
  archivedDecks: () => request(`${ppt}/decks/archive`),
  deck: (id) => request(`${ppt}/decks/${id}`),
  createDeck: (body) => pptPost("/decks", body),
  archiveDeck: (id) => pptPost(`/decks/${id}/archive`, {}),
  restoreDeck: (id) => pptPost(`/decks/${id}/restore`, {}),
  permanentlyDeleteArchivedDeck: (id) => request(`${ppt}/decks/archive/${id}`, { method: "DELETE" }),
  buildDeck: (id, body) => pptPost(`/decks/${id}/build`, body),
  reviseDeck: (id, body) => pptPost(`/decks/${id}/revise`, body),
  approveDeck: (id) => pptPost(`/decks/${id}/approve`, {}),
  writeReport: (id, body) => pptPost(`/decks/${id}/report`, body),
  reportPreviewUrl: (id, template) => `${ppt}/decks/${id}/report/preview?template=${template}`,
  deckPreviewUrl: (id, template, file) => `${ppt}/decks/${id}/preview/${template}/${file}`,
  removeDeck: (id) => request(`${ppt}/decks/${id}`, { method: "DELETE" }),
  deckDownloadUrl: (id, name) => `${ppt}/decks/${id}/files/${name}`,
  deckShotUrl: (id, file) => `${ppt}/decks/${id}/pages/${file}`,
  restoreJob: (id) => post(`/jobs/${id}/restore`),
  permanentlyDeleteArchivedJob: (id) => request(`${base}/archive/${id}`, { method: "DELETE" }),
  fileUrl: (id, name) => `${base}/jobs/${id}/files/${name}`,
  eventsUrl: (id) => `${base}/jobs/${id}/events`,
  screenRecorderDevices: () => request("/api/stage/5/devices"),
  screenRecorderStatus: () => request("/api/stage/5/status"),
  startScreenRecorder: (body) => request("/api/stage/5/start", { method: "POST", body: JSON.stringify(body) }),
  stopScreenRecorder: () => request("/api/stage/5/stop", { method: "POST" }),
};

/** The file a deck design is saved as (the original Zen Studio design keeps the old name). */
export const deckFile = (template) => (template === "zen" ? "deck.pptx" : `deck-${template}.pptx`);
/** The Word report written in a design's look. */
export const reportFile = (template, fmt = "docx") => (template === "zen" ? `report.${fmt}` : `report-${template}.${fmt}`);
