/* ChamberDesk — shared logic for the clinic dashboard, the booking page and the tests.
 *
 * Nothing in here touches the page or the network: dates, phone numbers, money, message
 * templates, booking time slots and the follow-up engine that decides which patients the
 * clinic should message today. Loaded with a plain <script> in the browser (window.CD) and
 * with require() by tools/core.test.js.
 *
 * Dates are 'YYYY-MM-DD' strings in the clinic's own calendar (Bangladesh has no daylight
 * saving), times are 'HH:MM'. All date maths goes through UTC noon, so it never slips a day. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CD = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------- numbers and dates ---------- */
  const BN = '০১২৩৪৫৬৭৮৯';
  const toBn = (s) => String(s).replace(/[0-9]/g, (d) => BN.charAt(+d));
  const pad = (n) => String(n).padStart(2, '0');
  const MONTHS_BN = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];
  const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const DAYS_BN = ['রবিবার', 'সোমবার', 'মঙ্গলবার', 'বুধবার', 'বৃহস্পতিবার', 'শুক্রবার', 'শনিবার'];
  const DAYS_BN_SHORT = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র', 'শনি'];
  const DAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  function isoOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function today(now) { return isoOf(now || new Date()); }
  function nowTime(now) { const d = now || new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function parse(s) { const p = String(s).split('-').map(Number); return new Date(Date.UTC(p[0], p[1] - 1, p[2], 12)); }
  function addDays(s, n) { const d = parse(s); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function diffDays(a, b) { return Math.round((parse(a) - parse(b)) / 86400000); } // a − b, in days
  function weekday(s) { return parse(s).getUTCDay(); }
  const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
  const isTime = (s) => typeof s === 'string' && /^\d{2}:\d{2}$/.test(s);

  function fmtDate(s, lang, opts) {
    if (!isDate(s)) return '';
    const d = parse(s), m = d.getUTCMonth(), w = d.getUTCDay(), day = d.getUTCDate();
    const noDay = opts && opts.noWeekday;
    if (lang === 'en') return (noDay ? '' : DAYS_EN[w] + ', ') + day + ' ' + MONTHS_EN[m];
    return toBn(day) + ' ' + MONTHS_BN[m] + (noDay ? '' : ' (' + DAYS_BN[w] + ')');
  }
  function fmtDateShort(s, lang) {
    if (!isDate(s)) return '';
    const d = parse(s);
    return lang === 'en' ? d.getUTCDate() + ' ' + MONTHS_EN[d.getUTCMonth()] : toBn(d.getUTCDate()) + ' ' + MONTHS_BN[d.getUTCMonth()];
  }
  /* '14:30' → 'দুপুর ২:৩০' / '2:30 PM' */
  function fmtTime(t, lang) {
    if (!isTime(t)) return '';
    const h = +t.slice(0, 2), m = t.slice(3);
    const h12 = ((h + 11) % 12) + 1;
    if (lang === 'en') return h12 + ':' + m + (h < 12 ? ' AM' : ' PM');
    const part = h < 5 ? 'রাত' : h < 12 ? 'সকাল' : h < 16 ? 'দুপুর' : h < 18 ? 'বিকেল' : h < 20 ? 'সন্ধ্যা' : 'রাত';
    return part + ' ' + toBn(h12) + ':' + toBn(m);
  }
  /* "x days ago / in x days" in plain words */
  function relDays(n, lang) {
    if (lang === 'en') return n === 0 ? 'today' : n === 1 ? 'yesterday' : n === -1 ? 'tomorrow' : n > 0 ? n + ' days ago' : 'in ' + -n + ' days';
    return n === 0 ? 'আজ' : n === 1 ? 'গতকাল' : n === -1 ? 'আগামীকাল' : n > 0 ? toBn(n) + ' দিন আগে' : toBn(-n) + ' দিন পর';
  }

  /* 120000 → "1,20,000" (Indian grouping, same on every machine) */
  function group(n) {
    const s = String(Math.round(Math.abs(Number(n) || 0)));
    if (s.length <= 3) return s;
    let head = s.slice(0, -3); const parts = [];
    while (head.length > 2) { parts.unshift(head.slice(-2)); head = head.slice(0, -2); }
    if (head) parts.unshift(head);
    return parts.join(',') + ',' + s.slice(-3);
  }
  function money(n, lang) { const g = group(n); return '৳' + (lang === 'en' ? g : toBn(g)); }

  /* ---------- phone numbers ---------- */
  /* Any way a Bangladeshi mobile number is usually written → '8801XXXXXXXXX', or '' */
  function normPhone(p) {
    let d = String(p || '').replace(/[০-৯]/g, (c) => String(BN.indexOf(c))).replace(/\D/g, '');
    if (d.startsWith('00')) d = d.slice(2);
    if (d.length === 11 && d.startsWith('01')) d = '88' + d;
    else if (d.length === 10 && d.startsWith('1')) d = '880' + d;
    return /^8801[3-9]\d{8}$/.test(d) ? d : '';
  }
  /* '8801712345678' → '01712-345678' */
  function showPhone(p, lang) {
    const n = normPhone(p);
    if (!n) return String(p || '');
    const s = '0' + n.slice(3, 7) + '-' + n.slice(7);
    return lang === 'bn' ? toBn(s) : s;
  }
  function waLink(phone, text) {
    const n = normPhone(phone);
    return n ? 'https://wa.me/' + n + (text ? '?text=' + encodeURIComponent(text) : '') : '';
  }

  /* ---------- ids ---------- */
  function uid(prefix) {
    let r = '';
    const a = 'abcdefghijkmnpqrstuvwxyz23456789';
    const rnd = (typeof crypto !== 'undefined' && crypto.getRandomValues)
      ? () => { const b = new Uint32Array(1); crypto.getRandomValues(b); return b[0]; }
      : () => Math.floor(Math.random() * 4294967296);
    for (let i = 0; i < 12; i++) r += a.charAt(rnd() % a.length);
    return (prefix || '') + r;
  }
  const slugOk = (s) => /^[a-z0-9-]{3,40}$/.test(String(s || ''));

  /* ---------- clinic defaults ---------- */
  const DEFAULT_SERVICES = [
    { name: 'চেকআপ ও পরামর্শ', price: '', followUpDays: 0 },
    { name: 'স্কেলিং ও পলিশিং', price: '', followUpDays: 0 },
    { name: 'দাঁতের ফিলিং', price: '', followUpDays: 0 },
    { name: 'রুট ক্যানেল (RCT)', price: '', followUpDays: 2 },
    { name: 'দাঁত তোলা', price: '', followUpDays: 1 },
    { name: 'ক্যাপ / ক্রাউন', price: '', followUpDays: 0 },
    { name: 'ইমপ্লান্ট', price: '', followUpDays: 3 },
    { name: 'ব্রেসেস / অর্থোডন্টিক্স', price: '', followUpDays: 0 },
    { name: 'দাঁত সাদা করা', price: '', followUpDays: 0 },
  ];

  /* Messages the clinic sends. {name} {clinic} {date} {time} {service} {due} {address}
     {phone} {months} {review_link} {book_link} are filled in; anything empty is dropped. */
  const TEMPLATES = {
    confirm: 'আসসালামু আলাইকুম {name}, {clinic}-এ আপনার {service} অ্যাপয়েন্টমেন্ট নিশ্চিত হয়েছে: {date}, {time}। ঠিকানা: {address}। কোনো পরিবর্তন হলে এই নম্বরে জানাবেন। ধন্যবাদ।',
    remind: 'আসসালামু আলাইকুম {name}, {clinic} থেকে মনে করিয়ে দিচ্ছি — {date}, {time}-এ আপনার {service} অ্যাপয়েন্টমেন্ট। আসতে না পারলে এই মেসেজের উত্তরে জানাবেন। ধন্যবাদ।',
    post: 'আসসালামু আলাইকুম {name}, {clinic} থেকে খোঁজ নিচ্ছি — {service}-এর পর এখন কেমন আছেন? ব্যথা, ফোলা বা কোনো সমস্যা হলে আমাদের জানাবেন।',
    noshow: 'আসসালামু আলাইকুম {name}, আপনার {date}-এর অ্যাপয়েন্টমেন্টে আসতে পারেননি। নতুন সময় নিতে চাইলে এই মেসেজের উত্তর দিন বা এখানে বুক করুন: {book_link} — {clinic}',
    due: 'আসসালামু আলাইকুম {name}, {clinic}-এ আপনার {due} টাকা বাকি আছে। সুবিধামতো সময়ে পরিশোধ করার অনুরোধ রইল। ধন্যবাদ।',
    review: 'আসসালামু আলাইকুম {name}, {clinic}-এ আসার জন্য ধন্যবাদ! আমাদের সেবা কেমন লাগল, এক মিনিটে Google-এ জানালে খুব উপকার হয়: {review_link}',
    recall: 'আসসালামু আলাইকুম {name}, আপনার শেষ ভিজিটের পর প্রায় {months} মাস হয়ে গেছে। দাঁত সুস্থ রাখতে একটি চেকআপের সময় নিন: {book_link} — {clinic}',
  };
  const TYPE_ORDER = ['remind', 'post', 'noshow', 'due', 'review', 'recall'];
  const TYPE_LABEL = {
    confirm: 'অ্যাপয়েন্টমেন্ট নিশ্চিত', remind: 'অ্যাপয়েন্টমেন্ট রিমাইন্ডার', post: 'চিকিৎসার পর খোঁজ',
    noshow: 'আসেননি — নতুন সময়', due: 'বাকি টাকা', review: 'রিভিউ চাওয়া', recall: 'চেকআপের সময় হয়েছে',
  };

  function defaultClinic(id) {
    return {
      id: id || '', name: '', nameEn: '', color: '#0F5FD7', logo: '',
      whatsapp: '', phone: '', address: '', mapLink: '', reviewLink: '',
      hours: { days: [0, 1, 2, 3, 4, 5, 6], open: '10:00', close: '21:00', slot: 30 },
      services: DEFAULT_SERVICES.map((s) => Object.assign({}, s)),
      recallDays: 180, dueAfterDays: 7, dueRepeatDays: 14, reviewAfterDays: 2,
      templates: {}, plan: 'starter', ownerUids: [],
    };
  }
  /* Fill gaps in a stored clinic with the defaults (older records, partial imports). */
  function withDefaults(c) {
    const d = defaultClinic(c && c.id);
    const out = Object.assign({}, d, c || {});
    out.hours = Object.assign({}, d.hours, (c && c.hours) || {});
    out.templates = Object.assign({}, (c && c.templates) || {});
    if (!Array.isArray(out.services) || !out.services.length) out.services = d.services;
    return out;
  }
  function template(clinic, type) {
    const t = clinic && clinic.templates && clinic.templates[type];
    return (t && String(t).trim()) || TEMPLATES[type] || '';
  }

  /* Fill {placeholders}; drop the ones with no value and tidy what is left. */
  function fill(tpl, vars) {
    return String(tpl)
      .replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined || vars[k] === null ? '' : String(vars[k])))
      .replace(/ {2,}/g, ' ').replace(/ ([,।:—-])(?=\s|$)/g, '$1').replace(/:\s*(?=[।—]|$)/g, '').trim();
  }

  /* ---------- opening hours and time slots ---------- */
  function isOpenDay(clinic, date) { return (clinic.hours.days || []).indexOf(weekday(date)) > -1; }
  function slots(clinic, date, now) {
    const h = clinic.hours || {};
    if (!isDate(date) || !isOpenDay(clinic, date) || !isTime(h.open) || !isTime(h.close)) return [];
    const step = Math.max(10, +h.slot || 30);
    const toMin = (t) => +t.slice(0, 2) * 60 + +t.slice(3);
    const out = [];
    const cutoff = now && date === today(now) ? toMin(nowTime(now)) + 30 : -1;
    for (let m = toMin(h.open); m + step <= toMin(h.close); m += step) {
      if (m < cutoff) continue;
      out.push(pad(Math.floor(m / 60)) + ':' + pad(m % 60));
    }
    return out;
  }
  function openDays(clinic, from, count, now) {
    const out = [];
    for (let i = 0; out.length < count && i < 60; i++) {
      const d = addDays(from, i);
      if (slots(clinic, d, now).length) out.push(d);
    }
    return out;
  }
  function openNow(clinic, now) {
    const d = today(now), t = nowTime(now), h = clinic.hours || {};
    return isOpenDay(clinic, d) && isTime(h.open) && isTime(h.close) && t >= h.open && t < h.close;
  }

  /* ---------- bookings from the public page ---------- */
  /* Returns { ok, data, errors } — the same limits the Firestore rules enforce. */
  function checkBooking(input, clinic, now) {
    const errors = {};
    const t = today(now);
    const name = String(input.name || '').replace(/\s+/g, ' ').trim();
    const phone = normPhone(input.phone);
    const service = String(input.service || '').trim().slice(0, 60);
    const date = String(input.date || '');
    const time = String(input.time || '');
    const note = String(input.note || '').trim().slice(0, 300);
    if (name.length < 2 || name.length > 60) errors.name = 'name';
    if (!phone) errors.phone = 'phone';
    if (!service) errors.service = 'service';
    if (!isDate(date) || date < t || diffDays(date, t) > 60) errors.date = 'date';
    else if (time && slots(clinic, date, now).indexOf(time) < 0) errors.time = 'time';
    const data = { name, phone, service, date, time, note, status: 'new', source: 'web', lang: input.lang === 'en' ? 'en' : 'bn' };
    return { ok: !Object.keys(errors).length, data, errors };
  }

  /* ---------- patients and money ---------- */
  function balance(p) {
    let b = 0;
    (p.visits || []).forEach((v) => { b += (Number(v.total) || 0) - (Number(v.paid) || 0); });
    (p.payments || []).forEach((x) => { b -= Number(x.amount) || 0; });
    return b;
  }
  function lastVisit(p) {
    let last = null;
    (p.visits || []).forEach((v) => { if (isDate(v.date) && (!last || v.date >= last.date)) last = v; });
    return last;
  }
  function findPatientByPhone(patients, phone) {
    const n = normPhone(phone);
    return n ? patients.find((p) => normPhone(p.phone) === n) || null : null;
  }

  /* ---------- the follow-up engine ----------
     Works out who the clinic should message today and why. Every item has a fixed key, so
     once it is sent, skipped or snoozed (the log) it does not come back:
       remind  confirmed appointment tomorrow (or today, not yet reminded)
       post    N days after a treatment that has follow-up days set (dropped after 5 days)
       noshow  the day after a missed appointment (dropped after a week)
       due     money owed: N days after the last visit, then every M days after a reminder
       review  once per patient, a couple of days after a visit (needs a review link)
       recall  ~6 months after the last visit, when nothing is booked */
  function followups(state, t) {
    const clinic = withDefaults(state.clinic);
    const patients = state.patients || [], bookings = state.bookings || [], log = state.log || {};
    const out = [];
    const open = (key) => {
      const e = log[key];
      if (!e) return true;
      return e.status === 'snoozed' && isDate(e.until) && e.until <= t;
    };
    const push = (type, key, due, extra) => {
      if (!isDate(due) || due > t || !open(key)) return;
      out.push(Object.assign({ type, key, due, late: diffDays(t, due) }, extra));
    };
    const byId = {};
    patients.forEach((p) => { byId[p.id] = p; });
    const svc = (name) => clinic.services.find((s) => s.name === name) || {};

    bookings.forEach((b) => {
      if (!isDate(b.date)) return;
      const p = byId[b.patientId] || null;
      if (b.status === 'confirmed' && b.date >= t && diffDays(b.date, t) <= 1)
        push('remind', 'remind:' + b.id, addDays(b.date, -1), { booking: b, patient: p });
      if (b.status === 'noshow') {
        const due = addDays(b.date, 1);
        if (diffDays(t, due) <= 7) push('noshow', 'noshow:' + b.id, due, { booking: b, patient: p });
      }
    });

    patients.forEach((p) => {
      const last = lastVisit(p);
      (p.visits || []).forEach((v) => {
        const days = Number(svc(v.service).followUpDays) || 0;
        if (!days || !isDate(v.date)) return;
        const due = addDays(v.date, days);
        if (diffDays(t, due) <= 5) push('post', 'post:' + p.id + ':' + v.id, due, { patient: p, visit: v });
      });
      if (!last) return;
      const owed = balance(p);
      if (owed > 0) {
        let lastDone = '';
        Object.keys(log).forEach((k) => {
          if (k.indexOf('due:' + p.id + ':') === 0 && log[k].status === 'done' && isDate(log[k].at) && log[k].at > lastDone) lastDone = log[k].at;
        });
        const due = lastDone && lastDone >= last.date
          ? addDays(lastDone, +clinic.dueRepeatDays || 14)
          : addDays(last.date, +clinic.dueAfterDays || 7);
        push('due', 'due:' + p.id + ':' + due, due, { patient: p, amount: owed });
      }
      if (clinic.reviewLink) {
        const asked = Object.keys(log).some((k) => k.indexOf('review:' + p.id + ':') === 0 && log[k].status === 'done');
        const due = addDays(last.date, +clinic.reviewAfterDays || 2);
        if (!asked && diffDays(t, due) <= 10) push('review', 'review:' + p.id + ':' + last.id, due, { patient: p, visit: last });
      }
      const booked = bookings.some((b) => (b.patientId === p.id || (normPhone(b.phone) && normPhone(b.phone) === normPhone(p.phone)))
        && (b.status === 'confirmed' || b.status === 'new') && isDate(b.date) && b.date >= t);
      if (!booked) push('recall', 'recall:' + p.id + ':' + last.date, addDays(last.date, +clinic.recallDays || 180), { patient: p, visit: last });
    });

    out.sort((a, b) => (TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type)) || (a.late - b.late) || String(a.key).localeCompare(b.key));
    return out;
  }

  /* The WhatsApp text for a follow-up item (or a booking confirmation). */
  function message(type, ctx, clinic, opts) {
    const c = withDefaults(clinic);
    const p = ctx.patient || {}, b = ctx.booking || {}, v = ctx.visit || {};
    const vars = {
      name: String(p.name || b.name || '').trim(),
      clinic: c.name,
      date: fmtDate(b.date || v.date, 'bn'),
      time: fmtTime(b.time, 'bn'),
      service: v.service || b.service || 'চিকিৎসা',
      due: toBn(group(ctx.amount || balance(p))),
      address: c.address,
      phone: showPhone(c.phone || c.whatsapp, 'bn'),
      months: toBn(Math.max(1, Math.round((+c.recallDays || 180) / 30))),
      review_link: c.reviewLink,
      book_link: (opts && opts.bookLink) || '',
    };
    return fill(template(c, type), vars);
  }

  /* ---------- CSV export (opens in Excel; the BOM keeps Bangla readable) ---------- */
  function csv(rows) {
    const cell = (v) => {
      let s = v === undefined || v === null ? '' : String(v);
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;   // never let a cell run as a formula
      return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    return '﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n');
  }

  return {
    toBn, pad, today, nowTime, addDays, diffDays, weekday, isDate, isTime,
    fmtDate, fmtDateShort, fmtTime, relDays, group, money,
    normPhone, showPhone, waLink, uid, slugOk,
    DEFAULT_SERVICES, TEMPLATES, TYPE_ORDER, TYPE_LABEL, DAYS_BN, DAYS_BN_SHORT, DAYS_EN,
    defaultClinic, withDefaults, template, fill,
    isOpenDay, slots, openDays, openNow, checkBooking,
    balance, lastVisit, findPatientByPhone, followups, message, csv,
  };
});
