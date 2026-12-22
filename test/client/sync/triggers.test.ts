import { describe, expect, test } from "vitest";
import { wireAutoFlush } from "../../../src/client/sync/triggers";

function setup(visibility = "visible") {
  let asked = 0;
  const win = new EventTarget();
  const doc = Object.assign(new EventTarget(), { visibilityState: visibility });
  const syncer = {
    requestFlush: async () => {
      asked += 1;
      return {
        state: "idle",
        sent: 0,
        blocked: 0,
        skipped: 0,
        remaining: 0,
      } as const;
    },
  };
  const changes: number[] = [];
  const wired = wireAutoFlush(syncer, win, doc, () => {
    changes.push(asked);
  });
  return { win, doc, wired, asked: () => asked, changes };
}

describe("wireAutoFlush", () => {
  test("start asks for a run once", async () => {
    const t = setup();
    await t.wired.start();
    expect(t.asked()).toBe(1);
  });

  test("coming back online asks for a run", async () => {
    const t = setup();
    t.wired.listen();
    t.win.dispatchEvent(new Event("online"));
    await Promise.resolve();
    expect(t.asked()).toBe(1);
  });

  test("the page becoming visible asks for a run, becoming hidden does not", async () => {
    const t = setup("visible");
    t.wired.listen();
    t.doc.dispatchEvent(new Event("visibilitychange"));
    expect(t.asked()).toBe(1);
    t.doc.visibilityState = "hidden";
    t.doc.dispatchEvent(new Event("visibilitychange"));
    expect(t.asked()).toBe(1);
  });

  test("nothing is asked for before listen is called", () => {
    const t = setup();
    t.win.dispatchEvent(new Event("online"));
    t.doc.dispatchEvent(new Event("visibilitychange"));
    expect(t.asked()).toBe(0);
  });

  test("listening twice does not double the runs", () => {
    const t = setup();
    t.wired.listen();
    t.wired.listen();
    t.win.dispatchEvent(new Event("online"));
    expect(t.asked()).toBe(1);
  });

  test("the screen is told after every run, so the status line is fresh", async () => {
    const t = setup();
    await t.wired.start();
    t.wired.listen();
    t.win.dispatchEvent(new Event("online"));
    await new Promise((r) => setTimeout(r, 0));
    expect(t.changes.length).toBe(2);
  });

  test("a run that fails does not break the page: the screen is still told", async () => {
    const win = new EventTarget();
    const doc = Object.assign(new EventTarget(), {
      visibilityState: "visible",
    });
    let told = 0;
    const wired = wireAutoFlush(
      {
        requestFlush: async () => {
          throw new Error("boom");
        },
      },
      win,
      doc,
      () => {
        told += 1;
      },
    );
    await expect(wired.start()).resolves.toBeUndefined();
    expect(told).toBe(1);
  });
});
