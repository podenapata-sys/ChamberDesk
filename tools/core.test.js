/* Tests for app/core.js — the follow-up engine, phone numbers, money, slots, templates.
 *   node tools/core.test.js */
'use strict';
const CD = require('../app/core.js');

let fail = 0;
const ok = (label, got, want) => {
  const pass = JSON.stringify(got) === JSON.stringify(want);
  if (!pass) fail++;
  console.log((pass ? '  PASS  ' : '  FAIL  ') + label + (pass ? '' : `\n          got  ${JSON.stringify(got)}\n          want ${JSON.stringify(want)}`));
};

console.log('--- phone numbers');
ok('01712345678', CD.normPhone('01712345678'), '8801712345678');
ok('+880 1712-345678', CD.normPhone('+880 1712-345678'), '8801712345678');
ok('Bangla digits', CD.normPhone('০১৭১২৩৪৫৬৭৮'), '8801712345678');
ok('00880…', CD.normPhone('008801712345678'), '8801712345678');
ok('landline refused', CD.normPhone('029876543'), '');
ok('012… is not a mobile prefix', CD.normPhone('01212345678'), '');
ok('shown as 01712-345678', CD.showPhone('8801712345678'), '01712-345678');
ok('wa.me link', CD.waLink('01712345678', 'হ্যালো'), 'https://wa.me/8801712345678?text=' + encodeURIComponent('হ্যালো'));
ok('no link for a bad number', CD.waLink('123', 'x'), '');

console.log('--- money, dates, times');
ok('Indian grouping', CD.group(1234567), '12,34,567');
ok('money in Bangla', CD.money(45000, 'bn'), '৳৪৫,০০০');
ok('addDays across a month', CD.addDays('2026-01-30', 3), '2026-02-02');
ok('diffDays', CD.diffDays('2026-03-01', '2026-02-27'), 2);
ok('fmtTime afternoon', CD.fmtTime('14:30', 'bn'), 'দুপুর ২:৩০');
ok('fmtTime evening en', CD.fmtTime('18:05', 'en'), '6:05 PM');
ok('fmtDate', CD.fmtDate('2026-12-04', 'bn'), '৪ ডিসেম্বর (শুক্রবার)');

console.log('--- slots and bookings');
const clinic = CD.withDefaults({ id: 'c1', name: 'টেস্ট ক্লিনিক', hours: { days: [0, 1, 2, 3, 4, 6], open: '10:00', close: '12:00', slot: 30 } });
ok('slots on an open day', CD.slots(clinic, '2026-12-05'), ['10:00', '10:30', '11:00', '11:30']);
ok('closed on Friday', CD.slots(clinic, '2026-12-04'), []);
const now = new Date(2026, 11, 5, 10, 20);
ok('past times today are hidden (30 min notice)', CD.slots(clinic, '2026-12-05', now), ['11:00', '11:30']);
ok('open days skip Friday', CD.openDays(clinic, '2026-12-03', 3, now), ['2026-12-03', '2026-12-05', '2026-12-06']);
let r = CD.checkBooking({ name: ' রহিম  উদ্দিন ', phone: '01712-345678', service: 'স্কেলিং', date: '2026-12-06', time: '10:30' }, clinic, now);
ok('a good booking passes, cleaned', [r.ok, r.data.name, r.data.phone, r.data.status, r.data.source], [true, 'রহিম উদ্দিন', '8801712345678', 'new', 'web']);
r = CD.checkBooking({ name: 'x', phone: '123', service: '', date: '2026-12-01', time: '' }, clinic, now);
ok('bad booking → every error', Object.keys(r.errors).sort(), ['date', 'name', 'phone', 'service']);
r = CD.checkBooking({ name: 'করিম', phone: '01712345678', service: 'x', date: '2026-12-06', time: '09:00' }, clinic, now);
ok('a time outside the hours is refused', r.errors, { time: 'time' });

console.log('--- templates');
ok('empty placeholders are dropped cleanly', CD.fill('ঠিকানা: {address}। ধন্যবাদ {name}।', { name: 'রহিম' }), 'ঠিকানা। ধন্যবাদ রহিম।');
ok('clinic wording overrides the default', CD.template(CD.withDefaults({ templates: { due: 'বাকি {due}' } }), 'due'), 'বাকি {due}');
ok('blank custom wording falls back', CD.template(CD.withDefaults({ templates: { due: '  ' } }), 'due'), CD.TEMPLATES.due);

console.log('--- balance');
const pt = { visits: [{ total: 9000, paid: 5000 }, { total: 500, paid: 500 }], payments: [{ amount: 1000 }] };
ok('bill − paid − later payments', CD.balance(pt), 3000);

console.log('--- follow-up engine');
const T = '2026-12-10';
const d = (n) => CD.addDays(T, n);
const fc = CD.withDefaults({ id: 'c1', name: 'টেস্ট', reviewLink: 'https://g.page/r/x', services: [
  { name: 'দাঁত তোলা', followUpDays: 1 }, { name: 'রুট ক্যানেল', followUpDays: 2 }, { name: 'স্কেলিং', followUpDays: 0 }] });
const P = (id, visits, payments) => ({ id, name: 'রোগী ' + id, phone: '0171234567' + id.slice(-1), visits, payments: payments || [] });
const V = (id, date, service, total, paid) => ({ id, date, service, total: total || 0, paid: paid === undefined ? total || 0 : paid });
const state = (patients, bookings, log) => ({ clinic: fc, patients, bookings: bookings || [], log: log || {} });
const types = (items) => items.map((i) => i.type + ':' + (i.patient ? i.patient.id : i.booking.id));

let items = CD.followups(state([P('p1', [V('v1', d(-1), 'দাঁত তোলা')])]), T);
ok('extraction yesterday → check on them today', types(items).filter((x) => x.startsWith('post')), ['post:p1']);
items = CD.followups(state([P('p1', [V('v1', d(-9), 'দাঁত তোলা')])]), T);
ok('…but not a week later', types(items).filter((x) => x.startsWith('post')), []);
items = CD.followups(state([P('p1', [V('v1', d(-1), 'স্কেলিং')])]), T);
ok('no follow-up days → no check-in', types(items).filter((x) => x.startsWith('post')), []);

items = CD.followups(state([], [{ id: 'b1', name: 'ক', phone: '01712345678', date: d(1), time: '10:00', status: 'confirmed' }]), T);
ok('confirmed appointment tomorrow → reminder today', types(items), ['remind:b1']);
items = CD.followups(state([], [{ id: 'b1', date: d(1), status: 'new' }]), T);
ok('an unconfirmed booking gets no reminder', types(items), []);
items = CD.followups(state([], [{ id: 'b1', date: d(3), status: 'confirmed' }]), T);
ok('no reminder three days early', types(items), []);
items = CD.followups(state([], [{ id: 'b1', date: d(-1), status: 'noshow' }]), T);
ok('missed yesterday → rebook today', types(items), ['noshow:b1']);

const owing = P('p2', [V('v2', d(-8), 'রুট ক্যানেল', 9000, 5000)]);
items = CD.followups(state([owing]), T).filter((i) => i.type === 'due');
ok('money owed, 8 days after the visit → due reminder', [items.length, items[0] && items[0].amount, items[0] && items[0].key], [1, 4000, 'due:p2:' + d(-1)]);
items = CD.followups(state([owing], [], { ['due:p2:' + d(-1)]: { status: 'done', at: d(-3) } }), T).filter((i) => i.type === 'due');
ok('reminded 3 days ago → quiet for now', items.length, 0);
const owingLong = P('p2', [V('v2', d(-30), 'রুট ক্যানেল', 9000, 5000)]);
items = CD.followups(state([owingLong], [], { ['due:p2:' + d(-23)]: { status: 'done', at: d(-23) } }), T).filter((i) => i.type === 'due');
ok('reminded 23 days ago, still owing → remind again (every 14 days)', items.map((i) => i.key), ['due:p2:' + d(-9)]);
items = CD.followups(state([P('p3', [V('v3', d(-8), 'স্কেলিং', 2000, 2000)])]), T).filter((i) => i.type === 'due');
ok('paid in full → no due reminder', items.length, 0);

items = CD.followups(state([P('p4', [V('v4', d(-2), 'স্কেলিং')])]), T);
ok('two days after a visit → ask for a review', types(items), ['review:p4']);
items = CD.followups(state([P('p4', [V('v4', d(-2), 'স্কেলিং')])], [], { 'review:p4:old': { status: 'done', at: d(-200) } }), T);
ok('…but only ever once per patient', types(items), []);
items = CD.followups({ clinic: CD.withDefaults({ name: 'x' }), patients: [P('p4', [V('v4', d(-2), 'স্কেলিং')])], bookings: [], log: {} }, T);
ok('no review link → no review request', types(items), []);

const old = P('p5', [V('v5', d(-181), 'স্কেলিং')]);
items = CD.followups(state([old]), T).filter((i) => i.type === 'recall');
ok('six months since the last visit → recall', items.map((i) => i.key), ['recall:p5:' + d(-181)]);
items = CD.followups(state([old], [{ id: 'b9', patientId: 'p5', date: d(5), status: 'confirmed' }]), T).filter((i) => i.type === 'recall');
ok('already booked → no recall', items.length, 0);
items = CD.followups(state([old], [{ id: 'b9', phone: '01712345675', date: d(5), status: 'new' }]), T).filter((i) => i.type === 'recall');
ok('booked from the website under the same number → no recall', items.length, 0);

const k = 'recall:p5:' + d(-181);
ok('sent → gone', CD.followups(state([old], [], { [k]: { status: 'done', at: T } }), T).filter((i) => i.type === 'recall').length, 0);
ok('skipped → gone', CD.followups(state([old], [], { [k]: { status: 'skipped', at: T } }), T).filter((i) => i.type === 'recall').length, 0);
ok('snoozed → gone until the date', CD.followups(state([old], [], { [k]: { status: 'snoozed', until: d(3) } }), T).filter((i) => i.type === 'recall').length, 0);
ok('snooze over → back', CD.followups(state([old], [], { [k]: { status: 'snoozed', until: d(3) } }), d(3)).filter((i) => i.type === 'recall').length, 1);

items = CD.followups(state([old, owing, P('p1', [V('v1', d(-1), 'দাঁত তোলা')])], [{ id: 'b1', date: d(1), status: 'confirmed' }]), T);
ok('ordered: reminders, check-ins, dues, …, recalls', items.map((i) => i.type), ['remind', 'post', 'due', 'review', 'recall']);

console.log('--- messages');
const msg = CD.message('due', { patient: owing, amount: 4000 }, fc, {});
ok('due message carries the name and the amount in Bangla', [/রোগী p2/.test(msg), /৪,০০০ টাকা/.test(msg), /\{/.test(msg)], [true, true, false]);
const rm = CD.message('remind', { booking: { name: 'করিম', date: '2026-12-11', time: '17:00', service: 'স্কেলিং' } }, fc, {});
ok('reminder message has day and time', /১১ ডিসেম্বর/.test(rm) && /বিকেল ৫:০০/.test(rm), true);
const rc = CD.message('recall', { patient: old, visit: old.visits[0] }, fc, { bookLink: 'https://x.test/book.html?c=c1' });
ok('recall message has the booking link and 6 months', /https:\/\/x\.test\/book\.html\?c=c1/.test(rc) && /৬ মাস/.test(rc), true);

console.log('--- csv');
ok('formula-looking cells are neutralised', CD.csv([['=HYPERLINK("x")', 'a,b']]), '﻿"\'=HYPERLINK(""x"")","a,b"');

console.log(fail ? `\n${fail} FAILED` : '\nall passed');
process.exit(fail ? 1 : 0);
