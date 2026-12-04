/* ChamberDesk — the public booking page for one clinic: book.html?c=<clinic id>.
 * Name, mobile number, treatment, a day and a time; the booking lands in the clinic's
 * dashboard, and the patient can also ping the clinic on WhatsApp straight away. */
(function () {
  'use strict';
  const { h, clear, icon, setBrand, logo } = UI;
  const root = document.getElementById('root');

  const T = {
    bn: {
      title: 'অ্যাপয়েন্টমেন্ট বুক করুন', openNow: 'এখন খোলা', closedNow: 'এখন বন্ধ',
      name: 'আপনার নাম', phone: 'মোবাইল নম্বর', phoneHint: 'এই নম্বরে WhatsApp-এ নিশ্চিত করা হবে',
      service: 'কোন চিকিৎসা দরকার?', other: 'অন্য / নিশ্চিত নই', pick: 'বেছে নিন',
      day: 'কোন দিন?', time: 'কোন সময়?', anyTime: 'যেকোনো সময়', note: 'কিছু জানাতে চাইলে (ঐচ্ছিক)',
      notePh: 'যেমন: কোন দাঁতে ব্যথা, কতদিন ধরে', submit: 'বুকিং পাঠান', sending: 'পাঠানো হচ্ছে…',
      eName: 'নাম লিখুন', ePhone: 'সঠিক মোবাইল নম্বর লিখুন (যেমন 01712-345678)', eService: 'চিকিৎসা বেছে নিন',
      eDate: 'একটি দিন বেছে নিন', eTime: 'একটি সময় বেছে নিন', eSend: 'বুকিং পাঠানো যায়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন, বা সরাসরি কল করুন।',
      done: 'বুকিং পাঠানো হয়েছে!', doneText: 'ক্লিনিক শিগগিরই আপনার নম্বরে নিশ্চিত করবে।',
      waAlso: 'WhatsApp-এ ক্লিনিককে জানান', again: 'আরেকটি বুকিং', call: 'কল করুন', map: 'ম্যাপ',
      notFound: 'ক্লিনিকটি পাওয়া যায়নি', notFoundText: 'লিংকটি ঠিক আছে কি না দেখুন।', noDays: 'এই মুহূর্তে অনলাইনে বুকিংয়ের সময় নেই — অনুগ্রহ করে কল করুন।',
      demo: 'ডেমো — এই বুকিং শুধু এই ব্রাউজারে জমা হবে।', made: 'দিয়ে তৈরি', lang: 'English',
      waText: (b, c) => `আসসালামু আলাইকুম, আমি ${b.name}। ওয়েবসাইট থেকে ${b.service}-এর জন্য ${CD.fmtDate(b.date, 'bn')}${b.time ? ', ' + CD.fmtTime(b.time, 'bn') : ''}-এ বুকিং দিয়েছি। আমার নম্বর ${CD.showPhone(b.phone)}।`,
    },
    en: {
      title: 'Book an appointment', openNow: 'Open now', closedNow: 'Closed now',
      name: 'Your name', phone: 'Mobile number', phoneHint: 'We will confirm on WhatsApp at this number',
      service: 'Which treatment?', other: 'Other / not sure', pick: 'Choose',
      day: 'Which day?', time: 'What time?', anyTime: 'Any time', note: 'Anything to tell us (optional)',
      notePh: 'e.g. which tooth hurts, for how long', submit: 'Send booking', sending: 'Sending…',
      eName: 'Enter your name', ePhone: 'Enter a valid mobile number (e.g. 01712-345678)', eService: 'Choose a treatment',
      eDate: 'Choose a day', eTime: 'Choose a time', eSend: 'Could not send the booking. Check the internet and try again, or call us.',
      done: 'Booking sent!', doneText: 'The clinic will confirm on your number shortly.',
      waAlso: 'Tell the clinic on WhatsApp', again: 'Book another', call: 'Call', map: 'Map',
      notFound: 'Clinic not found', notFoundText: 'Please check the link.', noDays: 'No online slots right now — please call the clinic.',
      demo: 'Demo — this booking is only saved in this browser.', made: 'made with', lang: 'বাংলা',
      waText: (b, c) => `Hello, I am ${b.name}. I booked ${b.service} on ${CD.fmtDate(b.date, 'en')}${b.time ? ', ' + CD.fmtTime(b.time, 'en') : ''} on your website. My number is ${CD.showPhone(b.phone)}.`,
    },
  };
  let lang = 'bn';
  try { if (localStorage.getItem('cd_book_lang') === 'en') lang = 'en'; } catch (e) { /* ignore */ }
  const t = (k) => T[lang][k];

  let store, clinic, cid;
  const form = { name: '', phone: '', service: '', date: '', time: null, note: '' };

  function brandName() { return lang === 'en' && clinic.nameEn ? clinic.nameEn : clinic.name; }

  function header() {
    const open = CD.openNow(clinic);
    const pill = h('span', { class: 'open-pill', style: { color: open ? 'var(--ok)' : 'var(--muted)' } }, h('i'), open ? t('openNow') : t('closedNow'));
    return h('header', { class: 'bk-head' }, logo(clinic),
      h('div', { class: 'grow' }, h('h1', { text: brandName() }),
        clinic.address ? h('div', { class: 'small muted', text: clinic.address }) : null, pill),
      h('button', { class: 'btn sm lang', type: 'button', text: t('lang'), onclick: () => { lang = lang === 'bn' ? 'en' : 'bn'; try { localStorage.setItem('cd_book_lang', lang); } catch (e) { /* ignore */ } render(); } }));
  }

  function footer() {
    const acts = h('div', { class: 'row', style: { justifyContent: 'center', marginTop: '14px' } });
    const tel = CD.normPhone(clinic.phone || clinic.whatsapp);
    if (tel) acts.appendChild(h('a', { class: 'btn', href: 'tel:+' + tel, icon: 'phone' }, t('call')));
    if (/^https:\/\//.test(clinic.mapLink || '')) acts.appendChild(h('a', { class: 'btn', href: clinic.mapLink, target: '_blank', rel: 'noopener', icon: 'map' }, t('map')));
    return [acts, h('p', { class: 'bk-foot' }, (window.CD_CONFIG && CD_CONFIG.product) || 'ChamberDesk', ' ', t('made'))];
  }

  function render() {
    document.documentElement.lang = lang;
    document.title = t('title') + ' — ' + brandName();
    clear(root);
    if (store.mode === 'demo') root.appendChild(h('div', { class: 'demo-bar', style: { borderRadius: '0 0 12px 12px' }, text: t('demo') }));
    root.appendChild(header());
    const days = CD.openDays(clinic, CD.today(), 14, new Date());
    if (!form.date || days.indexOf(form.date) < 0) form.date = days[0] || '';
    const card = h('form', { class: 'card', novalidate: true, onsubmit: submit });
    card.appendChild(h('h2', { text: t('title') }));
    const errs = {};
    const err = (k) => (errs[k] = h('div', { class: 'err', hidden: true }));

    card.appendChild(h('label', { class: 'f', for: 'f-name', text: t('name') }));
    card.appendChild(h('input', { class: 'in', id: 'f-name', autocomplete: 'name', maxlength: 60, value: form.name, oninput: (e) => { form.name = e.target.value; } }));
    card.appendChild(err('name'));
    card.appendChild(h('label', { class: 'f', for: 'f-phone', text: t('phone') }));
    card.appendChild(h('input', { class: 'in', id: 'f-phone', type: 'tel', inputmode: 'tel', autocomplete: 'tel', placeholder: '01XXX-XXXXXX', maxlength: 20, value: form.phone, oninput: (e) => { form.phone = e.target.value; } }));
    card.appendChild(h('div', { class: 'small muted', text: t('phoneHint') }));
    card.appendChild(err('phone'));

    card.appendChild(h('label', { class: 'f', for: 'f-svc', text: t('service') }));
    const sel = h('select', { class: 'in', id: 'f-svc', onchange: (e) => { form.service = e.target.value; } },
      h('option', { value: '', text: t('pick') }),
      clinic.services.filter((s) => s.name).map((s) => h('option', { value: s.name, text: s.name + (s.price ? ' — ' + s.price : ''), selected: form.service === s.name })),
      h('option', { value: t('other'), text: t('other'), selected: form.service === t('other') }));
    card.appendChild(sel);
    card.appendChild(err('service'));

    card.appendChild(h('label', { class: 'f', text: t('day') }));
    if (!days.length) card.appendChild(h('p', { class: 'muted', text: t('noDays') }));
    const dateRow = h('div', { class: 'dates', role: 'radiogroup', 'aria-label': t('day') });
    days.forEach((d) => {
      const rel = CD.diffDays(d, CD.today());
      const top = rel === 0 ? (lang === 'en' ? 'Today' : 'আজ') : rel === 1 ? (lang === 'en' ? 'Tomorrow' : 'কাল') : (lang === 'en' ? CD.DAYS_EN[CD.weekday(d)] : CD.DAYS_BN_SHORT[CD.weekday(d)]);
      dateRow.appendChild(h('button', { type: 'button', class: 'dchip' + (form.date === d ? ' on' : ''), role: 'radio', 'aria-checked': form.date === d ? 'true' : 'false',
        onclick: () => { form.date = d; form.time = null; render(); } }, top, h('small', { text: CD.fmtDateShort(d, lang) })));
    });
    card.appendChild(dateRow);
    card.appendChild(err('date'));

    if (form.date) {
      card.appendChild(h('label', { class: 'f', text: t('time') }));
      const times = h('div', { class: 'times', role: 'radiogroup', 'aria-label': t('time') });
      times.appendChild(h('button', { type: 'button', class: 'tchip' + (form.time === '' ? ' on' : ''), onclick: () => { form.time = ''; render(); } }, t('anyTime')));
      CD.slots(clinic, form.date, new Date()).forEach((s) => {
        times.appendChild(h('button', { type: 'button', class: 'tchip' + (form.time === s ? ' on' : ''), onclick: () => { form.time = s; render(); } }, CD.fmtTime(s, lang)));
      });
      card.appendChild(times);
      card.appendChild(err('time'));
    }

    card.appendChild(h('label', { class: 'f', for: 'f-note', text: t('note') }));
    card.appendChild(h('textarea', { class: 'in', id: 'f-note', maxlength: 300, placeholder: t('notePh'), oninput: (e) => { form.note = e.target.value; } }, form.note));
    card.appendChild(h('input', { class: 'hp', id: 'f-web', tabindex: '-1', autocomplete: 'off', 'aria-hidden': 'true' }));
    card.appendChild(err('send'));
    card.appendChild(h('button', { class: 'btn primary block', type: 'submit', style: { marginTop: '16px', minHeight: '50px', fontSize: '16.5px' } }, t('submit')));
    card._errs = errs;
    root.appendChild(card);
    footer().forEach((x) => root.appendChild(x));
  }

  async function submit(e) {
    e.preventDefault();
    const card = e.currentTarget, errs = card._errs;
    Object.values(errs).forEach((x) => { x.hidden = true; });
    if (card.querySelector('#f-web').value) return;   // a bot filled the hidden field
    const res = CD.checkBooking({ name: form.name, phone: form.phone, service: form.service, date: form.date, time: form.time || '', note: form.note, lang }, clinic, new Date());
    if (form.time === null && CD.slots(clinic, form.date, new Date()).length) res.errors.time = 'time';
    const keys = Object.keys(res.errors);
    if (keys.length) {
      keys.forEach((k) => { if (errs[k]) { errs[k].textContent = t('e' + k.charAt(0).toUpperCase() + k.slice(1)); errs[k].hidden = false; } });
      const first = errs[keys[0]]; if (first) first.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    const btn = card.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = t('sending');
    try {
      await store.createBooking(cid, res.data);
      done(res.data);
    } catch (err) {
      btn.disabled = false; btn.textContent = t('submit');
      errs.send.textContent = t('eSend'); errs.send.hidden = false;
    }
  }

  function done(b) {
    clear(root);
    root.appendChild(header());
    const wa = CD.waLink(clinic.whatsapp, T[lang].waText(b, clinic));
    root.appendChild(h('div', { class: 'card', style: { textAlign: 'center' } },
      h('div', { class: 'done-ic', icon: 'check' }),
      h('h2', { text: t('done') }),
      h('p', { class: 'muted' }, t('doneText')),
      h('p', { style: { fontWeight: '600' } }, b.service, ' · ', CD.fmtDate(b.date, lang), b.time ? ' · ' + CD.fmtTime(b.time, lang) : ''),
      wa ? h('a', { class: 'btn wa block', href: wa, target: '_blank', rel: 'noopener', icon: 'wa', style: { marginTop: '8px' } }, t('waAlso')) : null,
      h('button', { class: 'btn block', style: { marginTop: '8px' }, onclick: () => { form.date = ''; form.time = null; form.note = ''; form.service = ''; render(); } }, t('again'))));
    footer().forEach((x) => root.appendChild(x));
    window.scrollTo(0, 0);
  }

  (async function start() {
    try {
      store = await CDStore.open();
      cid = new URLSearchParams(location.search).get('c') || (store.mode === 'demo' ? 'demo' : '');
      const c = CD.slugOk(cid) ? await store.getClinic(cid) : null;
      if (!c) {
        clear(root).appendChild(h('div', { class: 'card', style: { marginTop: '40px', textAlign: 'center' } }, h('h1', { text: T[lang].notFound }), h('p', { class: 'muted', text: T[lang].notFoundText })));
        return;
      }
      clinic = CD.withDefaults(c);
      setBrand(clinic.color);
      render();
    } catch (err) {
      clear(root).appendChild(h('div', { class: 'card', style: { marginTop: '40px' } }, h('p', { text: T[lang].eSend })));
    }
  })();
})();
