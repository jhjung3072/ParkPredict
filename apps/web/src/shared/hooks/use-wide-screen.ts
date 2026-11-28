"use client";

import { useSyncExternalStore } from "react";

const query = "(min-width: 1100px)";
const snapshot = () => window.matchMedia(query).matches;
const fallback = () => false;

function subscribe(notify: () => void) {
  const media = window.matchMedia(query);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
}

export function useWideScreen() {
  return useSyncExternalStore(subscribe, snapshot, fallback);
}
