import type { Repository } from "../storage/repository";
import { photoAlt } from "./messages";
import { tidyImage } from "./tidyImage";
import { photoState } from "./viewModel";

/** The pictures of one drawing of a screen. */
export type Drawing = {
  /** The picture with this id, or nothing when there is none or it cannot be found. */
  image(
    photoId: string | undefined,
    label: string,
  ): Promise<HTMLImageElement | undefined>;
  /** A square with the picture, or with the first letter of the name in its place. */
  cover(photoId: string | undefined, name: string): Promise<HTMLElement>;
  /** Frees the temporary addresses of this drawing's pictures. */
  release(): void;
};

/** Photos are shown through temporary addresses; each drawing frees its own when replaced. */
export function createDrawing(repo: Repository): Drawing {
  const urls: string[] = [];
  let released = false;

  /** Swaps in the evened-out copy once the picture has loaded. The original stays for full view. */
  function tidyWhenLoaded(img: HTMLImageElement): void {
    img.addEventListener(
      "load",
      async () => {
        const blob = await tidyImage(img).catch(() => undefined);
        if (blob && !released) {
          const url = URL.createObjectURL(blob);
          urls.push(url);
          img.addEventListener("load", () => img.classList.remove("pending"), {
            once: true,
          });
          img.src = url;
        } else {
          img.classList.remove("pending");
        }
      },
      { once: true },
    );
  }

  async function image(
    photoId: string | undefined,
    label: string,
  ): Promise<HTMLImageElement | undefined> {
    const photo = photoId ? await repo.getPhoto(photoId) : undefined;
    if (photoState(photoId, photo).kind !== "ready" || !photo) {
      return undefined;
    }
    const url = URL.createObjectURL(
      new Blob([photo.data], { type: photo.mime }),
    );
    urls.push(url);
    const img = document.createElement("img");
    img.alt = photoAlt(label);
    // The full view shows the photo as it was taken.
    img.dataset.original = url;
    // Out of sight until its colours are ready.
    img.classList.add("pending");
    tidyWhenLoaded(img);
    img.src = url;

    return img;
  }

  return {
    image,
    async cover(photoId, name) {
      const box = document.createElement("span");
      box.className = "cover";
      // textContent only: names typed by the user are never treated as HTML.
      box.append((await image(photoId, name)) ?? Array.from(name)[0] ?? "");

      return box;
    },
    release() {
      released = true;
      for (const url of urls.splice(0)) {
        URL.revokeObjectURL(url);
      }
    },
  };
}
