import type { ProcedureAttribute, Signature } from "@/lib/types/script";

// The attributes miden-protocol 0.18 selects a package's procedures by, never
// by signature: an account's procedures (`AccountComponentCode`) and a note or
// transaction script's entry (`NoteScript::from_package`,
// `TransactionScript::from_package`). The API applies the same rule to the
// packages it compiles (`analyzedExports`, `apps/api/lib/package-exports.ts`).
const ACCOUNT_PROCEDURE_ATTRIBUTES = ["account_procedure", "auth_script"];
export const ENTRY_PROCEDURE_ATTRIBUTES = ["note_script", "transaction_script"];

// The Component Model calling convention: what miden-assembly gives a marked
// procedure that declares a signature.
const COMPONENT_MODEL_ABI = 3;

type MarkedProcedure = {
  signature: Signature | null;
  // Missing from a manifest printed before api-compile reported them.
  attributes?: { attrs: ProcedureAttribute[] };
};

const attributeName = (attribute: ProcedureAttribute) =>
  "Marker" in attribute
    ? attribute.Marker
    : "List" in attribute
      ? attribute.List.name
      : attribute.KeyValue.name;

export const hasAttribute = (
  { attributes }: Pick<MarkedProcedure, "attributes">,
  names: string[],
) =>
  attributes?.attrs.some((attribute) =>
    names.includes(attributeName(attribute)),
  ) ?? false;

// Whether the export is one the package is for: an account procedure or a
// script's entry. Any other export is a helper an account built from the
// package doesn't have, so it can't be invoked. Without attributes the
// calling convention stands in for them: only a marked procedure that
// declares a signature has it.
export const isInterfaceProcedure = (procedure: MarkedProcedure) =>
  procedure.attributes
    ? hasAttribute(procedure, [
        ...ACCOUNT_PROCEDURE_ATTRIBUTES,
        ...ENTRY_PROCEDURE_ATTRIBUTES,
      ])
    : procedure.signature?.abi === COMPONENT_MODEL_ABI;
