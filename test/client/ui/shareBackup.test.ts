import { describe, expect, test, vi } from "vitest";
import { deliverBackup } from "../../../src/client/ui/shareBackup";

const file = new File(["{}"], "backup.json", { type: "application/json" });

/** Builds the pieces `deliverBackup` talks to, so no real browser is needed. */
function setup(share?: {
  canShare?: () => boolean;
  share?: (data: ShareData) => Promise<void>;
}) {
  const download = vi.fn();
  const nav = share ? { canShare: share.canShare, share: share.share } : {};

  return { download, env: { navigator: nav, download }, nav };
}

describe("deliverBackup", () => {
  test("uses the share sheet when the browser can share this file", async () => {
    const share = vi.fn(async () => undefined);
    const { env, download } = setup({ canShare: () => true, share });

    const result = await deliverBackup(file, env, "제목");

    expect(result).toBe("shared");
    expect(share).toHaveBeenCalledTimes(1);
    expect(download).not.toHaveBeenCalled();
  });

  test("hands the file and the title to the share sheet", async () => {
    const share = vi.fn(async (_data: ShareData) => undefined);
    const { env } = setup({ canShare: () => true, share });

    await deliverBackup(file, env, "제목");

    expect(share).toHaveBeenCalledWith({ files: [file], title: "제목" });
  });

  test("calls canShare and share on the navigator itself, as real browsers require", async () => {
    // A real browser throws "Illegal invocation" when these are called without their navigator.
    const calledOn: unknown[] = [];
    const nav = {
      canShare(this: unknown) {
        calledOn.push(this);

        return true;
      },
      async share(this: unknown) {
        calledOn.push(this);
      },
    };

    const result = await deliverBackup(
      file,
      { navigator: nav, download: vi.fn() },
      "제목",
    );

    expect(result).toBe("shared");
    expect(calledOn).toEqual([nav, nav]);
  });

  test("downloads the file when the browser has no share sheet", async () => {
    const { env, download } = setup();

    const result = await deliverBackup(file, env, "제목");

    expect(result).toBe("downloaded");
    expect(download).toHaveBeenCalledWith(file);
  });

  test("downloads the file when the share sheet cannot take files", async () => {
    const share = vi.fn(async () => undefined);
    const { env, download } = setup({ canShare: () => false, share });

    const result = await deliverBackup(file, env, "제목");

    expect(result).toBe("downloaded");
    expect(share).not.toHaveBeenCalled();
    expect(download).toHaveBeenCalledTimes(1);
  });

  test("reports 'cancelled' when the user closes the share sheet, and does not download", async () => {
    const abort = Object.assign(new Error("closed"), { name: "AbortError" });
    const { env, download } = setup({
      canShare: () => true,
      share: async () => {
        throw abort;
      },
    });

    const result = await deliverBackup(file, env, "제목");

    expect(result).toBe("cancelled");
    expect(download).not.toHaveBeenCalled();
  });

  test("falls back to a download when sharing fails for another reason", async () => {
    const { env, download } = setup({
      canShare: () => true,
      share: async () => {
        throw new Error("not allowed");
      },
    });

    const result = await deliverBackup(file, env, "제목");

    expect(result).toBe("downloaded");
    expect(download).toHaveBeenCalledWith(file);
  });
});
