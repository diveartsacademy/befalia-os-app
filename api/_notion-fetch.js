// One Notion gate for this server instance. Notion allows about 3 requests
// a second. Kitchen, Home, To-Do and the other desks share this queue so a
// page load cannot open a burst of parallel calls.
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let active = 0;
let nextAt = 0;
const waiting = [];

function gapMs() {
  if (process.env.NOTION_MIN_GAP_MS != null && process.env.NOTION_MIN_GAP_MS !== '') {
    return Math.max(0, Number(process.env.NOTION_MIN_GAP_MS) || 0);
  }
  return process.env.VERCEL ? 360 : 0;
}

function maxConcurrent() {
  if (process.env.NOTION_MAX_CONCURRENT != null && process.env.NOTION_MAX_CONCURRENT !== '') {
    return Math.max(1, Number(process.env.NOTION_MAX_CONCURRENT) || 1);
  }
  return process.env.VERCEL ? 2 : 8;
}

function pump() {
  while (active < maxConcurrent() && waiting.length) {
    const job = waiting.shift();
    const wait = Math.max(0, nextAt - Date.now());
    nextAt = Date.now() + wait + gapMs();
    active += 1;
    sleep(wait).then(job.run, job.run);
  }
}

function acquire() {
  return new Promise((resolve) => {
    waiting.push({ run: resolve });
    pump();
  });
}

function release() {
  active = Math.max(0, active - 1);
  pump();
}

function retryWait(res, attempt) {
  const header = Number(res && res.headers && res.headers.get('retry-after'));
  if (Number.isFinite(header) && header > 0) return Math.min(30, header) * 1000;
  return Math.min(8000, 500 * (2 ** attempt));
}

export async function notionFetch(url, init = {}) {
  await acquire();
  try {
    let last = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      last = await fetch(url, init);
      if (last.status !== 429) return last;
      if (attempt === 3) return last;
      await sleep(retryWait(last, attempt));
    }
    return last;
  } finally {
    release();
  }
}
