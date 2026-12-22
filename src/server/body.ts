import type { Readable } from "node:stream";

export type BodyResult =
  | { ok: true; bytes: Uint8Array }
  | {
      ok: false;
      reason: "TOO_BIG" | "ABORTED";
      /** True when the rest of the body should not be read: answer, then close the connection. */
      dropConnection: boolean;
    };

/**
 * Reads a request body of at most `limit` bytes.
 *
 * A body that is too big is still read (and thrown away) up to `drainLimit`, because a browser
 * that is still sending cannot show the answer: it only reports "Load failed". Past `drainLimit`
 * the body is not worth reading and the caller should close the connection after answering.
 */
export function readBody(
  source: Readable,
  limit: number,
  drainLimit: number,
): Promise<BodyResult> {
  return new Promise((resolve) => {
    const chunks: Uint8Array[] = [];
    let total = 0;
    let finished = false;

    const finish = (result: BodyResult) => {
      if (finished) {
        return;
      }
      finished = true;
      source.removeAllListeners("data");
      resolve(result);
    };
    const aborted = () =>
      finish({ ok: false, reason: "ABORTED", dropConnection: true });

    source.on("data", (chunk: Uint8Array) => {
      total += chunk.length;
      if (total > drainLimit) {
        source.pause();
        finish({ ok: false, reason: "TOO_BIG", dropConnection: true });
      } else if (total <= limit) {
        chunks.push(chunk);
      }
    });
    source.on("end", () => {
      if (total > limit) {
        finish({ ok: false, reason: "TOO_BIG", dropConnection: false });
        return;
      }
      const bytes = new Uint8Array(total);
      let at = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, at);
        at += chunk.length;
      }
      finish({ ok: true, bytes });
    });
    source.on("error", aborted);
    // "close" also comes after a normal "end"; `finish` ignores that second call.
    source.on("close", aborted);
  });
}
