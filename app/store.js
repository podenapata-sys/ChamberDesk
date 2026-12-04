/* ChamberDesk — where the data lives.
 *
 * Two interchangeable stores with the same async methods:
 *   demo  everything in this browser's localStorage, with a sample clinic ("demo") filled in.
 *         Used for sales demos and when no Firebase project is configured.
 *   live  Firebase (Firestore + Auth), one document tree per clinic. See store-firebase.js.
 *
 * CDStore.open() picks one: live when config.js carries a Firebase config, unless the
 * page address has ?demo. */
(function () {
  'use strict';
  const KEY = 'cd_demo_v1';
  const clone = (o) => JSON.parse(JSON.stringify(o === undefined ? null : o));

  function read() {
    try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && s.clinics) return s; } catch (e) { /* blocked or corrupt */ }
    return null;
  }
  let memory = null;   // used when localStorage is blocked (private windows), so the demo still runs
  /* The sample data is dated around today, so it is laid out again each new day: a demo shown
     next week still has an appointment tomorrow and a check-in due today. */
  function load() {
    const s = read() || memory;
    if (s && s.seededOn === CD.today()) return s;
    const fresh = seed(); save(fresh); return fresh;
  }
  function save(s) { memory = s; try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* memory only */ } }

  /* Sample clinic with records dated around today, so every kind of follow-up shows up. */
  function seed() {
    const t = CD.today(), d = (n) => CD.addDays(t, n);
    const c = CD.defaultClinic('demo');
    const vendor = CD.normPhone(window.CD_CONFIG && CD_CONFIG.vendorWhatsApp) || '';
    Object.assign(c, {
      name: 'নমুনা ডেন্টাল কেয়ার', nameEn: 'Sample Dental Care', color: '#0F5FD7',
      // the demo clinic's own number is Future Stack's, so a prospect trying the booking page
      // messages you, not a stranger who happens to own a made-up number
      whatsapp: vendor, phone: vendor,
      address: 'বাড়ি ১২, রোড ৩, ধানমন্ডি, ঢাকা', reviewLink: 'https://g.page/r/sample-review-link',
      ownerUids: ['demo'],
    });
    c.services = c.services.map((s, i) => Object.assign(s, { price: ['৳৫০০', '৳১,৫০০–২,৫০০', '৳১,৫০০ থেকে', '৳৮,০০০ থেকে', '৳১,০০০ থেকে', '', '', '', ''][i] }));
    const P = (id, name, phone, visits, payments) => ({ id, name, phone, address: '', notes: '', visits, payments: payments || [], createdAt: d(-200) });
    const V = (id, date, service, total, paid) => ({ id, date, service, total, paid, note: '' });
    const patients = [
      P('p1', 'নমুনা রোগী ১', '8801700000001', [V('v1', d(-185), 'স্কেলিং ও পলিশিং', 2000, 2000)]),
      P('p2', 'নমুনা রোগী ২', '8801700000002', [V('v2', d(-1), 'দাঁত তোলা', 1500, 1500)]),
      P('p3', 'নমুনা রোগী ৩', '8801700000003', [V('v3', d(-9), 'রুট ক্যানেল (RCT)', 9000, 5000)]),
      P('p4', 'নমুনা রোগী ৪', '8801700000004', [V('v4', d(-2), 'দাঁতের ফিলিং', 2000, 2000)]),
      P('p5', 'নমুনা রোগী ৫', '8801700000005', [V('v5', d(-40), 'চেকআপ ও পরামর্শ', 500, 500)]),
      P('p6', 'নমুনা রোগী ৬', '8801700000006', [V('v6', d(-3), 'ইমপ্লান্ট', 45000, 20000)]),
    ];
    const B = (id, o) => Object.assign({ id, name: '', phone: '', service: '', date: t, time: '', note: '', status: 'new', source: 'web', patientId: '', createdAt: new Date().toISOString() }, o);
    const bookings = [
      B('b1', { name: 'নমুনা রোগী ৭', phone: '8801700000007', service: 'দাঁতের ফিলিং', date: d(1), time: '17:00', note: 'নিচের দাঁতে ব্যথা' }),
      B('b2', { name: 'নমুনা রোগী ৫', phone: '8801700000005', service: 'চেকআপ ও পরামর্শ', date: d(1), time: '11:00', status: 'confirmed', source: 'manual', patientId: 'p5' }),
      B('b3', { name: 'নমুনা রোগী ৮', phone: '8801700000008', service: 'স্কেলিং ও পলিশিং', date: t, time: '18:30', status: 'confirmed' }),
      B('b4', { name: 'নমুনা রোগী ৯', phone: '8801700000009', service: 'চেকআপ ও পরামর্শ', date: d(-1), time: '12:00', status: 'noshow' }),
    ];
    return { clinics: { demo: c }, bookings: { demo: bookings }, patients: { demo: patients }, log: { demo: {} }, seededOn: t };
  }

  function localStore() {
    const bucket = (s, name, cid) => { s[name] = s[name] || {}; if (!s[name][cid]) s[name][cid] = name === 'log' ? {} : []; return s[name][cid]; };
    const upsert = (list, item) => { const i = list.findIndex((x) => x.id === item.id); if (i > -1) list[i] = item; else list.push(item); };
    return {
      mode: 'demo',
      user: { uid: 'demo', email: 'demo' },
      async ready() { return this.user; },
      async signIn() { return this.user; },
      async signOut() {},
      async resetPassword() {},
      async myClinicId() { return 'demo'; },
      async createClinic(cid, data) { const s = load(); s.clinics[cid] = clone(Object.assign({}, data, { id: cid, ownerUids: ['demo'] })); save(s); return cid; },
      async getClinic(cid) { const c = load().clinics[cid]; return c ? clone(c) : null; },
      async saveClinic(cid, data) { const s = load(); s.clinics[cid] = clone(Object.assign({}, data, { id: cid })); save(s); },
      async createBooking(cid, b) {
        const s = load(); if (!s.clinics[cid]) throw new Error('no-clinic');
        const item = Object.assign(clone(b), { id: CD.uid('b'), createdAt: new Date().toISOString() });
        bucket(s, 'bookings', cid).push(item); save(s); return item.id;
      },
      async listBookings(cid) { return clone(bucket(load(), 'bookings', cid)); },
      async saveBooking(cid, b) { const s = load(); upsert(bucket(s, 'bookings', cid), clone(b)); save(s); },
      async listPatients(cid) { return clone(bucket(load(), 'patients', cid)); },
      async savePatient(cid, p) { const s = load(); upsert(bucket(s, 'patients', cid), clone(p)); save(s); },
      async deletePatient(cid, id) { const s = load(); s.patients[cid] = bucket(s, 'patients', cid).filter((p) => p.id !== id); save(s); },
      async getLog(cid) { return clone(bucket(load(), 'log', cid)); },
      async setLog(cid, key, entry) { const s = load(); const l = bucket(s, 'log', cid); if (entry) l[key] = clone(entry); else delete l[key]; save(s); },
      async resetDemo() { memory = null; try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ } save(seed()); },
    };
  }

  async function open() {
    const cfg = (window.CD_CONFIG && window.CD_CONFIG.firebase) || null;
    const wantDemo = /[?&]demo\b/.test(location.search);
    if (!cfg || wantDemo) return localStore();
    const mod = await import('./store-firebase.js');
    return mod.openFirebaseStore(cfg);
  }

  window.CDStore = { open, localStore };
})();
