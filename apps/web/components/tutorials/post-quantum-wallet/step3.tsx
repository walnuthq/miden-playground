import { Plus } from "lucide-react";
import NextStepButton from "@/components/tutorials/next-step-button";
import usePostQuantumWallet from "@/components/tutorials/post-quantum-wallet/use-post-quantum-wallet";
import {
  ButtonName,
  CodeBlock,
  InlineCode,
} from "@/components/tutorials/prose";
import TutorialLink from "@/components/tutorials/tutorial-link";
import TutorialStepAlert from "@/components/tutorials/tutorial-step-alert";
import type { TutorialStep } from "@/lib/types/tutorial";

// Compiled as the example has it: set_public_key keeps the root the account
// page's "Change signing key" button looks for (wallet.ts).
const useCompleted = () => {
  const { scriptChangesKey } = usePostQuantumWallet();
  return scriptChangesKey;
};

// The lines quoted here are apps/api/templates/auth-single-sig-rotatable.masm's:
// after editing the template, check them.
const Step3: TutorialStep = {
  title: "Compile an auth component that can change its key.",
  Content: () => {
    const completed = useCompleted();
    const { script } = usePostQuantumWallet();
    const compiledUndone = script?.status === "compiled" && !completed;
    return (
      <>
        <p>
          Head to the <TutorialLink href="/scripts">scripts page</TutorialLink>{" "}
          and click the <ButtonName icon={Plus}>Create new script</ButtonName>{" "}
          button. Enter a name, for example <strong>rotatable-auth</strong>,
          then select the <strong>Authentication Component</strong> type and the{" "}
          <strong>Rotatable Single Sig</strong> example.
        </p>
        <p>
          Its{" "}
          <strong>
            <InlineCode>auth_tx</InlineCode>
          </strong>{" "}
          is Single Sig's, line for line, and it declares the same two slots, so
          the wallet's key and scheme carry over. What it adds is{" "}
          <strong>
            <InlineCode>set_public_key</InlineCode>
          </strong>
          , at the end of the file, which writes a new key commitment and scheme
          into them:
        </p>
        <CodeBlock
          script={script}
          code={`pub proc set_public_key(pub_key: word, scheme_id: felt)
    push.PUBLIC_KEY_COMMITMENT_SLOT[0..2] exec.native_account::set_item
    dropw
    dup exec.signature::assert_supported_scheme
    push.0.0.0 movup.3
    push.SCHEME_ID_SLOT[0..2] exec.native_account::set_item
    dropw
end`}
        />
        <p>
          <strong>
            <InlineCode>auth_tx</InlineCode>
          </strong>{" "}
          reads the slots' values from the start of the Transaction, so the
          Transaction that changes the key is still signed by the old one. The
          next one is signed by the new key.
        </p>
        <p>
          Click the <em>"Compile"</em> button above the editor, without changing
          the code.
        </p>
        <TutorialStepAlert
          completed={completed}
          title="Action required: Create and compile the Rotatable Single Sig script."
          titleWhenCompleted="You compiled an authentication component that can change its key."
          description={
            <p>
              Click the <ButtonName icon={Plus}>Create new script</ButtonName>{" "}
              button, create an <strong>Authentication Component</strong> script
              from the <strong>Rotatable Single Sig</strong> example, then click
              the <em>"Compile"</em> button above the editor.
            </p>
          }
          hint={
            compiledUndone && (
              <p>
                Your script compiled, but its{" "}
                <strong>
                  <InlineCode>set_public_key</InlineCode>
                </strong>{" "}
                isn't the example's. Undo your changes, or create the script
                again from the <strong>Rotatable Single Sig</strong> example,
                and click the <em>"Compile"</em> button again.
              </p>
            )
          }
        />
      </>
    );
  },
  NextStepButton: () => {
    const completed = useCompleted();
    return <NextStepButton disabled={!completed} />;
  },
};

export default Step3;
