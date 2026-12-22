import { UpstreamError } from "./upstream.ts";

// The compiled packages, in the MASPS bucket: one object per package, its
// `.masp`'s bytes. The API takes them from api-compile and answers them in
// base64. D1 and R2 share no transaction: db/packages.ts has the order of
// their writes.
export const maspKey = (id: string) => `${id}.masp`;

// The failure, with R2's own message in the logs only.
const storeError = (action: string, error: unknown) => {
  console.error(error);
  return new UpstreamError(
    `Error: The compiled package couldn't be ${action}. Try again.`,
    502,
  );
};

export const putMasp = async (bucket: R2Bucket, id: string, masp: string) => {
  try {
    await bucket.put(maspKey(id), Buffer.from(masp, "base64"), {
      httpMetadata: { contentType: "application/octet-stream" },
    });
  } catch (error) {
    throw storeError("stored", error);
  }
};

// Empty for a package that has none.
export const readMasp = async (bucket: R2Bucket, id: string) => {
  try {
    const object = await bucket.get(maspKey(id));
    return object
      ? Buffer.from(await object.arrayBuffer()).toString("base64")
      : "";
  } catch (error) {
    throw storeError("read", error);
  }
};

// Never fails: it runs once the row no longer needs the object, and one left
// behind is never read again.
export const deleteMasp = async (bucket: R2Bucket, id: string) => {
  try {
    await bucket.delete(maspKey(id));
  } catch (error) {
    console.error(`${maspKey(id)} is left behind:`, error);
  }
};
