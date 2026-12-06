# Market & genre research

> Purpose: check the concept brief's claims about why QUEUE ZERO could take off against what can actually be verified, and list what the game borrowed from the genre. The research was done in December 2026. Sales figures are publisher announcements, not audited numbers.

## 1. The genre: "mundane job → it turns on you"

| Reference | What it proves | Source |
|---|---|---|
| **Papers, Please** (2013) | A bureaucratic document-checking loop can carry a whole narrative. The tension comes from rules piling up under time pressure. This is the template for our Act I → II rule escalation. | [Game Developer: designing the bleak genius of Papers, Please](https://www.gamedeveloper.com/design/designing-the-bleak-genius-of-i-papers-please-i-), [RPGFan review](https://www.rpgfan.com/review/papers-please/) |
| **No, I'm Not a Human** (2025) | Publisher Critical Reflex announced 500,000 copies sold in the first month, and a later announcement doubled that. The "is this one human?" inspection fantasy is commercially hot right now. | Publisher announcements (Oct 2025 onward) |
| **Anomagram** | **The closest competitor.** It is a night-shift horror game about moderating a short-video feed: you approve or report clips across 8 nights. The demo covers 3 nights (15–30 min). | [Kotaku](https://kotaku.com/games/anomagram), [Steam app 5254350](https://store.steampowered.com/app/5254350) |
| **content moderator** (demo) | A second indie title in the same niche is on Steam. | [Steam app 4776390](https://store.steampowered.com/app/4776390/) |
| **KinitoPET** | Fourth-wall horror that uses the player's own machine (name, desktop) spreads on YouTube. This informed our "knows-you" mimic tell (local time, window size, cursor position). | Steam / creator coverage |
| Night-shift anomaly games (*Creepy Shift*, *Operator Observation*, …) | "Spot the anomaly on a night shift" is an established, well-wishlisted Steam micro-genre. | [Steam 3260860](https://store.steampowered.com/app/3260860), [Steam 2901190](https://store.steampowered.com/app/2901190) |

**Competitive risk:** content moderation as horror is **no longer an empty niche**. Anomagram covers the same fantasy.

QUEUE ZERO differs in four ways:

1. It is an **incremental game**: one 100,000-post queue, with automation that scales your throughput by about 1000×.
2. It is a **single ~30-minute browser session** rather than 8 nights.
3. It has a **daily seeded shift with a Wordle-style share**.
4. **The UI itself degrades**: buttons swap, a second cursor appears and fake notifications pop up.

None of the competitors combine the incremental loop with daily social sharing.

## 2. Claims in the brief, verified

| Claim | Verdict | Notes |
|---|---|---|
| The name "Queue Zero" is free | ✅ **Verified (no conflicting game found)** | No game with this title turned up on Steam, itch.io or the major portals. Trademark clearance is still recommended before launch. |
| "Inbox Zero / Grandpa's Garage (250,000 screws) / Every Last Grain" prove the "huge number in one line" hook | ⚠️ **Unverified** | Several unrelated "Inbox Zero" itch.io games exist. We could not find reliable data on *Grandpa's Garage* or *Every Last Grain*. The **principle** is sound (a single number pitches the game), but don't quote these titles as evidence. |
| *Trust the System* and *Feed the AI* show the "system turns on you" appetite | ✅ **Exist**, popularity unquantified | |
| Browser play removes friction, so it spreads faster | ⚠️ **Plausible, anecdotal** | Portals (Poki, CrazyGames, YouTube Playables, GameSnacks) are real distribution channels with strict technical bars, and we built for them (see §3). No public study isolates the "browser vs download" virality effect. |
| A Wordle-style share grid drives organic growth | ✅ **Well documented** | Wordle's spoiler-free emoji grid is widely credited for its spread. [Smithsonian](https://www.smithsonianmag.com/smart-news/heres-why-the-word-game-wordle-went-viral-180979439/), [BuzzFeed News](https://www.buzzfeednews.com/article/stefficao/how-wordle-went-viral-strategy), [UQ Contact](https://stories.uq.edu.au/contact-magazine/2022/word-on-wordle/index.html). That is why the Shift Report has exactly one shared daily seed, ten blocks and no spoilers. |
| Diegetic UI (fake dashboards) gives studio-grade polish without big art budgets | ✅ **Consistent with the genre** | Papers, Please, KinitoPET and Anomagram all rely on interface-as-world. |

## 3. Portal and platform requirements we designed against

| Requirement | Source | How QUEUE ZERO meets it |
|---|---|---|
| Initial download < 8 MB (Poki); some guides say ≤ 5 MB | Poki developer docs; [SummerEngine guide](https://www.summerengine.com/make-great-games/publish-an-html5-game.md) | ~118 KB gzipped JS + 12 KB CSS + one ~36 KB WebP background. The other plates load lazily. |
| Stable, no crashes, works offline / in iframes | [YouTube Playables certification](https://developers.google.com/youtube/gaming/playables/certification/requirements_stability), [CrazyGames technical requirements](https://docs.crazygames.com/requirements/technical/) | `npm run build:portal` gives relative paths, no service worker and no backend dependency. localStorage falls back to memory. |
| Gameplay start/stop + "happy time" hooks | CrazyGames SDK v3, Poki SDK | `src/net/portal.ts` (never loads third-party scripts itself) |
| Session-friendly length | [Unity: launching web games](https://unity.com/resources/fundamentals-for-launching-and-operating-web-games) | The economy simulation in CI keeps every scripted moderator profile inside 25–50 min |

## 4. UI references studied

* Trust & safety tooling: moderation queues, review panels with keyboard verdicts, and auto-mod streams. These shaped the three-column console (stream, priority review, upgrades).
* Incremental games: big counters, per-second rates, and upgrade lists with tiered pips.
* Night-shift horror: low-key office lighting, rain on glass, CRT grain. The three background plates were generated in Figma AI to match.

The resulting design system is documented in [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md). The Figma file is linked in the README.

## 5. Recommendation

The concept is commercially credible: the inspection-horror wave is real, and the share loop is proven. The main risk is **Anomagram**, so launch messaging should lead with what Anomagram doesn't have:

* *"100,000 posts. One night. Free in your browser."*
* The daily shift number.
* The fact that the interface itself turns on you.

Ship on the web and portals first (no install, instant clip-ability for streamers). Consider a Steam page later as a wishlist funnel.
