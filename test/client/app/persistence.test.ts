import { describe, expect, test } from "vitest";
import { requestPersistence } from "../../../src/client/app/persistence";

describe("requestPersistence", () => {
  test("is granted when the browser grants the request", async () => {
    let asked = 0;
    const result = await requestPersistence({
      persisted: async () => false,
      persist: async () => {
        asked++;
        return true;
      },
    });
    expect(result).toBe("granted");
    expect(asked).toBe(1);
  });

  test("does not ask again when storage is already persistent", async () => {
    let asked = 0;
    const result = await requestPersistence({
      persisted: async () => true,
      persist: async () => {
        asked++;
        return true;
      },
    });
    expect(result).toBe("granted");
    expect(asked).toBe(0);
  });

  test("is denied when the browser refuses", async () => {
    const result = await requestPersistence({
      persisted: async () => false,
      persist: async () => false,
    });
    expect(result).toBe("denied");
  });

  test("is unsupported when the browser has no such feature", async () => {
    expect(await requestPersistence({})).toBe("unsupported");
    expect(await requestPersistence(undefined)).toBe("unsupported");
  });

  test("a browser that throws counts as unsupported, never crashes", async () => {
    const result = await requestPersistence({
      persisted: async () => {
        throw new Error("boom");
      },
      persist: async () => true,
    });
    expect(result).toBe("unsupported");
  });
});
