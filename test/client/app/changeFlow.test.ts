import { describe, expect, test } from "vitest";
import {
  type ChangeSteps,
  runChange,
} from "../../../src/client/app/changeFlow";

function steps(over: Partial<ChangeSteps> = {}) {
  const calls: string[] = [];
  const base: ChangeSteps = {
    apply: async () => {
      calls.push("apply");
      return true;
    },
    redraw: async () => {
      calls.push("redraw");
    },
    refreshCards: [
      async () => {
        calls.push("card");
      },
    ],
    askToSend: () => {
      calls.push("send");
    },
  };
  return { calls, steps: { ...base, ...over } };
}

describe("runChange", () => {
  test("applies the change, draws the list again, updates the cards and asks for a send, in that order", async () => {
    const { calls, steps: s } = steps();

    expect(await runChange(s)).toBe("changed");
    expect(calls).toEqual(["apply", "redraw", "card", "send"]);
  });

  test("when nothing was changed, nothing else happens", async () => {
    const { calls, steps: s } = steps({ apply: async () => false });

    expect(await runChange(s)).toBe("not-changed");
    expect(calls).toEqual([]);
  });

  test("when the store refuses, it is 'not deleted' and nothing else happens", async () => {
    const { calls, steps: s } = steps({
      apply: async () => {
        throw new Error("storage full");
      },
    });

    expect(await runChange(s)).toBe("not-changed");
    expect(calls).toEqual([]);
  });

  test("when drawing the list fails after the change was saved, the send is still asked for", async () => {
    const { calls, steps: s } = steps({
      redraw: async () => {
        throw new Error("draw failed");
      },
    });

    expect(await runChange(s)).toBe("changed-not-redrawn");
    expect(calls).toEqual(["apply", "card", "send"]);
  });

  test("a card that fails to update does not stop the others or the send", async () => {
    const { calls, steps: s } = steps({
      refreshCards: [
        async () => {
          throw new Error("card failed");
        },
        async () => {
          calls.push("second card");
        },
      ],
    });

    expect(await runChange(s)).toBe("changed");
    expect(calls).toEqual(["apply", "redraw", "second card", "send"]);
  });

  test("a send request that throws does not turn a saved change into a failure", async () => {
    const { steps: s } = steps({
      askToSend: () => {
        throw new Error("no network");
      },
    });

    expect(await runChange(s)).toBe("changed");
  });
});
