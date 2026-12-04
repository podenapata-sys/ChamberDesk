# ChamberDesk app — setup and onboarding

The app is in this folder:

| Page | Who uses it | Address once Pages is on |
|---|---|---|
| `index.html` | the clinic (dashboard) | `…/app/` |
| `book.html?c=<clinic>` | patients (booking page, in the clinic's own name, logo and colour) | `…/app/book.html?c=smile-dental` |

## 1. Demo mode (works now)

With `firebase: null` in `config.js`, everything runs in the browser with a sample clinic.
Open `…/app/` for the dashboard and `…/app/book.html` for its booking page. A booking made on
the booking page shows up in the dashboard, as long as both are opened in the same browser.
**নমুনা ডেটা আবার সাজান** (on the yellow bar) puts the sample data back, and it is laid out
afresh each day so the dates always look current. Use it for sales demos. In demo mode WhatsApp
opens without a number (the sample numbers are made up), and the demo clinic's WhatsApp is your
own `vendorWhatsApp` from `config.js`, so a prospect who books on the demo page messages you.

## 2. Going live (once, for ChamberDesk as a whole)

1. **Create the project.** Go to [console.firebase.google.com](https://console.firebase.google.com)
   → Add project (the free Spark plan is enough to start) → add a **Web app** → copy its config into
   `app/config.js` as `firebase: { apiKey: …, authDomain: …, projectId: …, appId: … }`. These values
   identify the project; they are not passwords.
2. **Create the database.** Firestore Database → Create database → production mode →
   location `asia-south1` (Mumbai, the closest to Dhaka).
3. **Publish the rules.** Firestore → Rules → paste `app/firestore.rules` → Publish.
4. **Turn on sign-in.** Authentication → Sign-in method → enable **Email/Password**.
   Then Authentication → Settings → User actions → **untick "Enable create (sign-up)"**.
   Future Stack creates every account, and the rules rely on that.
5. **Allow the site's domain.** Authentication → Settings → Authorized domains → add
   `podenapata-sys.github.io` (and the custom domain once you buy it).

## 3. Onboarding a clinic (about 10 minutes each)

1. **Create the clinic's account.** Firebase → Authentication → Users → **Add user**, with the
   clinic's email and a temporary password.
2. **Run the setup screen.** Send them `…/app/`. On the first sign-in it asks for the clinic
   name, the booking-link name (for example `smile-dental`) and the WhatsApp number.
3. **Fill in Settings (সেটিংস) together:** logo, colour, opening hours, treatments with prices
   and follow-up days, the Google review link, and the wording of the messages if they want.
4. **Share the booking link** (Settings shows it with a copy button). Put it on the Facebook page's
   "Book now" button, on Google Maps (website / appointment link) and in WhatsApp status.
5. **Staff logins (Pro plan).** Create the staff member's account as in step 1. Then, in Firestore:
   - add their UID (Authentication → Users) to `clinics/<id>.ownerUids`;
   - create a document `users/<their UID>` with `{ clinicId: "<id>" }`.
6. **Set the plan.** `clinics/<id>.plan` is `starter`, `clinic` or `pro`. Only you can change it
   from the console; the clinic can't. Nothing is locked by plan yet.

## How the follow-ups work

The **ফলো-আপ** tab works out every morning who the clinic should message, and writes the message.
Staff tap **WhatsApp-এ পাঠান**, WhatsApp opens with the text ready, and they press send. The item
then disappears and does not come back. **পরে** hides it for 3 days. **বাদ দিন** drops it.

| Follow-up | When | Default |
|---|---|---|
| Appointment reminder | the day before a confirmed appointment | — |
| Post-treatment check | N days after a treatment with "খোঁজ নিন" days set | extraction 1, RCT 2, implant 3 |
| Missed appointment | the day after a "আসেননি", for a week | — |
| Money owed | N days after the visit, then every M days while money is still owed | 7, then every 14 |
| Review request | once per patient, a couple of days after a visit (only if a review link is set) | 2 days |
| Check-up recall | ~6 months after the last visit, when nothing is booked | 180 days |

The wording of every message is editable in Settings → মেসেজ.

## Limits to know

- **Messages are sent by one tap, not automatically.** Fully automatic sending needs the WhatsApp
  Business API, which Meta charges for each message. That is a possible Pro add-on later.
- **New bookings:** the clinic sees them in the dashboard (the বুকিং tab and **রিফ্রেশ**). The
  patient is also offered a button to message the clinic on WhatsApp, which acts as the alert.
  There are no push notifications yet.
- **Firebase free plan:** each dashboard opening reads that clinic's bookings, patients and log.
  This is fine for the pilot clinics. Past roughly 20 busy clinics, move to the pay-as-you-go
  Blaze plan, which costs very little at this size, or add paging.
- The dashboard is in Bangla only. The booking page has Bangla and English.
- Patient records are health data. Tell each clinic, in writing, that their data is stored in
  Google Firebase, and that only their accounts can read it.

## Tests

```bash
node tools/core.test.js                 # follow-up engine, phones, money, slots, messages
node tools/store-firebase.test.mjs      # live-mode adapter against a fake SDK
node tools/e2e-demo.js /tmp/shots       # whole demo in Chromium (needs playwright)
# security rules + the live adapter through them, in the Firestore emulator
# (needs Java and: npm i firebase-tools @firebase/rules-unit-testing firebase):
npx firebase emulators:exec --only firestore --project demo-chamberdesk "node tools/firestore-rules.test.js"
```
