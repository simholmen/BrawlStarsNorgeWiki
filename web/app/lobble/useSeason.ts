"use client";

import { useSyncExternalStore } from "react";
import { seasonOf, type Season } from "@/lib/lobbleSeason";

const noSubscription = () => () => {};
const current = (): Season => seasonOf(new Date(), new URLSearchParams(window.location.search).get("sesong"));

/** Lobble's season in this browser: null on the server (the page is static), the real one once
 *  hydrated. `?sesong=jul` or `?sesong=nyttar` in the address shows that look on other days (to check it). */
export function useSeason(): Season {
  return useSyncExternalStore(noSubscription, current, () => null);
}
