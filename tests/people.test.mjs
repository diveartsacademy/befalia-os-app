/* Relationship people profiles. Run: node tests/people.test.mjs
   Names here are invented. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const panel = fs.readFileSync(new URL('../people-panel.js', import.meta.url), 'utf8');
const chat = fs.readFileSync(new URL('../chat-panel.js', import.meta.url), 'utf8');
const relate = fs.readFileSync(new URL('../relate-panel.js', import.meta.url), 'utf8');
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const sw = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

assert.match(html, /id="people-root"/);
assert.match(html, /people-panel\.js/);
assert.match(html, /peopleOpen/);
assert.equal(html.includes('id="chat-root"'), false);
assert.equal(html.includes('id="relate-root"'), false);
assert.match(sw, /people-panel\.js/);
assert.match(panel, /Chat Report/);
assert.match(panel, /Problem Solver/);
assert.match(panel, /Pet/);
assert.match(chat, /chatOpenFor/);
assert.match(chat, /screenshots/);
assert.match(relate, /relateOpenFor/);
assert.equal(panel.includes('console.'), false);
assert.equal(/sk-ant-|ntn_|secret_/.test(panel), false);

const ctx = {
  window: {},
  document: {
    getElementById() { return null; },
    createElement() { return { style: {}, setAttribute() {}, appendChild() {} }; },
    head: { appendChild() {} },
  },
};
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(panel, ctx);
const list = ctx.window.__peoplePreview({
  screen: 'list', loaded: true, people: [{ id: 'abc', name: 'Alex', relation: 'Love', icon: '💗' }], archived: [],
});
assert.match(list, /Your people/);
assert.match(list, /Alex/);
assert.match(list, /Add a person/);
const profile = ctx.window.__peoplePreview({
  screen: 'profile',
  person: { id: 'abc', name: 'Alex', relation: 'Love', url: 'https://www.notion.so/abc' },
  nameDraft: 'Alex', relationDraft: 'Love', notesDraft: 'Likes direct plans.',
});
assert.match(profile, /Notes and context/);
assert.match(profile, /chat-root/);
assert.match(profile, /relate-root/);
assert.match(profile, /Save profile/);

console.log('people tests passed');
