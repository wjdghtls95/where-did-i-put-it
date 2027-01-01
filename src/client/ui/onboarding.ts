import type { PhotoInput } from "../../shared/domain/photos";
import { markOnboarded, savePlaces, shouldOnboard } from "../app/onboarding";
import { unused } from "../app/suggestions";
import type { App } from "../app/usecases";
import type { Repository } from "../storage/repository";
import { showBackdrop } from "./backdrop";
import { button, el, node } from "./dom";
import { photoFromFile } from "./image";
import { imageErrorMessage, onboardingTexts } from "./messages";

type Space = { name: string; photo?: PhotoInput; url?: string };

/**
 * The first-run guide: pick where to start, then photograph the spaces there. It is shown only on a
 * device with nothing saved, and either step can be skipped. `done` runs after it closes.
 */
export async function setupOnboarding(
  app: App,
  repo: Repository,
  done: () => Promise<void>,
): Promise<void> {
  if (!(await shouldOnboard(repo))) {
    return;
  }
  const screen = el<HTMLElement>("onboarding");
  const title = el<HTMLElement>("onboarding-title");
  const sub = el<HTMLElement>("onboarding-sub");
  const backdrop = el<HTMLElement>("onboarding-backdrop");
  const areas = el<HTMLElement>("onboarding-areas");
  const tiles = el<HTMLElement>("onboarding-spaces");
  const more = el<HTMLElement>("onboarding-more");
  const nameInput = el<HTMLInputElement>("onboarding-name");
  const addSpace = el<HTMLButtonElement>("onboarding-add");
  const message = el<HTMLElement>("onboarding-message");
  const next = el<HTMLButtonElement>("onboarding-next");
  const skip = el<HTMLButtonElement>("onboarding-skip");
  const back = el<HTMLButtonElement>("onboarding-back");

  let area = 0;
  let spaces: Space[] = [];
  /** The kind of place the tiles were made for, so going back and forth keeps the photos. */
  let madeFor: number | undefined;

  const taken = () =>
    spaces.flatMap(({ name, photo }) => (photo ? [{ name, photo }] : []));

  async function close(): Promise<void> {
    await markOnboarded(repo);
    for (const space of spaces) {
      if (space.url) {
        URL.revokeObjectURL(space.url);
      }
    }
    screen.hidden = true;
    await done();
  }

  function drawAreas(): void {
    title.textContent = onboardingTexts.whereTitle;
    sub.textContent = onboardingTexts.whereSub;
    areas.replaceChildren(
      ...onboardingTexts.areas.map((choice, index) => {
        const made = button(
          "area",
          () => {
            area = index;
            drawAreas();
          },
          node("strong", "", choice.name),
          node("small", "", choice.hint),
        );
        made.setAttribute("aria-pressed", String(index === area));

        return made;
      }),
    );
    next.textContent = onboardingTexts.next;
    skip.textContent = onboardingTexts.skip;
    next.disabled = false;
    back.hidden = true;
    areas.hidden = false;
    tiles.hidden = true;
    more.hidden = true;
    message.textContent = "";
    next.onclick = () => {
      if (madeFor !== area) {
        spaces = (onboardingTexts.areas[area]?.spaces ?? []).map((name) => ({
          name,
        }));
        madeFor = area;
      }
      areas.hidden = true;
      tiles.hidden = false;
      more.hidden = false;
      drawSpaces();
    };
    skip.onclick = () => void close();
  }

  /** One tile per space. Tapping it offers the camera or the photo library. */
  function tile(space: Space): HTMLElement {
    const input = node("input", "visually-hidden");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) {
        return;
      }
      const photo = await photoFromFile(file);
      if (!photo.ok) {
        message.textContent = imageErrorMessage(photo.error);
        return;
      }
      message.textContent = "";
      if (space.url) {
        URL.revokeObjectURL(space.url);
      }
      space.photo = photo.value;
      space.url = URL.createObjectURL(
        new Blob([photo.value.data], { type: photo.value.mime }),
      );
      drawSpaces();
    };
    const picture = node("span", "space-picture");
    if (space.url) {
      const image = node("img", "");
      image.src = space.url;
      image.alt = space.name;
      picture.append(image);
    } else {
      picture.append(onboardingTexts.shoot);
    }

    return node(
      "label",
      "space",
      input,
      picture,
      node("strong", "", space.name),
      node("small", "", space.url ? onboardingTexts.retake : ""),
    );
  }

  function drawSpaces(): void {
    const count = taken().length;
    title.textContent = onboardingTexts.shootTitle;
    sub.textContent = onboardingTexts.shootSub;
    tiles.replaceChildren(...spaces.map(tile));
    showBackdrop(
      backdrop,
      tiles.querySelector<HTMLImageElement>("img") ?? undefined,
    );
    nameInput.placeholder = onboardingTexts.spaceName;
    back.hidden = false;
    back.setAttribute("aria-label", onboardingTexts.back);
    back.onclick = drawAreas;
    addSpace.textContent = onboardingTexts.addSpace;
    next.textContent = count
      ? onboardingTexts.start(count)
      : onboardingTexts.nothingYet;
    next.disabled = count === 0;
    next.onclick = async () => {
      next.disabled = true;
      await savePlaces(app, taken());
      await close();
    };
    skip.textContent = onboardingTexts.later;
    skip.onclick = () => void close();
  }

  addSpace.onclick = () => {
    const name = nameInput.value.trim();
    if (
      name &&
      unused(
        [name],
        spaces.map((s) => s.name),
      ).length > 0
    ) {
      spaces.push({ name });
      nameInput.value = "";
      drawSpaces();
    }
  };

  drawAreas();
  screen.hidden = false;
}
