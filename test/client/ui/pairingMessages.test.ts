import { describe, expect, test } from "vitest";
import {
  connectConfirmMessage,
  connectionStatusMessage,
  linkPreviewMessage,
  pairingErrorMessage,
} from "../../../src/client/ui/messages";

const SERVER = "https://my-mac.example.ts.net:8443";
const CODE = "0123456789abcdef0123456789abcdef";

describe("linkPreviewMessage", () => {
  test("shows nothing while the field is empty", () => {
    expect(linkPreviewMessage(undefined)).toBe("");
  });

  test("names the computer the link points at, in plain letters and not the encoded address", () => {
    const message = linkPreviewMessage({
      ok: true,
      value: { server: SERVER, code: CODE },
    });

    expect(message).toContain("my-mac.example.ts.net:8443");
    expect(message).not.toContain("https%3A");
    expect(message).not.toContain("https://");
  });

  test("never shows the one-time code", () => {
    const message = linkPreviewMessage({
      ok: true,
      value: { server: SERVER, code: CODE },
    });

    expect(message).not.toContain(CODE);
  });

  test("warns that only a link the person made themselves is safe", () => {
    const message = linkPreviewMessage({
      ok: true,
      value: { server: SERVER, code: CODE },
    });

    expect(message).toContain("내가 만든 링크");
  });

  test("a link with a problem shows the problem instead of a computer", () => {
    const message = linkPreviewMessage({ ok: false, error: "INVALID_SERVER" });

    expect(message).toBe(pairingErrorMessage("INVALID_SERVER"));
  });
});

describe("connectConfirmMessage", () => {
  test("names the computer and says that items and photos will be sent there", () => {
    const message = connectConfirmMessage(SERVER);

    expect(message).toContain("my-mac.example.ts.net:8443");
    expect(message).toContain("사진");
  });

  test("a look-alike name is shown whole, so it can be told apart", () => {
    const message = connectConfirmMessage(
      "https://my-mac.example.ts.net.evil.example",
    );

    expect(message).toContain("my-mac.example.ts.net.evil.example");
  });
});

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
      "VERSION_MISMATCH",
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
