import { useCallback, useEffect, useState } from "react";
import Icon from "../icons.jsx";
import { api } from "../api.js";
import { duration, host, relativeTime } from "../format.js";
import { Empty, PageHead, StatusBadge, Tabs, useToast, ConfirmDialog } from "../ui.jsx";
import { navigate } from "../router.js";
import GuideAgent from "../GuideAgent.jsx";

const DECK_STATUS = {
  running: ["b-violet", "Generating"],
  review: ["b-yellow", "To review"],
  done: ["b-green", "Ready"],
  failed: ["b-red", "Failed"],
};

export default function ArchivePage() {
  const toast = useToast();
  const [jobs, setJobs] = useState(null);
  const [decks, setDecks] = useState(null);
  const [videoError, setVideoError] = useState(null);
  const [deckError, setDeckError] = useState(null);
  const [view, setView] = useState("videos");
  const [busyId, setBusyId] = useState(null);
  const [confirmItem, setConfirmItem] = useState(null);

  const refreshVideos = useCallback(async () => {
    try {
      setJobs(await api.archiveJobs());
      setVideoError(null);
    } catch (e) {
      setVideoError(e.message);
    }
  }, []);

  const refreshDecks = useCallback(async () => {
    try {
      setDecks(await api.archivedDecks());
      setDeckError(null);
    } catch (e) {
      setDeckError(e.message);
    }
  }, []);

  const refresh = useCallback(() => Promise.all([refreshVideos(), refreshDecks()]), [refreshVideos, refreshDecks]);
  useEffect(() => { refresh(); }, [refresh]);

  const restore = async (type, item) => {
    const key = `${type}:${item.id}`;
    setBusyId(key);
    try {
      if (type === "videos") await api.restoreJob(item.id);
      else await api.restoreDeck(item.id);
      toast(`“${item.title}” restored to the ${type === "videos" ? "video" : "deck"} Library`);
      if (type === "videos") await refreshVideos();
      else await refreshDecks();
    } catch (e) {
      toast(e.message, "error");
    } finally {
      setBusyId(null);
    }
  };

  const permanentlyDelete = async () => {
    const target = confirmItem;
    if (!target) return;
    setConfirmItem(null);
    const { type, item } = target;
    const key = `${type}:${item.id}`;
    setBusyId(key);
    try {
      if (type === "videos") await api.permanentlyDeleteArchivedJob(item.id);
      else await api.permanentlyDeleteArchivedDeck(item.id);
      toast(`“${item.title}” permanently deleted`, "info");
      if (type === "videos") await refreshVideos();
      else await refreshDecks();
    } catch (e) {
      toast(e.message, "error");
    } finally {
      setBusyId(null);
    }
  };

  const isDecks = view === "decks";
  const items = isDecks ? decks : jobs;
  const error = isDecks ? deckError : videoError;
  const archivedItems = [...(jobs || []), ...(decks || [])];
  const daysLeft = archivedItems.length
    ? Math.min(...archivedItems.map((item) => item.retention_days_left)) : null;

  return (
    <>
      <PageHead
        title="Archive"
        subtitle={`Archived ${isDecks ? "decks" : "videos"} stay here for 30 days, or until you restore or permanently delete them.`}
        actions={<button type="button" className="btn" onClick={() => navigate(isDecks ? "/decks" : "/videos")}><Icon name="library" />Library</button>}
      />
      <div style={{ marginBottom: 16 }}>
        <Tabs label="Archive type" value={view} onChange={setView} tabs={[
          { value: "videos", label: "Videos" },
          { value: "decks", label: "Decks" },
        ]} />
      </div>
      <GuideAgent page="archive" context={{
        daysLeft,
      }} />
      {error && <p className="error-text">Couldn't load archived {isDecks ? "decks" : "videos"}: {error}</p>}
      {!items && !error && <div className="stack">{[0, 1, 2].map((i) => <div key={i} className="skeleton" style={{ height: 112 }} />)}</div>}
      {items && items.length === 0 && (
        <section className="panel">
          <Empty title="Archive is empty"
            body={isDecks
              ? "Decks you archive from their page will appear here. Restore them or permanently delete them before they expire."
              : "Videos you archive from their page will appear here. Restore them or permanently delete them before they expire."} />
        </section>
      )}
      {items?.length > 0 && (
        <ul className="archive-list" aria-label={`Archived ${isDecks ? "decks" : "videos"}`}>
          {items.map((item) => {
            const key = `${view}:${item.id}`;
            const [deckStatusClass, deckStatusLabel] = DECK_STATUS[item.status] || ["b-blue", item.status];
            const origin = item.source_video ? `From video "${item.source_title}"` : item.url ? host(item.url)
              : item.documents ? `From ${item.documents} document${item.documents === 1 ? "" : "s"}` : "From narration";
            return <li className="panel archive-item" key={item.id}>
              <div className="archive-details">
                <h2 className="section-title">{item.title}</h2>
                <span className="meta">{isDecks ? origin : host(item.url)} · created {relativeTime(item.created)}</span>
                <div className="row archive-meta">
                  {isDecks ? <span className={`badge ${deckStatusClass}`}>{deckStatusLabel}</span>
                    : <StatusBadge status={item.status} />}
                  <span className="meta">Archived {relativeTime(item.archived_at || item.created)}</span>
                  <span className={`badge plain ${item.retention_days_left <= 7 ? "b-yellow" : "b-gray"}`}>
                    {item.retention_days_left} {item.retention_days_left === 1 ? "day" : "days"} left before permanent deletion
                  </span>
                  {!isDecks && item.duration != null && <span className="meta">{duration(item.duration)}</span>}
                </div>
              </div>
              <div className="row archive-actions">
                <button type="button" className="btn" disabled={busyId === key} onClick={() => restore(view, item)}>
                  <Icon name="refresh" size={17} />Restore
                </button>
                <button type="button" className="btn btn-danger" disabled={busyId === key} onClick={() => setConfirmItem({ type: view, item })}>
                  <Icon name="trash" size={17} />Delete permanently
                </button>
              </div>
            </li>;
          })}
        </ul>
      )}
      <ConfirmDialog open={Boolean(confirmItem)}
        title={`Delete this ${confirmItem?.type === "decks" ? "deck" : "video"} permanently?`}
        confirmLabel="Delete permanently" confirmClass="btn btn-danger"
        body={confirmItem
          ? `“${confirmItem.item.title}” and its generated files will be permanently deleted. This cannot be undone.`
          : ""}
        onConfirm={permanentlyDelete} onClose={() => setConfirmItem(null)} />
    </>
  );
}
