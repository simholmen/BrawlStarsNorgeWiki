import { useSyncExternalStore } from "react";

// What's open on a page, kept in the address (#trofeer, #badges), so it can be linked to.

const listeners = new Set<() => void>();

export function subscribeHash(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("hashchange", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("hashchange", listener);
  };
}

/** The address' #part without "#"; "" in the server render and first paint. */
export function useHash(): string {
  return useSyncExternalStore(
    subscribeHash,
    () => window.location.hash.slice(1),
    () => "",
  );
}

/** Changes the #part (and drops any query) without scrolling or adding to the browser history. */
export function setHash(hash: string) {
  window.history.replaceState(null, "", `${window.location.pathname}#${hash}`);
  // replaceState fires no event of its own.
  listeners.forEach((l) => l());
}

/** Open in a new tab etc.: leave the click to the browser. */
export function isModifiedClick(e: { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }) {
  return e.metaKey || e.ctrlKey || e.shiftKey || e.altKey;
}
