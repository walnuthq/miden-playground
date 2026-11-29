import type {
  Export,
  Manifest,
  ProcedureAttribute,
  ProcedureExport,
  ProcedureParameter,
} from "@/lib/types";

// What api-compile reads from a build next to its manifest, by export path:
// whether each export is read-only and whether it calls another account
// (`null` when it can't be told), and its parameters' names from the source.
// `callsForeign` and `parameters` are absent from an api-compile older than
// them; `parameters` lacks an export whose names weren't found.
export type ExportAnalysis = {
  readOnly: Record<string, boolean | null>;
  callsForeign?: Record<string, boolean | null>;
  parameters?: Record<string, ProcedureParameter[]>;
};

// The Component Model calling convention: what miden-assembly gives a marked
// procedure (`@account_procedure`, `@auth_script`, `@note_script`,
// `@transaction_script`) that declares a signature. An unmarked one gets 0,
// and one that declares none a null signature.
const COMPONENT_MODEL_ABI = 3;

// The attributes miden-protocol 0.18 selects a package's procedures by:
// an account's procedures (`AccountComponentCode`) and a note or transaction
// script's entry (`NoteScript::from_package`,
// `TransactionScript::from_package`). Never by signature.
const INTERFACE_ATTRIBUTES = [
  "account_procedure",
  "auth_script",
  "note_script",
  "transaction_script",
];

const attributeName = (attribute: ProcedureAttribute) =>
  "Marker" in attribute
    ? attribute.Marker
    : "List" in attribute
      ? attribute.List.name
      : attribute.KeyValue.name;

// Whether the export is one the package is for: an account procedure or a
// script's entry. The others are helpers: an account built from the package
// doesn't have them, so they can't be invoked. A manifest without attributes
// (a row an older api-compile printed) falls back on the calling convention,
// which only a marked procedure with a signature has.
export const isInterfaceProcedure = ({
  attributes,
  signature,
}: Pick<ProcedureExport, "attributes" | "signature">) =>
  attributes
    ? attributes.attrs.some((attribute) =>
        INTERFACE_ATTRIBUTES.includes(attributeName(attribute)),
      )
    : signature?.abi === COMPONENT_MODEL_ABI;

// The manifest's interface procedures (above) with what api-compile read of
// each, stored with the export in the `exports` column. A type the source
// exports isn't kept. A procedure that declares no signature (`pub proc add`,
// its stack effect in a comment) has a null one in the manifest: it's kept
// with an empty signature and `untyped`, so the web app's forms take its
// stack as raw felts instead of losing the procedure.
export const analyzedExports = (
  manifest: Manifest,
  { readOnly, callsForeign, parameters }: ExportAnalysis,
): Export[] =>
  manifest.exports
    .filter(
      (manifestExport): manifestExport is Export =>
        manifestExport.Procedure !== undefined &&
        isInterfaceProcedure(manifestExport.Procedure),
    )
    .map(({ Procedure: procedureExport }) => ({
      Procedure: {
        ...procedureExport,
        ...(procedureExport.signature === null && {
          signature: { abi: COMPONENT_MODEL_ABI, params: [], results: [] },
          untyped: true,
        }),
        readOnly: readOnly[procedureExport.path],
        callsForeign: callsForeign?.[procedureExport.path],
        ...(parameters?.[procedureExport.path] && {
          parameters: parameters[procedureExport.path],
        }),
      },
    }));
