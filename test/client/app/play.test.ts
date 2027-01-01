import { afterEach, describe, expect, test, vi } from "vitest";
import { play } from "../../../src/client/app/motion";

const timing = { duration: 100, easing: "ease" };

describe("waiting for a movement before changing the screen", () => {
  afterEach(() => vi.useRealTimers());

  test("waits until it has finished", async () => {
    let end = () => {};
    const finished = new Promise<void>((resolve) => (end = resolve));
    const done = vi.fn();
    const playing = play(
      { animate: () => ({ finished }) },
      [],
      timing,
      false,
    ).then(done);
    await Promise.resolve();
    expect(done).not.toHaveBeenCalled();
    end();
    await playing;
    expect(done).toHaveBeenCalled();
  });

  // A movement that never reports its end must not leave the person on a dead screen.
  test("gives up when the end is never reported", async () => {
    vi.useFakeTimers();
    const done = vi.fn();
    void play(
      { animate: () => ({ finished: new Promise(() => {}) }) },
      [],
      timing,
      false,
    ).then(done);
    await vi.advanceTimersByTimeAsync(timing.duration * 2);
    expect(done).toHaveBeenCalled();
  });

  test("goes straight on when less motion is asked for, or nothing can move", async () => {
    const animate = vi.fn();
    await play({ animate }, [], timing, true);
    expect(animate).not.toHaveBeenCalled();
    await expect(
      play(
        {
          animate: () => {
            throw new Error("no");
          },
        },
        [],
        timing,
        false,
      ),
    ).resolves.toBeUndefined();
  });
});
