import type { TutorialId, TutorialMeta } from "@/lib/types/tutorial";

// What the home page's cards and the project switcher show of each tutorial,
// apart from its steps and state. On its own so the app shell can render them
// before the SDK loads: the step components import the SDK, so the full
// tutorials (loaders.ts) can't be in the shell's graph. Each tutorial's index.ts
// spreads its entry here; loaders.ts checks `stepCount` against the steps in
// dev. A new tutorial gets its entry here first.
export const tutorialMetas: TutorialMeta[] = [
  {
    id: "create-and-fund-wallet",
    number: 1,
    title: "Create and fund a wallet",
    tagline: "Create a new wallet and fund it using a faucet.",
    description:
      "In this first tutorial, you'll create a new wallet and learn how to fund it by creating your first Miden Transactions.",
    category: "beginner",
    networkId: "mmck",
    initialRoute: "/accounts",
    stepCount: 6,
    requiresWallet: false,
  },
  {
    id: "transfer-assets-between-wallets",
    number: 2,
    title: "Transfer assets between wallets",
    tagline: "Transfer tokens between two wallets.",
    description:
      "In this tutorial, you'll learn how to transfer assets from one wallet to another.",
    category: "beginner",
    networkId: "mmck",
    initialRoute: "/accounts",
    stepCount: 5,
    requiresWallet: false,
  },
  {
    id: "connect-wallet-and-sign-transactions",
    number: 3,
    title: "Connect a wallet and sign transactions",
    tagline: "Connect your Bread Wallet and sign transactions on testnet.",
    description:
      "In this tutorial, you'll connect your Bread Wallet to the Miden Playground and sign transactions on Miden testnet.",
    category: "beginner",
    networkId: "mtst",
    initialRoute: "/accounts",
    stepCount: 5,
    requiresWallet: true,
  },
  {
    id: "private-transfers",
    number: 4,
    title: "Private transfers",
    tagline: "Send assets privately from Bread Wallet to Para Wallet.",
    description:
      "In this tutorial, you'll fund a private Bread Wallet and send assets in a private note to a public Para Wallet on Miden testnet.",
    category: "beginner",
    networkId: "mtst",
    initialRoute: "/accounts",
    stepCount: 6,
    requiresWallet: true,
  },
  {
    id: "wallet-backup-using-miden-guardian",
    number: 5,
    title: "Wallet backup using Miden Guardian",
    tagline: "Back up a private wallet with Miden Guardian.",
    description:
      "In this tutorial, you'll back up and restore a private wallet with Miden Guardian, an off-chain service that backs up and syncs private account state across devices without being able to move your funds.",
    category: "advanced",
    networkId: "mtst",
    initialRoute: "/accounts",
    stepCount: 7,
    requiresWallet: false,
  },
  {
    id: "interact-with-the-counter-contract",
    number: 6,
    title: "Interact with the counter contract",
    tagline: "Increment a counter contract deployed on testnet.",
    description:
      "In this tutorial, you'll read the code of a counter contract deployed on testnet, import it into the Playground and increment its counter.",
    category: "beginner",
    networkId: "mtst",
    initialRoute: "/scripts",
    stepCount: 6,
    requiresWallet: false,
  },
  {
    id: "deploy-a-counter-contract",
    number: 7,
    title: "Deploy a counter contract",
    tagline: "Deploy your own counter contract on a MockChain.",
    description:
      "In this tutorial, you'll customize a counter contract, deploy it on a MockChain, a chain that runs in your browser, and increment its counter.",
    category: "advanced",
    networkId: "mmck",
    initialRoute: "/scripts",
    stepCount: 6,
    requiresWallet: false,
  },
  {
    id: "timelock-p2id-note",
    number: 8,
    title: "Timelock P2ID note",
    tagline: "Create your own timelocked P2ID note.",
    description:
      "In this tutorial, you'll write a timelocked P2ID note script and create a Note that its target account can only consume once a given block height is reached.",
    category: "advanced",
    networkId: "mtst",
    initialRoute: "/scripts",
    stepCount: 5,
    requiresWallet: true,
  },
  {
    id: "network-transactions",
    number: 9,
    title: "Network transactions",
    tagline: "Deploy a network counter and increment it with a network note.",
    description:
      "In this tutorial, you'll deploy a network counter contract on testnet and increment it with a network note, consumed by the network transaction builder.",
    category: "advanced",
    networkId: "mtst",
    initialRoute: "/accounts",
    stepCount: 5,
    requiresWallet: true,
  },
  {
    id: "foreign-procedure-invocation",
    number: 10,
    title: "Foreign procedure invocation",
    tagline:
      "Copy a counter contract's count with a read-only cross-contract call.",
    description:
      "In this tutorial, you'll deploy a Count Reader contract on testnet that reads the count of a counter contract with foreign procedure invocation (FPI) and copies it to its own storage.",
    category: "advanced",
    networkId: "mtst",
    initialRoute: "/scripts",
    stepCount: 6,
    requiresWallet: false,
  },
  {
    id: "your-first-smart-contract-and-custom-note",
    number: 11,
    title: "Your first smart contract and custom note",
    tagline: "Write a counter contract and a custom note to increment it.",
    description:
      "In this tutorial, you'll write a counter contract and a custom note script, deploy the contract on testnet and increment its counter with a custom note.",
    category: "advanced",
    networkId: "mtst",
    initialRoute: "/scripts",
    stepCount: 8,
    requiresWallet: true,
  },
  {
    id: "contract-verification",
    number: 12,
    title: "Contract verification",
    tagline: "Verify a contract's source code so anyone can interact with it.",
    description:
      "In this tutorial, you'll extend a counter contract, deploy it on testnet, and verify an unverified copy of it by uploading its source code to the Playground.",
    category: "advanced",
    networkId: "mtst",
    initialRoute: "/scripts",
    stepCount: 7,
    requiresWallet: false,
  },
  {
    id: "upgrade-a-contract",
    number: 13,
    title: "Upgrade a contract",
    tagline: "Replace a deployed contract's code and keep its storage.",
    description:
      "In this tutorial, you'll deploy an upgradable counter contract on a MockChain, change its code and upgrade it in place, keeping its address and its count.",
    category: "advanced",
    networkId: "mmck",
    initialRoute: "/scripts",
    stepCount: 7,
    requiresWallet: false,
  },
  {
    id: "post-quantum-wallet",
    number: 14,
    title: "Upgrade a wallet to post-quantum signatures",
    tagline: "Move a deployed wallet from ECDSA to Falcon, same address.",
    description:
      "In this tutorial, you'll create an ECDSA wallet on a MockChain, upgrade its authentication component to one that can change its key, then switch it to a Falcon key, keeping its address and its assets.",
    category: "advanced",
    networkId: "mmck",
    initialRoute: "/accounts",
    stepCount: 6,
    requiresWallet: false,
  },
  {
    id: "swap-assets",
    number: 15,
    title: "Trade assets with swap orders",
    tagline: "Place, fill, cancel and match orders that live in notes.",
    description:
      "In this tutorial, you'll trade two tokens on a MockChain with swap orders, the standard PSWAP note: place an order, fill part of it, collect the payback, cancel the rest, then match two opposite orders through a third wallet.",
    category: "advanced",
    networkId: "mmck",
    initialRoute: "/accounts",
    stepCount: 8,
    requiresWallet: false,
  },
];

export const tutorialMeta = (id: Exclude<TutorialId, "">): TutorialMeta => {
  const meta = tutorialMetas.find((meta) => meta.id === id);
  if (!meta) {
    throw new Error(`No entry for tutorial "${id}" in tutorials/meta.ts`);
  }
  return meta;
};

// The tutorial "Next tutorial" leads to from tutorial `number`: the next one
// that can be started, if any.
export const nextTutorialMeta = (
  number: number,
  metas: TutorialMeta[] = tutorialMetas,
): TutorialMeta | undefined =>
  metas.slice(number).find((meta) => !meta.unavailable);
