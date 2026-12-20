import {
  Table,
  TableBody,
  TableCell,
  TableRow,
} from "@workspace/ui/components/table";
import type { ReactNode } from "react";

const DecodedNoteStorageTable = ({
  storage,
}: {
  storage: { key: string; value: ReactNode }[];
}) => (
  <div className="rounded-md border">
    <Table>
      <TableBody>
        {storage.map(({ key, value }) => (
          <TableRow key={key}>
            <TableCell>{key}</TableCell>
            {/* Long values (an order id, an address) wrap on a phone: the
                stock cell doesn't. */}
            <TableCell className="whitespace-normal">{value}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  </div>
);

export default DecodedNoteStorageTable;
