/* ChamberDesk — the live store: Firebase Auth + Cloud Firestore.
 *
 * Layout (see firestore.rules, which enforces it):
 *   clinics/{clinicId}                 public profile the booking page reads; ownerUids lists
 *                                      the accounts that run the clinic
 *   clinics/{clinicId}/bookings/{id}   anyone may create a 'new' web booking; staff do the rest
 *   clinics/{clinicId}/patients/{id}   staff only; visits and payments live inside the patient
 *   clinics/{clinicId}/log/{key}       staff only; which follow-ups were sent, skipped, snoozed
 *   users/{uid}                        { clinicId } so a signed-in account finds its clinic
 *
 * The adapter takes the SDK functions as an argument (makeFirebaseStore), so
 * tools/store-firebase.test.js can run it against an in-memory fake. */

const SDK = '12.18.0';

export async function openFirebaseStore(config) {
  const base = `https://www.gstatic.com/firebasejs/${SDK}/`;
  const [app, fs, auth] = await Promise.all([
    import(base + 'firebase-app.js'), import(base + 'firebase-firestore.js'), import(base + 'firebase-auth.js'),
  ]);
  return makeFirebaseStore(Object.assign({}, app, fs, auth), config);
}

/* Firestore refuses undefined values; Timestamps come back as objects. */
const plain = (o) => JSON.parse(JSON.stringify(o, (k, v) => (v === undefined ? null : v)));
function fromDoc(snap) {
  const d = snap.data() || {};
  if (d.createdAt && typeof d.createdAt.toDate === 'function') d.createdAt = d.createdAt.toDate().toISOString();
  return Object.assign({}, d, { id: snap.id });
}
const withoutId = (o) => { const c = plain(o); delete c.id; return c; };

export function makeFirebaseStore(fb, config) {
  const app = fb.initializeApp(config);
  const db = fb.getFirestore(app);
  const auth = fb.getAuth(app);
  const clinicRef = (cid) => fb.doc(db, 'clinics', cid);
  const sub = (cid, name, id) => fb.doc(db, 'clinics', cid, name, id);
  const list = async (cid, name) => (await fb.getDocs(fb.collection(db, 'clinics', cid, name))).docs.map(fromDoc);

  const store = {
    mode: 'live',
    user: null,
    ready() {
      return new Promise((resolve) => {
        const stop = fb.onAuthStateChanged(auth, (u) => { store.user = u || null; stop(); resolve(store.user); });
      });
    },
    async signIn(email, password) {
      const cred = await fb.signInWithEmailAndPassword(auth, email, password);
      store.user = cred.user; return cred.user;
    },
    async signOut() { await fb.signOut(auth); store.user = null; },
    async resetPassword(email) { await fb.sendPasswordResetEmail(auth, email); },

    async myClinicId() {
      if (!store.user) return null;
      const s = await fb.getDoc(fb.doc(db, 'users', store.user.uid));
      return s.exists() ? (s.data().clinicId || null) : null;
    },
    /* First sign-in of a new clinic: the clinic and the account's pointer in one batch. */
    async createClinic(cid, data) {
      const uid = store.user && store.user.uid;
      if (!uid) throw new Error('not-signed-in');
      const batch = fb.writeBatch(db);
      batch.set(clinicRef(cid), Object.assign(withoutId(data), { ownerUids: [uid], plan: 'starter' }));
      batch.set(fb.doc(db, 'users', uid), { clinicId: cid });
      await batch.commit();
      return cid;
    },

    async getClinic(cid) {
      const s = await fb.getDoc(clinicRef(cid));
      return s.exists() ? fromDoc(s) : null;
    },
    /* ownerUids and plan are left as they are: the rules refuse any change to them. */
    async saveClinic(cid, data) {
      const c = withoutId(data); delete c.ownerUids; delete c.plan;
      await fb.setDoc(clinicRef(cid), c, { merge: true });
    },

    async createBooking(cid, b) {
      const ref = fb.doc(fb.collection(db, 'clinics', cid, 'bookings'));
      const data = withoutId(b); delete data.createdAt;
      data.createdAt = fb.serverTimestamp();
      await fb.setDoc(ref, data);
      return ref.id;
    },
    listBookings: (cid) => list(cid, 'bookings'),
    async saveBooking(cid, b) {
      const data = withoutId(b); delete data.createdAt;
      await fb.setDoc(sub(cid, 'bookings', b.id), data, { merge: true });
    },

    listPatients: (cid) => list(cid, 'patients'),
    async savePatient(cid, p) { await fb.setDoc(sub(cid, 'patients', p.id), withoutId(p)); },
    async deletePatient(cid, id) { await fb.deleteDoc(sub(cid, 'patients', id)); },

    async getLog(cid) {
      const out = {};
      (await list(cid, 'log')).forEach((e) => { const k = e.key || e.id; delete e.id; out[k] = e; });
      return out;
    },
    async setLog(cid, key, entry) {
      const ref = sub(cid, 'log', key.replace(/\//g, '_'));
      if (entry) await fb.setDoc(ref, Object.assign(plain(entry), { key }));
      else await fb.deleteDoc(ref);
    },
  };
  return store;
}
