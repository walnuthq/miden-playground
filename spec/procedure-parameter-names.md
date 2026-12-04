# Procedure parameter names

Status: shipped as PR #851 (merged and deployed 2026-11-17, f6fd68ca), historical for the Rust parts. Since the switch to MASM (2026-11-26, `spec/remove-rust.md`) api-compile reads the names from the MASM source and spells them as the source does (snake case); `pnpm examples:compile`, the `compiled.json` snapshots and the embedded packages are gone, and the basic wallet is the built-in one, assembled from MASM. The verification-service half (`spec/procedure-parameters.md` in walnuthq/miden-source-code-verification, PR #143, api-compile container v115) was deployed: production's `POST /compile` returned `parameters`, and the registry backfill named every stored package (545 named, 0 without names).

## What it is

The Simulate tab and the Invoke dialog used to label arguments `param_0`, `param_1`, and signature lines showed types only (`fn deposit(AccountId, Asset)`), because a package manifest's signature has the parameters' types, not their names. api-compile now returns a `parameters` map next to `readOnly` and `callsForeign`, by export path, each entry `{ name, type }`, and so does a registry package. With the Rust pipeline the names came from the WIT, in kebab case, and a transaction script had none (it carried no WIT). An export is in the map only when its names were found and there are as many as the signature has parameters; no names is never an error.

## Decisions

- **Names show in the argument forms and in the signature lines**, through one helper (`procedureParams`), which `procedureSignature` uses too.
- **Snake case**, as procedure names already show.
- **The fallback is `param_N` for a whole procedure**, never a mix: when the list is missing, its length differs from the signature's, or a name is empty or repeated (`ProcedureArguments` is keyed by name, so names must be unique within a procedure).
- **Types still come from the manifest's signature.** The source type is stored but the forms' types and encoding don't use it.
- **No migration.** A script compiled, persisted or saved before the change keeps `param_N` until its next compile, like `readOnly` and `callsForeign` before it. A recompile that brings names changes the keys of `ProcedureArguments`, so values typed under `param_0` are dropped once: accepted.
- **Built-ins assembled in the browser get no names from api-compile** and keep `param_N`.

## Out of scope

Note storage fields (named by their schema), result names and descriptions, showing or using the source type, renaming a parameter in the UI.
