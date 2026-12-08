// What the Create wallet dialog deploys: a basic wallet signed by one key of
// the chosen scheme, upgradable or not. No SDK import: the unit tests run on
// plain node.
import { upgradeManagerComponent } from "./account-upgrades.ts";
import { type SignatureScheme, singleSigComponent } from "./single-sig.ts";

// The SDK's wallet factory signs with Falcon and adds no Upgrade Manager: it
// builds the plain wallet, as it always did. Any other wallet is put together
// by the app's account builder (`accountBuilderFor`), the one an upgrade
// rebuilds the code with.
export const usesWalletFactory = ({
  scheme,
  upgradable,
}: {
  scheme: SignatureScheme;
  upgradable: boolean;
}) => scheme === "falcon" && !upgradable;

// The components of a wallet built by the app, after the basic wallet:
// Single Sig on the key's commitment, then the Upgrade Manager when the
// wallet's code can be replaced later.
export const newWalletComponents = ({
  scheme,
  publicKey,
  upgradable,
}: {
  scheme: SignatureScheme;
  publicKey: string;
  upgradable: boolean;
}) => [
  singleSigComponent({ scheme, publicKey }),
  ...(upgradable ? [upgradeManagerComponent()] : []),
];
