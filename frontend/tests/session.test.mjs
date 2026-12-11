import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldExpireSession } from '../src/utils/session.ts';

test('only a protected rejection for the current session signs the member out', () => {
  assert.equal(shouldExpireSession(401, '/users/profile', 'Bearer current', 'current'), true);
  assert.equal(shouldExpireSession(401, '/users/profile', 'Bearer old', 'current'), false);
  assert.equal(shouldExpireSession(401, '/auth/login', 'Bearer current', 'current'), false);
  assert.equal(shouldExpireSession(503, '/users/profile', 'Bearer current', 'current'), false);
});

test('focus and timer refreshes let a slow updates request finish', async () => {
  const { startRefresh } = await import('../src/utils/startRefresh.ts');
  const active = { current: null };
  const slow = Promise.withResolvers();
  const pending = startRefresh(active, () => slow.promise);
  const first = active.current;
  await startRefresh(active, () => assert.fail('duplicate refresh'));
  assert.equal(first.signal.aborted, false);
  slow.resolve();
  await pending;
  let refreshed = false;
  await startRefresh(active, async () => { refreshed = true; });
  assert.ok(refreshed);
});
