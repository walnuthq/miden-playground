// Lets the unit tests, which run on plain node, import the Worker's own
// modules: `node --import ./test/worker-modules.ts --test …`, from apps/api.
// Resolves the `@/` alias of tsconfig.json, reads a `.masm` file as a string
// as wrangler.config.ts's Text rule does, and stands in for `cloudflare:workers`,
// which only exists in the Workers runtime.
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(import.meta.dirname, "..");

const CLOUDFLARE_WORKERS = "cloudflare:workers";

registerHooks({
  resolve: (specifier, context, nextResolve) => {
    if (specifier === CLOUDFLARE_WORKERS) {
      return { url: CLOUDFLARE_WORKERS, shortCircuit: true };
    }
    if (specifier.startsWith("@/")) {
      const base = join(root, specifier.slice(2));
      const file = [
        ...(specifier.endsWith(".masm") ? [base] : []),
        `${base}.ts`,
        join(base, "index.ts"),
      ].find((path) => existsSync(path));
      if (file) {
        return nextResolve(pathToFileURL(file).href, context);
      }
    }
    return nextResolve(specifier, context);
  },
  load: (url, context, nextLoad) => {
    if (url === CLOUDFLARE_WORKERS) {
      return {
        format: "module",
        source: "export class DurableObject {}",
        shortCircuit: true,
      };
    }
    if (url.startsWith("file:") && url.endsWith(".masm")) {
      const text = readFileSync(fileURLToPath(url), "utf8");
      return {
        format: "module",
        source: `export default ${JSON.stringify(text)};`,
        shortCircuit: true,
      };
    }
    return nextLoad(url, context);
  },
});
