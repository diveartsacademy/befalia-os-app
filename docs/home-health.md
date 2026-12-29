# Home, meals, Apple Watch, and cycle

This repo is public. Reminders, photos, meals, transcripts, Watch samples and cycle dates stay in Notion, behind `OS_KEY` (and `HEALTH_INGEST_KEY` for the phone ingest). Do not commit those values.

## Vercel environment variables

Already used: `NOTION_TOKEN`, `OS_KEY`, `CRON_SECRET`, `ANTHROPIC_API_KEY`.

New, all optional until you want that section live:

| Name | What it unlocks |
|---|---|
| `HOME_DB_ID` | Existing Befalia Home database. Leave unset to create it on first Home load. |
| `YOUTUBE_API_KEY` | Daily YouTube recommendations and captions. |
| `SPOTIFY_CLIENT_ID` | Spotify episode search. |
| `SPOTIFY_CLIENT_SECRET` | Spotify episode search. |
| `GOOGLE_CALENDAR_ICS` | One or more secret iCal URLs, comma-separated. Easiest calendar path. |
| `GOOGLE_CLIENT_ID` | Google Calendar OAuth, if you prefer that to ICS. |
| `GOOGLE_CLIENT_SECRET` | Google Calendar OAuth. |
| `GOOGLE_REFRESH_TOKEN` | Google Calendar OAuth for `befaliaa@gmail.com`. |
| `GOOGLE_CALENDAR_IDS` | Calendar ids, comma-separated. Default `primary`. |
| `HEALTH_INGEST_KEY` | Shared secret for the iPhone Shortcut or Health Auto Export. |
| `VISION_DAILY_CAP` | Food photo estimates per WITA day. Default 40. |

Personal Life must stay shared with the Befalia OS Notion integration.

## Calendar ICS (recommended)

1. Google Calendar on the web, signed in as `befaliaa@gmail.com`.
2. Settings for each calendar you want (personal, birthdays, work).
3. Integrate calendar → Secret address in iCal format.
4. Paste those URLs into `GOOGLE_CALENDAR_ICS`.
5. Redeploy.

The morning cron at 00:05 WITA refreshes Home. Opening Home also loads the next 30 days.

## Apple Watch

HealthKit has no website API. The realistic automatic path:

### Shortcuts (no extra app)

1. Set `HEALTH_INGEST_KEY` in Vercel and redeploy.
2. iPhone → Shortcuts → Automation → Time of Day → 21:30 → Run Immediately, Notify When Run off.
3. Find Health Samples: Steps (today, sum), Resting Heart Rate (latest), Heart Rate Variability (latest), Sleep (today), Heart Rate (average), Workouts (today).
4. Get Contents of URL:
   - URL: `https://befalia-os-app.vercel.app/api/home`
   - Method: POST
   - Header `x-health-key`: the ingest key
   - JSON: `{"home":true,"action":"health","day":"Current Date","steps":…,"restingHr":…,"hrv":…,"sleepHours":…,"heartRate":…}`
5. Allow Health access the first time.

iOS may skip a background run if the phone stays locked. Open the Health tab the next morning if a day is missing.

To-do sync with Apple Reminders, and the Siri phrases **Befa list** and **tambah tugas**, use this same `HEALTH_INGEST_KEY` and `x-health-key` header. Setup is in `docs/apple-watch.md`.

### Health Auto Export

Install Health Auto Export, add a REST API automation, JSON v2, same URL, header `Authorization: Bearer <HEALTH_INGEST_KEY>`. Include steps, heart, HRV, sleep, workouts. Cycle Tracking can be included if those samples exist in Apple Health.

## Cycle and Flo

Flo can read Apple Health. Flo does **not** write menstruation logs back to Apple Health. There is no Flo public API.

What works:

1. Keep logging in Flo as you do now.
2. Also tap period start in Befalia OS, or log it in Apple Health Cycle Tracking so the Shortcut can send it.
3. Predictions in the app are estimates, not medical advice.

## Meals

Use Health → Meals. Diet & Calories was removed because it was the same log. Photograph each meal. Estimates are approximate.

## After deploy

1. Open Home, unlock with the OS key, confirm a reminder appears.
2. `GET /api/notion?home=1&check=1` returns counts only.
3. Add a gratitude line and a photo reminder.
4. Add a podcast topic after YouTube or Spotify keys are set.
5. Log one meal and confirm kcal appears.
6. Run the Shortcut once and confirm Watch tiles fill.
