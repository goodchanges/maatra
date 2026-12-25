import { describe, expect, it, vi } from "vitest";
import { shapeSound } from "./akshara";
import { bookmark, createProgressStore } from "./progress";

const poem = "haavina-haadu";
const story = "koti-chennaya-1";

function memory(initial: string | null = null) {
  let value = initial;
  return {
    getItem: vi.fn(() => value),
    setItem: vi.fn((_key: string, text: string) => { value = text; }),
    removeItem: vi.fn(() => { value = null; }),
  };
}

describe("shared reading progress", () => {
  it("keeps the current page pending until its letters and visit can be saved together", () => {
    const disk = memory();
    const store = createProgressStore(() => disk);
    store.remember(poem, 0, 4);
    expect(store.getSnapshot().books[poem]).toEqual({ current: 0, seen: 0, finished: 0 });
    store.open(poem, 0, 4, ["ಬ"]);
    store.finish(poem, 0, 4);
    store.remember(poem, 1, 4);

    const restored = createProgressStore(() => disk);
    expect(restored.getSnapshot().books[poem]).toEqual({ current: 1, seen: 1, finished: 1 });
    expect(restored.getSnapshot().learned).toEqual(["ಬ"]);
    disk.setItem.mockClear();
    restored.open(poem, 1, 4, ["ಬ", "ಹ"]);
    expect(disk.setItem).toHaveBeenCalledOnce();
    expect(createProgressStore(() => disk).getSnapshot()).toEqual({
      learned: ["ಬ", "ಹ"],
      books: { [poem]: { current: 1, seen: 2, finished: 1 } },
    });
  });

  it("tracks seeing, learning and finishing separately across reloads", () => {
    const disk = memory();
    const store = createProgressStore(() => disk);
    expect(store.getSnapshot()).toEqual({ learned: [], books: {} });
    expect(disk.getItem).toHaveBeenCalledWith("maatra:v1");
    store.learn(["ಜ"]);
    store.open(poem, 0);
    expect(store.getSnapshot().learned).toEqual(["ಜ"]);
    expect(bookmark(store.getSnapshot(), poem, 4)).toEqual({ current: 0, seen: 1, finished: 0 });
    store.learn(["ಬ", "ೆ", "ಲ", "ಜ"]);
    const restored = createProgressStore(() => disk);
    expect(restored.getSnapshot().learned).toEqual(["ಜ", "ಬ", "ೆ", "ಲ"]);
    expect(restored.getSnapshot().books[poem]?.seen).toBe(1);
    restored.finish(poem, 0, 4);
    restored.open(poem, 1);
    restored.learn(["ೀ"]);
    restored.open(story, 0);
    const fresh = createProgressStore(() => disk).getSnapshot();
    expect(fresh.books[poem]).toEqual({ current: 1, seen: 2, finished: 1 });
    expect(fresh.books[story]).toEqual({ current: 0, seen: 1, finished: 0 });
    expect(fresh.learned).toEqual(["ಜ", "ಬ", "ೆ", "ಲ", "ೀ"]);
  });

  it("preserves the furthest page on Back, on a reread and until an explicit reset", () => {
    const disk = memory();
    const store = createProgressStore(() => disk);
    const changed = vi.fn();
    const unsubscribe = store.subscribe(changed);
    store.learn(["ಹ"]);
    expect(changed).toHaveBeenCalledOnce();
    unsubscribe();
    for (let i = 0; i < 4; i++) {
      store.open(poem, i);
      store.finish(poem, i, 4);
    }
    store.open(poem, 0);
    store.finish(poem, 0, 4);
    store.open(poem, 1);
    store.open(poem, 0);
    expect(store.getSnapshot().books[poem]).toEqual({ current: 0, seen: 4, finished: 4 });
    store.forget();
    expect(changed).toHaveBeenCalledOnce();
    expect(disk.removeItem).toHaveBeenCalledWith("maatra:v1");
    expect(store.getSnapshot()).toEqual({ learned: [], books: {} });
  });

  it("ignores broken data and out-of-range bookmarks", () => {
    for (const data of ["{", "null", "5", "[]", '{"learned":"bad"}',
      '{"learned":[null],"books":{}}', '{"learned":["junk"],"books":{}}']) {
      expect(createProgressStore(() => memory(data)).getSnapshot()).toEqual({ learned: [], books: {} });
    }
    const data = JSON.stringify({
      learned: ["ರ", "ರ", "ಾ"],
      books: { [poem]: { current: -1, finished: 0, seen: 1 }, [story]: { current: 99, finished: 99, seen: 100 } },
    });
    const progress = createProgressStore(() => memory(data)).getSnapshot();
    expect(progress.learned).toEqual(["ರ", "ಾ"]);
    expect(bookmark(progress, poem, 4)).toBeUndefined();
    expect(bookmark(progress, story, 30)).toBeUndefined();
  });

  it("works in memory if storage access or a write is blocked", () => {
    const blocked = () => { throw new Error("Blocked"); };
    for (const access of [blocked, () => ({ ...memory(), setItem: blocked, removeItem: blocked })]) {
      const store = createProgressStore(access);
      store.learn(["ಜ"]);
      store.open(story, 0);
      expect(store.getSnapshot().learned).toEqual(["ಜ"]);
      expect(store.getSnapshot().books[story]?.current).toBe(0);
      store.forget();
      expect(store.getSnapshot().learned).toEqual([]);
    }
  });
});

it("gives a standalone sound for a cluster, a letter, a sign and a mark", () => {
  expect(["ಬ", "ೆ", "ನ್ನ", "ಎ", "ು", "ಂ"].map(shapeSound)).toEqual(["ba", "e", "nna", "e", "u", "m"]);
  expect(shapeSound("junk")).toBeUndefined();
});
