# QUEUE ZERO: launch kit

This is the step-by-step plan for getting players, in order. The code-side work is done. Every step below needs **your own accounts**, so you do it; the text you need is ready to copy.

Live game: https://queue-zero-bcxq.onrender.com

On itch.io (published): https://jateen1906-ship-it.itch.io/queue-zero

---

## Step 0: Make the leaderboards permanent (do this first, ~5 minutes)

Right now Redis runs inside the API container, so leaderboards and share links are wiped whenever the free server sleeps. Fix it in the Render dashboard:

1. Render dashboard → **New → Key Value**: name `queue-zero-redis`, plan **Free**, region **Oregon**. Copy its **Internal URL**.
2. Render dashboard → **New → Postgres**: name `queue-zero-db`, plan **Free**, region **Oregon**. Copy its **Internal Database URL**.
3. Open the `queue-zero-api` service → **Environment**:
   * add `QZ_REDIS_URL` = the Key Value URL,
   * add `QZ_DATABASE_URL` = the Postgres URL (the app converts `postgres://` automatically),
   * add `QZ_EMBEDDED_WORKER` = `true`,
   * **delete** `QZ_EMBEDDED_REDIS`.
4. Save. Render redeploys by itself.

Caveat: Render's free Postgres expires after 30 days. Upgrade it (about $6/month) or recreate it before then. The free Key Value has no expiry but keeps data in memory only.

## Step 1: Get a real domain (~$10–15 a year)

`queue-zero-bcxq.onrender.com` looks temporary. Buy a short domain (for example from Cloudflare Registrar or Namecheap), then:

1. Render → `queue-zero` (static site) → **Settings → Custom Domains** → add it and follow the DNS instructions.
2. Update these environment variables so links, previews and the sitemap use it:
   * on `queue-zero`: `VITE_SITE_URL=https://yourdomain`
   * on `queue-zero-api`: `QZ_SITE_URL=https://yourdomain` and `QZ_CORS_ORIGINS=["https://yourdomain","https://queue-zero-bcxq.onrender.com"]`

## Step 2: Upload to game portals (free; millions of daily players)

For itch.io, every field, the description, the images and a launch devlog are ready in **[ITCH_PAGE.md](ITCH_PAGE.md)**.

The upload file is already built: **`release/queue-zero-portal.zip`** (about 1.3 MB). It works fully offline inside the portals' iframes and has no server dependency. To rebuild it: `cd frontend && npm run build:portal`, then from the repo root `python scripts/zip_portal.py`. Don't use Windows' built-in "Compress" or `Compress-Archive`: they write backslash paths and the game loads as a black screen on portals.

| Portal | Where to submit | Notes |
|---|---|---|
| **itch.io** | itch.io → Upload new project | Kind: **HTML**. Tick "This file will be played in the browser". Viewport 1280×720, tick **Fullscreen button**. Easiest to start with. |
| **CrazyGames** | developer.crazygames.com | They review games. The build already respects their size and offline rules. |
| **Poki** | developers.poki.com | Selective, but the best traffic. Apply with the itch.io link once it has some plays. |
| **Game Jolt** | gamejolt.com → Add game | Upload the same zip as an HTML build. |

### Store page text (copy and paste)

**Title:** QUEUE ZERO

**Short description (≈120 characters):**
> You are the last human moderator. 100,000 flagged posts before 6 AM. Some of them weren't posted by people.

**Long description:**
> MURMUR is a dying social network. Everyone in Trust & Safety has been let go except you.
>
> Approve the weird-but-human posts. Delete the scams. Quarantine the things that only *look* like people: posts timestamped seconds in the future, accounts that joined tomorrow, avatars whose eyes follow your cursor, users who know what time it is where you are.
>
> Spend your pay on automation and watch your throughput climb from 2 posts a second to 1,000. But the faster the queue moves, the more slips through. And as the night goes on, the console itself stops being on your side.
>
> • Quick Shift: the whole story in about 10 minutes
> • Daily Shift: the same queue for everyone, with a daily streak
> • Speedrun and Endless modes
> • Three endings. Which one you get depends on what you do with user_4471.
> • Keyboard or touch. Autosaves. No download.

**Tags:** incremental, idle, horror, psychological horror, clicker, narrative, short, browser, singleplayer, atmospheric

**Screenshots:** take them from the live site. Good moments: the title screen, an Act II mimic post, Act III with the swapped buttons, and the Purge Protocol server grid.

## Step 3: Reddit (free)

Post as yourself, not as an ad, and reply to every comment. One post per subreddit; read each subreddit's rules first.

* **r/incremental_games** (best fit; use the "Feedback Friday" thread if the rules require it):
  > **I made an incremental horror game where you're the last human content moderator. 100,000 posts, 6 hours, and some of them aren't human.**
  >
  > Your throughput scales from 2 posts/s to about 1,000/s through automation. The catch is that the faster you go, the more mimics slip past you, so you're always trading speed against attention. There's a 10-minute Quick Shift if you just want to see the story. Free, in the browser, no sign-up. I'd love feedback on pacing. [link]
* **r/WebGames**: title "QUEUE ZERO: moderate a social network at 3 AM. Some posts aren't from people." plus the link.
* **r/HorrorGaming** and **r/IndieGaming**: lead with a 20-second clip (see Step 5), not a text post.

## Step 4: Creators (the biggest lever)

Small and medium horror YouTubers and streamers (5k–200k subscribers) answer far more often than big ones. Search YouTube for "indie horror games" or "weird horror games you've never heard of", and write to people who play short, strange games.

**Email or DM template:**

> Subject: Short browser horror game for your channel: QUEUE ZERO
>
> Hi [name], I loved your video on [specific game]. [One genuine sentence about why.]
>
> I made QUEUE ZERO, a free browser horror game where you're the last human content moderator on a dying social network. Some of the posts know things they shouldn't: your real local time, how long you've been playing, where your cursor is. Later the interface turns on you: the buttons swap places and a second cursor tries to approve things for you.
>
> There's a 10-minute Quick Shift that works well for a video, and three endings.
>
> Link: [link]. No download, no sign-up. Happy to answer anything.
>
> [your name]

Send 10–20 a week, and personalise the first line every time.

## Step 5: Short videos (TikTok, YouTube Shorts, Reels)

15–30 seconds, vertical, the hook in the first 2 seconds. Record from the live site.

1. **"This post knows what time it is where I am."** Show a mimic with your real local time, zoom in, then quarantine it.
2. **"The buttons just swapped."** An Act III mistake, captured with your reaction.
3. **"There's a second cursor and it isn't mine."** It drifts toward Approve while you chase it away.
4. **"Watch my throughput go from 2 to 1,000 posts a second."** A satisfying time-lapse of the counter collapsing.
5. **"Which ending would you choose?"** Show the three-choice screen, but not the outcomes.

Caption idea: *"I'm the last human moderator on a dying social network. Some of the posts aren't human."*

## Step 6: Keep players coming back (built in)

* **Daily streak.** Players see 🔥 N on the title screen and in their shared result; missing a day resets it.
* **Challenge links.** Every shared result links to "night_mod cleared Daily #341 in 31:40. Can you beat it?" and opens with an **Accept** button. Winners get "You beat them by 1:40. Send it back." This is the main word-of-mouth loop: post your own daily result in your Discord or group chat to seed it.
* **Quick Shift.** People with only 10 minutes still get the full story.

## What to watch

The API records anonymous gameplay events (players with Do-Not-Track or Global Privacy Control enabled are skipped). Once Postgres is attached (Step 0), daily counts per event land in the `telemetry_daily` table. The ones that matter:

| Event | Question it answers |
|---|---|
| `session_start` → `run_start` | Do visitors actually start playing? (Title screen conversion) |
| `run_start` → `run_end` | Do they finish? Compare `quick` with `story`. |
| `challenge_open` → `challenge_won` | Is the challenge loop working? |
| `share` | Are people sharing results? |

## How the server handles a spike

* The game itself is a static site on Render's CDN, so any number of players can load and play it, and it keeps working even if the API is down or asleep.
* The API is rate-limited per player. The live-counter WebSocket sheds load above 3,000 connections per instance (those clients switch to cached polling), and broadcasts go out concurrently.
* The title screen wakes the sleeping free API as soon as it renders, and Daily runs wait up to 7 seconds for a ticket, so a first visitor after an idle spell usually still lands on the shared Daily board.
* If traffic grows past the free tier, upgrade `queue-zero-api` to a paid instance and raise the instance count. The API is stateless, so it scales horizontally.
