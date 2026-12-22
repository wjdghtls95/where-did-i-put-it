import { describe, expect, test } from "vitest";
import { sharedConfig } from "../../../src/shared/config";
import { validatePairRequest } from "../../../src/shared/contract/validate";

const { sync, limits } = sharedConfig;
const code = "a1".repeat(16);

describe("validatePairRequest", () => {
  test("a code alone is enough, and the device gets the default name", () => {
    expect(validatePairRequest({ code })).toEqual({
      ok: true,
      value: { code, name: sync.pairing.defaultName },
    });
  });

  test("a name is cleaned up like any other name", () => {
    expect(validatePairRequest({ code, name: "  내   아이폰 " })).toEqual({
      ok: true,
      value: { code, name: "내 아이폰" },
    });
  });

  test("control characters are dropped from a name, so it cannot mess up a terminal", () => {
    expect(
      validatePairRequest({ code, name: "\u001b[31mred\u0007 phone\u0000" }),
    ).toEqual({ ok: true, value: { code, name: "[31mred phone" } });
    expect(validatePairRequest({ code, name: "\u001b\u0007" })).toEqual({
      ok: false,
      error: "NAME_EMPTY",
    });
  });

  test("a line break or a tab inside a name becomes a space, it is not just deleted", () => {
    expect(validatePairRequest({ code, name: "내\n아이폰\tpro" })).toEqual({
      ok: true,
      value: { code, name: "내 아이폰 pro" },
    });
  });

  test("a body that is not an object is refused", () => {
    for (const bad of [null, undefined, "x", 5, [code]]) {
      expect(validatePairRequest(bad)).toEqual({
        ok: false,
        error: "INVALID_BODY",
      });
    }
  });

  test("a missing or non-text code is a bad body", () => {
    for (const bad of [{}, { code: 5 }, { code: null }, { code: [code] }]) {
      expect(validatePairRequest(bad)).toEqual({
        ok: false,
        error: "INVALID_BODY",
      });
    }
  });

  test("a code of the wrong shape is an invalid code, whatever it holds", () => {
    const wrong = [
      "",
      "a".repeat(31),
      "a".repeat(33),
      "A".repeat(32),
      "g".repeat(32),
      `${code} `,
      `'; drop table devices; --${"a".repeat(8)}`,
      "한".repeat(32),
    ];
    for (const bad of wrong) {
      expect(validatePairRequest({ code: bad }), bad).toEqual({
        ok: false,
        error: "INVALID_CODE",
      });
    }
  });

  test("a name that is empty or too long is refused with the contract's codes", () => {
    expect(validatePairRequest({ code, name: "   " })).toEqual({
      ok: false,
      error: "NAME_EMPTY",
    });
    expect(
      validatePairRequest({
        code,
        name: "가".repeat(limits.nameMaxLength + 1),
      }),
    ).toEqual({ ok: false, error: "NAME_TOO_LONG" });
    expect(
      validatePairRequest({ code, name: "가".repeat(limits.nameMaxLength) }).ok,
    ).toBe(true);
    expect(validatePairRequest({ code, name: 5 })).toEqual({
      ok: false,
      error: "INVALID_BODY",
    });
  });

  test("fields it does not know are ignored", () => {
    expect(validatePairRequest({ code, extra: 1 })).toEqual({
      ok: true,
      value: { code, name: sync.pairing.defaultName },
    });
  });
});
