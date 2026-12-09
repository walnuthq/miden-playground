import { Checkbox } from "@workspace/ui/components/checkbox";
import { Label } from "@workspace/ui/components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select";
import type { Script } from "@/lib/types/script";
import { componentTitle } from "@/lib/utils/account-components";
import {
  DEFAULT_SIGNATURE_SCHEME,
  type SignatureScheme,
  signatureSchemes,
} from "@/lib/utils/single-sig";

// What the account dialogs share: Deploy, Upgrade, Create wallet and Change
// signing key. Those that preview a transaction are non-modal
// (`modal={false}`, `disablePointerDismissal`) and hold wide content: a
// column that shrinks to the dialog's width, scrolling when taller than the
// screen (phone-layout.md).
export const accountDialogContentClassName =
  "max-h-[calc(100dvh-2rem)] grid-cols-[minmax(0,1fr)] overflow-y-auto sm:max-w-160";

// A choice among account components, by title.
export const AccountComponentSelect = ({
  id,
  scripts,
  value,
  onValueChange,
  placeholder,
  disabled,
}: {
  id: string;
  scripts: Script[];
  value: string;
  onValueChange: (scriptId: string) => void;
  placeholder: string;
  disabled?: boolean;
}) => (
  <Select
    items={scripts.map((script) => ({
      value: script.id,
      label: componentTitle(script),
    }))}
    onValueChange={(value) => onValueChange(value ?? "")}
    value={value || null}
    disabled={disabled}
  >
    <SelectTrigger id={id} className="w-full sm:w-45">
      <SelectValue placeholder={placeholder} />
    </SelectTrigger>
    <SelectContent>
      {scripts.map((script) => (
        <SelectItem key={script.id} value={script.id}>
          {componentTitle(script)}
        </SelectItem>
      ))}
    </SelectContent>
  </Select>
);

// The scheme of a key the Playground generates: the Create wallet and Change
// signing key dialogs'.
export const SignatureSchemeSelect = ({
  id,
  value,
  onValueChange,
  disabled,
}: {
  id: string;
  value: SignatureScheme;
  onValueChange: (scheme: SignatureScheme) => void;
  disabled?: boolean;
}) => (
  <Select
    items={signatureSchemes}
    onValueChange={(value) => onValueChange(value ?? DEFAULT_SIGNATURE_SCHEME)}
    value={value}
    disabled={disabled}
  >
    <SelectTrigger id={id} className="w-full sm:w-45">
      <SelectValue placeholder="Select signature scheme…" />
    </SelectTrigger>
    <SelectContent>
      {Object.entries(signatureSchemes).map(([value, label]) => (
        <SelectItem key={value} value={value}>
          {label}
        </SelectItem>
      ))}
    </SelectContent>
  </Select>
);

// Whether the account is deployed with the Upgrade Manager. Shown only where
// `supportsAccountUpgrades` (the caller's check).
export const UpgradableCheckbox = ({
  checked,
  onCheckedChange,
  disabled,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
}) => (
  <div className="flex items-start gap-2 sm:col-span-2">
    <Checkbox
      id="upgradable"
      className="mt-0.5"
      checked={checked}
      disabled={disabled}
      onCheckedChange={(checked) => onCheckedChange(checked)}
    />
    <div className="grid gap-1">
      <Label htmlFor="upgradable">Upgradable</Label>
      <p className="text-xs text-muted-foreground">
        Adds the Upgrade Manager component, so the account&apos;s code can be
        replaced later.
      </p>
    </div>
  </div>
);
