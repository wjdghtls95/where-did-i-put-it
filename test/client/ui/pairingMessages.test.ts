import { describe, expect, test } from "vitest";
import {
  connectionStatusMessage,
  pairingErrorMessage,
} from "../../../src/client/ui/messages";

describe("pairingErrorMessage", () => {
  test("every kind of problem has its own plain message", () => {
    const kinds = [
      "NOT_A_LINK",
      "INVALID_SERVER",
      "INVALID_CODE",
      "CODE_REJECTED",
      "TOO_MANY_TRIES",
      "UNREACHABLE",
      "BAD_ANSWER",
    ] as const;

    const messages = kinds.map(pairingErrorMessage);

    expect(new Set(messages).size).toBe(kinds.length);
    for (const message of messages) {
      expect(message.length).toBeGreaterThan(0);
    }
  });

  test("a rejected code says the link may be used up or expired, and to make a new one", () => {
    const message = pairingErrorMessage("CODE_REJECTED");

    expect(message).toContain("새로 만들어");
  });
});

describe("connectionStatusMessage", () => {
  test("says there is no connection when none is saved", () => {
    expect(connectionStatusMessage(undefined)).toContain("연결 안 됨");
  });

  test("shows which computer the phone is connected to, by its host name only", () => {
    const message = connectionStatusMessage({
      server: "https://my-mac.example.ts.net:8443",
      token: "t",
      deviceId: "d-1",
    });

    expect(message).toContain("my-mac.example.ts.net");
    expect(message).not.toContain("https://");
  });

  test("never shows the token", () => {
    const message = connectionStatusMessage({
      server: "https://my-mac.example.ts.net:8443",
      token: "secret-token-value",
      deviceId: "d-1",
    });

    expect(message).not.toContain("secret-token-value");
  });
});
