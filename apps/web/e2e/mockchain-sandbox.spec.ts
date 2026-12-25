import { expect, type Page } from "@playwright/test";
import { test as testnetTest } from "./base-test";
import { compileAndWait, createCounterScript, replaceInEditor } from "./editor";
import {
  componentRow,
  invoke,
  invokeAndSubmit,
  previewDialog,
  submitPreview,
} from "./example";
import {
  clientPanics,
  createWallet,
  expectChainSaveHeld,
  expectNewMockChainSandbox,
  failChainSaves,
  holdableTicks,
  holdNextChainSave,
  MOCK_CHAIN_BADGE,
  MOCK_SUBMIT,
  MOCK_TIMEOUT,
  newMockChainSandbox,
  openAccount,
  syncDuringImports,
  syncsDuringImports,
  watchImports,
} from "./mock-chain";
import { test } from "./mock-chain-start";
import {
  goToPage,
  clickProjectsItem,
  networkBadge,
  openSynced,
  switcher,
} from "./projects-menu";
import { openWhenReady, submitDialog } from "./settled";
import {
  changeKeyButton,
  changeSigningKey,
  createAuthScript,
  createWalletWith,
  expectScheme,
  nonceRow,
  signatureSchemeRow,
  submitUpgrade,
} from "./signing-key";
import {
  logBrowserErrors,
  selectOption,
  TRANSACTION_TIMEOUT,
} from "./tutorial";

// Alone among the files, its tests don't wait for each other: one after the
// other they take 8 min, more than the rest of the run needs. Each has its own
// sandbox.
test.describe.configure({ mode: "parallel" });

// The wallet's MDN amount, the last cell of its assets table's row. The row's
// text runs its cells together ("MDN1,000"), so match the faucet's name.
const mdnAmount = (page: Page) =>
  page
    .getByRole("row")
    .filter({ hasText: "(Faucet A)" })
    .getByRole("cell")
    .last();

// The titles of the components the account's Components tab lists.
const expectComponents = async (page: Page, titles: string[]) => {
  await page.getByRole("tab", { name: "Components" }).click();
  for (const title of ["Basic Wallet", "Single Sig", "Upgrade Manager"]) {
    await expect(page.getByText(title, { exact: true })).toHaveCount(
      titles.includes(title) ? 1 : 0,
    );
  }
};

const upgradeButton = (page: Page) =>
  page.getByRole("button", { name: "Upgrade", exact: true });

const previewAndSubmit = async (page: Page, dialogName: RegExp) => {
  const dialog = page.getByRole("dialog", { name: dialogName });
  await dialog.getByRole("button", { name: "Preview" }).click();
  await expect(dialog.getByText("will be created as a result")).toBeVisible({
    timeout: MOCK_TIMEOUT,
  });
  await submitDialog(dialog, "Submit", MOCK_SUBMIT);
};

test("MockChain sandbox: wallets, faucet, mint, consume, send", async ({
  page,
}) => {
  logBrowserErrors(page);
  await holdableTicks(page);
  await newMockChainSandbox(page);
  await expect(page.getByRole("row", { name: /USDCx/ })).toHaveCount(0);

  await test.step("create two wallets and a faucet, committed without funding", async () => {
    await createWallet(page, "Wallet A");
    await createWallet(page, "Wallet B");
    await page.getByRole("button", { name: "Create new account" }).click();
    await page
      .getByRole("menuitem", { name: "Create new fungible faucet" })
      .click();
    const dialog = page.getByRole("dialog", { name: "Create Fungible Faucet" });
    await submitDialog(dialog, "Create", MOCK_SUBMIT);
    await openAccount(page, "Wallet A");
    // The empty transaction that puts it on chain.
    await expect(nonceRow(page)).toHaveText(/^Nonce\s*1$/);
    // The mock RPC can't import an account its chain doesn't hold.
    await goToPage(page, "Accounts");
    await page.getByRole("button", { name: "Create new account" }).click();
    await expect(
      page.getByRole("menuitem", { name: "Deploy account" }),
    ).toBeVisible();
    await expect(
      page.getByRole("menuitem", { name: "Import account" }),
    ).toHaveCount(0);
    // Miden Guardian signs for real networks.
    await expect(page.getByRole("menuitem", { name: /guardian/i })).toHaveCount(
      0,
    );
    await page.keyboard.press("Escape");
  });

  await test.step("mint 1,000 MDN to Wallet A", async () => {
    await openAccount(page, "Faucet A");
    await page.getByRole("button", { name: "Create new transaction" }).click();
    await page.getByRole("menuitem", { name: "New mint transaction" }).click();
    const dialog = page.getByRole("dialog", { name: /mint transaction$/ });
    await dialog.getByRole("button", { name: "Select account" }).click();
    await page.getByRole("menuitemradio", { name: "Wallet A" }).click();
    await dialog.getByRole("spinbutton", { name: "Amount" }).fill("1000");
    // No tick of the app's sync loop from here: the note below is listed by
    // the sync that follows the transaction, not seconds later by the next
    // tick.
    await page.evaluate(() => {
      window.ticksHeld = true;
    });
    await previewAndSubmit(page, /mint transaction$/);
  });

  await test.step("consume the note with Wallet A", async () => {
    await openAccount(page, "Wallet A");
    await expect(
      page.getByRole("row").filter({ hasText: "(Faucet A)" }),
    ).toBeVisible({ timeout: MOCK_TIMEOUT });
    await page.evaluate(() => {
      window.ticksHeld = false;
    });
    await page.getByRole("button", { name: "Consume all notes" }).click();
    const dialog = page.getByRole("dialog", { name: /consume transaction$/ });
    await expect(dialog.getByText(/1 note will be consumed/)).toBeVisible({
      timeout: MOCK_TIMEOUT,
    });
    await submitDialog(dialog, "Submit", MOCK_SUBMIT);
    await expect(mdnAmount(page)).toHaveText("1,000", {
      timeout: MOCK_TIMEOUT,
    });
    await expect(nonceRow(page)).toHaveText(/^Nonce\s*2$/);
  });

  await test.step("send 250 MDN to Wallet B, which consumes it", async () => {
    await page.getByRole("button", { name: "Create new transaction" }).click();
    await page.getByRole("menuitem", { name: "New send transaction" }).click();
    const dialog = page.getByRole("dialog", { name: /send transaction$/ });
    await dialog.getByPlaceholder("Select an account").click();
    await page.getByRole("option", { name: /Wallet B/ }).click();
    await dialog.getByRole("button", { name: "Select asset" }).click();
    await page.getByRole("menuitemradio", { name: /MDN/ }).click();
    await dialog.getByRole("spinbutton", { name: "Amount" }).fill("250");
    await previewAndSubmit(page, /send transaction$/);
    await expect(mdnAmount(page)).toHaveText("750", { timeout: MOCK_TIMEOUT });

    await openAccount(page, "Wallet B");
    await expect(
      page.getByRole("row").filter({ hasText: "(Wallet A)" }).filter({
        hasText: "250 MDN",
      }),
    ).toBeVisible({ timeout: MOCK_TIMEOUT });
    await page.getByRole("button", { name: "Consume all notes" }).click();
    const consume = page.getByRole("dialog", { name: /consume transaction$/ });
    await expect(consume.getByRole("button", { name: "Submit" })).toBeVisible({
      timeout: MOCK_TIMEOUT,
    });
    await submitDialog(consume, "Submit", MOCK_SUBMIT);
    await expect(mdnAmount(page)).toHaveText("250", { timeout: MOCK_TIMEOUT });
  });

  await test.step("the chain survives a reload", async () => {
    await page.reload();
    await expect(networkBadge(page)).toContainText(/#\d+/, {
      timeout: TRANSACTION_TIMEOUT,
    });
    await expect(mdnAmount(page)).toHaveText("250", { timeout: MOCK_TIMEOUT });
  });
});

// A wallet and a faucet on a MockChain the test started on, at block 2.
const walletAndFaucet = async (page: Page) => {
  await openSynced(page, "/accounts", MOCK_CHAIN_BADGE);
  await createWallet(page, "Wallet A");
  await page.getByRole("button", { name: "Create new account" }).click();
  await page
    .getByRole("menuitem", { name: "Create new fungible faucet" })
    .click();
  await submitDialog(
    page.getByRole("dialog", { name: "Create Fungible Faucet" }),
    "Create",
    MOCK_SUBMIT,
  );
};

// The mint dialog of the faucet whose page is open, at its preview: 1,000 MDN
// to Wallet A.
const previewMint = async (page: Page) => {
  await page.getByRole("button", { name: "Create new transaction" }).click();
  await page.getByRole("menuitem", { name: "New mint transaction" }).click();
  const dialog = page.getByRole("dialog", { name: /mint transaction$/ });
  await dialog.getByRole("button", { name: "Select account" }).click();
  await page.getByRole("menuitemradio", { name: "Wallet A" }).click();
  await dialog.getByRole("spinbutton", { name: "Amount" }).fill("1000");
  await dialog.getByRole("button", { name: "Preview" }).click();
  await expect(dialog.getByText("will be created as a result")).toBeVisible({
    timeout: MOCK_TIMEOUT,
  });
  return dialog;
};

// Mints again, then Wallet A consumes what it was sent: one note, of the mint
// made here. The one before it never reached a saved block.
const mintAndConsumeOneNote = async (page: Page) => {
  await openAccount(page, "Faucet A");
  const mint = await previewMint(page);
  await submitDialog(mint, "Submit", MOCK_SUBMIT);
  await openAccount(page, "Wallet A");
  await expect(
    page.getByRole("row").filter({ hasText: "(Faucet A)" }),
  ).toHaveCount(1, { timeout: MOCK_TIMEOUT });
  await page.getByRole("button", { name: "Consume all notes" }).click();
  const dialog = page.getByRole("dialog", { name: /consume transaction$/ });
  await expect(dialog.getByText(/1 note will be consumed/)).toBeVisible({
    timeout: MOCK_TIMEOUT,
  });
  await submitDialog(dialog, "Submit", MOCK_SUBMIT);
  await expect(mdnAmount(page)).toHaveText("1,000", { timeout: MOCK_TIMEOUT });
};

// A reload between a transaction's execution and the save of its block: the
// chain is saved without the transaction, which the store keeps pending, with
// its account ahead of the chain. Left there, the account's next transaction
// panics the client.
test("MockChain sandbox: a transaction cut by a reload is discarded, and its account transacts again", async ({
  page,
}) => {
  logBrowserErrors(page);
  const panics = clientPanics(page);
  await walletAndFaucet(page);

  await test.step("a mint is cut before its block is saved", async () => {
    await openAccount(page, "Faucet A");
    const dialog = await previewMint(page);
    await holdNextChainSave(page);
    await dialog.getByRole("button", { name: "Submit" }).click();
    await expectChainSaveHeld(page);
    await page.reload();
    await expect(networkBadge(page)).toContainText(MOCK_CHAIN_BADGE, {
      timeout: TRANSACTION_TIMEOUT,
    });
  });

  await test.step("the faucet mints again", () => mintAndConsumeOneNote(page));
  expect(panics).toEqual([]);
});

// A full disk: the block is proven, and its chain can't be saved. Left in the
// client's memory, the block is written to the store by the next sync, and a
// reload then loads a store ahead of its chain, which panics the client on
// every load.
test("MockChain sandbox: a block whose chain can't be saved is taken back, and a reload loads", async ({
  page,
}) => {
  logBrowserErrors(page);
  const panics = clientPanics(page);
  await walletAndFaucet(page);
  await expect(networkBadge(page)).toContainText(/#2\b/);

  // Two: the reload below discards both, and their order matters.
  await test.step("two mints whose blocks can't be saved fail", async () => {
    await openAccount(page, "Faucet A");
    await failChainSaves(page);
    const error = page.locator('[data-sonner-toast][data-type="error"]');
    for (const _mint of [1, 2]) {
      const dialog = await previewMint(page);
      await expect(error).toHaveCount(0);
      await dialog.getByRole("button", { name: "Submit" }).click();
      await expect(error).toContainText("quota", { timeout: MOCK_TIMEOUT });
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
    }
  });

  await test.step("no sync writes the block to the store", async () => {
    // Longer than the auto-sync's 5 s.
    await page.waitForTimeout(7_000);
    await expect(networkBadge(page)).toContainText(/#2\b/);
  });

  await test.step("a reload loads the sandbox, where the faucet mints", async () => {
    await page.reload();
    await expect(networkBadge(page)).toContainText(MOCK_CHAIN_BADGE, {
      timeout: TRANSACTION_TIMEOUT,
    });
    await mintAndConsumeOneNote(page);
  });
  expect(panics).toEqual([]);
});

// spec/post-quantum-wallet-tutorial.md, PR A: the Create wallet dialog picks
// the signature scheme and whether the wallet is upgradable. The wallet the
// app builds itself signs with the key it generated: its first transaction
// puts it on chain, its second consumes a note.
test("MockChain sandbox: an upgradable ECDSA wallet signs its transactions", async ({
  page,
}) => {
  logBrowserErrors(page);
  await newMockChainSandbox(page);

  await test.step("an ECDSA wallet with the Upgrade Manager", async () => {
    await createWalletWith(page, {
      name: "ECDSA Wallet",
      scheme: "ECDSA",
      upgradable: true,
    });
    await openAccount(page, "ECDSA Wallet");
    // The empty transaction that puts it on chain, signed by the ECDSA key.
    await expect(nonceRow(page)).toHaveText(/^Nonce\s*1$/);
    await expect(upgradeButton(page)).toBeVisible({ timeout: MOCK_TIMEOUT });
    await expectComponents(page, [
      "Basic Wallet",
      "Single Sig",
      "Upgrade Manager",
    ]);
    await expectScheme(page, 1);
  });

  await test.step("it consumes a note: the ECDSA key signs", async () => {
    await goToPage(page, "Accounts");
    await page.getByRole("button", { name: "Create new account" }).click();
    await page
      .getByRole("menuitem", { name: "Create new fungible faucet" })
      .click();
    const faucet = page.getByRole("dialog", { name: "Create Fungible Faucet" });
    await submitDialog(faucet, "Create", MOCK_SUBMIT);
    await openAccount(page, "Faucet A");
    await page.getByRole("button", { name: "Create new transaction" }).click();
    await page.getByRole("menuitem", { name: "New mint transaction" }).click();
    const mint = page.getByRole("dialog", { name: /mint transaction$/ });
    await mint.getByRole("button", { name: "Select account" }).click();
    await page.getByRole("menuitemradio", { name: "ECDSA Wallet" }).click();
    await mint.getByRole("spinbutton", { name: "Amount" }).fill("1000");
    await previewAndSubmit(page, /mint transaction$/);
    await openAccount(page, "ECDSA Wallet");
    await expect(
      page.getByRole("row").filter({ hasText: "(Faucet A)" }),
    ).toBeVisible({ timeout: MOCK_TIMEOUT });
    await page.getByRole("button", { name: "Consume all notes" }).click();
    const consume = page.getByRole("dialog", { name: /consume transaction$/ });
    await expect(consume.getByText(/1 note will be consumed/)).toBeVisible({
      timeout: MOCK_TIMEOUT,
    });
    await submitDialog(consume, "Submit", MOCK_SUBMIT);
    await expect(mdnAmount(page)).toHaveText("1,000", {
      timeout: MOCK_TIMEOUT,
    });
    await expect(nonceRow(page)).toHaveText(/^Nonce\s*2$/);
  });

  await test.step("a Falcon wallet can be upgradable too", async () => {
    await goToPage(page, "Accounts");
    await createWalletWith(page, {
      name: "Falcon Upgradable",
      scheme: "Falcon",
      upgradable: true,
    });
    await openAccount(page, "Falcon Upgradable");
    await expect(nonceRow(page)).toHaveText(/^Nonce\s*1$/);
    await expect(upgradeButton(page)).toBeVisible({ timeout: MOCK_TIMEOUT });
    await expectComponents(page, [
      "Basic Wallet",
      "Single Sig",
      "Upgrade Manager",
    ]);
    await expectScheme(page, 2);
  });

  await test.step("an ECDSA wallet without the box has no Upgrade Manager", async () => {
    await goToPage(page, "Accounts");
    await createWalletWith(page, {
      name: "ECDSA Plain",
      scheme: "ECDSA",
      upgradable: false,
    });
    await openAccount(page, "ECDSA Plain");
    await expect(nonceRow(page)).toHaveText(/^Nonce\s*1$/);
    await expectComponents(page, ["Basic Wallet", "Single Sig"]);
    await expectScheme(page, 1);
    await page.getByRole("tab", { name: "Information" }).click();
    await expect(page.getByRole("row", { name: /^Nonce/ })).toBeVisible();
    await expect(upgradeButton(page)).toHaveCount(0);
  });

  await test.step("the default wallet is the SDK's: Falcon, not upgradable", async () => {
    await goToPage(page, "Accounts");
    await createWallet(page, "Wallet E");
    await openAccount(page, "Wallet E");
    await expectComponents(page, ["Basic Wallet", "Single Sig"]);
    await expectScheme(page, 2);
    await page.getByRole("tab", { name: "Information" }).click();
    await expect(page.getByRole("row", { name: /^Nonce/ })).toBeVisible();
    await expect(upgradeButton(page)).toHaveCount(0);
  });

  await test.step("the keys survive a reload: the ECDSA wallet still signs", async () => {
    await page.reload();
    await expect(networkBadge(page)).toContainText(/#\d+/, {
      timeout: TRANSACTION_TIMEOUT,
    });
    await openAccount(page, "ECDSA Wallet");
    await page.getByRole("button", { name: "Create new transaction" }).click();
    await page.getByRole("menuitem", { name: "New send transaction" }).click();
    const send = page.getByRole("dialog", { name: /send transaction$/ });
    await send.getByPlaceholder("Select an account").click();
    await page.getByRole("option", { name: /ECDSA Plain/ }).click();
    await send.getByRole("button", { name: "Select asset" }).click();
    await page.getByRole("menuitemradio", { name: /MDN/ }).click();
    await send.getByRole("spinbutton", { name: "Amount" }).fill("250");
    await previewAndSubmit(page, /send transaction$/);
    await expect(mdnAmount(page)).toHaveText("750", { timeout: MOCK_TIMEOUT });
    await expect(nonceRow(page)).toHaveText(/^Nonce\s*3$/);
  });
});

// The sandbox starts with the counter example's packages, as a Mainnet one
// does: they need apps/api on port 3001.
test("MockChain sandbox: deploy a counter and increment it", async ({
  page,
}) => {
  logBrowserErrors(page);
  const verifications: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/verified-account-components/")) {
      verifications.push(request.url());
    }
  });
  await newMockChainSandbox(page);

  await page.getByRole("button", { name: "Create new account" }).click();
  await page.getByRole("menuitem", { name: "Deploy account" }).click();
  const dialog = page.getByRole("dialog").filter({ hasText: "Deploy Account" });
  await dialog.getByLabel("Name").fill("Mock Counter");
  await selectOption(page, "Account Component", "counter-account");
  // Nothing consumes a network account's notes on a mock chain.
  await dialog
    .getByText("Auth Component", { exact: true })
    .locator("xpath=following::button[@role='combobox'][1]")
    .click();
  await expect(page.getByRole("option", { name: "No Auth" })).toBeVisible();
  await expect(page.getByRole("option", { name: /Network/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await submitDialog(dialog, "Deploy", MOCK_SUBMIT);

  await openAccount(page, "Mock Counter");
  await expect(nonceRow(page)).toHaveText(/^Nonce\s*1$/);
  await page.getByRole("tab", { name: "Components" }).click();
  await expect(await invoke(page, "get_count")).toHaveText(
    /^get_count\s*0\s*Invoke$/,
    {
      timeout: MOCK_TIMEOUT,
    },
  );
  await invoke(page, "increment_count");
  // The preview shows what the transaction costs to run, on the mock client
  // too: not an exact count, which moves with the protocol.
  const preview = previewDialog(page, "increment_count");
  await expect(preview.getByText(/^[\d,]+ VM cycles in total\.$/)).toBeVisible({
    timeout: TRANSACTION_TIMEOUT,
  });
  // The authentication caveat is the simulated account's only.
  await expect(
    preview.getByText("has no authentication", { exact: false }),
  ).toHaveCount(0);
  await submitPreview(page, "increment_count", MOCK_SUBMIT);
  await expect(async () => {
    const count = await invoke(page, "get_count");
    await expect(count).toHaveText(/^get_count\s*1\s*Invoke$/, {
      timeout: 5_000,
    });
  }).toPass({ timeout: MOCK_TIMEOUT });
  // The registry has no MockChain.
  expect(verifications).toEqual([]);
  await expect(page.getByRole("button", { name: /^Verify/ })).toHaveCount(0);
});

const codeCommitment = async (page: Page) => {
  await page.getByRole("tab", { name: "Information" }).click();
  const row = page.getByRole("row").filter({ hasText: "Code commitment" });
  await expect(row).toContainText(/0x[0-9a-f]{64}/);
  return /0x[0-9a-f]{64}/.exec((await row.textContent()) ?? "")?.[0];
};

const expectCount = async (page: Page, count: number) =>
  expect(async () => {
    const row = await invoke(page, "get_count");
    await expect(row).toHaveText(
      new RegExp(`^get_count\\s*${count}\\s*Invoke$`),
      { timeout: 5_000 },
    );
  }).toPass({ timeout: MOCK_TIMEOUT });

// spec/account-upgrades.md: an upgradable counter, recompiled to add 5,
// upgraded in place: same account, same count, new code.
test("MockChain sandbox: upgrade a counter to a new build", async ({
  page,
}) => {
  logBrowserErrors(page);
  await newMockChainSandbox(page);

  await test.step("deploy an upgradable counter and increment it", async () => {
    await page.getByRole("button", { name: "Create new account" }).click();
    await page.getByRole("menuitem", { name: "Deploy account" }).click();
    const dialog = page
      .getByRole("dialog")
      .filter({ hasText: "Deploy Account" });
    await dialog.getByLabel("Name").fill("Upgradable Counter");
    await selectOption(page, "Account Component", "counter-account");
    const upgradable = dialog.getByRole("checkbox", { name: "Upgradable" });
    await expect(upgradable).not.toBeChecked();
    await upgradable.click();
    await expect(upgradable).toBeChecked();
    await submitDialog(dialog, "Deploy", MOCK_SUBMIT);
    await openAccount(page, "Upgradable Counter");
    await page.getByRole("tab", { name: "Components" }).click();
    // The Upgrade Manager is listed, with no Invoke on `upgrade`.
    await expect(
      page.getByText("Upgrade Manager", { exact: true }),
    ).toBeVisible();
    await expect(
      componentRow(page, "upgrade").getByRole("button", { name: "Invoke" }),
    ).toHaveCount(0);
    await expectCount(page, 0);
    await invokeAndSubmit(page, "increment_count", MOCK_SUBMIT);
    await expectCount(page, 1);
  });

  const before = await codeCommitment(page);

  await test.step("recompile the counter to add 5", async () => {
    await page.getByRole("tab", { name: "Components" }).click();
    // In the Components tab: the sidebar can link to the script too.
    await page
      .getByRole("tabpanel", { name: "Components" })
      .getByRole("link", { name: "counter-account" })
      .click();
    await expect(page).toHaveURL(/\/scripts\/[0-9a-f-]{36}$/);
    await replaceInEditor(page, "add.1", "add.5");
    await compileAndWait(page);
  });

  await test.step("the account runs an older build", async () => {
    await openAccount(page, "Upgradable Counter");
    await page.getByRole("tab", { name: "Components" }).click();
    await expect(
      page.getByText("This account runs an older build of", { exact: false }),
    ).toBeVisible({ timeout: MOCK_TIMEOUT });
    await expect(
      page.getByText("Changed since deploy", { exact: true }),
    ).toBeVisible();
    // The edited procedure isn't in the account's code: no Invoke, a label.
    await expect(
      componentRow(page, "increment_count").getByText("Not on the account"),
    ).toBeVisible();
    await expect(
      componentRow(page, "increment_count").getByRole("button", {
        name: "Invoke",
      }),
    ).toHaveCount(0);
  });

  // From the notice above the tabs; the example's spec upgrades from the
  // Code commitment row.
  await test.step("upgrade it", async () => {
    await page.getByRole("button", { name: "Upgrade account" }).click();
    const dialog = page.getByRole("dialog", { name: "Upgrade Account" });
    await expect(
      dialog.getByText("The new code declares the account's storage slots."),
    ).toBeVisible({ timeout: MOCK_TIMEOUT });
    await expect(
      dialog.getByText("anyone can submit this upgrade", { exact: false }),
    ).toBeVisible();
    await expect(dialog.getByText("Already up to date.")).toHaveCount(0);
    await dialog.getByRole("button", { name: "Preview" }).click();
    const upgrade = dialog.getByRole("button", { name: "Upgrade" });
    await expect(upgrade).toBeEnabled({ timeout: MOCK_TIMEOUT });
    await submitDialog(dialog, "Upgrade", MOCK_SUBMIT);
  });

  await test.step("same account and count, new code", async () => {
    await expect(async () => {
      expect(await codeCommitment(page)).not.toBe(before);
    }).toPass({ timeout: MOCK_TIMEOUT });
    await expect(nonceRow(page)).toHaveText(/^Nonce\s*3$/);
    await page.getByRole("tab", { name: "Components" }).click();
    await expect(
      page.getByText("Changed since deploy", { exact: true }),
    ).toHaveCount(0, {
      timeout: MOCK_TIMEOUT,
    });
    await expectCount(page, 1);
    await invokeAndSubmit(page, "increment_count", MOCK_SUBMIT);
    await expectCount(page, 6);
  });
});

// The Upgrade dialog's two code commitments, once the new code is built.
const dialogCommitments = async (page: Page) => {
  const dialog = page.getByRole("dialog", { name: "Upgrade Account" });
  const read = async (label: string) =>
    /0x[0-9a-f]{64}/.exec(
      (await dialog.getByText(new RegExp(`^${label}: 0x`)).textContent()) ?? "",
    )?.[0];
  await expect(dialog.getByText(/^New: 0x/)).toBeVisible({
    timeout: MOCK_TIMEOUT,
  });
  return { current: await read("Current"), next: await read("New") };
};

// spec/post-quantum-wallet-tutorial.md, PR B: a wallet with no component of
// the user's swaps its authentication component for a script of theirs, and
// keeps signing with the key it has.
test("MockChain sandbox: upgrade a wallet's authentication component", async ({
  page,
}) => {
  logBrowserErrors(page);
  await newMockChainSandbox(page);
  const AUTH = "rotatable-auth";
  // The script's title on the Components tab (the sidebar links to it too).
  const authLink = () =>
    page
      .getByRole("tabpanel", { name: "Components" })
      .getByRole("link", { name: AUTH });

  await test.step("an upgradable ECDSA wallet, on the built-in Single Sig", async () => {
    await createWalletWith(page, {
      name: "ECDSA Wallet",
      scheme: "ECDSA",
      upgradable: true,
    });
    await openAccount(page, "ECDSA Wallet");
    await expect(nonceRow(page)).toHaveText(/^Nonce\s*1$/);
    await expect(upgradeButton(page)).toBeVisible({ timeout: MOCK_TIMEOUT });
  });

  const before = await codeCommitment(page);

  await test.step("with no auth component of the user's, nothing to upgrade to", async () => {
    await upgradeButton(page).click();
    const dialog = page.getByRole("dialog", { name: "Upgrade Account" });
    const select = dialog.getByRole("combobox", { name: "Auth Component" });
    await expect(select).toContainText("Single Sig");
    await expect(
      dialog.getByText(
        "The account has no account component of yours to upgrade.",
      ),
    ).toBeVisible();
    await expect(dialog.getByText("Already up to date.")).toBeVisible({
      timeout: MOCK_TIMEOUT,
    });
    await expect(
      dialog.getByRole("button", { name: "Preview" }),
    ).toBeDisabled();
    // Single Sig is the only choice: the other built-ins have another
    // storage layout.
    await select.click();
    await expect(page.getByRole("option")).toHaveText(["Single Sig"]);
    await page.keyboard.press("Escape");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
  });

  await test.step("an Authentication Component script, from its example", async () => {
    await createAuthScript(page, AUTH);
    // The script keeps its type: listed as one after a load, not as an account
    // component.
    await page.goto("/scripts");
    await expect(
      page.getByRole("row", { name: new RegExp(AUTH) }),
    ).toContainText("Authentication Component");
  });

  await test.step("the wallet's auth component is swapped for it", async () => {
    await openAccount(page, "ECDSA Wallet");
    await upgradeButton(page).click();
    const dialog = page.getByRole("dialog", { name: "Upgrade Account" });
    await selectOption(page, "Auth Component", AUTH);
    await expect(
      dialog.getByText("The new code declares the account's storage slots."),
    ).toBeVisible({ timeout: MOCK_TIMEOUT });
    await expect(dialog.getByText("Already up to date.")).toHaveCount(0);
    const { current, next } = await dialogCommitments(page);
    expect(current).toBe(before);
    expect(next).not.toBe(before);
    // Not a No Auth account: its key signs the upgrade.
    await expect(
      dialog.getByText("anyone can submit this upgrade", { exact: false }),
    ).toHaveCount(0);
    await submitUpgrade(page);
    await expect(async () => {
      expect(await codeCommitment(page)).toBe(next);
    }).toPass({ timeout: MOCK_TIMEOUT });
    await expect(nonceRow(page)).toHaveText(/^Nonce\s*2$/);
  });

  await test.step("the Components tab lists the script as the auth component", async () => {
    await page.getByRole("tab", { name: "Components" }).click();
    await expect(authLink()).toBeVisible();
    await expect(page.getByText("Single Sig", { exact: true })).toHaveCount(0);
    await expect(componentRow(page, "set_public_key")).toBeVisible();
    await expect(componentRow(page, "auth_tx")).toBeVisible();
    // The account runs the script's build: nothing stale.
    await expect(
      page.getByText("Changed since deploy", { exact: true }),
    ).toHaveCount(0);
    await expect(page.getByText("Not on the account")).toHaveCount(0);
    // The storage is kept: the same key, still ECDSA.
    await expectScheme(page, 1);
  });

  await test.step("the key still signs: a recompiled build is flagged, then upgraded to", async () => {
    await authLink().click();
    await expect(page).toHaveURL(/\/scripts\/[0-9a-f-]{36}$/);
    // Another body for set_public_key, on the same two slots.
    await replaceInEditor(
      page,
      "dup exec.signature::assert_supported_scheme",
      "dup exec.signature::assert_supported_scheme push.0 drop",
    );
    await compileAndWait(page);
    await openAccount(page, "ECDSA Wallet");
    await expect(
      page.getByText("This account runs an older build of", { exact: false }),
    ).toBeVisible({ timeout: MOCK_TIMEOUT });
    await page.getByRole("tab", { name: "Components" }).click();
    await expect(
      page.getByText("Changed since deploy", { exact: true }),
    ).toBeVisible();
    await expect(
      componentRow(page, "set_public_key").getByText("Not on the account"),
    ).toBeVisible();
    // auth_tx is unchanged: the code still has it.
    await expect(
      componentRow(page, "auth_tx").getByText("Not on the account"),
    ).toHaveCount(0);
    await page.getByRole("button", { name: "Upgrade account" }).click();
    const dialog = page.getByRole("dialog", { name: "Upgrade Account" });
    await expect(
      dialog.getByRole("combobox", { name: "Auth Component" }),
    ).toContainText(AUTH);
    await expect(
      dialog.getByText("The new code declares the account's storage slots."),
    ).toBeVisible({ timeout: MOCK_TIMEOUT });
    await submitUpgrade(page);
    await page.getByRole("tab", { name: "Information" }).click();
    await expect(nonceRow(page)).toHaveText(/^Nonce\s*3$/, {
      timeout: MOCK_TIMEOUT,
    });
    await page.getByRole("tab", { name: "Components" }).click();
    await expect(
      page.getByText("Changed since deploy", { exact: true }),
    ).toHaveCount(0, { timeout: MOCK_TIMEOUT });
  });

  await test.step("back to the built-in Single Sig: the code it started with", async () => {
    await page.getByRole("tab", { name: "Information" }).click();
    await upgradeButton(page).click();
    await selectOption(page, "Auth Component", "Single Sig");
    const { next } = await dialogCommitments(page);
    expect(next).toBe(before);
    await submitUpgrade(page);
    await expect(async () => {
      expect(await codeCommitment(page)).toBe(before);
    }).toPass({ timeout: MOCK_TIMEOUT });
    await expect(nonceRow(page)).toHaveText(/^Nonce\s*4$/);
    await expectComponents(page, [
      "Basic Wallet",
      "Single Sig",
      "Upgrade Manager",
    ]);
    await expect(authLink()).toHaveCount(0);
  });
});

// Saves the workspace to the project `name` (created on the first save), goes
// on in a new MockChain sandbox, then opens the project again: its store,
// secret keys included, and its chain come back from the snapshot.
const saveAndReopen = async (
  page: Page,
  { name, create }: { name: string; create: boolean },
) => {
  // An earlier save's toast would pass the check below before this save ends.
  await expect(page.getByText("Project saved.")).toHaveCount(0, {
    timeout: MOCK_TIMEOUT,
  });
  await clickProjectsItem(page, "Save");
  if (create) {
    const save = page.getByRole("dialog", { name: /^Save Project/ });
    await save.getByLabel("Name").fill(name);
    await save.getByRole("button", { name: "Save", exact: true }).click();
  }
  await expect(page.getByText("Project saved.").last()).toBeVisible();
  await newMockChainSandbox(page);
  await expect(page.getByRole("row", { name: /Wallet/ })).toHaveCount(0);
  await clickProjectsItem(page, `${name} MockChain`);
  await expect(switcher(page)).toContainText(name, { timeout: MOCK_TIMEOUT });
  await expect(page.getByRole("row", { name: /ECDSA Wallet/ })).toBeVisible({
    timeout: MOCK_TIMEOUT,
  });
};

// spec/post-quantum-wallet-tutorial.md, PR C: the wallet upgraded to the
// Rotatable Single Sig changes the key that signs for it, ECDSA to Falcon,
// signed by the ECDSA key, then back, signed by the Falcon key. Each key
// survives a saved project left and opened again.
test("MockChain sandbox: change a wallet's signing key", async ({ page }) => {
  logBrowserErrors(page);
  await newMockChainSandbox(page);

  await test.step("an ECDSA wallet on the built-in Single Sig can't change its key", async () => {
    await createWalletWith(page, {
      name: "ECDSA Wallet",
      scheme: "ECDSA",
      upgradable: true,
    });
    await openAccount(page, "ECDSA Wallet");
    await expect(upgradeButton(page)).toBeVisible({ timeout: MOCK_TIMEOUT });
    await expect(signatureSchemeRow(page)).toHaveText(
      /^Signature scheme\s*ECDSA$/,
    );
    await expect(changeKeyButton(page)).toHaveCount(0);
  });

  await test.step("upgraded to the Rotatable Single Sig, it can", async () => {
    await createAuthScript(page, "rotatable-auth");
    await openAccount(page, "ECDSA Wallet");
    await upgradeButton(page).click();
    await selectOption(page, "Auth Component", "rotatable-auth");
    await expect(
      page
        .getByRole("dialog", { name: "Upgrade Account" })
        .getByText("The new code declares the account's storage slots."),
    ).toBeVisible({ timeout: MOCK_TIMEOUT });
    await submitUpgrade(page);
    await expect(nonceRow(page)).toHaveText(/^Nonce\s*2$/, {
      timeout: MOCK_TIMEOUT,
    });
    await expect(changeKeyButton(page)).toBeVisible({ timeout: MOCK_TIMEOUT });
  });

  await test.step("the ECDSA key survives a saved project left and opened again", async () => {
    await saveAndReopen(page, { name: "Key change", create: true });
    await openAccount(page, "ECDSA Wallet");
    await expect(nonceRow(page)).toHaveText(/^Nonce\s*2$/);
    // Shown only once the keystore answers that it holds the account's key.
    await expect(changeKeyButton(page)).toBeVisible({ timeout: MOCK_TIMEOUT });
  });

  const dialog = page.getByRole("dialog", { name: "Change Signing Key" });

  await test.step("a preview left unsubmitted changes nothing", async () => {
    await changeKeyButton(page).click();
    await expect(
      dialog.getByRole("combobox", { name: "Signature scheme" }),
    ).toContainText("Falcon");
    await expect(dialog.getByText("Today it signs with ECDSA.")).toBeVisible();
    await dialog.getByRole("button", { name: "Preview" }).click();
    await expect(
      dialog.getByRole("button", { name: "Change key" }),
    ).toBeEnabled({ timeout: MOCK_TIMEOUT });
    await expect(
      dialog.getByText(/^Commitment: 0x[0-9a-f]{64}$/),
    ).toBeVisible();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
    await expect(nonceRow(page)).toHaveText(/^Nonce\s*2$/);
    await expect(signatureSchemeRow(page)).toContainText("ECDSA");
  });

  const changeKey = (from: string, to: string, nonce: number) =>
    changeSigningKey(page, { account: "ECDSA Wallet", from, to, nonce });

  await test.step("to Falcon, signed by the ECDSA key", async () => {
    const commitment = await changeKey("ECDSA", "Falcon", 3);
    await page.getByRole("tab", { name: "Components" }).click();
    await expectScheme(page, 2);
    // The tab shows a word's first felt (its hex in a tooltip): the
    // commitment's first 8 bytes, little-endian.
    const firstFelt = BigInt(
      `0x${(commitment ?? "")
        .slice(2, 18)
        .match(/../g)
        ?.toReversed()
        .join("")}`,
    );
    await expect(
      componentRow(
        page,
        "miden::standards::auth::singlesig::pub_key",
      ).getByRole("button"),
    ).toHaveText(String(firstFelt));
    await page.getByRole("tab", { name: "Information" }).click();
  });

  await test.step("the Falcon key survives a saved project left and opened again", async () => {
    await saveAndReopen(page, { name: "Key change", create: false });
    await openAccount(page, "ECDSA Wallet");
    await expect(nonceRow(page)).toHaveText(/^Nonce\s*3$/);
    await expect(signatureSchemeRow(page)).toContainText("Falcon");
  });

  await test.step("back to ECDSA, signed by the Falcon key", async () => {
    await changeKey("Falcon", "ECDSA", 4);
    await page.getByRole("tab", { name: "Components" }).click();
    await expectScheme(page, 1);
  });
});

// The home page's card starts one too.
test("MockChain sandbox: the home card starts a sandbox", async ({ page }) => {
  logBrowserErrors(page);
  const create = page.getByRole("button", {
    name: "Create new MockChain sandbox",
  });
  await openWhenReady(page, "/", (options) =>
    expect(create).toBeEnabled(options),
  );
  await create.click();
  await expectNewMockChainSandbox(page);
  await createWallet(page, "Wallet A");
  await openAccount(page, "Wallet A");
});

// A project's snapshot carries its chain with its store: a mock chain lives in
// the client's memory, and a store only syncs with the chain it came from.
test("MockChain sandbox: a saved project opens on its own chain", async ({
  page,
}) => {
  logBrowserErrors(page);
  await newMockChainSandbox(page);
  await createWallet(page, "Wallet A");

  await test.step("save it, then go on in a new MockChain sandbox", async () => {
    await clickProjectsItem(page, "Save");
    const dialog = page.getByRole("dialog", { name: /^Save Project/ });
    await dialog.getByLabel("Name").fill("Mock one");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Project saved.").last()).toBeVisible();
    await expect(switcher(page)).toContainText("Mock one");
    await createWallet(page, "Wallet B");
    await newMockChainSandbox(page);
    await expect(page.getByRole("row", { name: /Wallet/ })).toHaveCount(0);
    await createWallet(page, "Wallet C");
  });

  await test.step("open the project: its accounts, on a chain that takes a transaction", async () => {
    await clickProjectsItem(page, "Mock one MockChain");
    await expect(switcher(page)).toContainText("Mock one", {
      timeout: MOCK_TIMEOUT,
    });
    await expect(page.getByRole("row", { name: /Wallet A/ })).toBeVisible({
      timeout: MOCK_TIMEOUT,
    });
    await expect(page.getByRole("row", { name: /Wallet [BC]/ })).toHaveCount(0);
    await createWallet(page, "Wallet D");
    await openAccount(page, "Wallet D");
    await expect(nonceRow(page)).toHaveText(/^Nonce\s*1$/, {
      timeout: MOCK_TIMEOUT,
    });
    await openAccount(page, "Wallet A");
    await expect(nonceRow(page)).toHaveText(/^Nonce\s*1$/);
  });

  await test.step("and after a reload", async () => {
    await page.reload();
    await expect(networkBadge(page)).toContainText(/#\d+/, {
      timeout: TRANSACTION_TIMEOUT,
    });
    await expect(nonceRow(page)).toHaveText(/^Nonce\s*1$/);
  });
});

// Truncates the chain saved with a project, which the client then refuses.
const corruptProjectChain = (page: Page, name: string) =>
  page.evaluate(
    (name) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("PlaygroundProjects");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const database = open.result;
          const transaction = database.transaction("projects", "readwrite");
          const projects = transaction.objectStore("projects");
          const cursor = projects.openCursor();
          cursor.onsuccess = () => {
            const entry = cursor.result;
            if (!entry) {
              return;
            }
            if (entry.value.name === name) {
              const { chain, transport } = entry.value.mockChain;
              entry.update({
                ...entry.value,
                mockChain: { chain: chain.slice(0, 16), transport },
              });
            }
            entry.continue();
          };
          transaction.oncomplete = () => {
            database.close();
            resolve();
          };
          transaction.onerror = () => reject(transaction.error);
        };
      }),
    name,
  );

test("MockChain sandbox: a project whose chain can't be loaded falls back to a new sandbox", async ({
  page,
}) => {
  logBrowserErrors(page);
  const panics = clientPanics(page);
  await watchImports(page);
  await newMockChainSandbox(page);
  await createWallet(page, "Wallet A");
  await clickProjectsItem(page, "Save");
  const dialog = page.getByRole("dialog", { name: /^Save Project/ });
  await dialog.getByLabel("Name").fill("Mock broken");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Project saved.").last()).toBeVisible();
  await corruptProjectChain(page, "Mock broken");
  await newMockChainSandbox(page);

  // A sync waiting while the import fails finds a store and a chain that agree.
  await syncDuringImports(page);
  await clickProjectsItem(page, "Mock broken MockChain");
  await expect(page.getByText("The project couldn't be restored.")).toBeVisible(
    { timeout: MOCK_TIMEOUT },
  );
  expect(await syncsDuringImports(page)).toBeGreaterThan(0);
  await expect(switcher(page)).toContainText("MockChain sandbox");
  await expect(page.getByRole("row", { name: /Wallet/ })).toHaveCount(0);
  // The new sandbox's store and chain agree.
  await createWallet(page, "Wallet B");
  await openAccount(page, "Wallet B");
  await expect(nonceRow(page)).toHaveText(/^Nonce\s*1$/, {
    timeout: MOCK_TIMEOUT,
  });
  expect(panics).toEqual([]);
});

// Two tabs would each run a chain of their own over the one store.
test("MockChain sandbox: one tab at a time", async ({ page, context }) => {
  logBrowserErrors(page);
  await newMockChainSandbox(page);
  await createWallet(page, "Wallet A");

  const second = await context.newPage();
  await second.goto("/accounts");
  await expect(
    second.getByText("the MockChain sandbox is open in another tab"),
  ).toBeVisible({ timeout: MOCK_TIMEOUT });
  await expect(
    second.getByRole("button", { name: "Reset local data" }),
  ).toHaveCount(0);

  // The first tab is untouched, and frees the sandbox when it closes.
  await createWallet(page, "Wallet B");
  await page.close();
  await second.getByRole("button", { name: "Retry" }).click();
  await expect(networkBadge(second)).toContainText(/#\d+/, {
    timeout: TRANSACTION_TIMEOUT,
  });
  await expect(second.getByRole("row", { name: /Wallet B/ })).toBeVisible({
    timeout: MOCK_TIMEOUT,
  });
  await createWallet(second, "Wallet C");
});

const editorConsole = (page: Page) =>
  page.getByRole("region", { name: "Editor Console" });

const simulateInvoke = (page: Page, procedure: string) =>
  editorConsole(page).getByRole("button", { name: `Invoke ${procedure}` });

// What `get_count` returned in the Simulate tab.
const simulatedCount = (page: Page) =>
  editorConsole(page)
    .getByRole("row")
    .filter({ has: page.getByRole("button", { name: "Invoke get_count" }) })
    .getByRole("cell")
    .nth(2);

const targetDropdown = (page: Page) =>
  editorConsole(page)
    .locator("div")
    .filter({ has: page.getByText("Target account", { exact: true }) })
    .last()
    .getByRole("button");

const openScript = async (page: Page, name: string) => {
  await goToPage(page, "Scripts");
  await page.getByRole("link", { name }).first().click();
  await expect(page).toHaveURL(/\/scripts\//);
  await editorConsole(page).getByRole("tab", { name: "Simulate" }).click();
};

// The badge's block height.
const badgeHeight = async (page: Page) =>
  Number((await networkBadge(page).innerText()).match(/#(\d+)/)?.[1]);

// Once the sandbox's badge shows one: after a load it reads no height yet.
const settledBadgeHeight = async (page: Page) => {
  await expect(networkBadge(page)).toContainText(MOCK_CHAIN_BADGE, {
    timeout: MOCK_TIMEOUT,
  });
  return badgeHeight(page);
};

// A new wallet is committed in a block, and the sandbox syncs it: the badge
// moves, and its nonce is 1.
const expectSandboxTransacts = async (page: Page, wallet: string) => {
  const before = await settledBadgeHeight(page);
  await createWallet(page, wallet);
  await expect
    .poll(() => badgeHeight(page), { timeout: MOCK_TIMEOUT })
    .toBeGreaterThan(before);
  await page.getByRole("cell", { name: wallet, exact: true }).click();
  await expect(nonceRow(page)).toHaveText(/^Nonce\s*1$/, {
    timeout: MOCK_TIMEOUT,
  });
};

const pickTarget = async (page: Page, name: string) => {
  await targetDropdown(page).click();
  await page.getByRole("menuitemradio", { name, exact: true }).click();
  await expect(targetDropdown(page)).toHaveText(name);
};

// Simulates `increment_count` on the simulated account, from an empty map.
const simulateIncrement = async (page: Page) => {
  await simulateInvoke(page, "increment_count").click();
  const dialog = page
    .getByRole("dialog")
    .filter({ hasText: "Simulation of increment_count" });
  await expect(dialog.getByText("Returned: 1")).toBeVisible({
    timeout: MOCK_TIMEOUT,
  });
  await expect(dialog.getByText("New nonce: 1.")).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).first().click();
};

// The IndexedDB databases of the mock clients.
const mockStores = (page: Page) =>
  page.evaluate(async () =>
    (await indexedDB.databases())
      .map(({ name }) => name ?? "")
      .filter((name) => name.includes("mock"))
      .map((name) =>
        name.replace(/^mock_simulation_db_.+$/, "mock_simulation_db_*"),
      )
      .sort(),
  );

// The Simulate tab's mock client has a store of its own
// (`mock_simulation_db`): it runs next to the sandbox's client, on a chain of
// its own, and leaves the sandbox's store alone.
test("MockChain sandbox: the Simulate tab runs on simulated and sandbox accounts", async ({
  page,
}) => {
  logBrowserErrors(page);
  await newMockChainSandbox(page);
  await page.getByRole("button", { name: "Create new account" }).click();
  await page.getByRole("menuitem", { name: "Deploy account" }).click();
  const deploy = page.getByRole("dialog").filter({ hasText: "Deploy Account" });
  await deploy.getByLabel("Name").fill("Mock Counter");
  await selectOption(page, "Account Component", "counter-account");
  await submitDialog(deploy, "Deploy", MOCK_SUBMIT);

  await test.step("an account component's procedures run on the simulated account", async () => {
    await openScript(page, "counter-account");
    await simulateInvoke(page, "get_count").click();
    await expect(simulatedCount(page)).toHaveText("0", {
      timeout: MOCK_TIMEOUT,
    });
    await simulateIncrement(page);
  });

  await test.step("a note runs on the simulated account and on a sandbox account", async () => {
    await openScript(page, "increment-note");
    await targetDropdown(page).click();
    await expect(page.getByRole("menuitemradio")).toHaveText([
      "Simulated account",
      "Mock Counter",
    ]);
    await page.keyboard.press("Escape");
    await pickTarget(page, "Simulated account");
    const run = editorConsole(page).getByRole("button", {
      name: "Simulate",
      exact: true,
    });
    await run.click();
    let dialog = page
      .getByRole("dialog")
      .filter({ hasText: "Simulation of increment-note" });
    await expect(dialog.getByText("on a throwaway account")).toBeVisible({
      timeout: MOCK_TIMEOUT,
    });
    await dialog.getByRole("button", { name: "Close" }).first().click();
    await pickTarget(page, "Mock Counter");
    await run.click();
    dialog = page
      .getByRole("dialog")
      .filter({ hasText: "Simulation of increment-note" });
    await expect(dialog.getByText("count_map")).toBeVisible({
      timeout: MOCK_TIMEOUT,
    });
    await dialog.getByRole("button", { name: "Close" }).first().click();
  });

  await test.step("each client has its store", async () => {
    expect(await mockStores(page)).toEqual([
      "mock_client_db",
      "mock_simulation_db_*",
    ]);
  });

  await test.step("the sandbox still transacts, and nothing was executed for real", async () => {
    await goToPage(page, "Accounts");
    await expectSandboxTransacts(page, "Wallet A");
    await openAccount(page, "Mock Counter");
    await expect(nonceRow(page)).toHaveText(/^Nonce\s*1$/);
  });
});

// The Simulate tab's client outlives a switch from another network to the
// sandbox, on its own store: it starts on Testnet. (Two tabs can't be on two
// networks: a switch stops the other tabs, `multi-tab-workspace.spec.ts`. Two
// tabs simulating on one workspace are `script-simulate.spec.ts`'s.)
testnetTest(
  "MockChain sandbox: a tab that simulated starts one",
  async ({ page }) => {
    logBrowserErrors(page);
    await createCounterScript(page);
    await compileAndWait(page);
    await editorConsole(page).getByRole("tab", { name: "Simulate" }).click();
    await simulateInvoke(page, "get_count").click();
    await expect(simulatedCount(page)).toHaveText("0", {
      timeout: MOCK_TIMEOUT,
    });

    await test.step("the sandbox leaves its simulations running", async () => {
      // Without a reload: the simulation's client is still alive.
      await switcher(page).click();
      await page
        .getByRole("menuitem", { name: "New MockChain sandbox" })
        .click();
      await expect(page).toHaveURL(/\/accounts$/, { timeout: MOCK_TIMEOUT });
      // A new chain.
      await expect(networkBadge(page)).toContainText(/MockChain\s*\|\s*#0$/, {
        timeout: TRANSACTION_TIMEOUT,
      });
      await expectSandboxTransacts(page, "Wallet C");
      // The sandbox's own counter package, still without a reload.
      await page.getByRole("link", { name: "Scripts" }).first().click();
      await page.getByRole("link", { name: "counter-account" }).first().click();
      await expect(page).toHaveURL(/\/scripts\//);
      await editorConsole(page).getByRole("tab", { name: "Simulate" }).click();
      await simulateIncrement(page);
      await goToPage(page, "Accounts");
      await expectSandboxTransacts(page, "Wallet D");
    });
  },
);
