# Community Feedback

The global Achernus toolbar includes a Community Feedback action at its upper-right edge.

The compact form supports three feedback categories: suggestions, bug reports and general feedback. It collects a subject and message, then prepares a `mailto:` draft addressed to `mntngro@proton.me`.

No information is submitted automatically or sent to a remote service. The user reviews and sends the message from their configured email application. Feedback content is not stored in the Vault, plugin data or workspace database.

The message subject is prefixed with `[Achernus]`, and the body includes the selected category. User-entered content is trimmed, bounded and URL-encoded before being placed in the mail link.
