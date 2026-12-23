import { describe, expect, test } from "vitest";
import {
  type RemoteSink,
  sinkFailure,
  unconfiguredSink,
} from "../../../src/client/sync/sink";
import { createSwitchableSink } from "../../../src/client/sync/switchableSink";

/** A sink that says which one it is, so a test can tell which answered. */
const named = (name: string): RemoteSink => ({
  isConfigured: () => true,
  putPhoto: async () => ({ ok: true, outcome: "created" }),
  putPlace: async () => ({ ok: true, outcome: "updated" }),
  putRecord: async () => sinkFailure("rejected", name),
});

const photo = {
  id: "ph",
  mime: "image/jpeg",
  width: 1,
  height: 1,
  bytes: 1,
  data: new ArrayBuffer(1),
  createdAt: 1,
};

describe("createSwitchableSink", () => {
  test("starts as the sink it is given", async () => {
    const sink = createSwitchableSink(unconfiguredSink);

    expect(sink.isConfigured()).toBe(false);
  });

  test("answers like the sink it holds now, and like the new one after a switch", async () => {
    const sink = createSwitchableSink(unconfiguredSink);

    sink.use(named("second"));

    expect(sink.isConfigured()).toBe(true);
    expect(await sink.putPhoto(photo)).toEqual({
      ok: true,
      outcome: "created",
    });
    expect(
      await sink.putRecord({
        id: "r",
        name: "n",
        placeId: "p",
        createdAt: 1,
        updatedAt: 1,
      }),
    ).toEqual({ ok: false, failure: { kind: "rejected", code: "second" } });
  });

  test("can go back to not configured, so disconnecting stops all sending", async () => {
    const sink = createSwitchableSink(named("first"));

    sink.use(unconfiguredSink);

    expect(sink.isConfigured()).toBe(false);
  });

  test("a switch is seen by every holder of the same object", () => {
    const sink = createSwitchableSink(unconfiguredSink);
    const holder = { sink };

    sink.use(named("x"));

    expect(holder.sink.isConfigured()).toBe(true);
  });
});
