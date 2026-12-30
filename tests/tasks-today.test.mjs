/* Today-task filter shape. Run: node tests/tasks-today.test.mjs */
import assert from 'node:assert/strict';
import { buildTodayFilter, todayFilterShapeOk } from '../api/tasks.js';

const schema = {
  Done: { type: 'checkbox' },
  Status: { type: 'select' },
  Date: { type: 'date' },
  '🚨 Urgent': { type: 'checkbox' },
  '⏰ Priority': { type: 'checkbox' },
  'Completed on': { type: 'date' },
};

const filter = buildTodayFilter(schema, '2026-12-30');
assert.equal(todayFilterShapeOk(filter), true);
assert.ok(Array.isArray(filter.or));
assert.equal(filter.or.length, 5);
for (const branch of filter.or) {
  const parts = branch.and || [branch];
  for (const part of parts) {
    assert.equal(typeof part.property, 'string');
    const keys = Object.keys(part).filter((k) => k !== 'property');
    assert.equal(keys.length, 1);
    assert.equal(schema[part.property].type, keys[0]);
    assert.equal(part.title, undefined);
  }
}

const partial = buildTodayFilter({ Done: { type: 'checkbox' }, Status: { type: 'status' } }, '2026-12-30');
assert.equal(todayFilterShapeOk(partial), true);
const partialBranches = partial.or || [partial];
assert.equal(partialBranches.some((branch) => (branch.and || [branch]).some((part) => part.property === 'Date')), false);

console.log('tasks today filter tests passed');
