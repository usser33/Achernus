# Qubit Graph — Advanced Relationship Filtering

The relationship filter layer changes the visible edge projection only. It does not delete nodes, rewrite native records, modify Markdown, or change the stored graph snapshots.

## Filters

- **Category:** Structure, Dependencies, Goals & progress, Vault links, or Associations. Categories are derived from the relation identifier and edge origin.
- **Origin:** Achernus native, Vault link, or Explicit Vault link. These options use the existing \`edge.type\` field.
- **Relationship type:** The exact relation identifier, such as \`belongs-to\`, \`depends-on\`, \`supports-task\`, or \`links-to\`.
- **Connection direction:** Both, incoming to the selected object, or outgoing from the selected object. Direction is disabled until an object is selected and is relative to that object.

## Category mapping

- **Vault links:** Vault-cache \`links-to\` edges.
- **Dependencies:** relation identifiers beginning with \`depends\`.
- **Goals & progress:** \`supports*\`, \`contributes*\`, and \`tracks*\` relations.
- **Structure:** \`belongs*\`, \`subtask-of\`, and \`filters-*\` relations.
- **Associations:** other typed relationships, including CRM and explicit note-to-object links.

Category, origin, and exact relation filters compose. The direction filter composes with them and applies to graph edges and the selected object's Connected Objects inspector. Filter option lists are derived from the current Native/Vault projection rather than hard-coded catalogues.

## Verification

Automated tests cover category mapping, option discovery, combined filters, incoming/outgoing behavior, operation without a selected object, and preservation of the original edge list. Manual Obsidian verification remains necessary for the native and hybrid graph, both layout modes, and narrow responsive widths.
