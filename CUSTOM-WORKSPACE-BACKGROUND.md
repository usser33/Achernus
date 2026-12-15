# Custom Workspace Background

Achernus Global Appearance now supports a user-selected workspace background image.

- Supported formats: PNG, JPEG and WebP.
- Maximum upload size: 12 MB.
- The image is copied into the plugin's `assets` directory; only its relative asset path and opacity are stored in plugin settings.
- Opacity is adjustable from 0% to 70% and previews live behind Achernus content.
- Uploads are validated by MIME type and file signature.
- Replacing or removing a saved image cleans up the previous managed asset after settings are saved.
- Built-in color presets preserve the custom image and opacity. Restoring the default palette also preserves those background choices; use **Remove image** to clear the background.

The custom image is a local plugin asset and is not embedded into the Obsidian vault's Markdown notes.
