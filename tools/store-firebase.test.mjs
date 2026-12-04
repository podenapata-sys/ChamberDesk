/* Tests for app/store-firebase.js against an in-memory fake of the Firebase SDK.
 * Checks the documents the adapter writes (paths, fields, what it must never send),
 * not Firebase itself or the security rules.
 *   node tools/store-firebase.test.mjs */
import { makeFirebaseStore } from '../app/store-firebase.js';

let fail = 0;
const ok = (label, got, want) => {
  const pass = JSON.stringify(got) === JSON.stringify(want);
  if (!pass) fail++;
  console.log((pass ? '  PASS  ' : '  FAIL  ') + label + (pass ? '' : `\n          got  ${JSON.stringify(got)}\n          want ${JSON.stringify(want)}`));
};

function fakeFirebase() {
  const docs = new Map();           // path → data
  const writes = [];
  let auto = 0, user = null;
  const SERVER_TS = { __serverTimestamp: true };
  const stamp = (data) => {
    const out = {};
    for (const [k, v] of Object.entries(data)) out[k] = v === SERVER_TS ? { toDate: () => new Date('2026-12-10T05:00:00Z') } : v;
    return out;
  };
  const snap = (path) => ({ id: path.split('/').pop(), exists: () => docs.has(path), data: () => (docs.has(path) ? { ...docs.get(path) } : undefined) });
  const write = (ref, data, opts) => {
    writes.push({ path: ref.path, data, merge: !!(opts && opts.merge) });
    docs.set(ref.path, opts && opts.merge ? { ...(docs.get(ref.path) || {}), ...stamp(data) } : stamp(data));
  };
  const fb = {
    initializeApp: (cfg) => ({ cfg }),
    getFirestore: () => ({}),
    getAuth: () => ({}),
    collection: (db, ...seg) => ({ kind: 'col', path: seg.join('/') }),
    doc: (first, ...seg) => (first && first.kind === 'col'
      ? { path: first.path + '/auto' + (++auto), id: 'auto' + auto }
      : { path: seg.join('/'), id: seg[seg.length - 1] }),
    getDoc: async (ref) => snap(ref.path),
    getDocs: async (col) => ({ docs: [...docs.keys()].filter((p) => p.startsWith(col.path + '/') && p.split('/').length === col.path.split('/').length + 1).map(snap) }),
    setDoc: async (ref, data, opts) => write(ref, data, opts),
    deleteDoc: async (ref) => { docs.delete(ref.path); writes.push({ path: ref.path, deleted: true }); },
    serverTimestamp: () => SERVER_TS,
    writeBatch: () => { const ops = []; return { set: (ref, data) => ops.push([ref, data]), commit: async () => ops.forEach(([r, d]) => write(r, d)) }; },
    onAuthStateChanged: (auth, cb) => { setTimeout(() => cb(user), 0); return () => {}; },
    signInWithEmailAndPassword: async (auth, email) => { user = { uid: 'u1', email }; return { user }; },
    signOut: async () => { user = null; },
    sendPasswordResetEmail: async () => {},
  };
  return { fb, docs, writes };
}

const { fb, docs, writes } = fakeFirebase();
const store = makeFirebaseStore(fb, { projectId: 'test' });

ok('no one signed in at first', await store.ready(), null);
await store.signIn('clinic@example.com', 'pw');
ok('no clinic yet for a new account', await store.myClinicId(), null);

await store.createClinic('smile-dental', { id: 'smile-dental', name: 'স্মাইল', ownerUids: ['someone-else'], plan: 'pro', services: [] });
ok('clinic created with this account as the only owner, on the starter plan',
  [docs.get('clinics/smile-dental').ownerUids, docs.get('clinics/smile-dental').plan, 'id' in docs.get('clinics/smile-dental')], [['u1'], 'starter', false]);
ok('the account points at its clinic', docs.get('users/u1'), { clinicId: 'smile-dental' });
ok('myClinicId finds it', await store.myClinicId(), 'smile-dental');

await store.saveClinic('smile-dental', { id: 'smile-dental', name: 'স্মাইল ডেন্টাল', ownerUids: ['attacker'], plan: 'pro', color: '#123456' });
const last = writes[writes.length - 1];
ok('settings save never sends ownerUids or plan, and merges', [Object.keys(last.data).sort(), last.merge], [['color', 'name'], true]);
ok('…so the owner list is untouched', docs.get('clinics/smile-dental').ownerUids, ['u1']);

const id = await store.createBooking('smile-dental', { name: 'রহিম', phone: '8801712345678', service: 'স্কেলিং', date: '2026-12-11', time: '10:00', note: '', status: 'new', source: 'web', lang: 'bn', createdAt: 'client-time', id: 'x' });
const bw = writes[writes.length - 1];
ok('web booking: server timestamp, no id field, no client time', [bw.data.createdAt.__serverTimestamp, 'id' in bw.data, bw.path], [true, false, 'clinics/smile-dental/bookings/' + id]);
const list = await store.listBookings('smile-dental');
ok('bookings come back with id and an ISO createdAt', [list.length, list[0].id, list[0].createdAt], [1, id, '2026-12-10T05:00:00.000Z']);
await store.saveBooking('smile-dental', Object.assign({}, list[0], { status: 'confirmed', extra: undefined }));
const saved = docs.get('clinics/smile-dental/bookings/' + id);
ok('confirming keeps the original timestamp and stores no undefined', [saved.status, typeof saved.createdAt.toDate, 'extra' in saved && saved.extra], ['confirmed', 'function', null]);

await store.savePatient('smile-dental', { id: 'p1', name: 'রহিম', visits: [{ id: 'v1', total: 100, paid: 50 }] });
ok('patient stored under the clinic, without its id field', [docs.has('clinics/smile-dental/patients/p1'), 'id' in docs.get('clinics/smile-dental/patients/p1')], [true, false]);
ok('patients list back with ids', (await store.listPatients('smile-dental')).map((p) => p.id), ['p1']);
await store.deletePatient('smile-dental', 'p1');
ok('patient deleted', docs.has('clinics/smile-dental/patients/p1'), false);

await store.setLog('smile-dental', 'recall:p1:2026-06-01', { status: 'done', at: '2026-12-10' });
await store.setLog('smile-dental', 'odd/key', { status: 'skipped', at: '2026-12-10' });
const lg = await store.getLog('smile-dental');
ok('log read back by its original keys', Object.keys(lg).sort(), ['odd/key', 'recall:p1:2026-06-01']);
ok('a slash in a key never makes a sub-path', docs.has('clinics/smile-dental/log/odd_key'), true);
await store.setLog('smile-dental', 'recall:p1:2026-06-01', null);
ok('undo removes the log entry', Object.keys(await store.getLog('smile-dental')), ['odd/key']);

console.log(fail ? `\n${fail} FAILED` : '\nall passed');
process.exit(fail ? 1 : 0);
