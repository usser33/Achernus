import { App, Modal } from "obsidian";

export interface ConfirmDialogOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

export interface PromptDialogOptions {
  title: string;
  message?: string;
  defaultValue?: string;
  placeholder?: string;
  confirmLabel?: string;
  cancelLabel?: string;
}

class ConfirmDialog extends Modal {
  private settled = false;

  constructor(app: App, private readonly options: ConfirmDialogOptions, private readonly resolveResult: (confirmed: boolean) => void) {
    super(app);
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h2", { text: this.options.title });
    contentEl.createEl("p", { text: this.options.message });
    const actions = contentEl.createDiv({ cls: "modal-button-container" });
    const cancel = actions.createEl("button", { text: this.options.cancelLabel ?? "Cancel" });
    cancel.addEventListener("click", () => this.finish(false));
    const confirm = actions.createEl("button", { text: this.options.confirmLabel ?? "Confirm" });
    confirm.addClass(this.options.danger === false ? "mod-cta" : "mod-warning");
    confirm.addEventListener("click", () => this.finish(true));
    confirm.focus();
  }

  onClose(): void {
    this.resolveOnce(false);
    this.contentEl.empty();
  }

  private finish(confirmed: boolean): void {
    this.resolveOnce(confirmed);
    this.close();
  }

  private resolveOnce(confirmed: boolean): void {
    if (this.settled) return;
    this.settled = true;
    this.resolveResult(confirmed);
  }
}

class TextPromptDialog extends Modal {
  private settled = false;
  private inputEl: HTMLInputElement | null = null;

  constructor(app: App, private readonly options: PromptDialogOptions, private readonly resolveResult: (value: string | null) => void) {
    super(app);
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h2", { text: this.options.title });
    if (this.options.message) contentEl.createEl("p", { text: this.options.message });

    const input = contentEl.createEl("input");
    input.type = "text";
    input.value = this.options.defaultValue ?? "";
    input.placeholder = this.options.placeholder ?? "";
    input.addClass("setting-input");
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        this.finish(input.value);
      } else if (event.key === "Escape") {
        event.preventDefault();
        this.finish(null);
      }
    });
    this.inputEl = input;

    const actions = contentEl.createDiv({ cls: "modal-button-container" });
    const cancel = actions.createEl("button", { text: this.options.cancelLabel ?? "Cancel" });
    cancel.addEventListener("click", () => this.finish(null));
    const confirm = actions.createEl("button", { text: this.options.confirmLabel ?? "Save" });
    confirm.addClass("mod-cta");
    confirm.addEventListener("click", () => this.finish(input.value));
    input.focus();
    input.select();
  }

  onClose(): void {
    this.resolveOnce(null);
    this.inputEl = null;
    this.contentEl.empty();
  }

  private finish(value: string | null): void {
    this.resolveOnce(value);
    this.close();
  }

  private resolveOnce(value: string | null): void {
    if (this.settled) return;
    this.settled = true;
    this.resolveResult(value);
  }
}

export function confirmWithModal(app: App, options: ConfirmDialogOptions): Promise<boolean> {
  return new Promise((resolve) => new ConfirmDialog(app, options, resolve).open());
}

export function promptWithModal(app: App, options: PromptDialogOptions): Promise<string | null> {
  return new Promise((resolve) => new TextPromptDialog(app, options, resolve).open());
}
