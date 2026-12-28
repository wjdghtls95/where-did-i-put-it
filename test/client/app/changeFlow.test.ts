import { describe, expect, test } from "vitest";
import {
  type DeleteSteps,
  runDelete,
} from "../../../src/client/app/deleteFlow";

function steps(over: Partial<DeleteSteps> = {}) {
  const calls: string[] = [];
  const base: DeleteSteps = {
    remove: async () => {
      calls.push("remove");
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

describe("runDelete", () => {
  test("deletes, draws the list again, updates the cards and asks for a send, in that order", async () => {
    const { calls, steps: s } = steps();

    expect(await runDelete(s)).toBe("deleted");
    expect(calls).toEqual(["remove", "redraw", "card", "send"]);
  });

  test("when nothing was deleted, nothing else happens", async () => {
    const { calls, steps: s } = steps({ remove: async () => false });

    expect(await runDelete(s)).toBe("not-deleted");
    expect(calls).toEqual([]);
  });

  test("when the store refuses, it is 'not deleted' and nothing else happens", async () => {
    const { calls, steps: s } = steps({
      remove: async () => {
        throw new Error("storage full");
      },
    });

    expect(await runDelete(s)).toBe("not-deleted");
    expect(calls).toEqual([]);
  });

  test("when drawing the list fails after the item was deleted, the send is still asked for", async () => {
    const { calls, steps: s } = steps({
      redraw: async () => {
        throw new Error("draw failed");
      },
    });

    expect(await runDelete(s)).toBe("deleted-not-redrawn");
    expect(calls).toEqual(["remove", "card", "send"]);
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

    expect(await runDelete(s)).toBe("deleted");
    expect(calls).toEqual(["remove", "redraw", "second card", "send"]);
  });

  test("a send request that throws does not turn a saved deletion into a failure", async () => {
    const { steps: s } = steps({
      askToSend: () => {
        throw new Error("no network");
      },
    });

    expect(await runDelete(s)).toBe("deleted");
  });
});
