/* ChamberDesk — the clinic dashboard.
 *
 * Tabs: আজ (today), বুকিং (bookings), ফলো-আপ (who to message today), রোগী (patients,
 * visits, payments), সেটিংস (the clinic's own name, logo, colour, hours, services and
 * message wording — everything the booking page shows).
 *
 * Everything is kept in memory (clinic, bookings, patients, log) and written through the
 * store one record at a time. */
(function () {
  'use strict';
  const { h, clear, icon, setBrand, logo, modal, toast, download } = UI;
  const app = document.getElementById('app');

  let store, cid, clinic, bookings = [], patients = [], log = {};
  let tab = 'today', bookSeg = 'new', search = '';
  let mainEl, tabsEl;

  const today = () => CD.today();
  const STATUS = { new: ['নতুন', 'warn'], confirmed: ['নিশ্চিত', 'ok'], done: ['এসেছেন', 'grey'], noshow: ['আসেননি', 'bad'], cancelled: ['বাতিল', 'grey'] };
  const TAB_NAMES = { today: 'আজ', bookings: 'বুকিং', followups: 'ফলো-আপ', patients: 'রোগী', settings: 'সেটিংস' };

  /* ---------- helpers ---------- */
  function bookLink() {
    const extra = store.mode === 'demo' && window.CD_CONFIG && CD_CONFIG.firebase ? '&demo' : '';
    return new URL('book.html?c=' + encodeURIComponent(cid) + extra, location.href).href;
  }
  /* In demo mode the sample patients' numbers are made up and may belong to real people, so
     WhatsApp opens with the message but without a number: whoever demos it picks the chat. */
  let demoWaHint = false;
  function openWA(phone, text) {
    let url = CD.waLink(phone, text);
    if (url && store.mode === 'demo') {
      url = 'https://wa.me/' + (text ? '?text=' + encodeURIComponent(text) : '');
      if (!demoWaHint) { demoWaHint = true; toast('ডেমো: আসল ক্লিনিকে রোগীর চ্যাট সরাসরি খুলবে। এখানে চ্যাট নিজে বেছে নিন।'); }
    }
    if (!url) { toast('মোবাইল নম্বরটি ঠিক নেই — রোগীর তথ্যে ঠিক করে নিন।'); return false; }
    window.open(url, '_blank', 'noopener');
    return true;
  }
  async function save(fn) {
    try { await fn(); return true; } catch (e) { console.error(e); toast('সেভ হয়নি — ইন্টারনেট দেখে আবার চেষ্টা করুন।'); return false; }
  }
  const patientOf = (b) => patients.find((p) => p.id === b.patientId) || CD.findPatientByPhone(patients, b.phone);
  const byTime = (a, b) => (a.date + (a.time || '99')).localeCompare(b.date + (b.time || '99'));
  function chip(status) { const s = STATUS[status] || [status, 'grey']; return h('span', { class: 'chip ' + s[1], text: s[0] }); }
  function svcOptions(selected) {
    const names = clinic.services.map((s) => s.name).filter(Boolean);
    if (selected && names.indexOf(selected) < 0) names.push(selected);
    return names.map((n) => h('option', { value: n, text: n, selected: n === selected }));
  }
  function timeOptions(date, selected) {
    const list = CD.slots(clinic, date);
    if (selected && list.indexOf(selected) < 0) list.unshift(selected);
    return [h('option', { value: '', text: 'যেকোনো সময়' })].concat(list.map((s) => h('option', { value: s, text: CD.fmtTime(s, 'bn'), selected: s === selected })));
  }
  function field(label, input, hint) { return h('div', null, h('label', { class: 'f', text: label }), input, hint ? h('div', { class: 'small muted', text: hint }) : null); }
  const val = (root, sel) => root.querySelector(sel).value.trim();

  /* ---------- data ---------- */
  async function loadAll() {
    const [c, b, p, l] = await Promise.all([store.getClinic(cid), store.listBookings(cid), store.listPatients(cid), store.getLog(cid)]);
    clinic = CD.withDefaults(c || { id: cid });
    bookings = b || []; patients = p || []; log = l || {};
    setBrand(clinic.color);
  }
  async function ensurePatient(name, phone) {
    let p = CD.findPatientByPhone(patients, phone);
    if (p) return p;
    p = { id: CD.uid('p'), name: name || '', phone: CD.normPhone(phone) || phone || '', address: '', notes: '', visits: [], payments: [], createdAt: today() };
    if (!(await save(() => store.savePatient(cid, p)))) return null;
    patients.push(p);
    return p;
  }
  async function putBooking(b) {
    if (!(await save(() => store.saveBooking(cid, b)))) return false;
    const i = bookings.findIndex((x) => x.id === b.id);
    if (i > -1) bookings[i] = b; else bookings.push(b);
    return true;
  }
  async function putPatient(p) {
    if (!(await save(() => store.savePatient(cid, p)))) return false;
    const i = patients.findIndex((x) => x.id === p.id);
    if (i > -1) patients[i] = p; else patients.push(p);
    return true;
  }
  async function setLog(key, entry) {
    if (!(await save(() => store.setLog(cid, key, entry)))) return false;
    if (entry) log[key] = entry; else delete log[key];
    return true;
  }
  const followItems = () => CD.followups({ clinic, patients, bookings, log }, today());

  /* ---------- shell ---------- */
  function shell() {
    clear(app);
    const top = h('header', { class: 'top' },
      h('div', { class: 'top-in' }, logo(clinic),
        h('div', { class: 'grow' }, h('div', { class: 'name', text: clinic.name || 'আপনার ক্লিনিক' }), h('div', { class: 'sub', text: CD.fmtDate(today(), 'bn') })),
        h('button', { class: 'btn sm', title: 'নতুন তথ্য আনুন', onclick: async () => { await loadAll(); shell(); toast('হালনাগাদ হয়েছে'); } }, 'রিফ্রেশ')),
      tabsEl = h('nav', { class: 'tabs', 'aria-label': 'বিভাগ' }));
    app.appendChild(top);
    if (store.mode === 'demo') {
      app.appendChild(h('div', { class: 'demo-bar' }, 'ডেমো মোড — নমুনা ক্লিনিক, সব তথ্য শুধু এই ব্রাউজারে। ',
        h('button', { onclick: async () => { if (!confirm('নমুনা ডেটা আবার শুরু থেকে সাজাবেন? এই ব্রাউজারে করা সব পরিবর্তন মুছে যাবে।')) return; await store.resetDemo(); await loadAll(); shell(); } }, 'নমুনা ডেটা আবার সাজান')));
    }
    mainEl = h('main', { id: 'main' });
    app.appendChild(mainEl);
    renderTabs();
    renderMain();
  }
  function renderTabs() {
    clear(tabsEl);
    const newCount = bookings.filter((b) => b.status === 'new').length;
    const fuCount = followItems().length;
    Object.keys(TAB_NAMES).forEach((k) => {
      const badge = k === 'bookings' ? newCount : k === 'followups' ? fuCount : 0;
      tabsEl.appendChild(h('button', { class: 'tab' + (tab === k ? ' on' : ''), 'aria-current': tab === k ? 'page' : null, onclick: () => go(k) },
        TAB_NAMES[k], badge ? h('span', { class: 'badge', text: CD.toBn(badge) }) : null));
    });
  }
  function go(k) {
    tab = TAB_NAMES[k] ? k : 'today';
    if (location.hash !== '#' + tab) history.replaceState(null, '', '#' + tab);
    renderTabs(); renderMain(); window.scrollTo(0, 0);
  }
  function refresh() { renderTabs(); renderMain(); }
  function renderMain() {
    clear(mainEl);
    ({ today: viewToday, bookings: viewBookings, followups: viewFollowups, patients: viewPatients, settings: viewSettings })[tab]();
  }

  /* ---------- আজ ---------- */
  function viewToday() {
    const t = today();
    const todays = bookings.filter((b) => b.date === t && (b.status === 'confirmed' || b.status === 'new')).sort(byTime);
    const newCount = bookings.filter((b) => b.status === 'new').length;
    const items = followItems();
    const owed = patients.reduce((s, p) => s + Math.max(0, CD.balance(p)), 0);
    const stat = (n, label, to) => h('button', { class: 'stat', onclick: () => go(to) }, h('b', { text: n }), h('span', { text: label }));
    mainEl.appendChild(h('div', { class: 'stats' },
      stat(CD.toBn(todays.length), 'আজকের অ্যাপয়েন্টমেন্ট', 'bookings'),
      stat(CD.toBn(newCount), 'নতুন বুকিং — নিশ্চিত করুন', 'bookings'),
      stat(CD.toBn(items.length), 'আজ মেসেজ পাঠাতে হবে', 'followups'),
      stat(CD.money(owed, 'bn'), 'মোট বাকি', 'patients')));
    mainEl.appendChild(h('div', { class: 'sec-h' }, h('h2', { text: 'আজকের অ্যাপয়েন্টমেন্ট' }),
      h('button', { class: 'btn sm', icon: 'plus', onclick: () => apptModal(null) }, 'অ্যাপয়েন্টমেন্ট')));
    if (!todays.length) mainEl.appendChild(h('div', { class: 'empty', text: 'আজ কোনো অ্যাপয়েন্টমেন্ট নেই।' }));
    else mainEl.appendChild(h('div', { class: 'list' }, todays.map(bookingItem)));
    if (items.length) {
      mainEl.appendChild(h('div', { class: 'sec-h', style: { marginTop: '22px' } }, h('h2', { text: 'আজকের ফলো-আপ' }),
        h('button', { class: 'btn sm primary', onclick: () => go('followups') }, 'শুরু করুন →')));
      const counts = {};
      items.forEach((i) => { counts[i.type] = (counts[i.type] || 0) + 1; });
      mainEl.appendChild(h('div', { class: 'row' }, CD.TYPE_ORDER.filter((k) => counts[k]).map((k) => h('span', { class: 'chip', text: CD.TYPE_LABEL[k] + ' · ' + CD.toBn(counts[k]) }))));
    }
  }

  /* ---------- বুকিং ---------- */
  function bookingItem(b) {
    const t = today();
    const acts = h('div', { class: 'acts' });
    if (b.status === 'new') {
      acts.appendChild(h('button', { class: 'btn sm primary', icon: 'check', onclick: () => confirmModal(b) }, 'নিশ্চিত করুন'));
      acts.appendChild(h('button', { class: 'btn sm danger', onclick: () => setStatus(b, 'cancelled') }, 'বাতিল'));
    } else if (b.status === 'confirmed') {
      if (b.date <= t) {
        acts.appendChild(h('button', { class: 'btn sm primary', icon: 'check', onclick: () => visitModal(patientOf(b), b) }, 'এসেছেন'));
        acts.appendChild(h('button', { class: 'btn sm', onclick: () => setStatus(b, 'noshow') }, 'আসেননি'));
      }
      acts.appendChild(h('button', { class: 'btn sm', icon: 'edit', onclick: () => apptModal(b) }, 'সময় বদলান'));
      acts.appendChild(h('button', { class: 'btn sm wa', icon: 'wa', onclick: () => openWA(b.phone, CD.message('remind', { booking: b, patient: patientOf(b) }, clinic, { bookLink: bookLink() })) }, 'রিমাইন্ডার'));
    }
    if (b.status !== 'confirmed') acts.appendChild(h('button', { class: 'btn sm', icon: 'wa', 'aria-label': 'WhatsApp', onclick: () => openWA(b.phone, '') }, 'চ্যাট'));
    return h('div', { class: 'item' },
      h('div', { class: 'when' }, b.time ? CD.fmtTime(b.time, 'bn') : 'যেকোনো', h('div', { class: 'small muted', style: { fontFamily: 'var(--fb)', fontWeight: 500 }, text: b.date === t ? 'আজ' : CD.fmtDateShort(b.date, 'bn') })),
      h('div', { class: 'grow' },
        h('div', { class: 'row' }, h('span', { class: 't', text: b.name || '—' }), chip(b.status), b.source === 'web' ? h('span', { class: 'chip grey', text: 'ওয়েবসাইট' }) : null),
        h('div', { class: 'small muted' }, b.service || '', ' · ', CD.showPhone(b.phone, 'bn')),
        b.note ? h('div', { class: 'msg' }, h('span', { text: b.note })) : null,
        acts));
  }
  function viewBookings() {
    const t = today();
    const lists = {
      new: bookings.filter((b) => b.status === 'new').sort(byTime),
      upcoming: bookings.filter((b) => b.status === 'confirmed').sort(byTime),
      past: bookings.filter((b) => ['done', 'noshow', 'cancelled'].indexOf(b.status) > -1).sort((a, b) => byTime(b, a)).slice(0, 150),
    };
    const segBtn = (k, label) => h('button', { class: bookSeg === k ? 'on' : '', onclick: () => { bookSeg = k; renderMain(); } }, label, k !== 'past' ? ' (' + CD.toBn(lists[k].length) + ')' : '');
    mainEl.appendChild(h('div', { class: 'sec-h' }, h('h2', { text: 'বুকিং ও অ্যাপয়েন্টমেন্ট' }),
      h('button', { class: 'btn sm primary', icon: 'plus', onclick: () => apptModal(null) }, 'অ্যাপয়েন্টমেন্ট')));
    mainEl.appendChild(h('div', { class: 'seg', style: { marginBottom: '14px' } }, segBtn('new', 'নতুন'), segBtn('upcoming', 'নিশ্চিত'), segBtn('past', 'আগের')));
    const list = lists[bookSeg];
    if (!list.length) {
      mainEl.appendChild(h('div', { class: 'empty' }, bookSeg === 'new' ? 'নতুন কোনো বুকিং নেই। বুকিং পেজের লিংকটি ফেসবুক পেজ, Google Maps আর WhatsApp-এ দিন:' : 'এখানে কিছু নেই।',
        bookSeg === 'new' ? h('div', { class: 'linkbox', style: { marginTop: '10px', justifyContent: 'center' } }, bookLink()) : null));
      return;
    }
    const overdue = bookSeg === 'upcoming' ? list.filter((b) => b.date < t) : [];
    if (overdue.length) mainEl.appendChild(h('p', { class: 'small', style: { color: 'var(--warn)' }, text: 'পুরোনো তারিখের ' + CD.toBn(overdue.length) + 'টি অ্যাপয়েন্টমেন্টে "এসেছেন" বা "আসেননি" দিন — তাহলে ফলো-আপ ঠিকমতো আসবে।' }));
    mainEl.appendChild(h('div', { class: 'list' }, list.map(bookingItem)));
  }
  async function setStatus(b, status) {
    const prev = b.status;
    const nb = Object.assign({}, b, { status });
    if (await putBooking(nb)) {
      refresh();
      toast(STATUS[status][0] + ' হিসেবে রাখা হলো', { label: 'ফেরান', run: async () => { await putBooking(Object.assign({}, nb, { status: prev })); refresh(); } });
    }
  }

  /* Confirm a booking from the website: set the day and time, link the patient, then offer the WhatsApp confirmation. */
  function confirmModal(b) {
    const body = h('div', null,
      h('p', { class: 'muted small' }, b.name, ' · ', CD.showPhone(b.phone, 'bn'), b.note ? ' · ' + b.note : ''),
      h('div', { class: 'grid2' },
        field('তারিখ', h('input', { class: 'in', type: 'date', id: 'c-date', value: b.date, min: today(), onchange: (e) => { const ts = body.querySelector('#c-time'); clear(ts); timeOptions(e.target.value, '').forEach((o) => ts.appendChild(o)); } })),
        field('সময়', h('select', { class: 'in', id: 'c-time' }, timeOptions(b.date, b.time)))),
      field('চিকিৎসা', h('select', { class: 'in', id: 'c-svc' }, svcOptions(b.service))));
    const m = modal('বুকিং নিশ্চিত করুন', body, [
      h('button', { class: 'btn', onclick: () => m.close() }, 'পরে'),
      h('button', { class: 'btn primary', icon: 'check', onclick: async () => {
        const date = val(body, '#c-date');
        if (!CD.isDate(date)) { toast('তারিখ দিন'); return; }
        const p = await ensurePatient(b.name, b.phone); if (!p) return;
        const nb = Object.assign({}, b, { date, time: val(body, '#c-time'), service: val(body, '#c-svc'), status: 'confirmed', patientId: p.id });
        if (!(await putBooking(nb))) return;
        m.close(); refresh();
        sendModal('নিশ্চিত হয়েছে — রোগীকে জানান', b.phone, CD.message('confirm', { booking: nb, patient: p }, clinic, { bookLink: bookLink() }));
      } }, 'নিশ্চিত করুন')]);
  }

  /* New appointment typed in by the clinic, or a new time for an existing one. */
  function apptModal(b, preset) {
    const isNew = !b;
    const src = b || Object.assign({ name: '', phone: '', service: clinic.services[0] ? clinic.services[0].name : '', date: today(), time: '' }, preset || {});
    const body = h('div', null,
      field('মোবাইল নম্বর', h('input', { class: 'in', id: 'a-phone', type: 'tel', value: src.phone ? CD.showPhone(src.phone) : '', placeholder: '01XXX-XXXXXX', disabled: !isNew,
        onblur: (e) => { const p = CD.findPatientByPhone(patients, e.target.value); const n = body.querySelector('#a-name'); if (p && !n.value) n.value = p.name; } })),
      field('নাম', h('input', { class: 'in', id: 'a-name', value: src.name, disabled: !isNew })),
      field('চিকিৎসা', h('select', { class: 'in', id: 'a-svc' }, svcOptions(src.service))),
      h('div', { class: 'grid2' },
        field('তারিখ', h('input', { class: 'in', type: 'date', id: 'a-date', value: src.date, onchange: (e) => { const ts = body.querySelector('#a-time'); clear(ts); timeOptions(e.target.value, '').forEach((o) => ts.appendChild(o)); } })),
        field('সময়', h('select', { class: 'in', id: 'a-time' }, timeOptions(src.date, src.time)))));
    const m = modal(isNew ? 'নতুন অ্যাপয়েন্টমেন্ট' : 'সময় বদলান', body, [
      !isNew ? h('button', { class: 'btn danger', onclick: async () => { m.close(); await setStatus(b, 'cancelled'); } }, 'বাতিল করুন') : null,
      h('button', { class: 'btn', onclick: () => m.close() }, 'বন্ধ'),
      h('button', { class: 'btn primary', onclick: async () => {
        const date = val(body, '#a-date');
        if (!CD.isDate(date)) { toast('তারিখ দিন'); return; }
        let nb;
        if (isNew) {
          const phone = CD.normPhone(val(body, '#a-phone')), name = val(body, '#a-name');
          if (!phone) { toast('সঠিক মোবাইল নম্বর দিন'); return; }
          if (!name) { toast('নাম দিন'); return; }
          const p = await ensurePatient(name, phone); if (!p) return;
          nb = { id: CD.uid('b'), name: p.name || name, phone, service: val(body, '#a-svc'), date, time: val(body, '#a-time'), note: '', status: 'confirmed', source: 'manual', patientId: p.id, createdAt: new Date().toISOString() };
        } else {
          nb = Object.assign({}, b, { service: val(body, '#a-svc'), date, time: val(body, '#a-time'), status: 'confirmed' });
          if (log['remind:' + b.id]) await setLog('remind:' + b.id, null);   // new time → remind again
        }
        if (!(await putBooking(nb))) return;
        m.close(); refresh();
        sendModal(isNew ? 'অ্যাপয়েন্টমেন্ট রাখা হলো' : 'নতুন সময় রাখা হলো', nb.phone, CD.message('confirm', { booking: nb, patient: patientOf(nb) }, clinic, { bookLink: bookLink() }));
      } }, 'সেভ করুন')]);
  }

  /* The patient came: record the visit (treatment, bill, payment) and, if needed, the next appointment. */
  function visitModal(p, b) {
    const svc = (b && b.service) || (clinic.services[0] && clinic.services[0].name) || '';
    const body = h('div', null,
      p ? null : h('p', { class: 'small muted', text: 'নতুন রোগী হিসেবে যোগ হবে।' }),
      h('p', { style: { fontWeight: 700, margin: '0 0 4px' } }, (p && p.name) || (b && b.name) || ''),
      field('চিকিৎসা', h('select', { class: 'in', id: 'v-svc' }, svcOptions(svc))),
      h('div', { class: 'grid2' },
        field('মোট বিল (৳)', h('input', { class: 'in', id: 'v-total', type: 'number', min: 0, inputmode: 'numeric', value: '' })),
        field('আজ পরিশোধ (৳)', h('input', { class: 'in', id: 'v-paid', type: 'number', min: 0, inputmode: 'numeric', value: '' }))),
      field('নোট (ঐচ্ছিক)', h('input', { class: 'in', id: 'v-note' })),
      h('div', { class: 'grid2' },
        field('পরের অ্যাপয়েন্টমেন্ট (ঐচ্ছিক)', h('input', { class: 'in', type: 'date', id: 'v-next', min: CD.addDays(today(), 1) })),
        field('সময়', h('select', { class: 'in', id: 'v-ntime' }, h('option', { value: '', text: 'যেকোনো সময়' })))));
    body.querySelector('#v-next').addEventListener('change', (e) => { const ts = body.querySelector('#v-ntime'); clear(ts); timeOptions(e.target.value, '').forEach((o) => ts.appendChild(o)); });
    const m = modal('ভিজিট লিখুন', body, [
      h('button', { class: 'btn', onclick: () => m.close() }, 'বন্ধ'),
      h('button', { class: 'btn primary', onclick: async () => {
        const total = Math.max(0, Math.round(+val(body, '#v-total') || 0)), paid = Math.max(0, Math.round(+val(body, '#v-paid') || 0));
        let patient = (p && patients.find((x) => x.id === p.id)) || p || await ensurePatient(b.name, b.phone); if (!patient) return;
        patient = JSON.parse(JSON.stringify(patient));
        patient.visits = (patient.visits || []).concat([{ id: CD.uid('v'), date: today(), service: val(body, '#v-svc'), total, paid, note: val(body, '#v-note') }]);
        if (!(await putPatient(patient))) return;
        if (b) await putBooking(Object.assign({}, b, { status: 'done', patientId: patient.id }));
        const next = val(body, '#v-next');
        let nb = null;
        if (CD.isDate(next)) {
          nb = { id: CD.uid('b'), name: patient.name, phone: patient.phone, service: val(body, '#v-svc'), date: next, time: val(body, '#v-ntime'), note: '', status: 'confirmed', source: 'manual', patientId: patient.id, createdAt: new Date().toISOString() };
          await putBooking(nb);
        }
        m.close(); refresh();
        if (nb) sendModal('ভিজিট আর পরের অ্যাপয়েন্টমেন্ট রাখা হলো', patient.phone, CD.message('confirm', { booking: nb, patient }, clinic, { bookLink: bookLink() }));
        else toast('ভিজিট রাখা হলো' + (total - paid > 0 ? ' — বাকি ' + CD.money(total - paid, 'bn') : ''));
      } }, 'সেভ করুন')]);
  }

  /* Show a ready WhatsApp message, editable, with one button to send it. */
  function sendModal(title, phone, text, onSent) {
    const ta = h('textarea', { class: 'in', rows: 6 }, text);
    const m = modal(title, h('div', null, h('p', { class: 'small muted', text: 'WhatsApp-এ এই মেসেজ যাবে (চাইলে বদলে নিন):' }), ta), [
      h('button', { class: 'btn', onclick: () => m.close() }, 'এখন না'),
      h('button', { class: 'btn wa', icon: 'wa', onclick: () => { if (openWA(phone, ta.value)) { m.close(); if (onSent) onSent(); } } }, 'WhatsApp-এ পাঠান')]);
  }

  /* ---------- ফলো-আপ ---------- */
  function detail(i) {
    const t = today();
    const b = i.booking || {}, v = i.visit || {};
    switch (i.type) {
      case 'remind': return CD.fmtDate(b.date, 'bn') + (b.time ? ', ' + CD.fmtTime(b.time, 'bn') : '') + ' · ' + (b.service || '');
      case 'post': return v.service + ' — ' + CD.relDays(CD.diffDays(t, v.date), 'bn');
      case 'noshow': return CD.fmtDate(b.date, 'bn') + '-এ আসেননি · ' + (b.service || '');
      case 'due': return 'বাকি ' + CD.money(i.amount, 'bn');
      case 'review': return v.service + ' — ' + CD.relDays(CD.diffDays(t, v.date), 'bn');
      case 'recall': return 'শেষ ভিজিট ' + CD.relDays(CD.diffDays(t, v.date), 'bn') + ' · ' + v.service;
      default: return '';
    }
  }
  function viewFollowups() {
    const items = followItems();
    mainEl.appendChild(h('div', { class: 'sec-h' }, h('h2', { text: items.length ? 'আজ ' + CD.toBn(items.length) + ' জনকে মেসেজ পাঠাতে হবে' : 'ফলো-আপ' })));
    mainEl.appendChild(h('p', { class: 'small muted', style: { marginTop: '-6px' }, text: 'কাকে, কবে, কী লিখতে হবে — ChamberDesk নিজেই হিসাব রাখে। আপনি শুধু এক ট্যাপে পাঠান। পাঠানো মেসেজ আর ফিরে আসবে না।' }));
    if (!items.length) { mainEl.appendChild(h('div', { class: 'empty', text: 'আজকের সব ফলো-আপ শেষ। কাল আবার দেখুন।' })); return; }
    CD.TYPE_ORDER.forEach((type) => {
      const group = items.filter((i) => i.type === type);
      if (!group.length) return;
      mainEl.appendChild(h('h3', { style: { margin: '18px 0 8px' } }, CD.TYPE_LABEL[type], ' ', h('span', { class: 'chip', text: CD.toBn(group.length) })));
      mainEl.appendChild(h('div', { class: 'list' }, group.map(followItem)));
    });
    mainEl.appendChild(h('p', { class: 'small muted', style: { marginTop: '18px' } }, 'মেসেজের লেখা বদলাতে: ', h('a', { href: '#settings', onclick: (e) => { e.preventDefault(); go('settings'); } }, 'সেটিংস → মেসেজ')));
  }
  function followItem(i) {
    const p = i.patient || {}, b = i.booking || {};
    const phone = p.phone || b.phone;
    const text = CD.message(i.type, i, clinic, { bookLink: bookLink() });
    const mark = async (entry, msg) => {
      if (!(await setLog(i.key, entry))) return;
      refresh();
      toast(msg, { label: 'ফেরান', run: async () => { await setLog(i.key, null); refresh(); } });
    };
    const sent = () => mark({ status: 'done', at: today(), type: i.type }, 'পাঠানো হিসেবে রাখা হলো');
    return h('div', { class: 'item' },
      h('div', { class: 'grow' },
        h('div', { class: 'row' }, h('span', { class: 't', text: p.name || b.name || '—' }), i.late > 0 ? h('span', { class: 'chip warn', text: CD.toBn(i.late) + ' দিন দেরি' }) : null),
        h('div', { class: 'small muted', text: detail(i) }),
        h('div', { class: 'msg' }, h('span', { text })),
        h('div', { class: 'acts' },
          h('button', { class: 'btn sm wa', icon: 'wa', onclick: () => { if (openWA(phone, text)) sent(); } }, 'WhatsApp-এ পাঠান'),
          h('button', { class: 'btn sm', icon: 'edit', onclick: () => sendModal(CD.TYPE_LABEL[i.type], phone, text, sent) }, 'বদলে পাঠান'),
          h('button', { class: 'btn sm', onclick: () => mark({ status: 'snoozed', until: CD.addDays(today(), 3), at: today(), type: i.type }, '৩ দিন পরে আবার দেখাবে') }, 'পরে'),
          h('button', { class: 'btn sm ghost', onclick: () => mark({ status: 'skipped', at: today(), type: i.type }, 'বাদ দেওয়া হলো') }, 'বাদ দিন'))));
  }

  /* ---------- রোগী ---------- */
  function viewPatients() {
    mainEl.appendChild(h('div', { class: 'sec-h' }, h('h2', { text: 'রোগী (' + CD.toBn(patients.length) + ')' }),
      h('button', { class: 'btn sm', icon: 'down', onclick: exportCsv }, 'Excel'),
      h('button', { class: 'btn sm primary', icon: 'plus', onclick: () => patientModal(null) }, 'নতুন রোগী')));
    const box = h('input', { class: 'in', type: 'search', placeholder: 'নাম বা মোবাইল নম্বর দিয়ে খুঁজুন', value: search, style: { marginBottom: '12px' } });
    const listEl = h('div', { class: 'list' });
    const draw = () => {
      clear(listEl);
      const q = search.trim().toLowerCase(), qd = q.replace(/\D/g, '');
      const rows = patients.filter((p) => !q || String(p.name || '').toLowerCase().indexOf(q) > -1 || (qd.length >= 3 && String(p.phone || '').indexOf(qd) > -1))
        .map((p) => ({ p, last: CD.lastVisit(p), owed: CD.balance(p) }))
        .sort((a, b) => ((b.last && b.last.date) || '').localeCompare((a.last && a.last.date) || ''));
      if (!rows.length) { listEl.appendChild(h('div', { class: 'empty', text: patients.length ? 'কাউকে পাওয়া যায়নি।' : 'এখনো কোনো রোগী নেই। বুকিং নিশ্চিত করলে বা ভিজিট লিখলে রোগী নিজে থেকেই যোগ হয়।' })); return; }
      rows.slice(0, 300).forEach(({ p, last, owed }) => listEl.appendChild(h('button', { class: 'item', style: { textAlign: 'left', width: '100%', cursor: 'pointer' }, onclick: () => patientModal(p) },
        h('div', { class: 'grow' }, h('div', { class: 't', text: p.name || '—' }),
          h('div', { class: 'small muted' }, CD.showPhone(p.phone, 'bn'), last ? ' · শেষ ভিজিট ' + CD.fmtDateShort(last.date, 'bn') + ' (' + last.service + ')' : '')),
        owed > 0 ? h('span', { class: 'chip bad', text: 'বাকি ' + CD.money(owed, 'bn') }) : null)));
    };
    box.addEventListener('input', () => { search = box.value; draw(); });
    mainEl.appendChild(box); mainEl.appendChild(listEl); draw();
  }
  function patientModal(p0) {
    const isNew = !p0;
    const p = JSON.parse(JSON.stringify(p0 || { id: CD.uid('p'), name: '', phone: '', address: '', notes: '', visits: [], payments: [], createdAt: today() }));
    const body = h('div');
    const drawBody = () => {
      clear(body);
      body.appendChild(h('div', { class: 'grid2' },
        field('নাম', h('input', { class: 'in', id: 'p-name', value: p.name })),
        field('মোবাইল নম্বর', h('input', { class: 'in', id: 'p-phone', type: 'tel', value: p.phone ? CD.showPhone(p.phone) : '' }))));
      body.appendChild(field('ঠিকানা', h('input', { class: 'in', id: 'p-addr', value: p.address || '' })));
      body.appendChild(field('নোট (অ্যালার্জি, ওষুধ ইত্যাদি)', h('textarea', { class: 'in', id: 'p-notes', rows: 2 }, p.notes || '')));
      if (isNew) return;
      const owed = CD.balance(p);
      body.appendChild(h('div', { class: 'row', style: { margin: '16px 0 6px' } }, h('h3', { class: 'grow', text: 'ভিজিট ও পেমেন্ট' }),
        owed > 0 ? h('span', { class: 'chip bad', text: 'বাকি ' + CD.money(owed, 'bn') }) : h('span', { class: 'chip ok', text: 'বাকি নেই' })));
      const rows = (p.visits || []).map((v) => ({ d: v.date, a: v.service, t: v.total, pd: v.paid, k: 'v', id: v.id }))
        .concat((p.payments || []).map((x) => ({ d: x.date, a: 'পেমেন্ট', t: 0, pd: x.amount, k: 'x', id: x.id })))
        .sort((a, b) => b.d.localeCompare(a.d));
      if (!rows.length) body.appendChild(h('p', { class: 'small muted', text: 'এখনো কোনো ভিজিট নেই।' }));
      else body.appendChild(h('div', { style: { overflowX: 'auto' } }, h('table', { class: 't' },
        h('thead', null, h('tr', null, h('th', { text: 'তারিখ' }), h('th', { text: 'চিকিৎসা' }), h('th', { class: 'num', text: 'বিল' }), h('th', { class: 'num', text: 'পরিশোধ' }), h('th'))),
        h('tbody', null, rows.map((r) => h('tr', null, h('td', { text: CD.fmtDateShort(r.d, 'bn') }), h('td', { text: r.a }),
          h('td', { class: 'num', text: r.t ? CD.money(r.t, 'bn') : '' }), h('td', { class: 'num', text: CD.money(r.pd, 'bn') }),
          h('td', null, h('button', { class: 'btn ghost sm', 'aria-label': 'মুছুন', icon: 'trash', onclick: () => {
            if (!confirm('এই লাইনটি মুছবেন?')) return;
            if (r.k === 'v') p.visits = p.visits.filter((v) => v.id !== r.id); else p.payments = p.payments.filter((x) => x.id !== r.id);
            putPatient(JSON.parse(JSON.stringify(p))).then((ok) => { if (ok) { drawBody(); refresh(); } });
          } }))))))));
      body.appendChild(h('div', { class: 'row', style: { marginTop: '10px' } },
        h('button', { class: 'btn sm', icon: 'plus', onclick: () => { m.close(); visitModal(p, null); } }, 'ভিজিট'),
        owed > 0 ? h('button', { class: 'btn sm', icon: 'plus', onclick: () => {
          const raw = prompt('কত টাকা পরিশোধ করলেন? (বাকি ' + CD.group(owed) + ')', String(owed));
          const amt = Math.round(+String(raw || '').replace(/[^\d.]/g, '') || 0);
          if (amt > 0) {
            p.payments = (p.payments || []).concat([{ id: CD.uid('x'), date: today(), amount: amt }]);
            putPatient(JSON.parse(JSON.stringify(p))).then((ok) => { if (ok) { drawBody(); refresh(); toast(CD.money(amt, 'bn') + ' পেমেন্ট রাখা হলো'); } });
          }
        } }, 'পেমেন্ট') : null,
        h('button', { class: 'btn sm', icon: 'clock', onclick: () => { m.close(); apptModal(null, { name: p.name, phone: p.phone }); } }, 'অ্যাপয়েন্টমেন্ট'),
        h('button', { class: 'btn sm wa', icon: 'wa', onclick: () => openWA(p.phone, '') }, 'চ্যাট')));
    };
    drawBody();
    const m = modal(isNew ? 'নতুন রোগী' : (p.name || 'রোগী'), body, [
      !isNew ? h('button', { class: 'btn danger', icon: 'trash', onclick: async () => {
        if (!confirm((p.name || 'এই রোগী') + '-এর সব তথ্য মুছে ফেলবেন? এটি ফেরানো যাবে না।')) return;
        if (await save(() => store.deletePatient(cid, p.id))) { patients = patients.filter((x) => x.id !== p.id); m.close(); refresh(); }
      } }, 'মুছুন') : null,
      h('button', { class: 'btn', onclick: () => m.close() }, 'বন্ধ'),
      h('button', { class: 'btn primary', onclick: async () => {
        const name = val(body, '#p-name'), rawPhone = val(body, '#p-phone');
        const phone = CD.normPhone(rawPhone);
        if (!name) { toast('নাম দিন'); return; }
        if (rawPhone && !phone) { toast('মোবাইল নম্বরটি ঠিক নেই'); return; }
        const dup = phone && patients.find((x) => x.id !== p.id && CD.normPhone(x.phone) === phone);
        if (dup && !confirm('এই নম্বরে আগে থেকেই ' + (dup.name || 'একজন রোগী') + ' আছেন। তবুও সেভ করবেন?')) return;
        Object.assign(p, { name, phone: phone || rawPhone, address: val(body, '#p-addr'), notes: val(body, '#p-notes') });
        if (await putPatient(p)) { m.close(); refresh(); toast('সেভ হয়েছে'); }
      } }, 'সেভ করুন')]);
  }
  function exportCsv() {
    const rows = [['নাম', 'মোবাইল', 'ঠিকানা', 'তারিখ', 'চিকিৎসা / পেমেন্ট', 'বিল', 'পরিশোধ', 'মোট বাকি']];
    patients.forEach((p) => {
      const owed = CD.balance(p), phone = CD.showPhone(p.phone);
      const lines = (p.visits || []).map((v) => [v.date, v.service, v.total, v.paid]).concat((p.payments || []).map((x) => [x.date, 'পেমেন্ট', '', x.amount]));
      if (!lines.length) rows.push([p.name, phone, p.address, '', '', '', '', owed]);
      lines.sort((a, b) => a[0].localeCompare(b[0])).forEach((l, i) => rows.push([p.name, phone, p.address].concat(l, [i === 0 ? owed : ''])));
    });
    download('rogi-' + cid + '-' + today() + '.csv', CD.csv(rows), 'text/csv;charset=utf-8');
  }

  /* ---------- সেটিংস ---------- */
  const SWATCHES = ['#0F5FD7', '#0E7490', '#0F766E', '#15803D', '#7C3AED', '#BE185D', '#C2410C', '#1F2937'];
  function viewSettings() {
    const c = JSON.parse(JSON.stringify(clinic));
    const wrap = h('div');
    const sec = (title, sub, ...kids) => h('div', { class: 'card set-sec' }, h('h3', { text: title }), sub ? h('p', { class: 'small muted', style: { margin: '0 0 4px' }, text: sub }) : null, kids);
    const input = (key, attrs) => h('input', Object.assign({ class: 'in', value: c[key] || '', oninput: (e) => { c[key] = e.target.value; } }, attrs || {}));

    wrap.appendChild(sec('বুকিং পেজ', 'রোগীরা এই লিংকে গিয়ে অ্যাপয়েন্টমেন্ট নেবেন। ফেসবুক পেজের বাটন, Google Maps আর WhatsApp স্ট্যাটাসে দিন।',
      h('div', { class: 'linkbox' }, h('span', { class: 'grow', style: { minWidth: '200px' }, text: bookLink() }),
        h('button', { class: 'btn sm', icon: 'copy', onclick: async () => { try { await navigator.clipboard.writeText(bookLink()); toast('লিংক কপি হয়েছে'); } catch (e) { prompt('লিংকটি কপি করুন:', bookLink()); } } }, 'কপি'),
        h('a', { class: 'btn sm', href: bookLink(), target: '_blank', rel: 'noopener', icon: 'link' }, 'খুলুন'))));

    const logoPreview = h('div');
    const drawLogo = () => { clear(logoPreview).appendChild(h('div', { class: 'row' }, logo(c), c.logo ? h('button', { class: 'btn sm ghost', onclick: () => { c.logo = ''; drawLogo(); } }, 'লোগো সরান') : null)); };
    drawLogo();
    const swatches = h('div', { class: 'swatches' });
    const drawSw = () => { clear(swatches); SWATCHES.concat(SWATCHES.indexOf(c.color) < 0 ? [c.color] : []).forEach((s) => swatches.appendChild(h('button', { class: 'sw' + (s.toLowerCase() === String(c.color).toLowerCase() ? ' on' : ''), style: { background: s }, 'aria-label': s, onclick: () => { c.color = s; setBrand(s); drawSw(); drawLogo(); } }))); };
    drawSw();
    wrap.appendChild(sec('ক্লিনিকের পরিচয়', 'বুকিং পেজ আর রোগীর কাছে যাওয়া মেসেজে এগুলোই দেখাবে।',
      h('div', { class: 'grid2' }, field('ক্লিনিকের নাম (বাংলা)', input('name', { maxlength: 80 })), field('ক্লিনিকের নাম (English)', input('nameEn', { maxlength: 80 }))),
      field('লোগো', h('div', null, logoPreview, h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', style: { marginTop: '8px' }, onchange: (e) => readLogo(e.target.files[0], (d) => { c.logo = d; drawLogo(); }) }))),
      field('রং', h('div', null, swatches, h('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : '#0F5FD7', style: { marginTop: '8px' }, oninput: (e) => { c.color = e.target.value; setBrand(c.color); drawSw(); drawLogo(); } }))),
      h('div', { class: 'grid2' },
        field('WhatsApp নম্বর', input('whatsapp', { type: 'tel', value: c.whatsapp ? CD.showPhone(c.whatsapp) : '' }), 'রোগীরা বুকিংয়ের পর এই নম্বরে মেসেজ দিতে পারবেন'),
        field('ফোন নম্বর', input('phone', { type: 'tel', value: c.phone ? CD.showPhone(c.phone) : '' }))),
      field('ঠিকানা', input('address', { maxlength: 160 })),
      h('div', { class: 'grid2' },
        field('Google Maps লিংক', input('mapLink', { type: 'url', placeholder: 'https://maps.app.goo.gl/…' })),
        field('Google রিভিউ লিংক', input('reviewLink', { type: 'url', placeholder: 'https://g.page/r/…/review' }), 'থাকলে রোগীদের রিভিউ চাওয়ার মেসেজ যাবে'))));

    const days = h('div', { class: 'days' }, CD.DAYS_BN.map((d, i) => h('label', null,
      h('input', { type: 'checkbox', checked: c.hours.days.indexOf(i) > -1, onchange: (e) => { c.hours.days = c.hours.days.filter((x) => x !== i).concat(e.target.checked ? [i] : []).sort(); } }), d)));
    wrap.appendChild(sec('খোলার সময়', 'বুকিং পেজে শুধু এই দিন আর সময়গুলো দেখাবে।', days,
      h('div', { class: 'grid2' },
        field('খোলে', h('input', { class: 'in', type: 'time', value: c.hours.open, oninput: (e) => { c.hours.open = e.target.value; } })),
        field('বন্ধ হয়', h('input', { class: 'in', type: 'time', value: c.hours.close, oninput: (e) => { c.hours.close = e.target.value; } }))),
      field('প্রতি অ্যাপয়েন্টমেন্ট', h('select', { class: 'in', onchange: (e) => { c.hours.slot = +e.target.value; } },
        [15, 20, 30, 45, 60].map((m) => h('option', { value: m, text: CD.toBn(m) + ' মিনিট', selected: +c.hours.slot === m }))))));

    const svcBox = h('div');
    const drawSvc = () => {
      clear(svcBox);
      svcBox.appendChild(h('div', { class: 'svc-row small muted' }, h('span', { text: 'চিকিৎসা' }), h('span', { text: 'দাম (ঐচ্ছিক)' }), h('span', { text: 'খোঁজ নিন (দিন পর)' }), h('span')));
      c.services.forEach((s, i) => svcBox.appendChild(h('div', { class: 'svc-row' },
        h('input', { class: 'in', value: s.name, maxlength: 60, oninput: (e) => { s.name = e.target.value; } }),
        h('input', { class: 'in', value: s.price || '', maxlength: 40, placeholder: '৳', oninput: (e) => { s.price = e.target.value; } }),
        h('input', { class: 'in', type: 'number', min: 0, max: 60, value: s.followUpDays || 0, oninput: (e) => { s.followUpDays = Math.max(0, +e.target.value || 0); } }),
        h('button', { class: 'btn ghost sm', icon: 'trash', 'aria-label': 'মুছুন', onclick: () => { c.services.splice(i, 1); drawSvc(); } }))));
      svcBox.appendChild(h('button', { class: 'btn sm', icon: 'plus', onclick: () => { c.services.push({ name: '', price: '', followUpDays: 0 }); drawSvc(); } }, 'চিকিৎসা যোগ করুন'));
    };
    drawSvc();
    wrap.appendChild(sec('চিকিৎসার তালিকা', '"খোঁজ নিন" ০ হলে খোঁজ নেওয়ার মেসেজ যাবে না। যেমন দাঁত তোলা ১, রুট ক্যানেল ২।', svcBox));

    const num = (key, label, hint) => field(label, h('input', { class: 'in', type: 'number', min: 1, max: 730, value: c[key], oninput: (e) => { c[key] = Math.max(1, +e.target.value || 1); } }), hint);
    wrap.appendChild(sec('ফলো-আপের নিয়ম', null, h('div', { class: 'grid2' },
      num('recallDays', 'চেকআপের কথা মনে করান (শেষ ভিজিটের কত দিন পর)', '১৮০ দিন = ৬ মাস'),
      num('reviewAfterDays', 'রিভিউ চান (ভিজিটের কত দিন পর)'),
      num('dueAfterDays', 'বাকির কথা প্রথম মনে করান (দিন পর)'),
      num('dueRepeatDays', 'তারপর আবার (প্রতি কত দিনে)'))));

    const tplBox = h('div');
    ['confirm', 'remind', 'post', 'noshow', 'due', 'review', 'recall'].forEach((k) => {
      const ta = h('textarea', { class: 'in', rows: 3, oninput: (e) => { c.templates[k] = e.target.value; } }, CD.template(c, k));
      tplBox.appendChild(field(CD.TYPE_LABEL[k], ta));
      tplBox.appendChild(h('button', { class: 'btn ghost sm', onclick: () => { delete c.templates[k]; ta.value = CD.TEMPLATES[k]; } }, 'আগের লেখায় ফেরান'));
    });
    wrap.appendChild(sec('মেসেজ', 'এই শব্দগুলো নিজে থেকে বসে যায়: {name} রোগীর নাম, {clinic} ক্লিনিক, {date} তারিখ, {time} সময়, {service} চিকিৎসা, {due} বাকি টাকা, {address} ঠিকানা, {book_link} বুকিং লিংক, {review_link} রিভিউ লিংক, {months} মাস।', tplBox));

    const dataSec = sec('তথ্য', 'আপনার সব তথ্য যেকোনো সময় নামিয়ে রাখতে পারেন।',
      h('div', { class: 'row' },
        h('button', { class: 'btn sm', icon: 'down', onclick: exportCsv }, 'রোগীর তালিকা (Excel)'),
        h('button', { class: 'btn sm', icon: 'down', onclick: () => download('chamberdesk-' + cid + '-' + today() + '.json', JSON.stringify({ clinic, bookings, patients, log, exportedAt: new Date().toISOString() }, null, 1), 'application/json') }, 'পুরো ব্যাকআপ')));
    if (store.mode === 'live') dataSec.appendChild(h('div', { class: 'row', style: { marginTop: '12px' } }, h('span', { class: 'small muted grow', text: 'লগইন: ' + ((store.user && store.user.email) || '') }),
      h('button', { class: 'btn sm', onclick: async () => { await store.signOut(); location.reload(); } }, 'লগআউট')));
    wrap.appendChild(dataSec);

    wrap.appendChild(h('div', { class: 'savebar' },
      h('button', { class: 'btn', onclick: () => { setBrand(clinic.color); renderMain(); } }, 'বাতিল'),
      h('button', { class: 'btn primary', onclick: async () => {
        if (!String(c.name || '').trim()) { toast('ক্লিনিকের নাম দিন'); return; }
        for (const k of ['whatsapp', 'phone']) {
          if (c[k] && !CD.normPhone(c[k])) { toast((k === 'whatsapp' ? 'WhatsApp' : 'ফোন') + ' নম্বরটি ঠিক নেই'); return; }
          c[k] = CD.normPhone(c[k]);
        }
        for (const k of ['mapLink', 'reviewLink']) if (c[k] && !/^https:\/\//.test(c[k])) { toast('লিংক https:// দিয়ে শুরু হতে হবে'); return; }
        c.services = c.services.filter((s) => String(s.name || '').trim()).map((s) => ({ name: s.name.trim(), price: String(s.price || '').trim(), followUpDays: +s.followUpDays || 0 }));
        if (!c.services.length) { toast('অন্তত একটি চিকিৎসা রাখুন'); return; }
        if (!c.hours.days.length) { toast('অন্তত একটি খোলার দিন বেছে নিন'); return; }
        if (!(c.hours.open < c.hours.close)) { toast('বন্ধের সময় খোলার সময়ের পরে হতে হবে'); return; }
        if (!(await save(() => store.saveClinic(cid, c)))) return;
        clinic = CD.withDefaults(c); setBrand(clinic.color); shell(); go('settings'); toast('সেটিংস সেভ হয়েছে');
      } }, 'সেভ করুন')));
    mainEl.appendChild(wrap);
  }
  /* Shrink an uploaded logo to a 192px square JPEG/PNG so it fits in the clinic record. */
  function readLogo(file, done) {
    if (!file) return;
    const img = new Image();
    img.onload = () => {
      const S = 192, cv = document.createElement('canvas'); cv.width = S; cv.height = S;
      const ctx = cv.getContext('2d'), side = Math.min(img.width, img.height);
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, S, S);
      ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, S, S);
      URL.revokeObjectURL(img.src);
      done(cv.toDataURL('image/jpeg', 0.88));
    };
    img.onerror = () => toast('ছবিটি পড়া যায়নি — PNG বা JPG দিন');
    img.src = URL.createObjectURL(file);
  }

  /* ---------- sign-in and first-time setup (live mode) ---------- */
  function signInView(msg) {
    clear(app);
    const body = h('form', { class: 'card', onsubmit: async (e) => {
      e.preventDefault();
      const btn = body.querySelector('button[type=submit]'); btn.disabled = true;
      try { await store.signIn(val(body, '#s-email'), body.querySelector('#s-pw').value); await afterSignIn(); }
      catch (err) { btn.disabled = false; signInView('ইমেইল বা পাসওয়ার্ড মেলেনি।'); }
    } },
    h('div', { class: 'row', style: { marginBottom: '8px' } }, h('div', { class: 'logo', text: 'CD' }), h('h1', { text: 'ChamberDesk লগইন' })),
    field('ইমেইল', h('input', { class: 'in', id: 's-email', type: 'email', autocomplete: 'username', required: true })),
    field('পাসওয়ার্ড', h('input', { class: 'in', id: 's-pw', type: 'password', autocomplete: 'current-password', required: true })),
    msg ? h('p', { class: 'err', text: msg }) : null,
    h('button', { class: 'btn primary block', type: 'submit', style: { marginTop: '16px' } }, 'লগইন'),
    h('button', { class: 'btn ghost block', type: 'button', style: { marginTop: '6px' }, onclick: async () => {
      const email = val(body, '#s-email');
      if (!email) { toast('আগে ইমেইল লিখুন'); return; }
      try { await store.resetPassword(email); toast('পাসওয়ার্ড বদলানোর লিংক ইমেইলে পাঠানো হয়েছে'); } catch (e) { toast('পাঠানো যায়নি — ইমেইলটি দেখুন'); }
    } }, 'পাসওয়ার্ড ভুলে গেছেন?'));
    app.appendChild(h('div', { class: 'center-card' }, body));
  }
  function setupView(msg) {
    clear(app);
    const body = h('form', { class: 'card', onsubmit: async (e) => {
      e.preventDefault();
      const id = val(body, '#u-id').toLowerCase(), name = val(body, '#u-name'), wa = CD.normPhone(val(body, '#u-wa'));
      if (!name) return setupView('ক্লিনিকের নাম দিন।');
      if (!CD.slugOk(id)) return setupView('লিংকের নাম ৩–৪০ অক্ষরের হবে: ছোট ইংরেজি অক্ষর, সংখ্যা আর - চিহ্ন।');
      if (!wa) return setupView('সঠিক WhatsApp নম্বর দিন।');
      const c = Object.assign(CD.defaultClinic(id), { name, nameEn: val(body, '#u-en'), whatsapp: wa, phone: wa });
      try { await store.createClinic(id, c); await afterSignIn(); }
      catch (err) { setupView('এই লিংকের নামটি আগেই নেওয়া — অন্য একটি দিন।'); }
    } },
    h('h1', { text: 'আপনার ক্লিনিক সাজিয়ে নিন' }),
    h('p', { class: 'muted small', text: 'একবারই লাগবে। পরে সেটিংস থেকে সব বদলাতে পারবেন।' }),
    field('ক্লিনিকের নাম (বাংলা)', h('input', { class: 'in', id: 'u-name', required: true })),
    field('ক্লিনিকের নাম (English)', h('input', { class: 'in', id: 'u-en', oninput: (e) => { const s = body.querySelector('#u-id'); if (!s.dataset.touched) s.value = e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40); } })),
    field('বুকিং লিংকের নাম', h('input', { class: 'in', id: 'u-id', placeholder: 'yourclinic', oninput: (e) => { e.target.dataset.touched = '1'; } }), 'যেমন: smile-dental → …/book.html?c=smile-dental'),
    field('WhatsApp নম্বর', h('input', { class: 'in', id: 'u-wa', type: 'tel', placeholder: '01XXX-XXXXXX' })),
    msg ? h('p', { class: 'err', text: msg }) : null,
    h('button', { class: 'btn primary block', type: 'submit', style: { marginTop: '16px' } }, 'শুরু করুন'));
    app.appendChild(h('div', { class: 'center-card' }, body));
  }
  async function afterSignIn() {
    cid = await store.myClinicId();
    if (!cid) return setupView();
    await loadAll(); shell(); go(location.hash.slice(1));
  }

  (async function boot() {
    try {
      store = await CDStore.open();
      if (store.mode === 'live') {
        const user = await store.ready();
        if (!user) return signInView();
        return afterSignIn();
      }
      cid = 'demo';
      await loadAll(); shell(); go(location.hash.slice(1));
    } catch (err) {
      console.error(err);
      clear(app).appendChild(h('div', { class: 'center-card' }, h('div', { class: 'card' }, h('h2', { text: 'লোড হয়নি' }),
        h('p', { class: 'muted', text: 'ইন্টারনেট সংযোগ দেখে পেজটি আবার খুলুন।' }), h('button', { class: 'btn primary', onclick: () => location.reload() }, 'আবার চেষ্টা'))));
    }
  })();
  window.addEventListener('hashchange', () => { if (mainEl) go(location.hash.slice(1)); });
})();
