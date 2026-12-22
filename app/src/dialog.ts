// In-app confirmation and text dialogs, used instead of the browser's confirm() and prompt().
import { t } from "./i18n.ts";

const UNEXPECTED_WAIT_MS = 1000;

interface Options {
  title: string;
  message?: string;
  confirm: string;
  cancel?: string;
  /** For actions that remove something. Shows a red button and focuses Cancel first. */
  danger?: boolean;
  /** For questions that come up by themselves. No button is focused, so keys typed at that moment answer nothing. */
  unexpected?: boolean;
  /** Shows a text field with this starting value. */
  value?: string;
  label?: string;
}

function open(o: Options): Promise<string | null> {
  const dialog = document.createElement("dialog");
  dialog.className = "ask";
  const form = document.createElement("form");
  form.method = "dialog";
  const title = document.createElement("h2");
  title.textContent = o.title;
  form.append(title);
  if (o.message) {
    const message = document.createElement("p");
    message.textContent = o.message;
    form.append(message);
  }
  let input: HTMLInputElement | null = null;
  if (o.value !== undefined) {
    const label = document.createElement("label");
    label.textContent = o.label ?? "";
    input = document.createElement("input");
    input.value = o.value;
    input.required = true;
    label.append(input);
    form.append(label);
  }
  const buttons = document.createElement("div");
  buttons.className = "buttons";
  // The confirm button comes first, so Enter in the text field confirms. CSS shows it on the right.
  const confirm = document.createElement("button");
  confirm.value = "confirm";
  confirm.textContent = o.confirm;
  if (o.danger) confirm.className = "danger";
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.textContent = o.cancel ?? t.cancel;
  cancel.addEventListener("click", () => dialog.close());
  buttons.append(confirm, cancel);
  form.append(buttons);
  dialog.append(form);
  document.body.append(dialog);

  return new Promise(resolve => {
    dialog.addEventListener("close", () => {
      resolve(dialog.returnValue === "confirm" ? (input?.value.trim() ?? "") : null);
      dialog.remove();
    });
    dialog.showModal();
    if (input) input.select();
    else if (o.unexpected) {
      dialog.tabIndex = -1;
      dialog.focus();
      // The same for a pen or mouse that is just about to touch this spot.
      confirm.disabled = cancel.disabled = true;
      setTimeout(() => { confirm.disabled = cancel.disabled = false; }, UNEXPECTED_WAIT_MS);
    }
    else (o.danger ? cancel : confirm).focus();
  });
}

/** Resolves true if the user confirms. */
export const ask = async (o: Omit<Options, "value" | "label">) => (await open(o)) !== null;

/** Resolves the entered text, or null if cancelled. */
export const askText = (o: Options & { value: string }) => open(o);
