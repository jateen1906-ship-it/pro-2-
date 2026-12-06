# Design system

The source is the Figma file *QUEUE ZERO — Game UI Design System & Screens*, which has two variable modes: **Night Shift** and **Breakdown**. The tokens are mirrored in `frontend/src/styles/tokens.css` as `--qz-*` custom properties and switched with `html[data-theme]`.

## Colour

| Token | Night | Use |
|---|---|---|
| `--qz-bg-base` | `#07090D` | App background |
| `--qz-bg-raised` | `#0E1219` | Cards, panels |
| `--qz-bg-overlay` | `#151C2B` | Notifications, attachments |
| `--qz-text-primary` | `#E8ECF5` | Body text |
| `--qz-text-secondary` | `#8D97AF` | Secondary text |
| `--qz-text-muted` | `#545E77` | Muted text |
| `--qz-accent-approve` | `#5CF2B5` | A · approve, money, healthy |
| `--qz-accent-delete` | `#FF5470` | D · delete, escapes, critical |
| `--qz-accent-quarantine` | `#A78BFA` | SPACE · quarantine, mimics, story |
| `--qz-accent-warning` | `#FFB547` | Combo, firewall, integrity warnings |
| `--qz-accent-info` | `#5CC8FF` | Freeze, memos, daily shift |

**Breakdown** mode (Act III and the boss) warms the backgrounds toward red-black and desaturates the approve colour. Each verdict keeps the same colour throughout the run, so muscle memory survives the UI degradation, apart from the deliberate button swap.

## Type

| Font | Used for |
|---|---|
| **Space Grotesk** | Display: titles, memos, endings |
| **Inter** | UI text |
| **JetBrains Mono** | Every number: counter, tiles, log, timestamps, with tabular figures so values never reflow |

All three are self-hosted variable fonts; only the latin subsets are precached.

## Components (BEM, `qz-` prefix)

| Area | Components |
|---|---|
| Layout | `qz-topbar`, `qz-counter`, `qz-tile`, `qz-panel`, `qz-stream`, `qz-review`, `qz-post`, `qz-actions`, `qz-upgrades` / `qz-up`, `qz-logbar` |
| Overlays | `qz-note`, `qz-modal` / `qz-memo`, `qz-toast`, `qz-shadow-cursor` |
| Boss | `qz-grid`, `qz-node`, `qz-firewall` |
| End screens | `qz-final`, `qz-choice`, `qz-ending`, `qz-report`, `qz-blocks`, `qz-breach` |
| Mobile | `qz-mobile` (bottom tabs: QUEUE / UPGRADES / LOG / SETTINGS, swipe verdicts) |

## Motion & corruption

* Verdicts get a stamp (APPROVED / DELETED / QUARANTINED) and an exit animation: slide right, shred, or vortex.
* `data-tier="1…4"` drives escalating glitch text, panel jitter and counter chromatic aberration. The WebGL shader adds RGB split and tearing bands tied to the same corruption value.
* Accessibility:
  * **Reduce flashing** kills all strobe animations and caps shader corruption.
  * **Reduce motion** collapses durations and cuts particles to 25%.
  * Text scale goes from 85% to 130%.
  * *Tell assist* outlines mimic tells.

## Backgrounds

There are three Figma-AI plates (1536×864 source), processed by `npm run optimize:images` into 1280/1920 WebP and AVIF:

| Plate | Scene | Shown on |
|---|---|---|
| `office-night` | An empty open-plan office at night, rain on the windows | Acts I–II, title |
| `office-breach` | The same office with red emergency light and failing monitors | Act III, boss |
| `murmuration` | Starlings over the city at dawn | Endings and report |

They are rendered through `src/fx/background.ts` with parallax, scanlines, grain, vignette and a freeze tint.
