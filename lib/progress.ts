import story from "../content/books/koti-chennaya-1.events.json";
import { shapeSound } from "./akshara";

const key = "maatra:v1";
export const bookIds = ["haavina-haadu", "koti-chennaya-1"] as const;
export type BookId = (typeof bookIds)[number];

// current is a zero-based index. The high-water marks count pages, so an
// opened page can be revisited without implying that it was finished.
type Position = { current: number; seen: number; finished: number; pendingPart?: number };
export type Progress = { learned: string[]; books: Partial<Record<BookId, Position>> };
type StorageAccess = () => Pick<Storage, "getItem" | "setItem" | "removeItem">;

function partEndingOn(id: BookId, page: number) {
  if (id === "koti-chennaya-1") return story.parts.find((part) => part.pages[1] === page)?.part;
}

function empty(): Progress {
  return { learned: [], books: {} };
}

function read(access: StorageAccess): Progress {
  try {
    const data = JSON.parse(access().getItem(key) ?? "null");
    if (!Array.isArray(data?.learned) || typeof data.books !== "object" || !data.books) return empty();
    const progress = empty();
    progress.learned = [...new Set<string>(data.learned.filter((s: unknown) =>
      typeof s === "string" && shapeSound(s) !== undefined
    ))];
    for (const id of bookIds) {
      const { current, seen, finished, pendingPart } = data.books[id] ?? {};
      if ([current, seen, finished].every(Number.isSafeInteger) && current >= 0 &&
          current <= finished && finished <= seen && seen <= finished + 1) {
        const saved: Position = { current, seen, finished };
        if (pendingPart && pendingPart === partEndingOn(id, finished) && seen === finished &&
            (current === finished || current === finished - 1)) saved.pendingPart = pendingPart;
        progress.books[id] = saved;
      }
    }
    return progress;
  } catch {
    return empty();
  }
}

export function bookmark(progress: Progress, id: BookId, count: number) {
  const saved = progress.books[id];
  if (saved && saved.current < count && saved.seen <= count) return saved;
}

// A stable snapshot also keeps progress across client-side navigation when
// private browsing, storage policies or a full quota prevent persistence.
export function createProgressStore(access: StorageAccess) {
  let state: Progress | undefined;
  const listeners = new Set<() => void>();

  function getSnapshot() {
    return state ??= read(access);
  }

  function save(next: Progress, reset = false) {
    state = next;
    try {
      if (reset) access().removeItem(key);
      else access().setItem(key, JSON.stringify(next));
    } catch {
      // The in-memory snapshot is still available to every screen.
    }
    for (const listener of listeners) listener();
  }

  function position(id: BookId, next: Position, shapes: string[] = []) {
    const progress = getSnapshot();
    const learned = shapes.length ? [...new Set([...progress.learned, ...shapes])] : progress.learned;
    save({ learned, books: { ...progress.books, [id]: next } });
  }

  return {
    getSnapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    learn(shapes: string[]) {
      const progress = getSnapshot();
      const learned = [...new Set([...progress.learned, ...shapes])];
      if (learned.length > progress.learned.length) save({ ...progress, learned });
    },
    // The bookmark is useful even if the reader leaves before the change.
    remember(id: BookId, index: number, count: number) {
      const old = bookmark(getSnapshot(), id, count);
      if (old?.current === index) return;
      position(id, { current: index, seen: old?.seen ?? 0, finished: old?.finished ?? 0 });
    },
    open(id: BookId, index: number, count = Infinity, shapes: string[] = []) {
      const old = bookmark(getSnapshot(), id, count);
      if (old?.current === index && old.seen > index) return;
      position(id, {
        current: index,
        seen: Math.max(old?.seen ?? 0, index + 1),
        finished: old?.finished ?? 0,
      }, shapes);
    },
    finish(id: BookId, index: number, count: number) {
      const old = bookmark(getSnapshot(), id, count);
      const page = index + 1;
      // Only a first crossing opens a retelling. Older bookmarks and rereads
      // have already passed every boundary up to their finished page.
      const pendingPart = page > (old?.finished ?? 0) ? partEndingOn(id, page) : undefined;
      const next: Position = {
        current: page === count ? 0 : page,
        seen: Math.max(old?.seen ?? 0, page),
        finished: Math.max(old?.finished ?? 0, page),
      };
      if (pendingPart) {
        next.pendingPart = pendingPart;
        // Keep the final page on the shelf until its retelling is resolved.
        if (page === count) next.current = index;
      }
      position(id, next);
      return pendingPart;
    },
    completeRetelling(id: BookId, count: number) {
      const old = bookmark(getSnapshot(), id, count);
      if (!old?.pendingPart) return;
      const { seen, finished } = old;
      position(id, { current: finished === count ? 0 : finished, seen, finished });
    },
    forget() { save(empty(), true); },
  };
}
