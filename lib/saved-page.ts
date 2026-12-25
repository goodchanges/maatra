const key = "maatra:page";
type StorageAccess = () => Pick<Storage, "getItem" | "setItem" | "removeItem">;

// Keep one in-memory copy across visits to the shelf, even if the browser
// blocks access to storage. The original photo and computed scores stay out.
export function createPageStore(access: StorageAccess) {
  let page: string | undefined;
  const listeners = new Set<() => void>();

  function getSnapshot() {
    if (page === undefined) {
      try {
        page = access().getItem(key) ?? "";
      } catch {
        page = "";
      }
    }
    return page;
  }

  function save(text: string) {
    page = text;
    try {
      if (text) access().setItem(key, text);
      else access().removeItem(key);
    } catch {
      // The current tab can still display or remove this page.
    }
    for (const listener of listeners) listener();
  }

  return {
    getSnapshot,
    save,
    clear: () => save(""),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}
