// Compile the rotatable single-sig as a package through local api-compile,
// then run the upgrade + rotation with the package as the auth component.
import { readFileSync, writeFileSync } from "node:fs";
const WEB = "/Users/saimeunt/miden/miden-playground/apps/web";
const text = readFileSync(
  `${WEB}/lib/types/default-scripts/auth-single-sig.ts`,
  "utf8",
);
const start = text.indexOf("export const masm = `") + 21;
const singleSig = text
  .slice(start, text.indexOf("\n`;", start) + 1)
  .replaceAll("\\`", "`");
const spike = readFileSync("spike.mjs", "utf8");
const rotate = spike.slice(
  spike.indexOf("const ROTATE = `") + 16,
  spike.indexOf("`;\nconst rotatable"),
);
const source = singleSig + rotate;
writeFileSync("rotatable.masm", source);
for (const kind of ["account-component", "authentication-component"]) {
  const name = "rotatable-single-sig";
  const files = {
    [`${name}/rotatable_single_sig.masm`]: source,
    [`${name}/miden-project.toml`]: `[package]\nname = "${name}"\nversion = "0.1.0"\n\n[lib]\nkind = "${kind}"\nnamespace = "rotatable_single_sig"\npath = "rotatable_single_sig.masm"\n\n[dependencies]\nmiden-core = "*"\nmiden-protocol = "*"\nmiden-standards = "*"\n`,
  };
  const response = await fetch("http://localhost:8080/compile", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ files, entrypoint: name }),
  });
  const build = await response.json();
  console.log(
    kind,
    response.status,
    "built:",
    build.built,
    build.builtWith ?? "",
  );
  if (!build.built) {
    console.log(String(build.stderr).slice(0, 800));
    continue;
  }
  console.log(" commitment", build.commitment);
  console.log(" keys", Object.keys(build));
  console.log(
    " exports",
    JSON.stringify(build.manifest?.exports ?? build.manifest, null, 0).slice(
      0,
      1500,
    ),
  );
  console.log(
    " readOnly",
    JSON.stringify(build.readOnly),
    "parameters",
    JSON.stringify(build.parameters),
  );
  writeFileSync(`package-${kind}.json`, JSON.stringify(build));
}
