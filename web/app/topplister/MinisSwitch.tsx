"use client";

import { useSyncExternalStore } from "react";

// "Ta med minis" on /topplister/: switches between the two sets of lists the server sends
// (lib/toplistsBuild.ts lists / listsWithMinis). The choice is remembered in this browser.

const KEY = "topplister-minis";
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function read(): boolean {
  try {
    return window.localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

function write(on: boolean) {
  try {
    window.localStorage.setItem(KEY, on ? "1" : "0");
  } catch {
    // Private mode etc.: the switch still works for this page view via the listeners below.
  }
  fallback = on;
  listeners.forEach((l) => l());
}

// Used when localStorage can't be written, so the checkbox still follows clicks.
let fallback: boolean | null = null;

/** Whether minis are on. Server render and first paint: off, then the remembered choice. */
export function useMinis(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => fallback ?? read(),
    () => false,
  );
}

export default function MinisSwitch({ count, on }: { count: number; on: boolean }) {
  return (
    <label
      className="toplist-minis"
      title={`${count} mini-kontoer: 3v3-seire, Showdown-seire og XP legges til hovedkontoen; i de andre listene står miniene for seg selv`}
    >
      <input type="checkbox" checked={on} onChange={(e) => write(e.target.checked)} />
      Ta med minis
    </label>
  );
}
