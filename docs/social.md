# Social tab — automatic daily numbers

The Social tab tracks four personal accounts:

- Instagram `@befalia`
- Instagram `@mermaidbefa`
- TikTok `@befalia`
- YouTube channel `UCD8NyW-e1aadBdEulOxC3eA`

Until an account is connected, its card says **Connect** and links here. After it is connected, **Refresh** and the daily job write today’s numbers into the Notion database **Personal Social Tracker**. A blank stays blank. Nothing is invented.

You can still log a snapshot by hand. A number you typed is kept. The daily sync does not overwrite it.

This repo is public. Never paste a token, app secret, or API key into GitHub, Notion comments, or chat.

## What works as soon as each key is in Vercel

| Account | Ready when these Vercel variables exist | What you still do |
|---|---|---|
| YouTube | `YOUTUBE_API_KEY` | Redeploy, open Social, tap **Refresh** |
| Instagram `@befalia` | `META_APP_ID`, `META_APP_SECRET`, `IG_TOKEN_BEFALIA` | Redeploy, tap **Refresh** |
| Instagram `@mermaidbefa` | `META_APP_ID`, `META_APP_SECRET`, `IG_TOKEN_MERMAIDBEFA` | Redeploy, tap **Refresh** |
| TikTok `@befalia` | `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET`, then Connect TikTok in the app | Sign in as `@befalia` once |

`NOTION_TOKEN`, `OS_KEY`, and `CRON_SECRET` are already used by the rest of Befalia OS. The daily social job uses the same `CRON_SECRET`. It runs at 00:20 Asia/Makassar.

Optional: `SOCIAL_DB_ID` if the tracker database already exists. Optional Instagram user ids: `IG_USER_BEFALIA`, `IG_USER_MERMAIDBEFA`. Optional TikTok redirect: `TIKTOK_REDIRECT_URI` (must match the TikTok app exactly). Default redirect:

`https://befalia-os-app.vercel.app/tiktok-callback`

After you add or change a variable, redeploy the Vercel project. Then open the Social tab and tap **Refresh**.

---

## YouTube — API key only

YouTube public channel numbers do not need you to sign in.

1. Open [Google Cloud Console](https://console.cloud.google.com/).
2. Create a project, or pick one you already use for Befalia.
3. Open **APIs & Services → Library**. Search for **YouTube Data API v3**. Click **Enable**.
4. Open **APIs & Services → Credentials → Create credentials → API key**.
5. Copy the key. In Vercel, open the `befalia-os-app` project → **Settings → Environment Variables**. Add `YOUTUBE_API_KEY` with that value. Save.
6. Redeploy. Open Social and tap **Refresh**.

The card then shows subscribers as Followers, public video count as Posts, and channel views. Recent videos are listed under the tiles. Reach is not a public YouTube Data API number, so that tile stays empty unless you log it by hand.

If subscriber count is hidden on the channel, Followers stays empty.

---

## Instagram — Business or Creator, linked to a Facebook Page

Each Instagram account must be a **Professional** account (Business or Creator) and linked to a Facebook Page you control. A personal Instagram account cannot use this API.

Do this once for `@befalia`, then again for `@mermaidbefa`. Each account gets its own token.

### A. Switch the Instagram account and link a Page

1. On the phone, open Instagram → the account → **Settings**.
2. If it is still personal: **Account type and tools → Switch to professional account**. Choose Creator or Business.
3. Create a Facebook Page if you do not already have one for that account. The Page can be simple; it only needs to be linked.
4. In Instagram: **Settings → Account type and tools** (or **Edit profile → Page**) and connect that Facebook Page.
5. Repeat for the other Instagram account, with its own Page.

### B. Create a Meta app

1. Open [Meta for Developers](https://developers.facebook.com/) and log in with the Facebook account that manages the Pages.
2. **My Apps → Create App**. Choose a type that allows Instagram Graph API (Business). Name it something like `Befalia OS Social`.
3. Add the product **Facebook Login for Business** if Meta asks, and add **Instagram**.
4. Open **App settings → Basic**. Copy **App ID** and **App Secret**.
5. In Vercel add:
   - `META_APP_ID` = App ID
   - `META_APP_SECRET` = App Secret

### C. Make a long-lived token for one Instagram account

The easy path is Meta’s Graph API Explorer. Do not paste the token into this repo.

1. Open [Graph API Explorer](https://developers.facebook.com/tools/explorer/).
2. Pick your Befalia app.
3. Click **Generate Access Token**. Log in. Tick at least:
   - `pages_show_list`
   - `pages_read_engagement`
   - `instagram_basic`
   - `instagram_manage_insights`
4. In the Explorer, request `GET /me/accounts`. Find the Page linked to this Instagram account. Copy that Page’s `access_token`. That is a Page token.
5. Exchange it for a long-lived token. In the Explorer, or in a browser, call:

   `GET https://graph.facebook.com/v21.0/oauth/access_token?grant_type=fb_exchange_token&client_id=APP_ID&client_secret=APP_SECRET&fb_exchange_token=PAGE_OR_USER_TOKEN`

   Copy the `access_token` from the answer. A Page token made from a long-lived user token usually does not expire. If Meta gives an expiry, the daily job refreshes what it can and stores the new token in a private Notion page named **Social sync tokens (do not delete)** under Social Media. That page is not shown on the Social tab.

6. Check the token belongs to the right Instagram:

   `GET https://graph.facebook.com/v21.0/me?fields=instagram_business_account,name&access_token=TOKEN`

   Then:

   `GET https://graph.facebook.com/v21.0/IG_USER_ID?fields=username,followers_count,media_count&access_token=TOKEN`

   `username` must be `befalia` or `mermaidbefa`.

7. In Vercel:
   - `@befalia` → `IG_TOKEN_BEFALIA`
   - `@mermaidbefa` → `IG_TOKEN_MERMAIDBEFA`
8. Redeploy. Open Social and tap **Refresh**.

The card then shows followers, media count as Posts, daily reach, and engagement (`accounts_engaged`, or `total_interactions` if that is what Meta returns). Saves, shares, and profile visits appear when Meta sends them. Insights can lag by up to 48 hours. Some insight numbers need at least 100 followers.

If a token dies, the card goes back to **Connect**. Make a new token, replace the Vercel variable, redeploy, tap **Refresh**.

---

## TikTok — Login Kit and Display API

TikTok does not give follower counts from a public username lookup. The official path is Login Kit plus the Display API scope `user.info.stats`. You sign in once as `@befalia`. After that the daily job refreshes the token.

TikTok must approve the app before Login Kit works for a live account. While the app is in development, add `@befalia` as a test user.

1. Open [TikTok for Developers](https://developers.tiktok.com/) and log in.
2. **Manage apps → Connect an app**. Name it `Befalia OS`.
3. Add the product **Login Kit**.
4. Add the scopes:
   - `user.info.basic`
   - `user.info.profile`
   - `user.info.stats`
5. Set the redirect URI to exactly:

   `https://befalia-os-app.vercel.app/tiktok-callback`

   TikTok does not allow a `?` in that URI. Do not add query parameters.
6. Copy **Client key** and **Client secret**. In Vercel add:
   - `TIKTOK_CLIENT_KEY`
   - `TIKTOK_CLIENT_SECRET`
7. Submit the app for review if TikTok asks. While you wait, add `@befalia` under the app’s test users.
8. Redeploy. Open Social. On the TikTok card, tap **Connect TikTok**. Sign in as `@befalia` and allow the stats permission.
9. You should land back on Social with TikTok connected. Tap **Refresh** if the numbers are not there yet.

The card then shows followers, video count as Posts, and likes. Reach is not in `user.info.stats`, so that tile stays empty unless you log it by hand.

The access token lasts about 2 hours. The refresh token lasts months and is rotated on every refresh. The daily job stores the newest tokens on the private Notion vault page. If refresh fails, tap **Connect TikTok** again.

If TikTok review is refused, leave TikTok on manual logging. Do not scrape the public profile.

---

## Daily job and Refresh

- Vercel cron calls `/api/social-cron` every day at 00:20 WITA (`20 16 * * *` UTC).
- The request must send `Authorization: Bearer CRON_SECRET`, the same secret as `/api/daily`.
- **Refresh** on the Social tab runs the same pull immediately.
- The first successful save creates **Personal Social Tracker** if it is missing.
- Each run writes a Day row and a Month row per connected account, so month-over-month comparison can fill in.
- Cron replies with counts only. It does not return handles or tokens.

## Manual fallback

**Log a snapshot** is still there. Use it for a number an API does not give, or while an account is waiting on Connect.

## Links on the tab

- Account chips and **Open @…** go to the public profile or the YouTube channel.
- **Content ideas** opens the Notion page Content Ideas.
- **Monetization plan** opens the Notion page Monetization Plan.
- **Setup steps** opens `/social-setup.html`, the same instructions as this file.
