import { describe, expect, it } from "vitest";
import { runIndependently } from "../../../src/client/app/runIndependently";

describe("runIndependently", () => {
  it("runs every step in order", async () => {
    const seen: string[] = [];

    await runIndependently([
      async () => void seen.push("a"),
      async () => void seen.push("b"),
      async () => void seen.push("c"),
    ]);

    expect(seen).toEqual(["a", "b", "c"]);
  });

  it("keeps going after a step fails, so one broken card cannot stop the rest", async () => {
    const seen: string[] = [];

    await runIndependently([
      async () => {
        throw new Error("storage full");
      },
      async () => void seen.push("after failure"),
    ]);

    expect(seen).toEqual(["after failure"]);
  });

  it("keeps going after a step throws before returning a promise", async () => {
    const seen: string[] = [];

    await runIndependently([
      () => {
        throw new Error("sync throw");
      },
      async () => void seen.push("after failure"),
    ]);

    expect(seen).toEqual(["after failure"]);
  });

  it("does not start the next step before the previous one is done", async () => {
    const seen: string[] = [];

    await runIndependently([
      async () => {
        await Promise.resolve();
        await Promise.resolve();
        seen.push("slow");
      },
      async () => void seen.push("fast"),
    ]);

    expect(seen).toEqual(["slow", "fast"]);
  });

  it("does nothing for an empty list", async () => {
    await expect(runIndependently([])).resolves.toBeUndefined();
  });
});
