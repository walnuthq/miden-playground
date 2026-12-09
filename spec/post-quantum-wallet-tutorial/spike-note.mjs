// Spike (PR B): can a note script call `set_public_key`, and does
// `exec.authority::assert_authorized` change the answer? SDK 0.19.0 mock chain
// (Node binding). A wallet W (ECDSA, the rotatable Single Sig, the Upgrade
// Manager) consumes a note another account S created, whose script calls
// `set_public_key` with a key W's holder never chose. Run for both variants of
// the procedure: `node spike-note.mjs`.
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
  FeltArray,
  TransactionRequestBuilder,
  Note,
  NoteAssets,
  NoteMetadata,
  NoteRecipient,
  NoteStorage,
  NoteTag,
  NoteType,
  NoteAndArgs,
  MidenArrays,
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

const rotate = (gated) => `
@account_procedure
pub proc set_public_key(pub_key: word, scheme_id: felt)
${gated ? "    exec.authority::assert_authorized\n" : ""}    push.PUBLIC_KEY_COMMITMENT_SLOT[0..2] exec.native_account::set_item
    dropw
    dup exec.signature::assert_supported_scheme
    push.0.0.0 movup.3
    push.SCHEME_ID_SLOT[0..2] exec.native_account::set_item
    dropw
end
`;
const rotatable = (gated) =>
  (gated
    ? singleSig.replace(
        "use miden::standards::auth::signature",
        "use miden::standards::access::authority\nuse miden::standards::auth::signature",
      )
    : singleSig) + rotate(gated);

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

const step = async (label, run) => {
  try {
    const result = await run();
    console.log(`OK   ${label}`);
    return result;
  } catch (error) {
    console.log(
      `FAIL ${label}: ${String(error?.message ?? error).slice(0, 700)}`,
    );
    return undefined;
  }
};

const run = async ({ gated, upgradable }) => {
  console.log(
    `\n=== set_public_key ${gated ? "with" : "without"} assert_authorized, account ${upgradable ? "with" : "without"} the Upgrade Manager ===`,
  );
  const client = await MockWasmWebClient.createClient();
  await client.syncState();
  const source = rotatable(gated);

  const wallet = async (key, scheme) => {
    const seed = new Uint8Array(32);
    crypto.getRandomValues(seed);
    const builder = await client.createCodeBuilder();
    let accountBuilder = new AccountBuilder(seed)
      .storageMode(AccountStorageMode.public())
      .withBasicWalletComponent()
      .withAuthComponent(
        AccountComponent.compile(builder.compileAccountComponentCode(source), [
          StorageSlot.fromValue(PUB_KEY, key.publicKey().toCommitment()),
          StorageSlot.fromValue(SCHEME, schemeWord(scheme)),
        ]).withSupportsAllTypes(),
      );
    if (upgradable) {
      accountBuilder = accountBuilder.withComponent(
        AccountComponent.compile(
          builder.compileAccountComponentCode(upgradeManager),
          [StorageSlot.emptyValue(AUTHORITY)],
        ).withSupportsAllTypes(),
      );
    }
    const { account } = accountBuilder.build();
    await client.newAccountWithSecretKey(account, key);
    return account;
  };
  const submit = async (id, request) => {
    await client.submitNewTransaction(id, request);
    await client.proveBlock();
    await client.syncState();
  };
  const empty = () => new TransactionRequestBuilder().build();
  const state = async (label, id) => {
    const account = await client.getAccount(id);
    console.log(
      `     ${label}: nonce ${account.nonce().asInt()} scheme ${account
        .storage()
        .getItem(SCHEME)
        ?.toHex()
        .slice(0, 6)} pub_key ${account
        .storage()
        .getItem(PUB_KEY)
        ?.toHex()
        .slice(0, 14)}`,
    );
    return account;
  };

  const victimKey = AuthSecretKey.ecdsaWithRNG();
  const victim = await step("W: build (ECDSA, rotatable Single Sig)", () =>
    wallet(victimKey, 1),
  );
  if (!victim) {
    return;
  }
  const senderKey = AuthSecretKey.rpoFalconWithRNG();
  const sender = await wallet(senderKey, 2);
  await step("W: nonce-1 transaction", () => submit(victim.id(), empty()));
  await step("S: nonce-1 transaction", () => submit(sender.id(), empty()));
  await state("W before", victim.id());

  // The key the note installs: one W's holder never generated.
  const foreignKey = AuthSecretKey.rpoFalconWithRNG();
  const felts = foreignKey.publicKey().toCommitment().toU64s();
  console.log(
    "     foreign key commitment:",
    foreignKey.publicKey().toCommitment().toHex().slice(0, 14),
  );

  const note = await step("S: build the note", async () => {
    const builder = await client.createCodeBuilder();
    builder.linkDynamicLibrary(
      builder.buildLibrary("external_contract::rotatable", source),
    );
    const script = builder.compileNoteScript(`
use external_contract::rotatable

@note_script
pub proc main()
    push.2
    push.${felts[3]}.${felts[2]}.${felts[1]}.${felts[0]}
    call.rotatable::set_public_key
    dropw drop
end
`);
    const serial = new BigUint64Array(4);
    crypto.getRandomValues(serial);
    return new Note(
      new NoteAssets([]),
      new NoteMetadata(
        sender.id(),
        NoteType.Public,
        NoteTag.withAccountTarget(victim.id()),
      ),
      new NoteRecipient(
        new Word(serial),
        script,
        new NoteStorage(new FeltArray([])),
      ),
    );
  });
  if (!note) {
    return;
  }
  await step("S: create the note on chain", () =>
    submit(
      sender.id(),
      new TransactionRequestBuilder()
        .withOwnOutputNotes(new MidenArrays.NoteArray([note]))
        .build(),
    ),
  );
  await step("W: consume the note (signed by W's ECDSA key)", () =>
    submit(
      victim.id(),
      new TransactionRequestBuilder()
        .withInputNotes(
          new MidenArrays.NoteAndArgsArray([new NoteAndArgs(note)]),
        )
        .build(),
    ),
  );
  const after = await state("W after", victim.id());
  console.log(
    "     pub_key is the note's key:",
    after.storage().getItem(PUB_KEY)?.toHex() ===
      foreignKey.publicKey().toCommitment().toHex(),
  );
  await step("W: next transaction with its own key only", () =>
    submit(victim.id(), empty()),
  );
  await step("W: add the note's key to the keystore", () =>
    client.addAccountSecretKeyToWebStore(victim.id(), foreignKey),
  );
  await step("W: next transaction, signed by the note's key", () =>
    submit(victim.id(), empty()),
  );
  await state("W end", victim.id());
};

await run({ gated: false, upgradable: true });
await run({ gated: true, upgradable: true });
await run({ gated: true, upgradable: false });
process.exit(0);
