import type { ChangeOutcome } from "../app/changeFlow";
import type { MoveRecordError } from "../app/usecases";
import { deleteTexts, moveErrorMessage, moveTexts } from "./messages";
import { isSubmitKey } from "./submitKey";

/** What a move reports: what happened to the list, and why it was refused when it was. */
export type MoveResult = { outcome: ChangeOutcome; error?: MoveRecordError };

/** What the buttons on an item card can ask the app to do. */
export type ItemActions = {
  /** Deletes an item and redraws. Says whether it was deleted and whether the list was drawn again. */
  deleteItem: (recordId: string) => Promise<ChangeOutcome>;
  /** Moves an item to the place with this name and redraws. */
  moveItem: (recordId: string, placeName: string) => Promise<MoveResult>;
};

/** The id of the list of saved places that the "넣기" form fills in; the move field offers the same names. */
const PLACE_LIST_ID = "place-list";

function button(label: string, className: string): HTMLButtonElement {
  const node = document.createElement("button");
  node.type = "button";
  node.className = className;
  node.textContent = label;

  return node;
}

/**
 * The two buttons of an item card, "옮기기" and "지우기", and the question each one opens. Nothing
 * changes on the first tap. The card itself opens a photo, so the whole block keeps every click
 * from reaching it: a tap on the move field, on a question or on the space between buttons must
 * not open the photo. Names go in with textContent only: a name typed by a person is never read
 * as markup.
 */
export function createItemControls(
  actions: ItemActions,
  recordId: string,
  title: string,
): HTMLElement[] {
  const moveWords = moveTexts(title);
  const deleteWords = deleteTexts(title);

  const wrapper = document.createElement("div");
  wrapper.className = "item-controls";
  wrapper.addEventListener("click", (event) => event.stopPropagation());

  const move = button(moveWords.label, "secondary small move-item");
  const remove = button(deleteWords.label, "secondary small delete-item");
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

  // ----- move -----
  const moveAsk = document.createElement("div");
  moveAsk.className = "move-ask";
  moveAsk.hidden = true;
  const moveQuestion = document.createElement("p");
  moveQuestion.textContent = moveWords.ask;
  const placeField = document.createElement("input");
  placeField.type = "text";
  placeField.setAttribute("list", PLACE_LIST_ID);
  placeField.setAttribute("aria-label", moveWords.ask);
  placeField.placeholder = moveWords.placeholder;
  placeField.autocomplete = "off";
  const moveConfirm = button(moveWords.confirm, "secondary small");
  const moveCancel = button(moveWords.cancel, "secondary small");
  const moveButtons = document.createElement("div");
  moveButtons.className = "item-buttons";
  moveButtons.append(moveConfirm, moveCancel);
  moveAsk.append(moveQuestion, placeField, moveButtons);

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
      row.hidden = true;
      moveAsk.hidden = false;
      placeField.focus();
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
        result = await actions.moveItem(recordId, placeField.value);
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
      status.textContent =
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
