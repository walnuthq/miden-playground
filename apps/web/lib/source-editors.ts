import type { CodeEditor } from "@/components/lib/editor";
import type { CodeRange } from "@/lib/utils/code-range";

// The mounted source (`<name>.masm`) editors, by script id. The source editor
// is uncontrolled: code added from outside it (a tutorial's "add to my script"
// button) goes through its model while it's open, which reports the change
// to the app state as typing does, with undo.
const sourceEditors = new Map<string, CodeEditor>();

export const registerSourceEditor = (scriptId: string, editor: CodeEditor) => {
  sourceEditors.set(scriptId, editor);
  editor.onDidDispose(() => {
    if (sourceEditors.get(scriptId) === editor) {
      sourceEditors.delete(scriptId);
    }
  });
};

export const sourceEditor = (scriptId: string) => sourceEditors.get(scriptId);

// Requests to select a range in a script's source ("Show in editor" on a
// tutorial's quoted code), handled by the script's page, which knows how to
// show the source when another tab or file is open. A request made while the
// page isn't there waits for it: the caller navigates to the page, which
// takes it when it subscribes, within a few seconds (a navigation that
// didn't happen leaves none for a later visit).
type RevealListener = (range: CodeRange) => void;
const revealListeners = new Map<string, RevealListener>();
const PENDING_REQUEST_MS = 10_000;
let pendingRequest: {
  scriptId: string;
  range: CodeRange;
  at: number;
} | null = null;

// Whether the script's page took the request (else it waits for the page).
export const requestReveal = (scriptId: string, range: CodeRange) => {
  const listener = revealListeners.get(scriptId);
  if (listener) {
    pendingRequest = null;
    listener(range);
    return true;
  }
  pendingRequest = { scriptId, range, at: Date.now() };
  return false;
};

export const onRevealRequest = (scriptId: string, listener: RevealListener) => {
  revealListeners.set(scriptId, listener);
  if (pendingRequest?.scriptId === scriptId) {
    const { range, at } = pendingRequest;
    pendingRequest = null;
    if (Date.now() - at < PENDING_REQUEST_MS) {
      listener(range);
    }
  }
  return () => {
    if (revealListeners.get(scriptId) === listener) {
      revealListeners.delete(scriptId);
    }
  };
};
