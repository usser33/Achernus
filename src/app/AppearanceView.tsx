import React, { useRef, useState } from "react";
import { SKIN_SELECTOR_ENTRIES, type WorkspaceSkinId } from "../domain/skins/skin-registry.mjs";
import {
  APPEARANCE_PRESETS,
  DEFAULT_APPEARANCE_SETTINGS,
  appearanceSettingsEqual,
  type AppearanceSettings
} from "../domain/appearance/appearance-settings.mjs";

interface Props {
  value: AppearanceSettings;
  savedValue: AppearanceSettings;
  activeSkin: WorkspaceSkinId;
  onSelectSkin: (skinId: WorkspaceSkinId) => Promise<void>;
  backgroundImageUrl: string | null;
  savedBackgroundImageUrl: string | null;
  onBackgroundPreviewChange: (url: string | null) => void;
  onUploadBackground: (file: File) => Promise<{ path: string; url: string }>;
  onDeleteBackground: (path: string) => Promise<void>;
  onChange: (next: AppearanceSettings) => void;
  onSave: (next: AppearanceSettings) => Promise<void>;
}

type AppearanceColorKey = "accent" | "background" | "sidebar" | "surface" | "surfaceRaised" | "text" | "textMuted" | "border";

const COLOR_CONTROLS: Array<{ key: AppearanceColorKey; label: string; description: string }> = [
  { key: "accent", label: "Accent color", description: "Primary buttons, active navigation, focus rings and highlights." },
  { key: "background", label: "Workspace background", description: "The main canvas behind panels and cards." },
  { key: "sidebar", label: "Sidebar background", description: "The navigation rail and its surrounding surface." },
  { key: "surface", label: "Panel surface", description: "Cards, fields and standard content panels." },
  { key: "surfaceRaised", label: "Raised surface", description: "Elevated cards, menus and highlighted surfaces." },
  { key: "text", label: "Primary text", description: "Main headings and important content." },
  { key: "textMuted", label: "Secondary text", description: "Descriptions, labels and supporting information." },
  { key: "border", label: "Borders & dividers", description: "Subtle outlines and separators throughout Achernus." }
];

export function AppearanceView({ value, savedValue, activeSkin, onSelectSkin, backgroundImageUrl, savedBackgroundImageUrl, onBackgroundPreviewChange, onUploadBackground, onDeleteBackground, onChange, onSave }: Props) {
  const [saving, setSaving] = useState(false);
  const [uploadingBackground, setUploadingBackground] = useState(false);
  const [backgroundError, setBackgroundError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [savingSkin, setSavingSkin] = useState<WorkspaceSkinId | null>(null);
  const skinChangeInProgress = useRef(false);
  const [skinError, setSkinError] = useState<string | null>(null);
  const dirty = !appearanceSettingsEqual(value, savedValue);

  const selectSkin = async (skinId: WorkspaceSkinId) => {
    if (skinId === activeSkin || skinChangeInProgress.current) return;
    skinChangeInProgress.current = true;
    setSavingSkin(skinId);
    setSkinError(null);
    try {
      await onSelectSkin(skinId);
    } catch (cause) {
      setSkinError(cause instanceof Error ? cause.message : "The visual skin could not be saved.");
    } finally {
      skinChangeInProgress.current = false;
      setSavingSkin(null);
    }
  };

  const updateColor = (key: keyof AppearanceSettings, color: string) => {
    setSavedNotice(false);
    setSaveError(null);
    onChange({ ...value, [key]: color });
  };

  const uploadBackground = async (file?: File) => {
    if (!file) return;
    setUploadingBackground(true);
    setBackgroundError(null);
    setSavedNotice(false);
    try {
      const uploaded = await onUploadBackground(file);
      if (value.customBackgroundPath && value.customBackgroundPath !== savedValue.customBackgroundPath) {
        await onDeleteBackground(value.customBackgroundPath).catch(() => undefined);
      }
      onChange({ ...value, customBackgroundPath: uploaded.path });
      onBackgroundPreviewChange(uploaded.url);
    } catch (cause) {
      setBackgroundError(cause instanceof Error ? cause.message : "Background image could not be uploaded.");
    } finally {
      setUploadingBackground(false);
    }
  };

  const discard = () => {
    if (value.customBackgroundPath && value.customBackgroundPath !== savedValue.customBackgroundPath) {
      void onDeleteBackground(value.customBackgroundPath).catch(() => undefined);
    }
    onChange({ ...savedValue });
    onBackgroundPreviewChange(savedBackgroundImageUrl);
    setBackgroundError(null);
    setSaveError(null);
    setSavedNotice(false);
  };

  const save = async () => {
    setSaving(true);
    setSaveError(null);
    setSavedNotice(false);
    try {
      await onSave(value);
      setSavedNotice(true);
    } catch (cause) {
      setSaveError(cause instanceof Error ? cause.message : "Could not save appearance settings.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="tw-page tw-appearance-page">
      <div className="tw-page-heading">
        <div>
          <div className="tw-eyebrow">SYSTEM / PERSONALIZATION</div>
          <h1>Global Appearance</h1>
          <p>Shape the colors of your entire Achernus workspace.</p>
        </div>
        <span className="tw-appearance-local-tag">LOCAL SETTINGS</span>
      </div>

      <section className="tw-appearance-section tw-appearance-skins-section">
        <div className="tw-appearance-section-heading">
          <div><h2>Visual skins</h2><p>Change the workspace identity without changing your projects, tasks or data.</p></div>
          <span className="tw-appearance-background-status">{activeSkin === "emerald-citadel" ? "DEFAULT SKIN ACTIVE" : "ALTERNATIVE IDENTITY"}</span>
        </div>
        <div className="tw-appearance-skins-grid" aria-label="Available visual skins">
          {SKIN_SELECTOR_ENTRIES.map((skin) => {
            if ("locked" in skin && skin.locked) {
              return (
                <article
                  key={skin.id}
                  className="tw-appearance-skin-card is-locked"
                  aria-disabled="true"
                  aria-label={`${skin.name} skin, locked and coming soon`}
                  data-skin-option={skin.id}
                >
                  <span className="tw-appearance-skin-preview" data-skin-preview={skin.id} aria-hidden="true">
                    <i /><i /><i /><b />
                    <span className="tw-appearance-skin-lock-mark">🔒</span>
                  </span>
                  <span className="tw-appearance-skin-copy">
                    <strong>{skin.name}</strong>
                    <small>{skin.description}</small>
                    <span className="tw-appearance-skin-edition is-coming-soon">{skin.edition}</span>
                  </span>
                  <div className="tw-appearance-skin-actions" aria-live="polite">
                    <span className="tw-appearance-skin-locked-label"><span aria-hidden="true">🔒</span> Locked · Coming soon</span>
                  </div>
                </article>
              );
            }

            const active = activeSkin === skin.id;
            const applying = savingSkin === skin.id;
            return (
              <article
                key={skin.id}
                className={`tw-appearance-skin-card ${active ? "is-active" : ""}`}
                aria-current={active ? "true" : undefined}
                aria-busy={applying}
                data-skin-option={skin.id}
              >
                <span className="tw-appearance-skin-preview" data-skin-preview={skin.id} aria-hidden="true">
                  <i /><i /><i /><b />
                </span>
                <span className="tw-appearance-skin-copy">
                  <strong>{skin.name}</strong>
                  <small>{skin.description}</small>
                  <span className={`tw-appearance-skin-edition ${skin.experimental ? "is-experimental" : ""}`}>{skin.edition}</span>
                </span>
                <div className="tw-appearance-skin-actions" aria-live="polite">
                  {active ? (
                    <span className="tw-appearance-skin-selected"><span aria-hidden="true">✓</span> Currently active</span>
                  ) : (
                    <button
                      type="button"
                      className="tw-appearance-skin-apply"
                      onClick={() => void selectSkin(skin.id)}
                      disabled={savingSkin !== null}
                      aria-label={`Apply ${skin.name} skin`}
                    >
                      {applying ? "Applying…" : "Apply skin"}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
        <p className="tw-appearance-skin-note">Each skin supplies its own visual identity. Your saved custom palette is preserved and returns automatically when you switch back to the silver-black Achernus identity.</p>
        {skinError && <p className="tw-appearance-skin-error" role="alert">{skinError}</p>}
      </section>

      <section className="tw-appearance-section">
        <div className="tw-appearance-section-heading">
          <div><h2>Color presets</h2><p>Start with a palette, then fine-tune every color.</p></div>
        </div>
        <div className="tw-appearance-presets">
          {APPEARANCE_PRESETS.map((preset) => {
            const active = appearanceSettingsEqual(value, preset.settings);
            return (
              <button key={preset.id} type="button" className={`tw-appearance-preset ${active ? "is-active" : ""}`} onClick={() => { onChange({ ...preset.settings, customBackgroundPath: value.customBackgroundPath, backgroundImageOpacity: value.backgroundImageOpacity }); setSaveError(null); setSavedNotice(false); }}>
                <span className="tw-appearance-preset-swatches" aria-hidden="true">
                  <i style={{ background: preset.settings.background }} />
                  <i style={{ background: preset.settings.surface }} />
                  <i style={{ background: preset.settings.surfaceRaised }} />
                  <i style={{ background: preset.settings.accent }} />
                </span>
                <strong>{preset.name}</strong>
                <small>{preset.description}</small>
                {active && <span className="tw-appearance-preset-check">✓ Selected</span>}
              </button>
            );
          })}
        </div>
      </section>

      <section className="tw-appearance-section">
        <div className="tw-appearance-section-heading">
          <div><h2>Custom palette</h2><p>Changes preview across the workspace before you save them.</p></div>
          <button type="button" className="tw-secondary-button" onClick={() => { onChange({ ...DEFAULT_APPEARANCE_SETTINGS, customBackgroundPath: value.customBackgroundPath, backgroundImageOpacity: value.backgroundImageOpacity }); setSaveError(null); setSavedNotice(false); }}>Restore defaults</button>
        </div>
        <div className="tw-appearance-color-grid">
          {COLOR_CONTROLS.map((control) => (
            <label className="tw-appearance-color-control" key={control.key}>
              <span className="tw-appearance-color-copy"><strong>{control.label}</strong><small>{control.description}</small></span>
              <span className="tw-appearance-color-picker">
                <input type="color" value={value[control.key]} onChange={(event) => updateColor(control.key, event.target.value)} aria-label={control.label} />
                <code>{value[control.key].toUpperCase()}</code>
              </span>
            </label>
          ))}
        </div>
      </section>

      <section className="tw-appearance-section tw-appearance-background-section">
        <div className="tw-appearance-section-heading">
          <div><h2>Workspace background</h2><p>Use your own image behind Achernus panels. The image stays in the plugin assets folder.</p></div>
          <span className="tw-appearance-background-status">{value.customBackgroundPath ? "CUSTOM IMAGE ACTIVE" : "NO CUSTOM IMAGE"}</span>
        </div>
        <div className="tw-appearance-background-controls">
          <div className="tw-appearance-background-preview" style={backgroundImageUrl ? { backgroundImage: `linear-gradient(rgba(5,8,13,${1 - value.backgroundImageOpacity / 100}),rgba(5,8,13,${1 - value.backgroundImageOpacity / 100})),url(${JSON.stringify(backgroundImageUrl)})` } : undefined}>
            {!backgroundImageUrl && <><span className="tw-appearance-background-preview-mark">A</span><strong>ACHERNUS</strong><small>BACKGROUND PREVIEW</small></>}
            {backgroundImageUrl && <span className="tw-appearance-background-preview-label">LIVE BACKGROUND PREVIEW</span>}
          </div>
          <div className="tw-appearance-background-actions">
            <label className={`tw-secondary-button tw-appearance-upload-button ${uploadingBackground ? "is-loading" : ""}`}>
              {uploadingBackground ? "Uploading…" : value.customBackgroundPath ? "Replace image" : "Choose image"}
              <input type="file" accept="image/png,image/jpeg,image/webp" disabled={uploadingBackground} onChange={(event) => { void uploadBackground(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }} />
            </label>
            <button type="button" className="tw-secondary-button" disabled={!value.customBackgroundPath || uploadingBackground} onClick={() => { const current = value.customBackgroundPath; onChange({ ...value, customBackgroundPath: null }); onBackgroundPreviewChange(null); if (current && current !== savedValue.customBackgroundPath) void onDeleteBackground(current).catch(() => undefined); }}>Remove image</button>
          </div>
          <label className="tw-appearance-opacity-control">
            <span><strong>Image opacity</strong><b>{value.backgroundImageOpacity}%</b></span>
            <input type="range" min="0" max="100" step="1" value={value.backgroundImageOpacity} onChange={(event) => { onChange({ ...value, backgroundImageOpacity: Number(event.target.value) }); setSavedNotice(false); }} />
            <small>Lower values keep the interface subtle; higher values reveal more of your image. Panels and text remain above the background.</small>
          </label>
          {backgroundError && <p className="tw-appearance-background-error" role="alert">{backgroundError}</p>}
          <p className="tw-appearance-background-hint">PNG, JPG or WebP · Maximum 12 MB. Save appearance to keep the selected image and opacity.</p>
        </div>
      </section>

      <section className="tw-appearance-preview-section">
        <div className="tw-appearance-section-heading"><div><h2>Live preview</h2><p>A small preview of how the palette is applied.</p></div></div>
        <div className="tw-appearance-preview">
          <div className="tw-appearance-preview-sidebar"><span className="tw-appearance-preview-logo">A</span><i /><i /><i /></div>
          <div className="tw-appearance-preview-main">
            <div className="tw-appearance-preview-top"><strong>Project Overview</strong><span>ACHERNUS / PREVIEW</span></div>
            <div className="tw-appearance-preview-cards">
              <div><small>COMPLETED</small><strong>24</strong><span>Tasks delivered</span></div>
              <div><small>IN PROGRESS</small><strong>08</strong><span>Active work items</span></div>
              <div><small>HEALTH</small><strong className="tw-appearance-preview-good">On track</strong><span>Project status</span></div>
            </div>
            <div className="tw-appearance-preview-progress"><span /><i /></div>
            <button type="button" className="tw-primary-button" tabIndex={-1}>Accent preview</button>
          </div>
        </div>
      </section>

      <div className="tw-appearance-footer">
        <div className="tw-appearance-save-state" role="status">
          {saveError && <span className="is-error">{saveError}</span>}
          {savedNotice && <span className="is-saved">Appearance saved locally.</span>}
          {!saveError && !savedNotice && <span>{dirty ? "You have unsaved palette changes." : "Your saved palette is up to date."}</span>}
        </div>
        <div className="tw-appearance-footer-actions">
          <button type="button" className="tw-secondary-button" onClick={discard} disabled={!dirty || saving}>Discard changes</button>
          <button type="button" className="tw-primary-button" onClick={() => void save()} disabled={!dirty || saving}>{saving ? "Saving…" : "Save appearance"}</button>
        </div>
      </div>
      <p className="tw-appearance-footnote">Appearance settings are stored locally in this vault. Achernus keeps status colors semantic and is optimized for dark palettes; Obsidian's own theme remains untouched.</p>
    </div>
  );
}
