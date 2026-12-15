# Mission Gauges — Independent Floating Panels

Mission Gauges are rendered as two independent floating instrument panels immediately above the Workspace Telemetry dock.

- Weekly Delivery is anchored to the left edge.
- Milestone Progress is anchored to the right edge.
- Each panel has its own rounded, translucent surface and its own minimize/restore control.
- The center remains fully transparent and has `pointer-events: none`, so content beneath it stays visible and interactive.
- The dock remains in normal layout flow; Mission Gauges are absolutely positioned relative to the telemetry stack and do not reserve or consume workspace content height.
- The two instruments reuse the existing weekly-delivery and milestone-progress aggregates. No duplicate metrics or storage are introduced.
- The collapsed state for each instrument is saved in `workspaceTelemetrySettings` independently.
- The former `gaugesMinimized` preference is still accepted. On upgrade, its previous value initializes both individual controls unless their newer values already exist.
- At narrower workspace widths, the panels scale down while staying anchored to their respective edges.

The visual center is intentionally empty: there is no connecting contour, background panel, decorative curve, or central widget.
