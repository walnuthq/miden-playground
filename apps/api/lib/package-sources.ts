import type { MidenProjectToml, PackageSource } from "@/lib/types";
import { badRequest } from "./errors.ts";
import { packageTypeNames, toPackageType } from "./package-type.ts";
import { builtInDependencies, parseMidenProjectToml } from "./toml.ts";
import { isValidPackageName } from "./validation.ts";

const lastSegment = (path: string) => path.split("/").at(-1);

// Whether a MASM source marks a procedure `@auth_script`: the attribute at
// the start of a line, so one named in a `#` comment doesn't count.
const hasAuthScript = (masm: string) => /^[ \t]*@auth_script\b/m.test(masm);

// The playground's type of an imported package. The assembler has no kind for
// an authentication component, so the manifest the API writes for one says
// account-component (lib/toml.ts): the source tells them apart, by its
// `@auth_script` procedure.
const importedType = (kind: string | undefined, masm: string | undefined) => {
  const type = toPackageType(kind);
  return type === "account-component" && masm && hasAuthScript(masm)
    ? "authentication-component"
    : type;
};

// Parses the packages' miden-project.toml and resolves their path dependencies
// to package names, then orders them so each package comes after the ones it
// depends on.
export const resolvePackageSources = (
  packageSources: Record<string, PackageSource>,
) => {
  const packages = Object.entries(packageSources).map(
    ([packagePath, { midenProjectToml, masm }]) => {
      const fail = (reason: string) => {
        throw badRequest(`Error: ${packagePath}: ${reason}`);
      };
      let manifest: Partial<MidenProjectToml>;
      try {
        manifest = parseMidenProjectToml(midenProjectToml ?? "");
      } catch (error) {
        const { message } = error as { message: string };
        return fail(`invalid miden-project.toml: ${message}`);
      }
      const name = manifest.package?.name;
      const type = importedType(manifest.lib?.kind, masm);
      if (!name) {
        return fail("miden-project.toml has no [package] name.");
      }
      if (!isValidPackageName(name)) {
        return fail(
          `[package] name "${name}" isn't a valid package name (letters, digits, - and _, starting with a letter, 2 to 64 characters).`,
        );
      }
      if (!type) {
        return fail(
          `miden-project.toml has no valid [lib] kind (one of ${packageTypeNames}).`,
        );
      }
      if (!masm) {
        return fail("its MASM source is missing or empty.");
      }
      return {
        packagePath,
        name,
        type,
        masm,
        dependencies: manifest.dependencies ?? {},
      };
    },
  );
  for (const [index, { name, packagePath }] of packages.entries()) {
    const duplicate = packages.findIndex((other) => other.name === name);
    if (duplicate !== index) {
      throw badRequest(
        `Error: ${packagePath} and ${packages[duplicate]?.packagePath} are both named ${name}.`,
      );
    }
  }
  const resolved = packages.map(
    ({ packagePath, name, type, masm, dependencies }) => ({
      name,
      type,
      masm,
      dependencies: Object.entries(dependencies)
        .filter(([dependency]) => !builtInDependencies.has(dependency))
        .flatMap(([dependencyName, dependency]) => {
          if (typeof dependency === "string") {
            return [];
          }
          const dependencyDir = lastSegment(dependency.path);
          const dependencyPackage = packages.find(
            ({ packagePath }) => lastSegment(packagePath) === dependencyDir,
          );
          if (!dependencyPackage) {
            throw badRequest(
              `Error: ${packagePath} depends on ${dependencyName} (path = "${dependency.path}"), which isn't in the imported folder: import the folder that holds both.`,
            );
          }
          return [dependencyPackage.name];
        }),
    }),
  );
  const ordered: typeof resolved = [];
  const visiting = new Set<string>();
  const visit = (resolvedPackage: (typeof resolved)[number]) => {
    if (visiting.has(resolvedPackage.name)) {
      return;
    }
    visiting.add(resolvedPackage.name);
    for (const dependency of resolvedPackage.dependencies) {
      const dependencyPackage = resolved.find(
        ({ name }) => name === dependency,
      );
      if (dependencyPackage) {
        visit(dependencyPackage);
      }
    }
    ordered.push(resolvedPackage);
  };
  for (const resolvedPackage of resolved) {
    visit(resolvedPackage);
  }
  return ordered;
};
