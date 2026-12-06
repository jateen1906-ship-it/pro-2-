# QUEUE ZERO — game design

**Pitch:** You are the last human content moderator on MURMUR, a dying social network. 100,000 flagged posts must be cleared before 6:00 AM. Some of them weren't posted by people.

## Core loop

| Key | Verdict | For |
|---|---|---|
| **A** | Approve | Weird but human (cursed, but allowed) |
| **D** | Delete | Spam, scams, phishing |
| **SPACE** | Quarantine | Mimics: things that are not people |

* Correct calls pay cents and build a **combo**: multiplier = 1 + ⌊√(streak/3)⌋, capped at ×8. Mistakes reset the combo and cost a fine.
* Money buys **automation**, which clears posts in the background (the AUTO-MOD STREAM). Your throughput grows from ~2 posts/s to ~1,000 posts/s.
* The in-game clock runs at 8× (00:00 → 06:00 is about 45 real minutes). Missing 6 AM triggers **overtime**, which drains integrity.

## Three acts + boss

| Phase | Remaining | What changes |
|---|---|---|
| **I · Normal operations** | 100k → 95k | Learn A/D on cursed-but-human posts. Buy macros, the keyword auto-blocker and AI interns. Upgrade caps stop Act I from snowballing. |
| **II · Anomalies** | 95k → 30k | **Mimics** appear in review and as **SIGNAL** rows in the stream. **Integrity** replaces accuracy, and escapes cost integrity. The Detection tab unlocks (scanner, slow-mo freeze, traps, Lie Detector Lens). |
| **III · System breakdown** | 30k → 10k | The UI degrades with corruption tiers. Approve and Delete **swap places**, **fake notifications** appear (clicking them hurts), and a **second cursor** drifts toward Approve; you have to shoo it. Posts break out of their cards. The palette shifts to the Breakdown theme. |
| **Purge protocol (boss)** | 10k → 0 | A 5×5 server grid replaces the review. Infection spreads node to node. Posts only clear while the **firewall** holds, and the firewall drains for each corrupted node. Click (or arrow keys + SPACE) to purge. |

## Mimic tells

Each mimic has 1–3 tells; early mimics are obvious and late ones are subtle:

| Tell | What it looks like |
|---|---|
| Future timestamp | A few seconds ahead of *your real clock* |
| Joined in the future | Account created tomorrow, or in 2031 |
| Impossible stats | -3 likes, NaN, ∞ comments |
| Eyes | The avatar's eyes follow your cursor |
| Shifting text | The post rewrites itself while you read it |
| Knows you | Your local time, window size, cursor position, how long you've played, your device |
| Repetition | The same phrase, again and again |
| Mirror | Quotes the verdict you just gave |
| Wrong name | The display name and handle belong to different people |

The **Lie Detector Lens** makes tells shimmer after 2 s of reading. The *Tell assist* setting outlines them from the start, for accessibility.

## Upgrade tree

| Tab | Upgrades | Notes |
|---|---|---|
| **THROUGHPUT** | Keyboard Macros · Keyword Auto-Blocker · AI Interns (×30) · Moderation Lanes · Mass Shredder (R) · WARDEN AI | |
| **DETECTION** (Act II) | Anomaly Scanner (shows a % hint) · Slow-Mo Freeze (F) · Honeypot Traps · Lie Detector Lens | Scanner capacity is limited: automate past it and mimics slip through **unseen**. |
| **SYSTEMS** | Firewall patch · Purge daemon · Hardening · Self-repair · Backup restore | Plus the **infected** items WARDEN-5 and Integrity+. They are tempting, but every purchase makes the late game worse. |

## Story & endings

Three story posts (at 88k, 62k and 22k) are messages from *user_4471*:

* **Quarantine** → +1 **root key**
* **Approve** → +1 **gate mark**
* **Delete** → an escape

At QUEUE: 0, *"Something is still typing."* You choose:

1. **Submit shift report** (Company Employee): always available. *Leadership thanks you; the queue refills.*
2. **Pull the plug**: needs 3 root keys. MURMUR goes dark, 4.2M accounts with it.
3. **Open the gate** (Let Them Out): needs 3 gate marks. *They have been very patient.*

At 0% integrity the run hits a **breach**. You can restore the act checkpoint (the clock keeps running) or clock out.

## Modes

| Mode | Rules |
|---|---|
| **Night shift** | Story mode with a random seed |
| **Daily shift #N** | Everyone gets the same seed: `FNV-1a("daily:N")`, where N = days since 2026-01-01 UTC + 1. Separate daily leaderboard. |
| **Speedrun** | Weekly seed; memos auto-dismiss; ranked by time |
| **Endless** | No 6 AM. A purge storm every 25,000 posts. Ranked by posts cleared before breach. |

## Shift Report (share loop)

Spoiler-free and Wordle-style. The ten blocks each cover 10,000 posts:

* 🟩 clean
* 🟪 mimics caught
* 🟥 mimics escaped
* 🟧 integrity critical

```
QUEUE ZERO · daily shift #340
31:40 · 38/41 mimics · 95.8%
🟩🟪🟪🟩🟪🟪🟥🟪🟧🟩
ending 2/3 · queuezero.gg
```

The report screen has four actions:

* **Copy result**
* **Download card**: a 1200×630 PNG rendered client-side.
* **Share link**: `/s/<id>`, with a server-rendered OG card.
* **Play again**

## Balance is tested

`src/game/__tests__/economy.sim.test.ts` plays complete shifts with scripted moderators (competent, casual, greedy, expert) on the real engine at 60 Hz. CI fails if:

* a competent shift leaves the **25–50 min** band;
* a casual shift exceeds 45 min;
* Act I runs too long or too short;
* greedy automation doesn't let at least 2× more mimics escape than a competent player.
