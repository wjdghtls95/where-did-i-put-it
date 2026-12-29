import type { ChangeOutcome } from "../app/changeFlow";
import type { MoveRecordError } from "../app/usecases";
import { icon } from "./icons";
import { deleteTexts, moveErrorMessage, moveTexts } from "./messages";
import { isSubmitKey } from "./submitKey";

/** What a move reports: what happened to the list, and why it was refused when it was. */
export type MoveResult = { outcome: ChangeOutcome; error?: MoveRecordError };

/** What the buttons on an item card can ask the app to do. */
export type ItemActions = {
  /** Deletes an item and redraws. Says whether it was deleted and whether the list was drawn again. */
  deleteItem: (recordId: string) => Promise<ChangeOutcome>;
  /** Moves an item to the place with this name and redraws. */
  moveItem: (
    recordId: string,
    placeName: string,
    placeId?: string,
  ) => Promise<MoveResult>;
};

/** One place a thing can be moved to. */
export type MoveChoice = {
  id: string;
  name: string;
  cover: HTMLElement;
  /** The place the thing is in now. */
  current: boolean;
};

function button(label: string, className: string): HTMLButtonElement {
  const node = document.createElement("button");
  node.type = "button";
  node.className = className;
  node.textContent = label;

  return node;
}

/**
 * The two buttons of an item screen, "옮기기" and "지우기", and the question each one opens. Nothing
 * changes on the first tap. Names go in with textContent only: a name typed by a person is never
 * read as markup.
 */
export function createItemControls(
  actions: ItemActions,
  recordId: string,
  title: string,
  choices: MoveChoice[],
): HTMLElement[] {
  const moveWords = moveTexts(title);
  const deleteWords = deleteTexts(title);

  const wrapper = document.createElement("div");
  wrapper.className = "item-controls";

  const move = button(moveWords.label, "secondary small move-item");
  const remove = button(deleteWords.label, "secondary small delete-item");
  move.prepend(icon("move"));
  remove.prepend(icon("trash"));
  const row = document.createElement("div");
  row.className = "item-actions";
  row.append(move, remove);

  // The line under the buttons: a failure, or the news that the list is out of date.
  const status = document.createElement("p");
  status.className = "item-error";
  status.setAttribute("role", "status");

  const run = (handler: () => void | Promise<void>) => () => {
    void handler();
  };

  // ----- move: a sheet from the bottom with the places to choose from -----
  const moveAsk = document.createElement("div");
  moveAsk.className = "move-ask";
  moveAsk.hidden = true;
  const drawer = document.createElement("div");
  drawer.className = "drawer";
  drawer.setAttribute("role", "dialog");
  drawer.setAttribute("aria-label", moveWords.ask);
  const moveQuestion = document.createElement("p");
  moveQuestion.textContent = moveWords.ask;
  const options = document.createElement("div");
  options.className = "options";
  const placeField = document.createElement("input");
  placeField.type = "text";
  placeField.setAttribute("aria-label", moveWords.newPlace);
  placeField.placeholder = moveWords.placeholder;
  placeField.autocomplete = "off";
  placeField.hidden = true;
  const moveConfirm = button(moveWords.confirm, "primary");
  const moveCancel = button(moveWords.cancel, "ghost");

  /** The name of the picked place; undefined while nothing is picked. */
  let picked: string | undefined;
  /** Its id, when a saved place was picked. */
  let pickedId: string | undefined;
  // Why a move was refused is said inside the sheet: the sheet covers everything else.
  const moveStatus = document.createElement("p");
  moveStatus.className = "item-error";
  moveStatus.setAttribute("role", "status");
  const optionButtons: HTMLButtonElement[] = [];

  function pick(
    chosen: HTMLButtonElement,
    name: string | undefined,
    id?: string,
  ): void {
    pickedId = id;
    moveStatus.textContent = "";
    for (const each of optionButtons) {
      each.setAttribute("aria-pressed", String(each === chosen));
    }
    // No name means "a new place": it is typed in the field.
    placeField.hidden = name !== undefined;
    picked = name ?? placeField.value;
    moveConfirm.textContent =
      name === undefined ? moveWords.confirm : moveWords.confirmTo(name);
    moveConfirm.disabled = picked.trim() === "";
    status.textContent = "";
    if (name === undefined) {
      placeField.focus();
    }
  }

  function option(cover: HTMLElement, label: string, note?: string) {
    const made = button("", "option");
    const name = document.createElement("strong");
    name.textContent = label;
    made.append(cover, name);
    if (note !== undefined) {
      const small = document.createElement("small");
      small.textContent = note;
      made.append(small);
    }
    made.setAttribute("aria-pressed", "false");
    options.append(made);
    optionButtons.push(made);

    return made;
  }

  for (const choice of choices) {
    const made = option(
      choice.cover,
      choice.name,
      choice.current ? moveWords.nowHere : undefined,
    );
    made.disabled = choice.current;
    made.addEventListener("click", () => pick(made, choice.name, choice.id));
  }
  const plus = document.createElement("span");
  plus.className = "cover";
  plus.textContent = "+";
  const fresh = option(plus, moveWords.newPlace);
  fresh.addEventListener("click", () => pick(fresh, undefined));
  placeField.addEventListener("input", () => {
    picked = placeField.value;
    moveConfirm.disabled = picked.trim() === "";
  });
  moveConfirm.disabled = true;

  drawer.append(
    moveQuestion,
    options,
    placeField,
    moveStatus,
    moveConfirm,
    moveCancel,
  );
  moveAsk.append(drawer);

  // ----- delete -----
  const deleteAsk = document.createElement("div");
  deleteAsk.className = "delete-ask";
  deleteAsk.hidden = true;
  const deleteQuestion = document.createElement("p");
  deleteQuestion.textContent = deleteWords.ask;
  const deleteConfirm = button(deleteWords.confirm, "secondary small danger");
  const deleteCancel = button(deleteWords.cancel, "secondary small");
  const deleteButtons = document.createElement("div");
  deleteButtons.className = "item-buttons";
  deleteButtons.append(deleteConfirm, deleteCancel);
  deleteAsk.append(deleteQuestion, deleteButtons);

  /** Back to the two buttons only. */
  const closeQuestions = () => {
    moveAsk.hidden = true;
    deleteAsk.hidden = true;
    row.hidden = false;
  };

  move.addEventListener(
    "click",
    run(() => {
      status.textContent = "";
      moveStatus.textContent = "";
      moveAsk.hidden = false;
    }),
  );
  remove.addEventListener(
    "click",
    run(() => {
      status.textContent = "";
      row.hidden = true;
      deleteAsk.hidden = false;
    }),
  );
  moveCancel.addEventListener("click", run(closeQuestions));
  // A tap outside the sheet closes it, like the button.
  moveAsk.addEventListener("click", (event) => {
    if (event.target === moveAsk && !moveCancel.disabled) {
      closeQuestions();
    }
  });
  placeField.addEventListener("keydown", (event) => {
    if (isSubmitKey(event)) {
      event.preventDefault();
      moveConfirm.click();
    }
  });
  deleteCancel.addEventListener("click", run(closeQuestions));

  moveConfirm.addEventListener(
    "click",
    run(async () => {
      moveConfirm.disabled = true;
      moveCancel.disabled = true;

      let result: MoveResult = { outcome: "not-changed" };

      try {
        result = await actions.moveItem(recordId, picked ?? "", pickedId);
      } catch {
        // Treated as "not moved": the buttons come back and the card says it did not work.
      }

      if (result.outcome === "changed") {
        // The list is drawn again with the item in its new place.
        return;
      }

      if (result.outcome === "changed-not-redrawn") {
        // It is moved but the list could not be drawn again: say so, and leave no buttons.
        moveAsk.hidden = true;
        status.textContent = moveWords.changedNotRedrawn;
        return;
      }

      moveConfirm.disabled = false;
      moveCancel.disabled = false;
      // A refusal the person can fix (blank name, same place) is named; anything else is a failure.
      moveStatus.textContent =
        result.error === undefined
          ? moveWords.failed
          : moveErrorMessage(result.error);
    }),
  );

  deleteConfirm.addEventListener(
    "click",
    run(async () => {
      deleteConfirm.disabled = true;
      deleteCancel.disabled = true;

      let outcome: ChangeOutcome = "not-changed";

      try {
        outcome = await actions.deleteItem(recordId);
      } catch {
        // Treated as "not deleted": the buttons come back and the card says it did not work.
      }

      if (outcome === "changed") {
        // The list is drawn again without this card.
        return;
      }

      if (outcome === "changed-not-redrawn") {
        // It is deleted but the list could not be drawn again: say so, and leave no buttons.
        deleteAsk.hidden = true;
        status.textContent = deleteWords.deletedNotRedrawn;
        return;
      }

      deleteConfirm.disabled = false;
      deleteCancel.disabled = false;
      status.textContent = deleteWords.failed;
    }),
  );

  wrapper.append(row, moveAsk, deleteAsk, status);

  return [wrapper];
}
