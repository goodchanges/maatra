"use client";

import { useSyncExternalStore } from "react";
import { createPageStore } from "../lib/saved-page";

export const savedPage = createPageStore(() => window.localStorage);

export function useSavedPage() {
  return useSyncExternalStore(savedPage.subscribe, savedPage.getSnapshot, () => null);
}
