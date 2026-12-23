/** What happened to the backup file after it was made. */
export type DeliveryResult = "shared" | "downloaded" | "cancelled";

/** The parts of the browser this needs, so a test can stand in for them. */
export type DeliveryEnv = {
  navigator: {
    canShare?: (data: ShareData) => boolean;
    share?: (data: ShareData) => Promise<void>;
  };
  /** Saves the file to the device when it cannot be shared. */
  download: (file: File) => void;
};

/** How long a download link is kept after its click. */
const REVOKE_DELAY_MS = 10_000;

/** The name the browser gives to what happens when the user closes the share sheet. */
const CANCELLED_ERROR = "AbortError";

/**
 * Sends the file out: through the share sheet (mail, messages, Files) when the browser can share
 * a file, and otherwise as a download. Closing the share sheet is a choice, not an error, so
 * nothing is downloaded then. Any other sharing failure falls back to the download.
 */
export async function deliverBackup(
  file: File,
  env: DeliveryEnv,
  title: string,
): Promise<DeliveryResult> {
  const nav = env.navigator;
  const data: ShareData = { files: [file], title };

  // Both are called on the navigator itself: a browser throws "Illegal invocation" otherwise.
  if (nav.share && nav.canShare?.(data)) {
    try {
      await nav.share(data);

      return "shared";
    } catch (error) {
      if (error instanceof Error && error.name === CANCELLED_ERROR) {
        return "cancelled";
      }
    }
  }

  env.download(file);

  return "downloaded";
}

/** Saves the file through a temporary link, the way a browser saves any download. */
export function downloadFile(file: File, doc: Document = document): void {
  const url = URL.createObjectURL(file);
  const link = doc.createElement("a");

  link.href = url;
  link.download = file.name;
  link.hidden = true;
  doc.body.append(link);
  link.click();
  link.remove();

  // Freed after the click has been handled; revoking at once can cancel the download.
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
}
