import { sql } from "drizzle-orm";
import { check, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { Export, PackageMetadata } from "@/lib/types";

export const packageTypes = [
  "library",
  "account-component",
  "authentication-component",
  "note",
  // Miden's canonical name (`TargetType` in miden-mast-package), never the
  // "tx-script" alias (see lib/package-type.ts).
  "transaction-script",
] as const;

export const packageStatuses = ["draft", "compiled", "error"] as const;

// What a package that was never compiled, or whose last build failed, has for
// a commitment.
export const NO_COMMITMENT =
  "0x0000000000000000000000000000000000000000000000000000000000000000";

// A time, in whole milliseconds, set in code: SQLite's own clock has no
// default that Drizzle reads back as a `Date`.
const time = (name: string) =>
  integer(name, { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date());

// The literals of a CHECK: a migration can't bind parameters.
const oneOf = (column: string, values: readonly string[]) =>
  sql.raw(`"${column}" in (${values.map((value) => `'${value}'`).join(", ")})`);

// The compiled package (`.masp`) isn't in the row, which D1 limits to
// 2,000,000 bytes: it's an object of the MASPS bucket (lib/masp-store.ts).
export const packagesTable = sqliteTable(
  "packages",
  {
    // A lowercase UUID, made in code.
    id: text()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    name: text().notNull().default(""),
    type: text({ enum: packageTypes }).notNull().default("account-component"),
    status: text({ enum: packageStatuses }).notNull().default("draft"),
    readOnly: integer("read_only", { mode: "boolean" })
      .notNull()
      .default(false),
    files: text({ mode: "json" })
      .$type<Record<string, string>>()
      .notNull()
      .default({}),
    commitment: text().notNull().default(NO_COMMITMENT),
    exports: text({ mode: "json" }).$type<Export[]>().notNull().default([]),
    dependencies: text({ mode: "json" })
      .$type<string[]>()
      .notNull()
      .default([]),
    // What api-compile reads from the compiled package besides its manifest:
    // an account component's storage slots, a note's storage fields
    // (`PackageMetadata`). Null for a draft, a failed build, and a package
    // compiled before api-compile reported them.
    metadata: text({ mode: "json" }).$type<PackageMetadata>(),
    // The SHA-256 (hex) of the owner token of the browser that created the
    // package, or first wrote to it (lib/owner.ts). Null for a package created
    // before owners existed, or by a web app loaded before then. Never sent to
    // a client.
    ownerKeyHash: text("owner_key_hash"),
    createdAt: time("created_at"),
    updatedAt: time("updated_at"),
  },
  () => [
    check("packages_type_check", oneOf("type", packageTypes)),
    check("packages_status_check", oneOf("status", packageStatuses)),
  ],
);
