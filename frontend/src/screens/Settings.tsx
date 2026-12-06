import { useState } from 'react';
import { sanitizeName, saveMeta } from '../game/save';
import { abandonRun, updateSettings } from '../session';
import { store, useMeta, useSettings, useUi } from '../store/store';
import { Icon, Kbd } from '../ui/Bits';
import type { Settings as S } from '../game/save';

function Switch({ k, label, hint }: { k: keyof S; label: string; hint?: string }) {
  const s = useSettings();
  const on = Boolean(s[k]);
  return (
    <label className="qz-field">
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
      <button className="qz-switch" role="switch" aria-checked={on} onClick={() => updateSettings({ [k]: !on } as Partial<S>)} />
    </label>
  );
}

function Slider({ k, label, min = 0, max = 1, step = 0.05 }: { k: 'master' | 'sfx' | 'music' | 'textScale'; label: string; min?: number; max?: number; step?: number }) {
  const s = useSettings();
  return (
    <label className="qz-field">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={s[k]} onChange={(e) => updateSettings({ [k]: Number(e.target.value) } as Partial<S>)} />
    </label>
  );
}

export function SettingsModal() {
  const open = useUi((u) => u.settingsOpen);
  const screen = useUi((u) => u.screen);
  if (!open) return null;
  return <SettingsBody screen={screen} />;
}

function SettingsBody({ screen }: { screen: string }) {
  const meta = useMeta();
  const [name, setName] = useState(meta?.name ?? '');
  const close = () => store.setUi({ settingsOpen: false });
  const commitName = () => {
    const clean = sanitizeName(name);
    if (clean && store.meta) {
      const next = { ...store.meta, name: clean };
      saveMeta(next);
      store.setMeta(next);
    }
    setName(clean ?? store.meta?.name ?? '');
  };

  return (
    <div className="qz-modal-scrim" role="dialog" aria-modal="true" aria-label="Settings" onClick={(e) => e.target === e.currentTarget && close()}>
      <div className="qz-modal qz-settings">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2>Settings</h2>
          <button className="qz-icon-btn" aria-label="Close settings" onClick={close}>
            <Icon name="close" />
          </button>
        </div>
        <label className="qz-field">
          <span>
            Moderator handle
            <small>3–16 chars · a–z, 0–9, _ · shown on leaderboards</small>
          </span>
          <input type="text" value={name} maxLength={16} onChange={(e) => setName(e.target.value.toLowerCase())} onBlur={commitName} onKeyDown={(e) => e.key === 'Enter' && commitName()} />
        </label>
        <Slider k="master" label="Master volume" />
        <Slider k="sfx" label="Effects" />
        <Slider k="music" label="Ambience" />
        <Slider k="textScale" label="Text size" min={0.85} max={1.3} step={0.05} />
        <Switch k="reduceFlashing" label="Reduce flashing" hint="Disables glitch strobes and red flashes (photosensitivity)" />
        <Switch k="reduceMotion" label="Reduce motion" hint="Fewer particles, no shake, no card animations" />
        <Switch k="screenShake" label="Screen shake" />
        <Switch k="assistTells" label="Tell assist" hint="Outline suspicious details from the start" />
        <Switch k="showFps" label="Show FPS" />
        <div className="qz-keys">
          <Kbd>A</Kbd> <span>Approve · weird but human</span>
          <Kbd>D</Kbd> <span>Delete · spam, scams</span>
          <Kbd>␣</Kbd> <span>Quarantine · not a person</span>
          <Kbd>Q</Kbd> <span>Quarantine oldest stream SIGNAL</span>
          <Kbd>F</Kbd> <span>Slow-mo freeze</span>
          <Kbd>R</Kbd> <span>Mass shredder</span>
          <Kbd>1–9</Kbd> <span>Buy upgrade · Tab switches tabs</span>
          <Kbd>Esc</Kbd> <span>Pause · M mutes</span>
        </div>
        {screen === 'game' && (
          <div style={{ marginTop: '1.4rem', display: 'flex', justifyContent: 'flex-end' }}>
            <button
              className="qz-btn qz-btn--sm tone-delete"
              onClick={() => {
                store.setUi({ settingsOpen: false });
                abandonRun();
              }}
            >
              Abandon shift
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
