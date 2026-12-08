// Spike: ECDSA wallet -> upgrade auth component -> rotate to Falcon, on the
// SDK 0.19.0 mock chain (Node binding). Reads the playground's built-in MASM.
import { readFileSync } from "node:fs";

const WEB = "/Users/saimeunt/miden/miden-playground/apps/web";
const sdk = await import(
  `${WEB}/node_modules/@miden-sdk/miden-sdk/js/node-index.js`
);
const {
  MockWasmWebClient,
  AccountBuilder,
  AccountComponent,
  AccountStorageMode,
  AuthSecretKey,
  StorageSlot,
  Word,
  Felt,
  TransactionRequestBuilder,
} = sdk;

const builtInMasm = (file) => {
  const text = readFileSync(
    `${WEB}/lib/types/default-scripts/${file}.ts`,
    "utf8",
  );
  const start = text.indexOf("export const masm = `") + 21;
  const end = text.indexOf("\n`;", start) + 1;
  return text.slice(start, end).replaceAll("\\`", "`");
};
const singleSig = builtInMasm("auth-single-sig");
const upgradeManager = builtInMasm("upgrade-manager");

const ROTATE = `
#! Replaces the public key commitment and the signature scheme this component
#! authenticates transactions against. The transaction that calls it is still
#! authenticated against the previous key (auth_tx reads the initial items).
#!
#! Inputs:  [PUB_KEY, scheme_id, pad(11)]
#! Outputs: [pad(16)]
#!
#! Invocation: call
@account_procedure
pub proc set_public_key(pub_key: word, scheme_id: felt)
    push.PUBLIC_KEY_COMMITMENT_SLOT[0..2] exec.native_account::set_item
    dropw
    # => [scheme_id, pad(15)]
    dup exec.signature::assert_supported_scheme
    push.0.0.0 movup.3
    # => [scheme_id, 0, 0, 0, pad(15)]
    push.SCHEME_ID_SLOT[0..2] exec.native_account::set_item
    dropw
end
`;
const rotatable = singleSig + ROTATE;

const PUB_KEY = "miden::standards::auth::singlesig::pub_key";
const SCHEME = "miden::standards::auth::singlesig::scheme";
const AUTHORITY = "miden::standards::access::authority::authority_config";

const schemeWord = (id) =>
  Word.newFromFelts([
    new Felt(BigInt(id)),
    new Felt(0n),
    new Felt(0n),
    new Felt(0n),
  ]);

const log = (label, value) => console.log(`${label}:`, value);
const step = async (label, run) => {
  try {
    const result = await run();
    console.log(`OK   ${label}`);
    return result;
  } catch (error) {
    console.log(
      `FAIL ${label}: ${String(error?.message ?? error).slice(0, 600)}`,
    );
    return undefined;
  }
};

const { Package, MidenArrays } = sdk;
const pkgBuild = JSON.parse(
  readFileSync("package-account-component.json", "utf8"),
);
const pkgBytes = () => Uint8Array.from(Buffer.from(pkgBuild.masp, "base64"));
const client = await MockWasmWebClient.createClient();
await client.syncState();

const seed = new Uint8Array(32);
crypto.getRandomValues(seed);

// The account as accountBuilderFor builds it: basic wallet, then components.
const build = async ({ authMasm, pubKey, scheme }) => {
  const builder = await client.createCodeBuilder();
  const authSlots = [
    StorageSlot.fromValue(PUB_KEY, pubKey),
    StorageSlot.fromValue(SCHEME, schemeWord(scheme)),
  ];
  const auth = (
    authMasm === rotatable
      ? AccountComponent.fromPackage(
          Package.deserialize(pkgBytes()),
          new MidenArrays.StorageSlotArray(authSlots),
        )
      : AccountComponent.compile(
          builder.compileAccountComponentCode(authMasm),
          authSlots,
        )
  ).withSupportsAllTypes();
  const manager = AccountComponent.compile(
    builder.compileAccountComponentCode(upgradeManager),
    [StorageSlot.emptyValue(AUTHORITY)],
  ).withSupportsAllTypes();
  const built = new AccountBuilder(seed)
    .storageMode(AccountStorageMode.public())
    .withBasicWalletComponent()
    .withAuthComponent(auth)
    .withComponent(manager)
    .build();
  return { account: built.account, auth };
};

const state = async (label, id) => {
  const account = await client.getAccount(id);
  console.log(
    `     ${label}: nonce ${account.nonce().asInt()} code ${account
      .code()
      .commitment()
      .toHex()
      .slice(
        0,
        14,
      )} scheme ${account.storage().getItem(SCHEME)?.toHex().slice(0, 20)} pub_key ${account
      .storage()
      .getItem(PUB_KEY)
      ?.toHex()
      .slice(0, 14)}`,
  );
  return account;
};
const submit = async (id, request) => {
  await client.submitNewTransaction(id, request);
  await client.proveBlock();
  await client.syncState();
};
const empty = () => new TransactionRequestBuilder().build();

// 1. ECDSA wallet.
const ecdsa = AuthSecretKey.ecdsaWithRNG();
const ecdsaCommitment = ecdsa.publicKey().toCommitment();
log("ecdsa key bytes", ecdsa.serialize().length);
log("ecdsa first byte", ecdsa.serialize()[0]);
const { account, auth: builtInAuth } = await build({
  authMasm: singleSig,
  pubKey: ecdsaCommitment,
  scheme: 1,
});
const id = account.id();
log(
  "built-in auth procedures",
  builtInAuth
    .getProcedures()
    .map((p) => p.digest?.toHex?.() ?? JSON.stringify(p)),
);
await step("1a register ECDSA account (newAccountWithSecretKey)", () =>
  client.newAccountWithSecretKey(account, ecdsa),
);
await step("1b nonce-1 transaction, ECDSA", () => submit(id, empty()));
await state("after commit", id);
await step("1c second transaction, ECDSA", () => submit(id, empty()));
await state("after 2nd", id);

// 2/3. Upgrade the auth component to the rotatable build.
const falcon = AuthSecretKey.rpoFalconWithRNG();
const falconCommitment = falcon.publicKey().toCommitment();
log("falcon key bytes", falcon.serialize().length);
const { account: next, auth: rotatableAuth } = await build({
  authMasm: rotatable,
  pubKey: ecdsaCommitment,
  scheme: 1,
});
log(
  "rotatable auth procedures",
  rotatableAuth
    .getProcedures()
    .map((p) => p.digest?.toHex?.() ?? JSON.stringify(p)),
);
log("old slots", account.storage().getSlotNames());
log("new slots", next.storage().getSlotNames());
log("new code commitment", next.code().commitment().toHex());
await step("3a upgrade to rotatable auth, signed by ECDSA", () =>
  submit(
    id,
    new TransactionRequestBuilder().buildAccountCodeUpgrade(next.code()),
  ),
);
await state("after upgrade", id);
await step("3b transaction after upgrade, ECDSA", () => submit(id, empty()));

// 4. Rotate to Falcon.
const rotateRequest = async (commitment, scheme) => {
  const builder = await client.createCodeBuilder();
  builder.linkDynamicLibrary(Package.deserialize(pkgBytes()).asLibrary());
  const felts = commitment.toU64s();
  // Word on the stack: element 0 on top, so push in reverse.
  const script = builder.compileTxScript(`
use miden::core::sys

@transaction_script
pub proc main(args: word)
    push.${scheme}
    push.${felts[3]}.${felts[2]}.${felts[1]}.${felts[0]}
    call.0xc9d1e9af5b13cbfb242e1330037ac5d3986e8436ca218b88262ec7199b859ea6
    exec.sys::truncate_stack
end
`);
  return new TransactionRequestBuilder().withCustomScript(script).build();
};
await step("4a insert Falcon key in keystore", () =>
  client.addAccountSecretKeyToWebStore(id, falcon),
);
await step("4b rotate to Falcon, signed by ECDSA", async () =>
  submit(id, await rotateRequest(falconCommitment, 2)),
);
const rotated = await state("after rotation", id);
log(
  "pub_key is the Falcon commitment",
  rotated.storage().getItem(PUB_KEY)?.toHex() === falconCommitment.toHex(),
);
await step("4c transaction after rotation (Falcon)", () => submit(id, empty()));
await state("after Falcon tx", id);

// Old key gone: still signs?
await step("4d remove ECDSA key from keystore", async () => {
  const inner = await client.getWasmWebClient?.();
  console.log(
    "     keystore on client:",
    typeof client.keystore,
    "on inner:",
    typeof inner?.keystore,
  );
  const keystore = client.keystore ?? inner?.keystore;
  console.log(
    "     commitments before:",
    (await keystore.getCommitments(id)).map((w) => w.toHex().slice(0, 14)),
  );
  if (keystore?.remove) {
    await keystore.remove(ecdsaCommitment);
  } else {
    throw new Error("no keystore.remove on this client");
  }
});
await step("4e transaction with only the Falcon key", () =>
  submit(id, empty()),
);
await state("end", id);

// 4f. Rotate back to a fresh ECDSA key (signed by Falcon): the e2e's proof.
const ecdsa2 = AuthSecretKey.ecdsaWithRNG();
await step("4f insert 2nd ECDSA key", () =>
  client.addAccountSecretKeyToWebStore(id, ecdsa2),
);
await step("4g rotate again, signed by Falcon", async () =>
  submit(id, await rotateRequest(ecdsa2.publicKey().toCommitment(), 1)),
);
await state("after 2nd rotation", id);
await step("4h unsupported scheme 3 is refused", async () =>
  submit(id, await rotateRequest(falconCommitment, 3)),
);
process.exit(0);
