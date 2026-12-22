import { describe, expect, test } from "vitest";
import {
  errorBody,
  httpStatus,
  SERVER_ERROR_STATUS,
} from "../../src/server/errors";
import { createLogger, STAGES } from "../../src/server/logger";
import { sharedConfig } from "../../src/shared/config";
import { ERROR_STATUS } from "../../src/shared/contract/api";

describe("httpStatus", () => {
  test("a contract error keeps the status the contract gave it", () => {
    for (const [code, status] of Object.entries(ERROR_STATUS)) {
      expect(httpStatus(code as keyof typeof ERROR_STATUS)).toBe(status);
    }
  });

  test("the server's own errors have one status each", () => {
    expect(httpStatus("NOT_FOUND")).toBe(404);
    expect(httpStatus("METHOD_NOT_ALLOWED")).toBe(405);
    expect(httpStatus("UNSUPPORTED_TYPE")).toBe(415);
    expect(httpStatus("INTERNAL")).toBe(500);
  });

  test("no server code reuses a contract code name", () => {
    for (const code of Object.keys(SERVER_ERROR_STATUS)) {
      expect(ERROR_STATUS).not.toHaveProperty(code);
    }
  });

  test("a server error never uses a status the contract reserves for something else", () => {
    for (const status of Object.values(SERVER_ERROR_STATUS)) {
      expect(sharedConfig.sync.statuses).not.toContain(status);
    }
  });
});

describe("errorBody", () => {
  test("has the code and the request number, nothing else", () => {
    expect(errorBody("NOT_FOUND", "req-1")).toEqual({
      error: "NOT_FOUND",
      requestId: "req-1",
    });
  });
});

describe("logger", () => {
  const make = () => {
    const lines: string[] = [];
    const log = createLogger(
      (line) => lines.push(line),
      () => 42,
    );
    return { lines, log };
  };

  test("writes one JSON line with the time, level, event and fields", () => {
    const { lines, log } = make();
    log.info("request-done", {
      requestId: "r1",
      stage: STAGES.route,
      status: 200,
    });
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0] ?? "")).toEqual({
      t: 42,
      level: "info",
      event: "request-done",
      requestId: "r1",
      stage: "route",
      status: 200,
    });
  });

  test("error lines carry the level error", () => {
    const { lines, log } = make();
    log.error("store-failed", { requestId: "r1", stage: STAGES.db });
    expect(JSON.parse(lines[0] ?? "").level).toBe("error");
  });

  test("a field that is not on the allowed list is dropped, so names and tokens cannot leak", () => {
    const { lines, log } = make();
    log.info("x", {
      requestId: "r1",
      name: "빨간 지갑",
      token: "s3cret",
      authorization: "Bearer s3cret",
    } as never);
    expect(lines[0]).not.toContain("지갑");
    expect(lines[0]).not.toContain("s3cret");
    expect(JSON.parse(lines[0] ?? "").dropped).toEqual([
      "name",
      "token",
      "authorization",
    ]);
  });

  test("the names of ignored fields can be logged, their values cannot", () => {
    const { lines, log } = make();
    log.info("ignored-fields", { requestId: "r1", fields: ["futureField"] });
    expect(JSON.parse(lines[0] ?? "").fields).toEqual(["futureField"]);
  });

  test("a log sink that throws does not break the caller", () => {
    const log = createLogger(
      () => {
        throw new Error("disk full");
      },
      () => 1,
    );
    expect(() => log.info("x", { requestId: "r1" })).not.toThrow();
  });

  test("the stage names are all different", () => {
    const names = Object.values(STAGES);
    expect(new Set(names).size).toBe(names.length);
  });
});
