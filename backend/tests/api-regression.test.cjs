const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
const db = require('../src/config/supabase');
const env = require('../src/config/env');
const { resetPassword } = require('../src/controllers/passwordRecovery');
const { discardUploadedPhotos, cleanArchivedPhotos } = require('../src/services/storageService');
const { getAllComplaints } = require('../src/controllers/adminController');

function invoke(handler, req) {
  return new Promise((resolve, reject) => {
    const response = { status() { return this; }, set() { return this; }, json: resolve };
    handler(req, response, reject);
  });
}

test('reset accepts a short backup, legacy backup and temporary code', async t => {
  for (const [code, temporary] of [
    ['TABCDEFGH2',false], ['B-1234-5678-9ABC-DEF0-1234-5678-9ABC-DEF0',false],
    ['T-1234-5678-9ABC',true],
  ]) {
    const digest = createHmac('sha256',env.jwtSecret).update('urbanbuddy-recovery:' + code).digest('hex');
    let consumed = false;
    const rpc = t.mock.method(db, 'rpc', (name, args) => {
      if (name === 'reserve_login_attempt') return { single: async () => ({ data: {wait_seconds:0} }) };
      assert.equal(name,'consume_account_code');
      assert.equal(args.p_temporary,temporary);
      assert.equal(args.p_digest,digest);
      consumed = true;
      return Promise.resolve({ data:true });
    });
    await invoke(resetPassword,{ body:{ email:'fixture@example.invalid', code:code.toLowerCase(), password:'fixture' } });
    assert.ok(consumed);
    rpc.mock.restore();
  }
});

test('rolled-back uploads stay queued across a storage outage', async t => {
  const queued = new Set();
  let offline = true;
  t.mock.method(db,'from',() => ({
    upsert: async rows => { rows.forEach(row => queued.add(row.photo)); return {}; },
    delete: () => ({ in: async (_,photos) => { photos.forEach(photo => queued.delete(photo)); return {}; } }),
  }));
  t.mock.method(db,'rpc',async () => ({ data:Array.from(queued, photo => ({photo})) }));
  t.mock.method(db.storage,'from',() => ({ remove: async () => ({error:offline ? Error('offline') : null}) }));
  const photo = 'storage:urbanbuddy-complaint-photos/fixture.jpg';
  await discardUploadedPhotos([photo]);
  assert.ok(queued.has(photo));
  offline = false;
  await cleanArchivedPhotos();
  assert.equal(queued.size,0);
});

test('a pending report behind 1,005 resolved reports remains in the review queue', async t => {
  const reports = Array.from({length:1006}, (_,id) => ({
    id, community_id:'community', status:id === 0 ? 'Pending' : 'Resolved', created_at:id,
  }));
  t.mock.method(db,'from',table => {
    if (table === 'users') {
      const user = { select:() => user, eq:() => user, maybeSingle:async () => ({data:{community_id:'community'}}) };
      return user;
    }
    let rows = reports.slice();
    const query = {
      select:() => query,
      eq:(key,value) => { rows = rows.filter(row => row[key] === value); return query; },
      order:() => { rows.sort((a,b) => b.id-a.id); return query; },
      range:async (start,end) => ({ data:rows.slice(start,end+1) }),
    };
    return query;
  });
  const read = query => invoke(getAllComplaints,{user:{id:'admin'},query});
  const pending = await read({status:'Pending',page:'1'});
  assert.deepEqual(pending.data.map(row => row.id),[0]);
  const first = await read({page:'1'});
  const second = await read({page:'2'});
  assert.equal(first.data.length,20);
  assert.ok(first.hasMore);
  assert.equal(second.data[0].id,985);
});

test('one complaint page signs distinct uncached photos together and preserves order', async t => {
  const { mapComplaints } = require('../src/controllers/complaintController');
  const keys = ['batch-a.png', 'batch-b.png'];
  const stored = keys.map(key => 'storage:urbanbuddy-complaint-photos/' + key);
  const rows = [{ image_urls: stored }, { image_urls: [stored[1], '/uploads/local.png'] }];
  let calls = 0;
  t.mock.method(db.storage, 'from', () => ({
    createSignedUrls: async paths => {
      calls++;
      assert.deepEqual(paths, keys);
      return { data: paths.map(path => ({ path, signedUrl: '/signed/' + path })).reverse() };
    },
  }));
  for (let repeat = 0; repeat < 2; repeat++) {
    const page = await mapComplaints(rows);
    assert.deepEqual(page.map(row => row.imageUrls), [
      ['/signed/batch-a.png', '/signed/batch-b.png'], ['/signed/batch-b.png', '/uploads/local.png'],
    ]);
  }
  assert.equal(calls, 1);
});

test('an unavailable login limiter gives retry guidance without looking up the account', async t => {
  const { login } = require('../src/controllers/authController');
  t.mock.method(db, 'rpc', () => ({ single: async () => ({ error: { message: 'upstream unavailable' } }) }));
  t.mock.method(db, 'from', () => assert.fail('password lookup must wait for the limiter'));
  const headers = {};
  let status;
  const result = await new Promise((resolve, reject) => {
    const res = {
      set(k, v) { headers[k] = v; return this; },
      status(code) { status = code; return this; },
      json: resolve,
    };
    login({ body: { email: 'fixture@example.invalid', password: 'fixture' } }, res, reject);
  });
  assert.equal(status, 503);
  assert.equal(headers['Retry-After'], '30');
  assert.equal(headers['Cache-Control'], 'no-store');
  assert.match(result.message, /try again in 30 seconds/i);
});
