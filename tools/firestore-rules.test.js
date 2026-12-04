/* Tests for app/firestore.rules against the Firestore emulator.
 *
 * Needs firebase-tools, @firebase/rules-unit-testing and firebase installed somewhere on
 * NODE_PATH, and Java. Run from the repository root:
 *   npx firebase emulators:exec --only firestore --project demo-chamberdesk \
 *     "node tools/firestore-rules.test.js" */
'use strict';
const fs = require('fs');
const path = require('path');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, serverTimestamp, writeBatch } = require('firebase/firestore');

let fail = 0;
async function check(label, promise, shouldPass) {
  try { await (shouldPass ? assertSucceeds(promise) : assertFails(promise)); console.log('  PASS  ' + label); }
  catch (e) { fail++; console.log('  FAIL  ' + label + '\n          ' + String(e.message || e).split('\n')[0]); }
}
const allow = (l, p) => check(l, p, true);
const deny = (l, p) => check(l, p, false);

(async () => {
  const env = await initializeTestEnvironment({
    projectId: 'demo-chamberdesk',
    firestore: { rules: fs.readFileSync(path.join(__dirname, '../app/firestore.rules'), 'utf8') },
  });
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'clinics/c1'), { name: 'ক্লিনিক ১', ownerUids: ['u1'], plan: 'starter', services: [] });
    await setDoc(doc(db, 'clinics/c2'), { name: 'ক্লিনিক ২', ownerUids: ['u2'], plan: 'pro' });
    await setDoc(doc(db, 'clinics/c1/patients/p1'), { name: 'রোগী', phone: '8801712345678' });
    await setDoc(doc(db, 'clinics/c1/bookings/b1'), { name: 'রোগী', status: 'new' });
    await setDoc(doc(db, 'users/u1'), { clinicId: 'c1' });
  });
  const anon = env.unauthenticatedContext().firestore();
  const u1 = env.authenticatedContext('u1').firestore();
  const u2 = env.authenticatedContext('u2').firestore();
  const u3 = env.authenticatedContext('u3').firestore();
  const web = (o) => Object.assign({ name: 'রহিম উদ্দিন', phone: '8801712345678', service: 'স্কেলিং', date: '2026-12-11', time: '10:30', note: '', status: 'new', source: 'web', lang: 'bn', createdAt: serverTimestamp() }, o || {});

  console.log('--- the public');
  await allow('can read a clinic profile (booking page)', getDoc(doc(anon, 'clinics/c1')));
  await deny('cannot list every clinic', getDocs(collection(anon, 'clinics')));
  await allow('can send a web booking', setDoc(doc(anon, 'clinics/c1/bookings/w1'), web()));
  await allow('…without the optional time, note and lang', setDoc(doc(anon, 'clinics/c1/bookings/w2'), (() => { const b = web(); delete b.time; delete b.note; delete b.lang; return b; })()));
  await deny('…but not with an extra field', setDoc(doc(anon, 'clinics/c1/bookings/w3'), web({ patientId: 'p1' })));
  await deny('…nor already confirmed', setDoc(doc(anon, 'clinics/c1/bookings/w4'), web({ status: 'confirmed' })));
  await deny('…nor with a bad phone number', setDoc(doc(anon, 'clinics/c1/bookings/w5'), web({ phone: '12345' })));
  await deny('…nor with its own timestamp', setDoc(doc(anon, 'clinics/c1/bookings/w6'), web({ createdAt: new Date() })));
  await deny('…nor a 5,000-character name', setDoc(doc(anon, 'clinics/c1/bookings/w7'), web({ name: 'x'.repeat(5000) })));
  await deny('…nor for a clinic that does not exist', setDoc(doc(anon, 'clinics/nope/bookings/w8'), web()));
  await deny('cannot read bookings', getDoc(doc(anon, 'clinics/c1/bookings/b1')));
  await deny('cannot change a booking', updateDoc(doc(anon, 'clinics/c1/bookings/w1'), { status: 'cancelled' }));
  await deny('cannot read patients', getDoc(doc(anon, 'clinics/c1/patients/p1')));
  await deny('cannot change a clinic', updateDoc(doc(anon, 'clinics/c1'), { name: 'hacked' }));

  console.log('--- the clinic\'s own staff (u1)');
  await allow('read and write patients', setDoc(doc(u1, 'clinics/c1/patients/p2'), { name: 'নতুন', visits: [] }));
  await allow('read bookings', getDocs(collection(u1, 'clinics/c1/bookings')));
  await allow('confirm a booking', updateDoc(doc(u1, 'clinics/c1/bookings/w1'), { status: 'confirmed', patientId: 'p1' }));
  await allow('add a manual appointment', setDoc(doc(u1, 'clinics/c1/bookings/m1'), { name: 'ক', status: 'confirmed', source: 'manual' }));
  await allow('write the follow-up log', setDoc(doc(u1, 'clinics/c1/log/recall:p1:2026-06-01'), { status: 'done', at: '2026-12-10' }));
  await allow('change the clinic\'s settings', updateDoc(doc(u1, 'clinics/c1'), { name: 'নতুন নাম', color: '#123456' }));
  await deny('cannot add someone to ownerUids', updateDoc(doc(u1, 'clinics/c1'), { ownerUids: ['u1', 'u9'] }));
  await deny('cannot upgrade its own plan', updateDoc(doc(u1, 'clinics/c1'), { plan: 'pro' }));
  await deny('cannot delete the clinic', deleteDoc(doc(u1, 'clinics/c1')));
  await allow('reads its own pointer', getDoc(doc(u1, 'users/u1')));

  console.log('--- another clinic\'s account (u2)');
  await deny('cannot read clinic 1\'s patients', getDoc(doc(u2, 'clinics/c1/patients/p1')));
  await deny('cannot read clinic 1\'s bookings', getDocs(collection(u2, 'clinics/c1/bookings')));
  await deny('cannot write clinic 1\'s log', setDoc(doc(u2, 'clinics/c1/log/x'), { status: 'done' }));
  await deny('cannot change clinic 1', updateDoc(doc(u2, 'clinics/c1'), { name: 'x' }));
  await deny('cannot read u1\'s pointer', getDoc(doc(u2, 'users/u1')));
  await deny('cannot point itself at clinic 1', setDoc(doc(u2, 'users/u2'), { clinicId: 'c1' }));

  console.log('--- a new clinic account setting up (u3)');
  const setup = (cid, data, ptr) => { const b = writeBatch(u3); b.set(doc(u3, 'clinics/' + cid), data); b.set(doc(u3, 'users/u3'), { clinicId: ptr || cid }); return b.commit(); };
  await deny('cannot take an existing clinic id', setup('c1', { name: 'x', ownerUids: ['u3'], plan: 'starter' }));
  await deny('cannot start on a paid plan', setup('clinic-3', { name: 'x', ownerUids: ['u3'], plan: 'pro' }));
  await deny('cannot add other owners', setup('clinic-3', { name: 'x', ownerUids: ['u3', 'u1'], plan: 'starter' }));
  await deny('cannot use a bad id', setup('C 3!', { name: 'x', ownerUids: ['u3'], plan: 'starter' }));
  await deny('pointer must name the clinic it owns', setup('clinic-3', { name: 'x', ownerUids: ['u3'], plan: 'starter' }, 'c1'));
  await allow('creates its clinic and pointer together', setup('clinic-3', { name: 'ক্লিনিক ৩', ownerUids: ['u3'], plan: 'starter', services: [] }));
  await allow('then runs it', setDoc(doc(u3, 'clinics/clinic-3/patients/p1'), { name: 'রোগী' }));

  console.log('--- the app\'s own live-mode code (store-firebase.js + the real SDK) through these rules');
  const CD = require('../app/core.js');
  const { makeFirebaseStore } = await import('../app/store-firebase.js');
  const fsSdk = require('firebase/firestore');
  const storeAs = (uid) => {
    const db = uid ? env.authenticatedContext(uid).firestore() : env.unauthenticatedContext().firestore();
    const user = uid ? { uid, email: uid + '@test' } : null;
    return makeFirebaseStore(Object.assign({}, fsSdk, {
      initializeApp: () => ({}), getFirestore: () => db, getAuth: () => ({}),
      onAuthStateChanged: (a, cb) => { setTimeout(() => cb(user)); return () => {}; },
      signInWithEmailAndPassword: async () => ({ user }), signOut: async () => {}, sendPasswordResetEmail: async () => {},
    }), {});
  };
  const owner = storeAs('u7'), patient = storeAs(null);
  await owner.ready();
  await allow('setup screen creates the clinic', owner.createClinic('smile-7', Object.assign(CD.defaultClinic('smile-7'), { name: 'স্মাইল ৭', whatsapp: '8801712345678' })));
  await allow('…and finds it again after sign-in', owner.myClinicId().then((id) => { if (id !== 'smile-7') throw new Error('got ' + id); }));
  const clinic7 = CD.withDefaults(await patient.getClinic('smile-7'));
  const t = CD.today(), day = CD.openDays(clinic7, CD.addDays(t, 1), 1)[0];
  const bk = CD.checkBooking({ name: 'রহিম', phone: '01812-345678', service: clinic7.services[0].name, date: day, time: CD.slots(clinic7, day)[0] }, clinic7, new Date());
  await allow('booking page: a patient books', patient.createBooking('smile-7', bk.data));
  await deny('booking page: a patient cannot read bookings', patient.listBookings('smile-7'));
  const list7 = await owner.listBookings('smile-7');
  await allow('dashboard: confirm the booking', owner.saveBooking('smile-7', Object.assign({}, list7[0], { status: 'confirmed', patientId: 'p1' })));
  await allow('dashboard: save a patient with a visit', owner.savePatient('smile-7', { id: 'p1', name: 'রহিম', phone: '8801812345678', visits: [{ id: 'v1', date: t, service: 'x', total: 1000, paid: 500 }], payments: [] }));
  await allow('dashboard: mark a follow-up sent', owner.setLog('smile-7', 'due:p1:' + t, { status: 'done', at: t, type: 'due' }));
  await allow('dashboard: read the log back', owner.getLog('smile-7').then((l) => { if (!l['due:p1:' + t]) throw new Error('missing'); }));
  await allow('dashboard: save settings (owner list and plan in memory are not sent)', owner.saveClinic('smile-7', Object.assign({}, clinic7, { color: '#7C3AED', ownerUids: ['u7', 'intruder'], plan: 'pro' })));
  const after = await patient.getClinic('smile-7');
  await allow('…so the owner list and plan are unchanged', Promise.resolve().then(() => { if (JSON.stringify(after.ownerUids) !== '["u7"]' || after.plan !== 'starter' || after.color !== '#7C3AED') throw new Error(JSON.stringify(after)); }));
  await deny('another clinic cannot read these patients', storeAs('u2').listPatients('smile-7'));

  await env.cleanup();
  console.log(fail ? `\n${fail} FAILED` : '\nall passed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
