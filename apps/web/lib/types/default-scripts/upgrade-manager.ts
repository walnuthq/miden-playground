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
  // Assembled in the browser, not a package: no package commitment to give.
  // A value copied from api-compile goes stale with every bump, and nothing
  // identifies a built-in by it (its procedure roots do).
  commitment: "",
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
