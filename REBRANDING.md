# Task Workspace → Achernus

The user-facing plugin name is now **Achernus**.

For a safe in-place update, keep the existing Obsidian plugin directory:

```text
<Vault>/.obsidian/plugins/task-workspace/
```

The manifest ID remains `task-workspace` intentionally. Do not rename the plugin folder to `achernus`: Obsidian uses the plugin ID for plugin settings and plugin data, and the mobile namespace is initialized from that plugin data. Keeping the ID also leaves the existing IndexedDB namespace and records intact.

The IndexedDB database prefix remains `task-workspace-`; backup files retain the existing `task-workspace-backup` format identifier so old exports remain importable. New exports go into `Achernus Backups/`, while the restore command also searches the legacy `Task Workspace Backups/` folder.
