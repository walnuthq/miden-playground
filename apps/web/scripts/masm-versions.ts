// The versions the MASM syncs (`pnpm masm:sync`) read the sources of. They are
// what api-compile's `miden-assemble` tool assembles scripts with: read them
// from `apps/api-compile/crates/Cargo.lock` in the verifier repo, and bump
// them with the SDK (docs/claude/upgrading-miden.md).

// `miden-assembly` (and `miden-core-lib`, same repository and tag): the
// vocabulary and the `miden::core` library, from 0xMiden/miden-vm.
export const MIDEN_ASSEMBLY_VERSION = "0.36.6";

// `miden-protocol` and `miden-standards`: the `miden::protocol` and
// `miden::standards` libraries, from 0xMiden/protocol.
export const MIDEN_PROTOCOL_VERSION = "0.19.0";
