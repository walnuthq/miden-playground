// Where a completion's auto-import goes (`use <path>`): after the file's last
// `use` statement, or, in a file without one, above its first line that
// isn't a plain `#` comment or blank (so a leading comment stays on top).
// Pure: no Monaco.

export type ImportInsertion = {
  // 1-based position the text goes at.
  lineNumber: number;
  column: number;
  text: string;
};

const isUse = (line: string) => /^\s*(?:pub\s+)?use\b/.test(line);

export const importInsertion = (
  source: string,
  path: string,
): ImportInsertion => {
  const lines = source.split(/\r?\n/);
  let last = -1;
  for (let index = 0; index < lines.length; index += 1) {
    if (!isUse(lines[index] as string)) {
      continue;
    }
    // `use {` … `} from path` over several lines ends at its `from`.
    let end = index;
    if (/\{/.test(lines[index] as string)) {
      while (end < lines.length - 1 && !/\bfrom\b/.test(lines[end] as string)) {
        end += 1;
      }
    }
    last = end;
    index = end;
  }
  if (last !== -1) {
    // After the statement: at the next line's start, or at the end of the
    // file's last line.
    return last + 1 < lines.length
      ? { lineNumber: last + 2, column: 1, text: `use ${path}\n` }
      : {
          lineNumber: last + 1,
          column: (lines[last] as string).length + 1,
          text: `\nuse ${path}`,
        };
  }
  const first = lines.findIndex(
    (line) => line.trim() !== "" && !/^\s*#(?!!)/.test(line),
  );
  return first === -1
    ? {
        lineNumber: lines.length,
        column: (lines.at(-1) ?? "").length + 1,
        text: `\nuse ${path}\n`,
      }
    : { lineNumber: first + 1, column: 1, text: `use ${path}\n\n` };
};
