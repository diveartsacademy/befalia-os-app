// Automatic personal-account sync (29 Dec 2026).
//
// YouTube uses the Data API v3 with YOUTUBE_API_KEY.
// Instagram uses the Graph API with a long-lived token per account.
// TikTok uses the Display API (user.info.stats) after Login Kit.
// Tokens stay on the server. This module never sends a token, key, or
// secret back to the caller, and it never turns a missing number into zero.

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  ACCOUNTS, accountByKey, witaDate,
} from './_social.js';

export const SETUP_PATH = '/social-setup.html';
export const VAULT_TITLE = 'Social sync tokens (do not delete)';
export const YT_CHANNEL = 'UCD8NyW-e1aadBdEulOxC3eA';
export const GRAPH_VERSION = 'v21.0';
export const TIKTOK_SCOPES = 'user.info.basic,user.info.profile,user.info.stats';

const IG_ENV = {
  'instagram:@befalia': 'IG_TOKEN_BEFALIA',
  'instagram:@mermaidbefa': 'IG_TOKEN_MERMAIDBEFA',
};
const IG_USER_ENV = {
  'instagram:@befalia': 'IG_USER_BEFALIA',
  'instagram:@mermaidbefa': 'IG_USER_MERMAIDBEFA',
};

export function envVal(env, name) {
  const v = env && env[name];
  if (v == null) return '';
  return String(v).trim().replace(/^["']+|["']+$/g, '').trim();
}

export function takeInt(v) {
  if (typeof v === 'string' && /^\d+$/.test(v.trim())) v = Number(v.trim());
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 1e12 ? v : null;
}

function hmac(secret, text) {
  return createHmac('sha256', String(secret || '')).update(String(text)).digest('hex');
}

function safeEq(a, b) {
  const aa = Buffer.from(String(a || ''));
  const bb = Buffer.from(String(b || ''));
  if (aa.length !== bb.length) return false;
  return timingSafeEqual(aa, bb);
}

export function publicOrigin(req, env = process.env) {
  const forced = envVal(env, 'SOCIAL_PUBLIC_ORIGIN');
  if (/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(forced)) return forced.replace(/\/$/, '');
  const headers = (req && req.headers) || {};
  const proto = String(headers['x-forwarded-proto'] || 'https').split(',')[0].trim() || 'https';
  const host = String(headers['x-forwarded-host'] || headers.host || 'befalia-os-app.vercel.app').split(',')[0].trim();
  return proto + '://' + host;
}

export function tiktokRedirectUri(req, env = process.env) {
  const forced = envVal(env, 'TIKTOK_REDIRECT_URI');
  if (/^https:\/\/[^\s]+$/.test(forced) && forced.indexOf('?') === -1 && forced.indexOf('#') === -1) return forced;
  return publicOrigin(req, env) + '/tiktok-callback';
}

export function signTikTokState(secret, now = Date.now()) {
  const nonce = randomBytes(12).toString('hex');
  const ts = String(now);
  const body = ts + '.' + nonce;
  return body + '.' + hmac(secret, body);
}

export function checkTikTokState(secret, state, now = Date.now(), maxAgeMs = 15 * 60 * 1000) {
  const parts = String(state || '').split('.');
  if (parts.length !== 3) return false;
  const [ts, nonce, sig] = parts;
  if (!/^\d{10,16}$/.test(ts) || !/^[a-f0-9]{24}$/.test(nonce) || !/^[a-f0-9]{64}$/.test(sig)) return false;
  const age = now - Number(ts);
  if (age < -60 * 1000 || age > maxAgeMs) return false;
  return safeEq(sig, hmac(secret, ts + '.' + nonce));
}

export function igTokenFrom(env, vault, accountKey) {
  const stored = vault && vault.instagram && vault.instagram[accountKey] && vault.instagram[accountKey].token;
  if (stored) return String(stored);
  return envVal(env, IG_ENV[accountKey]);
}

export function connectStatus(env = process.env, vault = {}) {
  const setup = SETUP_PATH;
  const ytReady = !!envVal(env, 'YOUTUBE_API_KEY');
  const ig = {};
  for (const key of Object.keys(IG_ENV)) {
    const ready = !!igTokenFrom(env, vault, key);
    ig[key] = {
      ready,
      state: ready ? 'ready' : 'connect',
      action: ready ? null : 'setup',
      setup,
      reason: ready ? '' : 'Add the Instagram token for this account, then tap Refresh.',
    };
  }
  const ttVault = vault && vault.tiktok;
  const ttReady = !!(ttVault && ttVault.refresh);
  const ttApp = !!(envVal(env, 'TIKTOK_CLIENT_KEY') && envVal(env, 'TIKTOK_CLIENT_SECRET'));
  return {
    setup,
    youtube: {
      ready: ytReady,
      state: ytReady ? 'ready' : 'connect',
      action: ytReady ? null : 'setup',
      setup,
      reason: ytReady ? '' : 'Add YOUTUBE_API_KEY in Vercel, then tap Refresh.',
    },
    instagram: ig,
    tiktok: {
      ready: ttReady,
      state: ttReady ? 'ready' : 'connect',
      action: ttReady ? null : (ttApp ? 'tiktok' : 'setup'),
      setup,
      reason: ttReady
        ? ''
        : (ttApp
          ? 'Tap Connect TikTok and sign in as @befalia.'
          : 'Create the TikTok app, add the keys in Vercel, then connect @befalia.'),
    },
  };
}

export function accountConnect(status, account) {
  if (!status || !account) return { ready: false, state: 'connect', action: 'setup', setup: SETUP_PATH, reason: '' };
  if (account.platform === 'youtube') return status.youtube;
  if (account.platform === 'tiktok') return status.tiktok;
  return (status.instagram && status.instagram[account.key]) || status.youtube;
}

async function readJson(fetchImpl, url, opts = {}) {
  const r = await fetchImpl(url, opts);
  let body = null;
  try { body = await r.json(); } catch (e) { body = null; }
  return { ok: !!(r && r.ok), status: (r && r.status) || 0, body };
}

function failSoft(message) {
  return { ok: false, error: message, metrics: null };
}

function dayAndMonth(account, today, metrics, source, recordedAt, note) {
  const base = {
    kind: 'Snapshot', platform: account.platform, account: account.key,
    source, active: true, status: null,
    followers: metrics.followers, reach: metrics.reach, engagement: metrics.engagement, posts: metrics.posts,
    extras: metrics.extras || {},
    note: note || '', hook: '', caption: '', outcome: '', amount: null, currency: null, recordedAt,
    recent: metrics.recent || [],
  };
  const day = Object.assign({}, base, { when: today, grain: 'Day' });
  const month = Object.assign({}, base, { when: today.slice(0, 7) + '-01', grain: 'Month' });
  return [day, month];
}

function hasAnyMetric(m) {
  if (!m) return false;
  if (m.followers != null || m.reach != null || m.engagement != null || m.posts != null) return true;
  return !!(m.extras && Object.keys(m.extras).length);
}

export async function pullYouTube({ env = process.env, fetchImpl = fetch, today, recordedAt } = {}) {
  const key = envVal(env, 'YOUTUBE_API_KEY');
  const account = accountByKey('youtube:' + YT_CHANNEL);
  if (!key) return { ok: true, skipped: true, reason: 'YOUTUBE_API_KEY is not set', snapshots: [], error: '' };
  const day = today || witaDate();
  const at = recordedAt || new Date().toISOString();
  const chUrl = 'https://www.googleapis.com/youtube/v3/channels?part=statistics,contentDetails,snippet&id='
    + encodeURIComponent(YT_CHANNEL) + '&key=' + encodeURIComponent(key);
  const ch = await readJson(fetchImpl, chUrl);
  if (!ch.ok || !ch.body || !Array.isArray(ch.body.items) || !ch.body.items[0]) {
    return { ok: false, skipped: false, reason: '', snapshots: [], error: 'YouTube did not return the channel' };
  }
  const item = ch.body.items[0];
  if (item.id && item.id !== YT_CHANNEL) {
    return { ok: false, skipped: false, reason: '', snapshots: [], error: 'YouTube returned a different channel' };
  }
  const stats = item.statistics || {};
  const hidden = stats.hiddenSubscriberCount === true;
  const followers = hidden ? null : takeInt(stats.subscriberCount);
  const posts = takeInt(stats.videoCount);
  const views = takeInt(stats.viewCount);
  const extras = {};
  if (views != null) extras.views = views;
  const uploads = item.contentDetails && item.contentDetails.relatedPlaylists && item.contentDetails.relatedPlaylists.uploads;
  const recent = [];
  if (uploads) {
    const plUrl = 'https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&maxResults=5&playlistId='
      + encodeURIComponent(uploads) + '&key=' + encodeURIComponent(key);
    const pl = await readJson(fetchImpl, plUrl);
    const ids = ((pl.body && pl.body.items) || []).map((row) => row && row.contentDetails && row.contentDetails.videoId).filter(Boolean);
    if (ids.length) {
      const vUrl = 'https://www.googleapis.com/youtube/v3/videos?part=statistics,snippet&id='
        + encodeURIComponent(ids.join(',')) + '&key=' + encodeURIComponent(key);
      const vids = await readJson(fetchImpl, vUrl);
      for (const v of (vids.body && vids.body.items) || []) {
        const st = (v && v.statistics) || {};
        recent.push({
          id: v.id,
          title: (v.snippet && v.snippet.title) || '',
          published: (v.snippet && v.snippet.publishedAt) || '',
          views: takeInt(st.viewCount),
          likes: takeInt(st.likeCount),
          comments: takeInt(st.commentCount),
        });
      }
    }
  }
  const metrics = { followers, reach: null, engagement: null, posts, extras, recent };
  if (!hasAnyMetric(metrics)) {
    return { ok: false, skipped: false, reason: '', snapshots: [], error: 'YouTube returned no usable counts' };
  }
  const note = recent.length
    ? ('Recent videos: ' + recent.map((v) => (v.title || v.id) + (v.views != null ? ' · ' + v.views + ' views' : '')).join('; ')).slice(0, 500)
    : '';
  return {
    ok: true, skipped: false, reason: '', error: '',
    snapshots: dayAndMonth(account, day, metrics, 'YouTube', at, note),
  };
}

function insightNumber(payload, name) {
  const rows = (payload && payload.data) || [];
  const row = rows.find((r) => r && r.name === name);
  if (!row) return null;
  if (row.total_value && row.total_value.value != null) return takeInt(row.total_value.value);
  if (Array.isArray(row.values) && row.values.length) {
    const last = row.values[row.values.length - 1];
    if (last && last.value != null) return takeInt(last.value);
  }
  return null;
}

async function graphGet(fetchImpl, host, path, token) {
  const url = 'https://' + host + '/' + GRAPH_VERSION + path + (path.indexOf('?') === -1 ? '?' : '&')
    + 'access_token=' + encodeURIComponent(token);
  return readJson(fetchImpl, url, { headers: { Accept: 'application/json' } });
}

async function refreshInstagramToken({ token, env, fetchImpl, now }) {
  if (!token) return { token: '', refreshed: false };
  const ig = await readJson(
    fetchImpl,
    'https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=' + encodeURIComponent(token),
  );
  if (ig.ok && ig.body && ig.body.access_token) {
    const expires = takeInt(ig.body.expires_in);
    return {
      token: String(ig.body.access_token),
      refreshed: true,
      expiresAt: expires != null ? new Date(now.getTime() + expires * 1000).toISOString() : '',
    };
  }
  const appId = envVal(env, 'META_APP_ID');
  const secret = envVal(env, 'META_APP_SECRET');
  if (appId && secret) {
    const fb = await readJson(
      fetchImpl,
      'https://graph.facebook.com/' + GRAPH_VERSION + '/oauth/access_token?grant_type=fb_exchange_token'
        + '&client_id=' + encodeURIComponent(appId)
        + '&client_secret=' + encodeURIComponent(secret)
        + '&fb_exchange_token=' + encodeURIComponent(token),
    );
    if (fb.ok && fb.body && fb.body.access_token && fb.body.access_token !== token) {
      const expires = takeInt(fb.body.expires_in);
      return {
        token: String(fb.body.access_token),
        refreshed: true,
        expiresAt: expires != null ? new Date(now.getTime() + expires * 1000).toISOString() : '',
      };
    }
  }
  return { token, refreshed: false, expiresAt: '' };
}

async function resolveIgUser(fetchImpl, token, account, env) {
  const want = String(account.handle || '').replace(/^@/, '').toLowerCase();
  const override = envVal(env, IG_USER_ENV[account.key]);
  const hosts = ['graph.facebook.com', 'graph.instagram.com'];
  for (const host of hosts) {
    const me = await graphGet(fetchImpl, host, '/me?fields=id,username,followers_count,media_count,instagram_business_account', token);
    if (!me.ok || !me.body) continue;
    if (me.body.instagram_business_account && me.body.instagram_business_account.id) {
      const id = String(me.body.instagram_business_account.id);
      const ig = await graphGet(fetchImpl, 'graph.facebook.com', '/' + encodeURIComponent(id) + '?fields=id,username,followers_count,media_count', token);
      if (ig.ok && ig.body) {
        const username = String(ig.body.username || '').toLowerCase();
        if (username && username !== want) continue;
        return { host: 'graph.facebook.com', id, profile: ig.body };
      }
    }
    const username = String(me.body.username || '').toLowerCase();
    if (username && username !== want) continue;
    if (me.body.followers_count != null || me.body.media_count != null || username === want) {
      return { host, id: String(override || me.body.id), profile: me.body };
    }
  }
  if (override) {
    const ig = await graphGet(fetchImpl, 'graph.facebook.com', '/' + encodeURIComponent(override) + '?fields=id,username,followers_count,media_count', token);
    if (ig.ok && ig.body) {
      const username = String(ig.body.username || '').toLowerCase();
      if (!username || username === want) return { host: 'graph.facebook.com', id: override, profile: ig.body };
    }
  }
  return null;
}

async function pullInstagramAccount({ account, token, env, fetchImpl, today, recordedAt, now }) {
  const refreshed = await refreshInstagramToken({ token, env, fetchImpl, now });
  const live = refreshed.token || token;
  const user = await resolveIgUser(fetchImpl, live, account, env);
  if (!user) return { ...failSoft('Instagram did not recognise ' + account.handle), tokenUpdate: refreshed.refreshed ? refreshed : null };
  const followers = takeInt(user.profile.followers_count);
  const posts = takeInt(user.profile.media_count);
  const metricsWanted = 'reach,accounts_engaged,total_interactions,saves,shares,profile_views';
  let insights = await graphGet(
    fetchImpl, user.host,
    '/' + encodeURIComponent(user.id) + '/insights?metric=' + metricsWanted + '&period=day&metric_type=total_value',
    live,
  );
  if (!insights.ok) {
    insights = await graphGet(
      fetchImpl, user.host,
      '/' + encodeURIComponent(user.id) + '/insights?metric=reach,accounts_engaged&period=day&metric_type=total_value',
      live,
    );
  }
  const payload = insights.ok ? insights.body : { data: [] };
  const extras = {};
  const saves = insightNumber(payload, 'saves');
  const shares = insightNumber(payload, 'shares');
  const visits = insightNumber(payload, 'profile_views');
  if (saves != null) extras.saves = saves;
  if (shares != null) extras.shares = shares;
  if (visits != null) extras.profileVisits = visits;
  const engagement = insightNumber(payload, 'accounts_engaged');
  const interactions = insightNumber(payload, 'total_interactions');
  const metrics = {
    followers,
    reach: insightNumber(payload, 'reach'),
    engagement: engagement != null ? engagement : interactions,
    posts,
    extras,
    recent: [],
  };
  if (!hasAnyMetric(metrics)) {
    return { ...failSoft('Instagram returned no usable counts for ' + account.handle), tokenUpdate: refreshed.refreshed ? refreshed : null };
  }
  return {
    ok: true,
    error: '',
    snapshots: dayAndMonth(account, today, metrics, 'Instagram', recordedAt, ''),
    tokenUpdate: refreshed.refreshed ? { token: live, expiresAt: refreshed.expiresAt, refreshedAt: now.toISOString() } : null,
  };
}

export async function pullInstagram({ env = process.env, vault = {}, fetchImpl = fetch, today, recordedAt, now = new Date() } = {}) {
  const day = today || witaDate(now);
  const at = recordedAt || now.toISOString();
  const snapshots = [];
  const errors = [];
  const tokenUpdates = {};
  let attempted = 0;
  for (const account of ACCOUNTS.filter((a) => a.platform === 'instagram')) {
    const token = igTokenFrom(env, vault, account.key);
    if (!token) continue;
    attempted++;
    try {
      const got = await pullInstagramAccount({ account, token, env, fetchImpl, today: day, recordedAt: at, now });
      if (got.tokenUpdate) tokenUpdates[account.key] = got.tokenUpdate;
      if (got.ok) snapshots.push(...got.snapshots);
      else errors.push({ account: account.key, error: got.error });
    } catch (e) {
      errors.push({ account: account.key, error: 'Instagram did not answer for ' + account.handle });
    }
  }
  return {
    ok: errors.length === 0,
    skipped: attempted === 0,
    reason: attempted === 0 ? 'no Instagram token is set' : '',
    snapshots,
    errors,
    tokenUpdates,
  };
}

async function tiktokTokenRequest(fetchImpl, body) {
  const form = new URLSearchParams(body);
  return readJson(fetchImpl, 'https://open.tiktokapis.com/v2/oauth/token/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: form.toString(),
  });
}

export async function exchangeTikTokCode({ env = process.env, fetchImpl = fetch, code, redirectUri, now = new Date() } = {}) {
  const key = envVal(env, 'TIKTOK_CLIENT_KEY');
  const secret = envVal(env, 'TIKTOK_CLIENT_SECRET');
  if (!key || !secret) return { ok: false, error: 'TikTok app keys are not set in Vercel' };
  if (!code) return { ok: false, error: 'TikTok did not return an authorization code' };
  const got = await tiktokTokenRequest(fetchImpl, {
    client_key: key,
    client_secret: secret,
    code: String(code),
    grant_type: 'authorization_code',
    redirect_uri: redirectUri,
  });
  const body = got.body || {};
  if (!got.ok || !body.access_token || !body.refresh_token) {
    return { ok: false, error: 'TikTok did not issue a token' };
  }
  return { ok: true, tokens: packTikTok(body, now) };
}

function packTikTok(body, now) {
  const accessLife = takeInt(body.expires_in);
  const refreshLife = takeInt(body.refresh_expires_in);
  return {
    access: String(body.access_token),
    refresh: String(body.refresh_token),
    openId: body.open_id ? String(body.open_id) : '',
    scope: body.scope ? String(body.scope) : '',
    expiresAt: accessLife != null ? new Date(now.getTime() + accessLife * 1000).toISOString() : '',
    refreshExpiresAt: refreshLife != null ? new Date(now.getTime() + refreshLife * 1000).toISOString() : '',
    savedAt: now.toISOString(),
  };
}

export async function refreshTikTok({ env = process.env, vault = {}, fetchImpl = fetch, now = new Date() } = {}) {
  const current = vault && vault.tiktok;
  if (!current || !current.refresh) return { ok: true, skipped: true, tokens: current || null };
  const key = envVal(env, 'TIKTOK_CLIENT_KEY');
  const secret = envVal(env, 'TIKTOK_CLIENT_SECRET');
  if (!key || !secret) return { ok: false, skipped: false, error: 'TikTok app keys are not set in Vercel', tokens: current };
  const expires = current.expiresAt ? Date.parse(current.expiresAt) : 0;
  if (expires && expires - now.getTime() > 10 * 60 * 1000 && current.access) {
    return { ok: true, skipped: false, tokens: current, refreshed: false };
  }
  const got = await tiktokTokenRequest(fetchImpl, {
    client_key: key,
    client_secret: secret,
    grant_type: 'refresh_token',
    refresh_token: current.refresh,
  });
  const body = got.body || {};
  if (!got.ok || !body.access_token || !body.refresh_token) {
    return { ok: false, skipped: false, error: 'TikTok token refresh failed. Connect TikTok again.', tokens: current };
  }
  return { ok: true, skipped: false, refreshed: true, tokens: packTikTok(body, now) };
}

export async function pullTikTok({ env = process.env, vault = {}, fetchImpl = fetch, today, recordedAt, now = new Date() } = {}) {
  const account = accountByKey('tiktok:@befalia');
  const refreshed = await refreshTikTok({ env, vault, fetchImpl, now });
  if (refreshed.skipped) return { ok: true, skipped: true, reason: 'TikTok is not connected', snapshots: [], error: '', tokens: null };
  if (!refreshed.ok) return { ok: false, skipped: false, reason: '', snapshots: [], error: refreshed.error, tokens: refreshed.tokens };
  const access = refreshed.tokens && refreshed.tokens.access;
  const info = await readJson(
    fetchImpl,
    'https://open.tiktokapis.com/v2/user/info/?fields=username,follower_count,following_count,likes_count,video_count',
    { headers: { Authorization: 'Bearer ' + access, Accept: 'application/json' } },
  );
  const user = info.body && info.body.data && info.body.data.user;
  if (!info.ok || !user) {
    return { ok: false, skipped: false, reason: '', snapshots: [], error: 'TikTok did not return stats', tokens: refreshed.tokens };
  }
  const username = String(user.username || '').replace(/^@/, '').toLowerCase();
  if (username && username !== 'befalia') {
    return { ok: false, skipped: false, reason: '', snapshots: [], error: 'The connected TikTok account is not @befalia', tokens: refreshed.tokens };
  }
  const extras = {};
  const likes = takeInt(user.likes_count);
  if (likes != null) extras.likes = likes;
  const metrics = {
    followers: takeInt(user.follower_count),
    reach: null,
    engagement: null,
    posts: takeInt(user.video_count),
    extras,
    recent: [],
  };
  if (!hasAnyMetric(metrics)) {
    return { ok: false, skipped: false, reason: '', snapshots: [], error: 'TikTok returned no usable counts', tokens: refreshed.tokens };
  }
  const day = today || witaDate(now);
  const at = recordedAt || now.toISOString();
  return {
    ok: true, skipped: false, reason: '', error: '',
    snapshots: dayAndMonth(account, day, metrics, 'TikTok', at, ''),
    tokens: refreshed.tokens,
  };
}

export function tiktokAuthorizeUrl({ env = process.env, redirectUri, state }) {
  const key = envVal(env, 'TIKTOK_CLIENT_KEY');
  if (!key) return '';
  const q = new URLSearchParams({
    client_key: key,
    response_type: 'code',
    scope: TIKTOK_SCOPES,
    redirect_uri: redirectUri,
    state,
  });
  return 'https://www.tiktok.com/v2/auth/authorize/?' + q.toString();
}

export async function pullPlatforms({ env = process.env, vault = {}, fetchImpl = fetch, now = new Date(), today } = {}) {
  const day = today || witaDate(now);
  const recordedAt = now.toISOString();
  const youtube = await pullYouTube({ env, fetchImpl, today: day, recordedAt });
  const instagram = await pullInstagram({ env, vault, fetchImpl, today: day, recordedAt, now });
  const tiktok = await pullTikTok({ env, vault, fetchImpl, today: day, recordedAt, now });
  const snapshots = [].concat(youtube.snapshots || [], instagram.snapshots || [], tiktok.snapshots || []);
  const errors = [];
  if (youtube.error) errors.push({ account: 'youtube:' + YT_CHANNEL, error: youtube.error });
  for (const e of instagram.errors || []) errors.push(e);
  if (tiktok.error) errors.push({ account: 'tiktok:@befalia', error: tiktok.error });
  const skipped = !!(youtube.skipped && instagram.skipped && tiktok.skipped);
  const nextVault = {
    instagram: Object.assign({}, vault.instagram || {}, instagram.tokenUpdates || {}),
    tiktok: tiktok.tokens || (vault && vault.tiktok) || null,
  };
  return {
    ok: errors.length === 0,
    skipped,
    reason: skipped ? 'no platform credentials are set' : '',
    snapshots,
    errors,
    vault: nextVault,
    youtube,
    instagram,
    tiktok,
  };
}

export function vaultFromPages(pages) {
  const hit = (pages || []).find((p) => p && p.title === VAULT_TITLE);
  return hit || null;
}

export function parseVaultText(text) {
  if (!text) return { instagram: {}, tiktok: null };
  try {
    const j = JSON.parse(text);
    if (!j || typeof j !== 'object') return { instagram: {}, tiktok: null };
    return {
      instagram: j.instagram && typeof j.instagram === 'object' ? j.instagram : {},
      tiktok: j.tiktok && typeof j.tiktok === 'object' ? j.tiktok : null,
    };
  } catch (e) {
    return { instagram: {}, tiktok: null };
  }
}

export function vaultText(vault) {
  return JSON.stringify({
    instagram: (vault && vault.instagram) || {},
    tiktok: (vault && vault.tiktok) || null,
    savedAt: new Date().toISOString(),
  });
}
