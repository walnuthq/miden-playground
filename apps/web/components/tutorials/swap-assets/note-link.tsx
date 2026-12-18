import type { ReactNode } from "react";
import useSwapAssets from "@/components/tutorials/swap-assets/use-swap-assets";
import TutorialLink from "@/components/tutorials/tutorial-link";

// A link to a note's page once the notes list has it: a transaction's notes
// are in the app state at once, the list follows a sync later (seconds), and
// until then the page has nothing to show. Plain text meanwhile.
const NoteLink = ({
  noteId,
  children,
}: {
  noteId?: string;
  children: ReactNode;
}) => {
  const { listed } = useSwapAssets();
  return noteId && listed(noteId) ? (
    <TutorialLink href={`/notes/${noteId}`}>{children}</TutorialLink>
  ) : (
    children
  );
};

export default NoteLink;
