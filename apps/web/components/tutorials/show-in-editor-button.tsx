import { Button } from "@workspace/ui/components/button";
import { useIsMobile } from "@workspace/ui/hooks/use-mobile";
import { TextSelect } from "lucide-react";
import { useNavigate } from "react-router";
import useTutorials from "@/hooks/use-tutorials";
import { requestReveal } from "@/lib/source-editors";
import type { Script } from "@/lib/types/script";
import type { CodeRange } from "@/lib/utils/code-range";

// Selects a step's quoted code in the script's source editor, through the
// script's page (lib/source-editors), opened first from another page. On a
// phone the panel covers the editor: it closes, so the selection shows.
const ShowInEditorButton = ({
  script,
  range,
}: {
  script: Script;
  range: CodeRange;
}) => {
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const { closeTutorial } = useTutorials();
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={() => {
        if (!requestReveal(script.id, range)) {
          navigate(`/scripts/${script.id}`);
        }
        if (isMobile) {
          closeTutorial();
        }
      }}
    >
      <TextSelect />
      Show in editor
    </Button>
  );
};

export default ShowInEditorButton;
