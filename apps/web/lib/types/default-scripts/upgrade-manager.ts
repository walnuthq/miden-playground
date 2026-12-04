import { upgradeManagerStorage } from "@/lib/types/default-scripts/storage-schemas";
import type { MidenTypeLayout, Script } from "@/lib/types/script";
import { UPGRADE_PROCEDURE_ROOT } from "@/lib/utils/account-upgrades";
import { defaultProcedureExport, defaultScript } from "@/lib/utils/script";
import { sourceFiles } from "@/lib/utils/script-files";

export const masm = `# The MASM code of the Upgrade Manager Account Component.
#
# See the \`UpgradeManager\` Rust type's documentation for more details. Its one
# procedure, \`upgrade\`, replaces the account's code: it checks the account's
# \`Authority\` slot (empty: the account's auth procedure alone authorises it),
# then hands the new code commitment to the kernel, which applies it at the end
# of the transaction. The storage is kept as it is.

pub use {upgrade} from miden::standards::account_upgrade
`;

const word: MidenTypeLayout = { Array: { ty: "Felt", len: 4 } };

const upgradeManager: Script = {
  ...defaultScript(),
  id: "upgrade-manager",
  name: "upgrade-manager",
  type: "account-component",
  status: "compiled",
  readOnly: true,
  files: sourceFiles("upgrade-manager", masm),
  masm,
  // api-compile's, for this source in a package named `upgrade-manager`.
  commitment:
    "0x480f5bcba0b55340a0a8e76f05c39a2de0f8e601b45794a3fc129ffab929d50b",
  metadata: { storage: upgradeManagerStorage },
  procedureExports: [
    {
      ...defaultProcedureExport(),
      path: "::miden::standards::components::upgrade::manager::upgrade",
      signature: {
        ...defaultProcedureExport().signature,
        params: [word, word],
      },
      parameters: [
        { name: "new_code_commitment", type: "NewCodeCommitment" },
        {
          name: "storage_upgrade_commitment",
          type: "StorageUpgradeCommitment",
        },
      ],
      digest: UPGRADE_PROCEDURE_ROOT,
      readOnly: false,
    },
  ],
};

export default upgradeManager;
