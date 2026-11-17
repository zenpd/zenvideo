import { useEffect, useState } from "react";

const read = () => window.location.hash.replace(/^#/, "") || "/";

/** The ?query of the current hash route, e.g. #/decks/new?video=123 -> { video: "123" }. */
export const query = () => Object.fromEntries(new URLSearchParams(window.location.hash.split("?")[1] || ""));

export function navigate(path) {
  window.location.hash = path;
}

export function useRoute() {
  const [location, setLocation] = useState(read);
  useEffect(() => {
    const onChange = () => setLocation(read());
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  const [path] = location.split("?");
  const query = Object.fromEntries(new URLSearchParams(location.split("?")[1] || ""));
  const job = path.match(/^\/videos\/([\w-]+)$/);
  if (job) return { page: "job", id: job[1], path, query };
  const deck = path.match(/^\/videos\/([\w-]+)\/decks$/);
  if (deck) return { page: "deck", id: deck[1], path, query };
  const linkDeck = path.match(/^\/decks\/([\w-]+)$/);
  if (linkDeck && linkDeck[1] !== "new") {
    return { page: "linkdeck", id: linkDeck[1], path, query };
  }
  const page = {
    "/": "home",
    "/new": "new",
    "/videos": "library",
    "library": "library",
    "/archive": "archive",
    "archive": "archive",
    "/settings": "settings",
    "/screen-recorder": "screenRecorder",
    "/decks": "library",
    "/decks/new": "newdeck",
  }[path] || "home";

  return { page, path, query };
  
}
