import { Button } from "@workspace/ui/components/button";
import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import useMultisig from "@/hooks/use-multisig";
import { sleep } from "@/lib/utils";

// Copies a guardian wallet's signer key, read from the keystore. Read when the
// button shows, so the click writes the clipboard right away: Safari refuses a
// write that comes after an await. The key goes in no log, toast or event.
const CopySignerKeyButton = ({ accountId }: { accountId: string }) => {
  const { readSignerKeyHex } = useMultisig();
  const [signerKey, setSignerKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    let cancelled = false;
    readSignerKeyHex(accountId)
      .then((key) => {
        if (!cancelled) {
          setSignerKey(key);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSignerKey(null);
        }
      });
    return () => {
      cancelled = true;
    };
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- once per account.
  }, [accountId]);
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={!signerKey}
      onClick={async () => {
        if (!signerKey || copied) {
          return;
        }
        await navigator.clipboard.writeText(signerKey);
        setCopied(true);
        await sleep(1000);
        setCopied(false);
      }}
    >
      {copied ? <Check /> : <Copy />}
      {copied ? "Copied!" : "Copy signer key"}
    </Button>
  );
};

export default CopySignerKeyButton;
