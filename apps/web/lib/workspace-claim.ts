import { useSyncExternalStore } from "react";

// One workspace per browser: every tab shares the persisted app state, the
// network and the client stores, and a workspace switch replaces all three.
// So a switch claims the workspace for its tab, by writing a new id here, and
// every other tab stops when it sees an id that isn't its own: it shows
// "This workspace was replaced in another tab" (`MidenProvider`), and writes
// nothing more to the state. Left running, it would sync against a store the
// switch deleted, and write its accounts over the next workspace's.
//
// SDK-free: the app shell's providers import it. Renaming the key stops every
// open tab once, on the first switch made by a tab that has the new name.
const STORAGE_KEY = "miden-playground:workspace";

// This tab's workspace. Null when storage is blocked: nothing is checked then.
let own: string | null = null;
// Once replaced, a tab stays so until it reloads.
let replaced = false;

const listeners = new Set<() => void>();

const notify = () => {
  for (const listener of listeners) {
    listener();
  }
};

// Takes the workspace the browser is on as this tab's, at page load. The
// first tab ever names it.
export const adoptWorkspace = () => {
  replaced = false;
  try {
    own = localStorage.getItem(STORAGE_KEY);
    if (own === null) {
      own = crypto.randomUUID();
      localStorage.setItem(STORAGE_KEY, own);
    }
  } catch {
    own = null;
  }
};

// Whether another tab took the workspace since this one loaded. Read from
// storage each time, so it holds before the `storage` event is delivered. A
// removed key counts: whatever cleared it cleared the state too.
export const workspaceReplaced = () => {
  if (replaced || own === null) {
    return replaced;
  }
  try {
    replaced = localStorage.getItem(STORAGE_KEY) !== own;
  } catch {
    // Storage went away: nothing to compare with.
  }
  return replaced;
};

// Takes the workspace for this tab, before it switches to another one: the
// other tabs stop. False in a tab that was itself replaced, which must not
// switch (a switch still waiting on the API when the other tab's landed).
export const claimWorkspace = () => {
  if (workspaceReplaced()) {
    notify();
    return false;
  }
  if (own === null) {
    return true;
  }
  const id = crypto.randomUUID();
  try {
    localStorage.setItem(STORAGE_KEY, id);
    own = id;
  } catch {
    // The other tabs aren't told: as before there was a claim.
  }
  return true;
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  // `key` is null when the whole storage was cleared.
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) {
      listener();
    }
  };
  // A tab the browser froze in the background missed the event.
  window.addEventListener("storage", onStorage);
  document.addEventListener("visibilitychange", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
    document.removeEventListener("visibilitychange", listener);
  };
};

export const useWorkspaceReplaced = () =>
  useSyncExternalStore(subscribe, workspaceReplaced);

adoptWorkspace();
