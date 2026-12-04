/* ChamberDesk settings.
 *
 * firebase: null runs everything in demo mode (data stays in the browser).
 * To go live, create a Firebase project and paste its web config here, e.g.
 *   firebase: { apiKey: "...", authDomain: "...", projectId: "...", appId: "..." }
 * These values identify the project; they are not secrets. Access is controlled by
 * firestore.rules and by turning off public sign-up. See app/SETUP.md. */
window.CD_CONFIG = {
  firebase: null,
  product: 'ChamberDesk',
  vendorWhatsApp: '8801632932249',
};
