import { describe, expect, test } from "vitest";
import type { SyncStatus } from "../../../src/client/sync/status";
import { syncStatusMessage } from "../../../src/client/ui/messages";

const base: SyncStatus = {
  configured: true,
  state: "idle",
  pending: 0,
  blocked: 0,
};
const clock = (ms: number) => `T${ms}`;
const say = (s: Partial<SyncStatus>) =>
  syncStatusMessage({ ...base, ...s }, clock);

describe("syncStatusMessage", () => {
  test("before a server is set up it says so and shows how many wait", () => {
    expect(
      say({ configured: false, state: "not-configured", pending: 3 }),
    ).toBe("내 컴퓨터로 보내기: 연결 안 됨 · 대기 3개");
  });

  test("nothing waiting and a last success: says all sent and when", () => {
    expect(say({ lastSuccessAt: 500 })).toBe(
      "내 컴퓨터로 보내기: 모두 보냈어요 · 마지막 T500",
    );
  });

  test("nothing waiting and never sent: says there is nothing to send", () => {
    expect(say({})).toBe("내 컴퓨터로 보내기: 보낼 것이 없어요");
  });

  test("waiting items are counted", () => {
    expect(say({ pending: 2 })).toBe("내 컴퓨터로 보내기: 대기 2개");
  });

  test("while sending it says so", () => {
    expect(say({ state: "syncing", pending: 2 })).toBe(
      "내 컴퓨터로 보내기: 보내는 중… 대기 2개",
    );
  });

  test("offline says it will go on by itself when connected", () => {
    expect(say({ state: "offline", pending: 4 })).toBe(
      "내 컴퓨터로 보내기: 연결이 안 돼요 · 대기 4개 (연결되면 자동으로 보내요)",
    );
  });

  test("needing pairing says the phone must be connected again", () => {
    expect(say({ state: "needs-pairing", pending: 1 })).toBe(
      "내 컴퓨터로 보내기: 다시 연결해야 해요 · 대기 1개",
    );
  });

  test("refused items are added to any state", () => {
    expect(say({ pending: 1, blocked: 2 })).toBe(
      "내 컴퓨터로 보내기: 대기 1개 · 거절된 것 2개",
    );
  });

  test("the travel time of the last record is shown in seconds with one decimal", () => {
    expect(say({ lastSuccessAt: 500, lastLatencyMs: 1234 })).toBe(
      "내 컴퓨터로 보내기: 모두 보냈어요 · 마지막 T500 · 전송 1.2초",
    );
    expect(say({ lastSuccessAt: 500, lastLatencyMs: 0 })).toContain("0.0초");
  });
});
