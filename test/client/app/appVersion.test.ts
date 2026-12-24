import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { readAppVersion } from "../../../src/client/app/appVersion";

describe("readAppVersion", () => {
  test("a beta version keeps its number and is marked as beta", () => {
    expect(readAppVersion("0.1.0-beta.1")).toEqual({
      label: "0.1.0-beta.1",
      beta: true,
    });
  });

  test("a version with no suffix is not a beta", () => {
    expect(readAppVersion("1.0.0")).toEqual({ label: "1.0.0", beta: false });
  });

  test("another kind of pre-release is not called a beta", () => {
    expect(readAppVersion("1.0.0-rc.1").beta).toBe(false);
  });

  test("the word must be a whole part: 'betamax' is not a beta", () => {
    expect(readAppVersion("1.0.0-betamax").beta).toBe(false);
  });

  test("a beta without a counter is still a beta", () => {
    expect(readAppVersion("0.2.0-beta").beta).toBe(true);
  });

  test("a word in the number part is not read as the pre-release part", () => {
    expect(readAppVersion("beta.1.0").beta).toBe(false);
  });

  test("spaces around the number are dropped", () => {
    expect(readAppVersion("  0.1.0-beta.2 \n").label).toBe("0.1.0-beta.2");
  });

  test.each([undefined, null, 42, {}, [], "", "   "])(
    "gives nothing to show for %j (the build did not say its version)",
    (raw) => {
      expect(readAppVersion(raw)).toEqual({ label: "", beta: false });
    },
  );

  test.each(["<b>1.0</b>", "1.0.0 beta", "1.0.0\u0000", "a".repeat(80)])(
    "refuses a value that is not written like a version: %j",
    (raw) => {
      expect(readAppVersion(raw)).toEqual({ label: "", beta: false });
    },
  );
});

describe("the version this build carries", () => {
  const version = String(
    JSON.parse(
      readFileSync(new URL("../../../package.json", import.meta.url), "utf8"),
    ).version,
  );

  test("is written like a version, so the app can show it", () => {
    expect(readAppVersion(version).label).toBe(version);
  });

  test("says beta while the app is in beta", () => {
    expect(readAppVersion(version).beta).toBe(true);
  });
});
