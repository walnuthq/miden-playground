import {
  Table,
  TableBody,
  TableCell,
  TableRow,
} from "@workspace/ui/components/table";
import CopySignerKeyButton from "@/components/account/copy-signer-key-button";
import type { AccountMultisig } from "@/lib/types/account";

// The commitments and labels wrap, so the table fits a 320 px phone with the
// signer key's button in view.
const AccountMultisigInformationTable = ({
  accountId,
  multisig: {
    config: { /*threshold,*/ signerCommitments, guardianCommitment },
    signerKeyHeld,
  },
}: {
  accountId: string;
  multisig: AccountMultisig;
}) => (
  <div className="rounded-md border">
    <Table>
      <TableBody>
        {/* <TableRow>
          <TableCell>Threshold</TableCell>
          <TableCell>{threshold}</TableCell>
        </TableRow> */}
        <TableRow>
          <TableCell className="whitespace-normal">
            Signer commitments
          </TableCell>
          <TableCell className="whitespace-normal break-all">
            {signerCommitments.map((signerCommitment) => (
              <p key={signerCommitment}>{signerCommitment}</p>
            ))}
          </TableCell>
        </TableRow>
        {signerKeyHeld && (
          <TableRow>
            <TableCell className="whitespace-normal">Signer key</TableCell>
            <TableCell className="whitespace-normal">
              <div className="flex flex-col items-start gap-2">
                <p className="text-muted-foreground">
                  Whoever has this key controls the guardian wallet.
                </p>
                <CopySignerKeyButton accountId={accountId} />
              </div>
            </TableCell>
          </TableRow>
        )}
        <TableRow>
          <TableCell className="whitespace-normal">
            Guardian commitment
          </TableCell>
          <TableCell className="whitespace-normal break-all">
            <p>{guardianCommitment}</p>
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
  </div>
);

export default AccountMultisigInformationTable;
