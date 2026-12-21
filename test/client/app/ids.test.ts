import { describe, expect, test } from "vitest";
import { createIdGenerator } from "../../../src/client/app/ids";

const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("createIdGenerator", () => {
  test("uses randomUUID when the browser has it", () => {
    const next = createIdGenerator({
      randomUUID: () => "from-randomUUID",
      getRandomValues: <T extends ArrayBufferView>(a: T) => a,
    });
    expect(next()).toBe("from-randomUUID");
  });

  test("still makes an id when randomUUID is missing (page opened over plain http)", () => {
    const next = createIdGenerator({
      getRandomValues: crypto.getRandomValues.bind(crypto),
    });
    expect(next()).toMatch(UUID_V4);
  });

  test("sets the version and variant bits in the fallback, whatever the random bytes are", () => {
    const fill = (byte: number) =>
      createIdGenerator({
        getRandomValues: <T extends ArrayBufferView>(a: T) => {
          new Uint8Array(a.buffer, a.byteOffset, a.byteLength).fill(byte);
          return a;
        },
      })();
    expect(fill(0x00)).toBe("00000000-0000-4000-8000-000000000000");
    expect(fill(0xff)).toBe("ffffffff-ffff-4fff-bfff-ffffffffffff");
  });

  test("two fallback ids differ", () => {
    const next = createIdGenerator({
      getRandomValues: crypto.getRandomValues.bind(crypto),
    });
    expect(next()).not.toBe(next());
  });
});
