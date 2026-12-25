"use client";

import { useSyncExternalStore } from "react";
import { createProgressStore } from "../lib/progress";

export const progress = createProgressStore(() => window.localStorage);

// A static page cannot know this browser's bookmark. Render its contents
// only after React has the local snapshot, including on a hard reload.
export function useProgress() {
  return useSyncExternalStore(progress.subscribe, progress.getSnapshot, () => null);
}
