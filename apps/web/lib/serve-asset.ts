type Assets = { fetch: (request: Request) => Promise<Response> };

// Answers a request that may match no asset. A page's URL gets index.html, for
// the client-side router. A missing file (a script an earlier deploy had, say)
// is a 404: as index.html and a 200, under /assets/, browsers would keep the
// HTML for a year in place of the script. No route of the app ends in a file
// name.
export const serveAsset = async (request: Request, assets: Assets) => {
  const response = await assets.fetch(request);
  if (response.status !== 404) {
    return response;
  }
  const { pathname } = new URL(request.url);
  if (!/^\/assets\/|\.[^./]+$/.test(pathname)) {
    // Without the body, which the first fetch used up.
    const { method, headers } = request;
    return assets.fetch(
      new Request(new URL("/", request.url), { method, headers }),
    );
  }
  // public/_headers has /assets/* kept for a year, a 404 included.
  const headers = new Headers(response.headers);
  headers.set("cache-control", "no-store");
  return new Response(response.body, { status: 404, headers });
};
