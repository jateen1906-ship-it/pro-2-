# QUEUE ZERO income setup

Players never pay. Money comes from ads (portals and the website) and from optional donations.

## Already done (2026-12-10)

| Item | Status |
| --- | --- |
| itch.io pricing set to **$0 or donate**, suggested $2 | ✅ live |
| itch.io payouts: **Direct to you** via PayPal (connected, "payments receivable") | ✅ already set up by you |
| "♥ Support the developer" link (shift report and title) → itch.io donation page | ✅ live on itch and the website |
| Ad layer for Google H5 Games Ads, CrazyGames, Poki and GameDistribution (`frontend/src/net/ads.ts`) | ✅ built and tested (CrazyGames demo ad ran end to end) |
| Ad placements: interstitial **between** shifts (3-min cap, never before the first shift ends) and an opt-in **"double this shift's XP"** rewarded ad | ✅ |
| Portal builds, each with only its own SDK and no outside links | ✅ `release/queue-zero-crazygames.zip`, `release/queue-zero-poki.zip`, `release/queue-zero-gamedistribution.zip` (that last one needs your Game ID, see below) |
| itch.io build stays ad-free | ✅ `release/queue-zero-portal.zip` |
| Privacy policy (needed by AdSense and portals) | ✅ `/privacy.html` |
| `ads.txt` generated automatically once an AdSense id is set | ✅ |

Rebuild any zip: `cd frontend && npm run build:crazygames`, then `python scripts/zip_portal.py frontend/dist-crazygames release/queue-zero-crazygames.zip`.

## What you have to do (in this order)

Each of these needs your identity, payout details and acceptance of the platform's terms, which is why they can't be done for you.

### 1. CrazyGames (start here: biggest audience for browser games)
1. Create a developer account on the CrazyGames developer portal.
2. Submit a new game and upload `release/queue-zero-crazygames.zip`. Category: Horror / Clicker.
3. Use the existing store images in `marketing/itch/` for the cover and screenshots.
4. In the portal's payment section, add payout details and the tax form.
5. Their QA team reviews the game. Answer any feedback quickly, and send it to me if they ask for changes.

### 2. GameDistribution (spreads the game to thousands of sites)
1. Create a developer account on GameDistribution and add a new HTML5 game.
2. Copy the **Game ID** it shows and send it to me. I'll build the GameDistribution zip with it, because ads won't serve without it.
3. Upload the zip, then fill in payout details and the tax form in their dashboard.

### 3. Poki (curated; apply)
1. Apply through Poki for Developers with the itch.io link. If they accept, upload `release/queue-zero-poki.zip` in their tool.

### 4. Ads on your own website (Google H5 Games Ads)
1. **Buy a domain** (about $10 a year, for example queuezero.com or .net). Google won't approve a `*.onrender.com` address, because ads.txt must sit at the root of a domain you own.
2. Add the domain to the Render static site (Settings → Custom Domains) and set the DNS records Render shows. Tell me the domain and I'll update `VITE_SITE_URL`.
3. Apply for **AdSense** with that domain, then request **H5 Games Ads (Ad Placement API)** for games.
4. Send me your publisher id (`ca-pub-…`). I'll set `VITE_ADSENSE_CLIENT` on Render and `ads.txt` will appear automatically.
5. In AdSense → Privacy & messaging, publish the **GDPR consent message**. EU ads stay blocked without it.

### 5. Optional extras
- itch.io → Payment processors → **Connect with Stripe**, so card buyers can donate without PayPal.
- A Ko-fi or Patreon page: send me the URL and I'll point the support link there (`VITE_SUPPORT_URL`). itch donations already work, so this is optional.

## Checklist so no payment is ever held back

- [ ] **Tax form** completed on every platform (AdSense, CrazyGames, GameDistribution, Poki). Missing tax info is the most common reason payouts are held or taxed at the maximum rate.
- [ ] **Same legal name** on every account as on your bank or PayPal account.
- [ ] **Payout method added** and verified on each platform, in a currency your bank or PayPal accepts.
- [ ] **AdSense address PIN:** Google mails a PIN letter once you earn a small amount. Enter it, or payouts stop.
- [ ] **AdSense payment threshold:** money is paid once your balance passes the threshold; it isn't lost before then.
- [ ] **Never click your own ads** and never ask players to click ads. AdSense bans accounts for this and keeps the balance.
- [ ] Keep `ads.txt` and `/privacy.html` online, and keep the domain renewed (turn on auto-renew).
- [ ] Never add a second ad SDK to a portal build. Portals reject games that do.
- [ ] Check each dashboard monthly for policy warnings and answer within the deadline they give.
