import { expect, it, vi } from "vitest";
import lines from "../content/books/aloud.json";
import { createPageStore } from "./saved-page";

const text = lines["koti-chennaya-1"].join("\n\n");

it("stores just the page text and removes it without touching the bookmark", () => {
  const data = new Map([["maatra:v1", "bookmark"]]);
  const access = () => ({
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
  });
  const store = createPageStore(access);
  expect(store.getSnapshot()).toBe("");
  const updated = vi.fn();
  const unsubscribe = store.subscribe(updated);
  store.save(text);
  expect(data.get("maatra:page")).toBe(text);
  expect(updated).toHaveBeenCalledOnce();
  unsubscribe();
  const reopened = createPageStore(access);
  expect(reopened.getSnapshot()).toBe(text);
  reopened.clear();
  expect(reopened.getSnapshot()).toBe("");
  expect([...data]).toEqual([["maatra:v1", "bookmark"]]);
});

it("keeps the page available until removed even when storage is blocked", () => {
  const store = createPageStore(() => { throw new Error("Storage is blocked"); });
  expect(store.getSnapshot()).toBe("");
  store.save(text);
  expect(store.getSnapshot()).toBe(text);
  store.clear();
  expect(store.getSnapshot()).toBe("");
});
