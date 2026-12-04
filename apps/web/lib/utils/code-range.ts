// Where a tutorial's quoted code is in a script's source, for "Show in
// editor": line by line, ignoring each line's leading and trailing whitespace
// (the steps quote it unindented), first occurrence. The steps leave out the
// comments and blank lines between the lines they quote: those are skipped
// in the source, unless the quote has them too. Null when the source
// doesn't have it (the user changed it, or hasn't added it yet). Monaco's
// 1-based range, from the first line's first non-blank character to the end of
// the last line. SDK-free.
export type CodeRange = {
  startLineNumber: number;
  startColumn: number;
  endLineNumber: number;
  endColumn: number;
};

export const findCodeRange = (
  source: string,
  code: string,
): CodeRange | null => {
  const wanted = code.split("\n").map((line) => line.trim());
  // Blank lines around the quote don't count.
  while (wanted[0] === "") {
    wanted.shift();
  }
  while (wanted.at(-1) === "") {
    wanted.pop();
  }
  if (wanted.length === 0) {
    return null;
  }
  const lines = source.split("\n").map((line) => line.trim());
  const skippable = (line: string) => line === "" || line.startsWith("#");
  // The source line after the quote's lines from `start`, or -1.
  const matchFrom = (start: number) => {
    let at = start;
    for (const line of wanted) {
      while (
        at < lines.length &&
        lines[at] !== line &&
        at > start &&
        skippable(lines[at] ?? "")
      ) {
        at++;
      }
      if (lines[at] !== line) {
        return -1;
      }
      at++;
    }
    return at;
  };
  for (let start = 0; start < lines.length; start++) {
    const end = matchFrom(start);
    if (end !== -1) {
      const raw = source.split("\n");
      const first = raw[start] ?? "";
      const last = raw[end - 1] ?? "";
      return {
        startLineNumber: start + 1,
        startColumn: first.length - first.trimStart().length + 1,
        endLineNumber: end,
        endColumn: last.trimEnd().length + 1,
      };
    }
  }
  return null;
};
