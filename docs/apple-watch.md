# Apple Reminders, Siri, and Watch Shortcuts

This repo is public. To-do titles stay in Notion. The phone talks to Befalia OS with the same ingest key as the Health Shortcut. Do not commit that key, and do not paste it into this file.

Health samples still use `docs/home-health.md`. This page is the to-do list named **Befalia OS**, plus two Siri phrases.

The app does not ship a Shortcut file or an install link. Health is set up by hand in the Shortcuts app, and these three Shortcuts are built the same way.

## What you need first

1. `HEALTH_INGEST_KEY` is already the Health ingest secret. Reuse that value. Do not add a second key.
2. In Vercel, confirm `HEALTH_INGEST_KEY` is set, then redeploy if you just added it.
3. On the iPhone, open Reminders and make a list named exactly `Befalia OS`.
4. Keep `<BASE_URL>` as the site address, with no trailing slash. Keep `<KEY>` as the ingest key. Type those on the phone. They do not belong in git.

Auth on every call below is the Health pattern:

- Header name: `x-health-key`
- Header value: `<KEY>`
- The server also accepts `Authorization: Bearer <KEY>`, the same as Health Auto Export.

A missing or wrong key returns 401 and writes nothing.

## Conflict rule

Last write wins, by timestamp.

- Each open to-do carries `updated`, the Notion last-edited time.
- When the Shortcut posts a tick or an untick, it sends `updated` from the Reminder's last modified date.
- If Notion was edited after that Reminder time, Notion keeps its done state and the reply says `skipped`.
- If the Reminder time is the same or newer, the Reminder wins.
- A post with no timestamp applies the change.

The next sync then copies the winning state back to the other side.

## Shortcut 1 — Befalia Sync

This is the two-way run. It reads open Notion to-dos, writes them into the **Befalia OS** list, then sends Reminder ticks and new Reminders back to Notion.

1. Shortcuts → **+** → name it `Befalia Sync`.
2. Add **Find Reminders**:
   - List is `Befalia OS`
   - Include Completed: on, so a tick can travel back
3. Add **Get Contents of URL**:
   - URL: `<BASE_URL>/api/reminders`
   - Method: GET
   - Header `x-health-key` = `<KEY>`
4. Add **Get Dictionary Value**:
   - Key: `todos`
   - From: Contents of URL
5. Add **Repeat with Each** on Dictionary Value (`todos`):
   1. **Get Dictionary Value** `id` from Repeat Item
   2. **Get Dictionary Value** `title` from Repeat Item
   3. **Get Dictionary Value** `due` from Repeat Item
   4. **Get Dictionary Value** `priority` from Repeat Item
   5. **Get Dictionary Value** `notes` from Repeat Item
   6. **Text** with `befalia:` and the `id` (this is the match string)
   7. **Find Reminders**:
      - List is `Befalia OS`
      - Notes contains the Text from the previous step
      - Include Completed: on
   8. **If** Find Reminders has any value:
      - **Set Name** of the found reminder to `title` when it differs
      - **If** the found reminder is completed: **Mark** it as not completed, because Notion still has it open
   9. **Otherwise**:
      - **Add New Reminder**:
        - Title: `title`
        - List: `Befalia OS`
        - Notes: the `befalia:<id>` Text
        - Due Date: `due`, when `due` has a value
        - Flagged: on, when `priority` is true
   10. **End If**
6. **End Repeat**
7. Add **Find Reminders** again:
   - List is `Befalia OS`
   - Include Completed: on
8. Add **Repeat with Each** on those reminders:
   1. **If** Notes contains `befalia:`
      - **Get Dictionary Value** is not needed. Use **Match Text** `(?<=befalia:)[A-Za-z0-9]+` on Notes, or **Replace Text** to keep only the id after `befalia:`
      - **Get Contents of URL**:
        - URL: `<BASE_URL>/api/reminders`
        - Method: POST
        - Header `x-health-key` = `<KEY>`
        - Header `Content-Type` = `application/json`
        - Request Body: JSON
          - `id` = the Notion id from Notes
          - `done` = the reminder's Is Completed
          - `updated` = the reminder's Last Modified Date, formatted ISO 8601
   2. **Otherwise** (the reminder has no Notion id):
      - **Get Contents of URL**:
        - URL: `<BASE_URL>/api/reminders`
        - Method: POST
        - Header `x-health-key` = `<KEY>`
        - Header `Content-Type` = `application/json`
        - Request Body: JSON
          - `clientId` = the reminder's Identifier (stable on this phone)
          - `title` = the reminder name
          - `due` = the reminder due date, when it has one
          - `priority` = the reminder's Is Flagged
          - `done` = the reminder's Is Completed
      - **Get Dictionary Value** `results` from Contents of URL
      - **Get Item from List**: First Item
      - **Get Dictionary Value** `task` from that item
      - **Get Dictionary Value** `id` from `task`
      - **Set Notes** of the reminder to `befalia:` plus that id
   3. **End If**
9. **End Repeat**
10. Add **Get Contents of URL** once more:
    - URL: `<BASE_URL>/api/reminders`
    - Method: GET
    - Header `x-health-key` = `<KEY>`
11. **Get Dictionary Value** `todos`
12. **Find Reminders**: List is `Befalia OS`, Include Completed off
13. **Repeat with Each** reminder:
    - **If** Notes contains `befalia:`
      - Take the Notion id from Notes
      - **If** no item in `todos` has that `id`: **Mark** the reminder as completed
    - **End If**
14. **End Repeat**

A second run with the same `clientId` returns the existing Notion page. It does not create a second to-do.

## Shortcut 2 — Befa list

Siri reads the top five open to-dos for today: overdue, due today, and undated. Future-dated rows stay off this spoken list, the same as the To-Do today view.

1. Shortcuts → **+** → name it `Befa list`.
2. Turn on **Show in Share Sheet** off. Turn on **Use with Siri** and keep the phrase `Befa list`.
3. Add **Get Contents of URL**:
   - URL: `<BASE_URL>/api/siri`
   - Method: GET
   - Header `x-health-key` = `<KEY>`
4. Add **Get Dictionary Value**:
   - Key: `speech`
   - From: Contents of URL
5. Add **Speak Text**: Dictionary Value
6. Optional: **Show Result** with the same Dictionary Value, so the Watch also prints the line

Say **Hey Siri, Befa list**. The reply is one short Indonesian and English sentence, then the titles.

## Shortcut 3 — tambah tugas

1. Shortcuts → **+** → name it `tambah tugas`.
2. Turn on **Use with Siri** and keep the phrase `tambah tugas`.
3. Add **Dictate Text**:
   - Language: Indonesian or English, whichever you speak to Siri
   - Stop Listening: After Pause
4. Add **Get Contents of URL**:
   - URL: `<BASE_URL>/api/siri`
   - Method: POST
   - Header `x-health-key` = `<KEY>`
   - Header `Content-Type` = `application/json`
   - Request Body: JSON
     - `text` = Dictated Text
5. Add **Get Dictionary Value**:
   - Key: `speech`
   - From: Contents of URL
6. Add **Speak Text**: Dictionary Value

Say **Hey Siri, tambah tugas**, then the task. If that same open title is already on the list, Siri says it is already there and does not add a second row.

## Personal automation

The sync Shortcut is what the clock and the app-open trigger run. Build `Befalia Sync` first.

### 07:00, 12:00, and 18:00

Make three Time of Day automations, or one automation if your iOS version lets you add more than one time.

1. Shortcuts → **Automation** → **+** → **Time of Day**
2. Time: 07:00. Repeat: Daily. Run Immediately. Notify When Run: off.
3. Add action **Run Shortcut** → `Befalia Sync`
4. Repeat for 12:00 and 18:00

iOS may skip a background run if the phone stays locked. The next open of Befalia OS runs the same Shortcut.

### When Befalia OS opens

1. Shortcuts → **Automation** → **+** → **App**
2. App: Befalia OS (the Home Screen app)
3. Run Immediately. Notify When Run: off.
4. Add action **Run Shortcut** → `Befalia Sync`

The first time a Shortcut reads or writes Reminders, iOS asks for Reminders access. Allow it.

## After deploy

1. Run `Befalia Sync` once by hand. Open Reminders and confirm the **Befalia OS** list filled, and that each copied reminder's Notes start with `befalia:`.
2. Tick one reminder, run the Shortcut again, and confirm the To-Do shows it done.
3. Add a reminder with no notes, run the Shortcut, and confirm one new Notion to-do. Run it again and confirm there is still only one.
4. Say **Befa list** and **tambah tugas**.
5. Open the To-Do in the app and confirm the usual list, tick, and daily rows still work.
6. Health ingest is unchanged: same key, same `x-health-key` header, same `/api/home` POST.
