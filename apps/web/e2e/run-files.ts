import { stat } from "node:fs/promises";

// Whether a test of this run already saved `file` in the output folder, for the
// ones after it (./swap-orders.ts, ./bread.ts).
export const isSaved = (file: string) =>
  stat(file).then(
    () => true,
    () => false,
  );
