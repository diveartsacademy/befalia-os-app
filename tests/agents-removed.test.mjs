/* The Agents tab was a static org chart. Run: node tests/agents-removed.test.mjs */
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const sw = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

assert.equal(html.includes('tab-agents'), false);
assert.equal(html.includes('Agent Control Center'), false);
assert.equal(html.includes('buildAgents'), false);
assert.equal(html.includes('Talk to Pearl'), false);
assert.equal(html.includes('Identity files'), false);
assert.match(html, /\['tab-social','Social'\]/);
assert.match(html, /id="tab-social"/);
assert.match(html, /id="tab-kitchen"/);
assert.match(html, /id="tab-business"/);
assert.match(html, /id="tab-finance"/);
assert.match(sw, /befalia-os-v70/);
assert.match(sw, /build\.json/);
assert.match(sw, /url\.origin !== self\.location\.origin/);
assert.equal(sw.includes('agent'), false);

console.log('agents tab removed');
