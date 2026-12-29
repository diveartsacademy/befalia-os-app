// Google Sheets read/write using the Calendar OAuth vars already on this app
// (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN). No new secret.
// If the refresh token has no Sheets scope, callers fall back to the mirror
// or the Apps Script write path.

import { ADMIN_SHEET_ID, INPUT_TAB, SCHEDULE_TAB } from './_input-data.js';

async function accessToken(fetchImpl) {
  const id = process.env.GOOGLE_CLIENT_ID;
  const secret = process.env.GOOGLE_CLIENT_SECRET;
  const refresh = process.env.GOOGLE_REFRESH_TOKEN;
  if (!id || !secret || !refresh) return { ok: false, error: 'Google OAuth vars are not set.' };
  let r;
  try {
    r = await fetchImpl('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: id, client_secret: secret, refresh_token: refresh, grant_type: 'refresh_token' }),
    });
  } catch (e) { return { ok: false, error: 'Google token refresh failed.' }; }
  const t = await r.json().catch(() => ({}));
  if (!t.access_token) return { ok: false, error: t.error_description || t.error || 'Google refused the refresh token.' };
  return { ok: true, token: t.access_token };
}

function colLetter(n) {
  let s = '';
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

function letterIndex(col) {
  let n = 0;
  for (const ch of String(col).toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}

export function valuesToRows(values, startRow) {
  return (values || []).map((line, i) => {
    const row = { row_no: startRow + i };
    (line || []).forEach((v, c) => { row[colLetter(c + 1)] = v; });
    return row;
  });
}

async function sheetsGet(fetchImpl, token, range) {
  const url = 'https://sheets.googleapis.com/v4/spreadsheets/' + ADMIN_SHEET_ID + '/values/' + encodeURIComponent(range)
    + '?valueRenderOption=FORMATTED_VALUE';
  const r = await fetchImpl(url, { headers: { Authorization: 'Bearer ' + token } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return { ok: false, status: r.status, error: (j.error && j.error.message) || ('Sheets HTTP ' + r.status) };
  return { ok: true, values: j.values || [] };
}

export async function readLiveAcademy(fetchImpl = fetch) {
  const tok = await accessToken(fetchImpl);
  if (!tok.ok) return tok;
  const input = await sheetsGet(fetchImpl, tok.token, "'" + INPUT_TAB + "'!A5:EQ");
  if (!input.ok) return input;
  const sched = await sheetsGet(fetchImpl, tok.token, "'" + SCHEDULE_TAB + "'!A2:T");
  if (!sched.ok) return sched;
  return {
    ok: true,
    via: 'live sheet',
    source: 'Input Data',
    loaded_at: new Date().toISOString(),
    input_rows: valuesToRows(input.values.slice(1), 6),
    schedule_rows: valuesToRows(sched.values.slice(1), 3),
  };
}

export async function writeInputStatus(fetchImpl, { row_no, status_col, status, invoice_no, student }) {
  const tok = await accessToken(fetchImpl);
  if (!tok.ok) return tok;
  const range = "'" + INPUT_TAB + "'!A" + row_no + ":D" + row_no;
  const got = await sheetsGet(fetchImpl, tok.token, range);
  if (!got.ok) return got;
  const line = (got.values && got.values[0]) || [];
  const inv = String(line[1] || '').trim();
  const name = String(line[3] || '').trim();
  if (inv !== String(invoice_no).trim() || name !== String(student).trim()) {
    return { ok: false, error: 'Input Data row ' + row_no + ' no longer holds ' + student + ' / ' + invoice_no + '. Refresh and try again.' };
  }
  const col = String(status_col || 'K').toUpperCase();
  if (!/^[A-Z]{1,2}$/.test(col)) return { ok: false, error: 'Bad status column.' };
  const url = 'https://sheets.googleapis.com/v4/spreadsheets/' + ADMIN_SHEET_ID + '/values/'
    + encodeURIComponent("'" + INPUT_TAB + "'!" + col + row_no) + '?valueInputOption=USER_ENTERED';
  const r = await fetchImpl(url, {
    method: 'PUT',
    headers: { Authorization: 'Bearer ' + tok.token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ range: "'" + INPUT_TAB + "'!" + col + row_no, values: [[status]] }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return { ok: false, error: (j.error && j.error.message) || ('Sheets write HTTP ' + r.status) };
  return { ok: true, sheet_row: row_no, status_col: col, to: status };
}

export { letterIndex };
