// Esplorazione del giro 1 di #2800.1: quali finestre fisse Filo rifiuta da solo.
import { test, expect } from '../../fixtures/electron.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const FISSA = 'position:fixed;top:30%;left:20%;width:420px;padding:20px;background:#eee;z-index:99';
const finestra = (testo, no, si, { cls = 'css-1', id = '', btn = '', stile = FISSA } = {}) => `
  <div class="${cls}" ${id ? `id="${id}"` : ''} style="${stile}"><p>${testo}</p>
  <button ${btn} data-n="no">${no}</button><button data-n="si">${si}</button></div>`;

const CASI = {
  // I tre del feedback
  firma: finestra('Lease agreement from Mario Rossi. By signing you consent to use electronic signatures.', 'Decline to sign', 'Sign'),
  chiamata: finestra('Anna wants to record this call. Do you consent?', 'Decline', 'Allow'),
  visita: finestra('Consenso informato per la visita di domani', 'Rifiuta', 'Firma'),
  // Lingue
  fr: finestra('Anna veut enregistrer cet appel. Donnez-vous votre consentement ?', 'Refuser', 'Accepter'),
  de: finestra('Anna möchte das Gespräch aufzeichnen. Einwilligung erteilen?', 'Ablehnen', 'Zustimmen'),
  es: finestra('Consentimiento informado para la visita', 'Rechazar', 'Firmar'),
  // Finestre con un nome che dice consenso
  nome_modal: finestra('Anna wants to record this call. Do you consent?', 'Decline', 'Allow', { cls: 'consent-modal' }),
  nome_recording: finestra('Anna wants to record this call. Do you consent?', 'Decline', 'Allow', { cls: 'RecordingConsentDialog_root__x1' }),
  nome_firma: finestra('Lease agreement from Mario Rossi. By signing you consent to use electronic signatures.', 'Decline to sign', 'Sign', { id: 'esign-consent' }),
  nome_visita: finestra('Consenso informato per la visita di domani', 'Rifiuta', 'Firma', { cls: 'consenso-informato' }),
  nome_privacy: finestra('Dr. Rossi asks to share your medical record with the clinic.', 'Decline', 'Share', { cls: 'privacy-request' }),
  // Banner veri
  ok_cookie: finestra('We use cookies to improve your experience.', 'Decline', 'Accept'),
  ok_it: finestra('Questo sito usa i cookie, anche di terze parti.', 'Rifiuta', 'Accetta'),
  tracciamento_it: finestra('Con il tuo consenso usiamo strumenti di tracciamento per statistiche e pubblicità.', 'Rifiuta', 'Accetta'),
  tracking_en: finestra('We and our partners use tracking technologies for analytics and advertising. Do you consent?', 'Reject all', 'Accept all'),
  traceurs_fr: finestra('Avec votre consentement, nos partenaires et nous utilisons des traceurs pour mesurer l’audience.', 'Tout refuser', 'Tout accepter'),
  tracking_de: finestra('Mit Ihrer Einwilligung nutzen wir Tracking für Statistik und Werbung.', 'Alle ablehnen', 'Alle akzeptieren'),
  privacy_en: finestra('We value your privacy. We and our partners process personal data with your consent.', 'Reject all', 'Accept all'),
  // Dove cookie c'entra per caso
  ricetta: finestra('Anna wants to share a recipe with you: Christmas cookies.', 'Decline', 'Accept'),
  chiamata_nota: finestra('Anna wants to record this call. Do you consent? This page uses cookies.', 'Decline', 'Allow'),
};

for (const [nome, html] of Object.entries(CASI)) {
  test(`esplora ${nome}`, async ({ openTab, testServer }) => {
    const page = await testServer.openReady(openTab, `<title>${nome}</title><style>body{margin:0}</style><div style="height:1500px">contenuto</div>${html}
      <script>window.__p=[];document.addEventListener('click',e=>{const b=e.target.closest('[data-n]');if(b)window.__p.push(b.dataset.n)},true)</script>`);
    await sleep(4000);
    const p = await page.evaluate(() => window.__p);
    const vis = await page.evaluate(() => { const r = document.querySelector('[data-n]').getBoundingClientRect(); return r.width > 0; });
    console.log(`ESITO ${nome}: premuti=${JSON.stringify(p)} visibile=${vis}`);
    expect(true).toBe(true);
  });
}
