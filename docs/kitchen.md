# Befa's Kitchen — setup, rollback, and limits

Kitchen is a private Personal OS tab. It uses the same `OS_KEY` gate as To-Do, Food, and Relationship Problem Solver. Recipe text is not written to the server log.

## What gets created

On the first signed-in **Start my Kitchen** tap, the app creates one Notion database:

- Title: `Befa's Kitchen`
- Parent: the Health page `39eeb411ed7a81b8b7d3ff501f26a72b`
- Override: set `KITCHEN_DB_ID` in Vercel if the database already exists

Rows are kinds: Recipe, Version, Log, Plan, Shop, Pantry, Prefs, Kai, KaiLog, Reco, Purchase, Waste, Meter, Undo. The page body holds the JSON record.

Starter human recipes are saved as **To Try**. Kai treat ideas are saved for screening. No ratings, cooking logs, pantry stock, or master approvals are invented.

## Safe setup (do this after reviewing the PR)

1. Keep the Health page shared with the Befalia OS Notion integration. It already is if Health notes load.
2. Existing `OS_KEY` and `NOTION_TOKEN` still open Kitchen. Recipe photos use Pollinations and need no image API key. Optional: `KITCHEN_IMAGE_DAILY_CAP` (default 30) limits new cached photos per WITA day. Each photo is generated once and stored on the Notion recipe. Until that stored file exists, cards load Pollinations one at a time and retry after the free-tier wait. Kitchen shows the last saved desk immediately, then refreshes from Notion. Photo backfill stays on the separate `ensurePhotos` call. Kitchen Settings shows the deployed build id.
3. Optional: `KITCHEN_DB_ID` if you create the database by hand. Optional: `PANTRY_DB_ID` if the Pantry database already exists.
4. Optional: `ANTHROPIC_API_KEY` for Ask My Chef. If it is unset, local English and Bahasa parsing still works and nothing is invented.
5. Optional: `KITCHEN_DAILY_CAP` (default 20) limits Ask My Chef calls per WITA day.
6. Open the Kitchen tab, unlock with the OS key, tap **Start my Kitchen**.
7. Confirm `GET /api/notion?kitchen=1&check=1` returns counts only.

Do not apply this against production until the PR is reviewed. Preview deploys that share production Notion credentials would write if someone taps Start.

## Rollback

Additive only. Nothing in Tasks, Meals, Relationship Cases, Goals, or Finance is edited.

To undo after a mistaken setup:

1. In Notion, open Health and archive or trash the **Befa's Kitchen** database. That removes Kitchen rows only.
2. Revert the Kitchen commit or close the PR. The rest of Personal OS stays as it was.
3. If `KITCHEN_DB_ID` was set, remove that Vercel variable.

There is no destructive SQL migration.

## What is not claimed

- A morning recipe notification is not active. Recommendations stay for the WITA day after Kitchen stores them.
- Current supermarket prices are not invented. Estimated prices stay empty until entered.
- Dori, instant pudding packets, Oreo, and Regal stay nutrition-incomplete until a verified label or record is added.
- Glycemic index and glycemic load are not invented.
- Kai portions stay pending without current weight, life stage, and a veterinarian calorie target.

## Tests

`node tests/kitchen.test.mjs`
`node tests/kitchen-pantry.test.mjs`

## Pantry

Kitchen → Pantry uses a Notion database titled `Pantry` under the Health page. Fields are Name, Category, Qty, Amount, Expiry, Notes, and Updated. The first signed-in pantry open creates the database when `PANTRY_DB_ID` is unset.

Bulk seed after merge, with the OS key:

`POST /api/notion?pantry=1`

```json
{ "pantry": true, "items": [{ "name": "Placeholder rice", "category": "Dry goods", "qty": 1, "amount": "Full", "expiry": "", "notes": "" }] }
```

Photo reading and What can I cook need `ANTHROPIC_API_KEY`. Photos are not stored. Do not commit pantry contents to this repo.
