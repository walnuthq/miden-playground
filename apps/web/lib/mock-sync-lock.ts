// @ts-expect-error -- exported, but missing from the SDK's typings (0.19.2).
import { withSyncLock } from "@miden-sdk/miden-sdk";
import { syncLockOf } from "@/lib/mock-chain";
import { storeName } from "@/lib/utils/store";

// The lock the syncs of the app's mock client take. Apart from
// `lib/mock-chain.ts`, which imports nothing from the SDK at run time.
export const underMockSyncLock = syncLockOf(withSyncLock, storeName("mmck"));
