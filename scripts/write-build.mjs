import fs from 'node:fs';

const build = String(process.env.VERCEL_GIT_COMMIT_SHA || process.env.BUILD_ID || 'dev').slice(0, 7);
fs.writeFileSync(new URL('../build.json', import.meta.url), JSON.stringify({ build }) + '\n');
console.log('build', build);
