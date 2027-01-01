import {
  App,
  FuzzySuggestModal,
  Modal,
  Notice,
  TFile,
  TFolder
} from "obsidian";
import { DEFAULT_PRIORITIES, DEFAULT_STATUSES, type WorkspaceSnapshot } from "../models/entities";
import type { PersistenceAdapter } from "./PersistenceAdapter";
import { BACKUP_FORMAT, BACKUP_FORMAT_VERSION, parseBackup } from "./backup-format.mjs";
import type { VaultNotesService, VaultNoteBackupDocument } from "../../domain/notes/VaultNotesService";
import type { ProjectService } from "../../domain/projects/ProjectService";
import type { ProjectWorkspaceService } from "../../domain/projects/ProjectWorkspaceService";
import type { AnkiImportService, ReviewMediaBackupDocument } from "../../domain/review/AnkiImportService";

const BACKUP_FOLDER = "Achernus Backups";
const LEGACY_BACKUP_FOLDERS = ["Task Workspace Backups"];

interface BackupEnvelope {
  format: typeof BACKUP_FORMAT;
  formatVersion: number;
  exportedAt: number;
  snapshot: WorkspaceSnapshot;
  vaultNotes?: VaultNoteBackupDocument[];
  reviewMedia?: ReviewMediaBackupDocument[];
}

/** Creates and restores portable backups without coupling the domain to a storage engine. */
export class BackupManager {
  constructor(
    private readonly app: App,
    private readonly persistence: PersistenceAdapter,
    private readonly onRestored: () => void,
    private readonly notesService?: VaultNotesService,
    private readonly projectService?: ProjectService,
    private readonly projectWorkspaceService?: ProjectWorkspaceService,
    private readonly ankiImportService?: AnkiImportService
  ) {}

  async exportBackup(): Promise<void> {
    try {
      const [snapshot, vaultNotes, reviewMedia] = await Promise.all([
        this.persistence.exportSnapshot(),
        this.notesService?.exportDocuments() ?? Promise.resolve([]),
        this.ankiImportService?.exportMediaForBackup() ?? Promise.resolve([])
      ]);
      const path = await this.writeBackup("backup", snapshot, vaultNotes, reviewMedia);
      const mediaCount = reviewMedia.length;
      new Notice(`Achernus backup created: ${path} · ${vaultNotes.length} Markdown notes · ${mediaCount} Anki media files included`, 9000);
    } catch (error) {
      console.error("Achernus: backup export failed", error);
      new Notice("Could not create the Achernus backup. Check the developer console.", 6000);
    }
  }

  openRestorePicker(): void {
    const backupFolders = [BACKUP_FOLDER, ...LEGACY_BACKUP_FOLDERS];
    const files = this.app.vault.getFiles().filter((file) =>
      backupFolders.some((folder) => file.path.startsWith(`${folder}/`)) && file.extension.toLowerCase() === "json"
    );

    if (files.length === 0) {
      new Notice(`No backups found in the "${BACKUP_FOLDER}" folder.`, 6000);
      return;
    }

    new BackupPickerModal(this.app, files, (file) => {
      void this.prepareRestore(file);
    }).open();
  }

  private async prepareRestore(file: TFile): Promise<void> {
    try {
      const raw = await this.app.vault.read(file);
      const snapshot = parseBackup(raw, { statuses: DEFAULT_STATUSES, priorities: DEFAULT_PRIORITIES });
      const parsedEnvelope = JSON.parse(raw) as Record<string, unknown>;
      const vaultNotes = Array.isArray(parsedEnvelope.vaultNotes) ? parsedEnvelope.vaultNotes as VaultNoteBackupDocument[] : [];
      const reviewMedia = Array.isArray(parsedEnvelope.reviewMedia) ? parsedEnvelope.reviewMedia as ReviewMediaBackupDocument[] : [];
      new RestoreConfirmationModal(this.app, file.basename, async () => {
        await this.restoreSnapshot(snapshot, file.path, vaultNotes, reviewMedia);
      }).open();
    } catch (error) {
      console.error("Achernus: backup validation failed", error);
      new Notice(error instanceof Error ? error.message : "This backup could not be read.", 7000);
    }
  }

  private async restoreSnapshot(snapshot: WorkspaceSnapshot, sourcePath: string, vaultNotes: VaultNoteBackupDocument[], reviewMedia: ReviewMediaBackupDocument[]): Promise<void> {
    try {
      // Always preserve the current database and Markdown documents before a destructive restore.
      const [safetySnapshot, safetyNotes, safetyMedia] = await Promise.all([
        this.persistence.exportSnapshot(),
        this.notesService?.exportDocuments() ?? Promise.resolve([]),
        this.ankiImportService?.exportMediaForBackup() ?? Promise.resolve([])
      ]);
      const safetyPath = await this.writeBackup("before-restore", safetySnapshot, safetyNotes, safetyMedia);
      await this.persistence.importSnapshot(snapshot);
      const noteResult = this.notesService ? await this.notesService.restoreDocuments(vaultNotes) : { restored: 0, skipped: vaultNotes.length };
      const mediaResult = this.ankiImportService
        ? await this.ankiImportService.restoreMediaFromBackup(reviewMedia)
        : { restored: 0, skipped: reviewMedia.length };
      let legacyNotesMigrated = 0;
      if (this.notesService && this.projectService && this.projectWorkspaceService) {
        const migration = await this.notesService.migrateLegacyNotes(this.projectService, this.projectWorkspaceService, { overwriteExisting: true });
        legacyNotesMigrated = migration.migrated;
      }
      this.onRestored();
      const restoredNoteCount = noteResult.restored + legacyNotesMigrated;
      new Notice(`Workspace restored from ${sourcePath}. ${restoredNoteCount} Markdown notes and ${mediaResult.restored} Anki media files restored; files not in the backup were kept. Safety backup: ${safetyPath}`, 11000);
    } catch (error) {
      console.error("Achernus: backup restore failed", error);
      new Notice("Restore failed. The current database was not intentionally cleared outside the import transaction. Check the developer console.", 8000);
    }
  }

  private async writeBackup(prefix: string, snapshot: WorkspaceSnapshot, vaultNotes: VaultNoteBackupDocument[] = [], reviewMedia: ReviewMediaBackupDocument[] = []): Promise<string> {
    await this.ensureBackupFolder();
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const path = `${BACKUP_FOLDER}/${prefix}-${timestamp}.json`;
    const envelope: BackupEnvelope = {
      format: BACKUP_FORMAT,
      formatVersion: BACKUP_FORMAT_VERSION,
      exportedAt: Date.now(),
      snapshot,
      vaultNotes,
      reviewMedia
    };

    await this.app.vault.create(path, JSON.stringify(envelope, null, 2));
    return path;
  }

  private async ensureBackupFolder(): Promise<void> {
    const existing = this.app.vault.getAbstractFileByPath(BACKUP_FOLDER);
    if (existing instanceof TFolder) return;
    if (existing) throw new Error(`A file named "${BACKUP_FOLDER}" already exists. Rename it before exporting a backup.`);
    await this.app.vault.createFolder(BACKUP_FOLDER);
  }
}

class BackupPickerModal extends FuzzySuggestModal<TFile> {
  constructor(
    app: App,
    private readonly files: TFile[],
    private readonly onChoose: (file: TFile) => void
  ) {
    super(app);
    this.setPlaceholder("Search workspace backups...");
  }

  getItems(): TFile[] {
    return this.files;
  }

  getItemText(file: TFile): string {
    return file.basename;
  }

  onChooseItem(file: TFile, _event: MouseEvent | KeyboardEvent): void {
    this.onChoose(file);
  }
}

class RestoreConfirmationModal extends Modal {
  constructor(
    app: App,
    private readonly backupName: string,
    private readonly onConfirm: () => Promise<void>
  ) {
    super(app);
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h2", { text: "Restore workspace backup?" });
    contentEl.createEl("p", {
      text: `Restoring "${this.backupName}" will replace the current Achernus database. A safety backup will be created first.`
    });

    const buttons = contentEl.createDiv({ cls: "modal-button-container" });
    const cancel = buttons.createEl("button", { text: "Cancel" });
    cancel.addEventListener("click", () => this.close());

    const restore = buttons.createEl("button", { text: "Create safety backup and restore" });
    restore.addClass("mod-warning");
    restore.addEventListener("click", () => {
      this.close();
      void this.onConfirm();
    });
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
