# Achernus Quick Launcher

The keyboard-first launcher opens with `Ctrl/Cmd+Shift+K` and is also available from the top-bar More menu. The hotkey can be reassigned in Obsidian Settings → Hotkeys.

## Quick creation

- `+task Write the outline` creates an Inbox task.
- `+task Polish the report @Achernus` links the new task to an active project whose name matches the final `@Project` mention.
- `+project Website refresh` creates a project.
- `+note Research notes` creates an Achernus Markdown note.
- `+capture Remember to test the build` creates a Quick Capture note containing the supplied thought.

## Search modes

| Prefix | Mode |
| --- | --- |
| `:` | Achernus modules and Obsidian commands |
| `>` | Search Markdown file contents |
| `^` | Search Markdown headings |
| `#` | Search tags |
| `/` | Search folders and reveal them in File Explorer |
| `=` | Search open Markdown editors |

Without a prefix, fuzzy search covers Achernus tasks, projects, indexed Achernus notes and the vault's Markdown file names/paths. The launcher boosts recent tasks/projects/notes when the input is empty.

## Keyboard controls

- `↑` / `↓`: move through results.
- `Enter`: open or run the selected item.
- `Tab` / `Shift+Tab`: cycle search modes.
- `Ctrl/Cmd+Enter`: create a task from an unprefixed query.
- `Esc`: close the launcher.

All created items use the existing Achernus TaskService, ProjectService and VaultNotesService. The launcher does not create a parallel database or a separate note format.

The `:` command mode also exposes Activity History, Data Health and Global Appearance alongside the main workspace modules and Obsidian commands.
