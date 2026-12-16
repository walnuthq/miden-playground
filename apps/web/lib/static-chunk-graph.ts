type Chunk = { fileName: string; imports: string[] };

// The given chunks and every chunk they import statically, directly or not, by
// file name. For preloadLazyLayouts in vite.config.ts.
export const staticChunkGraph = (chunks: Chunk[], fileNames: string[]) => {
  const byFileName = new Map(chunks.map((chunk) => [chunk.fileName, chunk]));
  const seen = new Set<string>();
  const queue = [...fileNames];
  for (let fileName = queue.shift(); fileName; fileName = queue.shift()) {
    const chunk = byFileName.get(fileName);
    // `imports` also lists external packages, which have no file to serve.
    // Since Rolldown 1.5 that includes those reached only by a `require`.
    if (chunk && !seen.has(fileName)) {
      seen.add(fileName);
      queue.push(...chunk.imports);
    }
  }
  return seen;
};
