// L'immagine di sfondo della home (#2649): la copia nella cartella dati (copieIcone) e il token `home.sfondo` che la nomina.
// Le strade (Preferenze, chat, tasto destro su un'immagine) passano tutte da `imposta`; qui non si decide chi può chiamarla.
// Prove: tests/unit/sfondoHome.test.mjs, tests/sfondo-home.spec.mjs.

'use strict';

const Copie = require('./copieIcone');
if (!globalThis.SN_SFONDO_HOME) require('../../shared/sfondoHome.js');

const TOKEN = 'home.sfondo';
// Una foto del telefono pesa 3-8 MB; le pagine la riducono prima (SN_IMMAGINI_CHAT), il tetto è la rete dietro.
const TETTO_BYTE = 12 * 1024 * 1024;
const TIPI = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif', 'image/bmp']);

const Disco = () => require('../shim/storage');
const fuoriIncognito = (fn) => { try { return Disco().runNormale(fn); } catch (_) { return fn(); } };

function salvato(settings) {
  const v = settings && settings.themeTokens && settings.themeTokens[TOKEN];
  return typeof v === 'string' && Copie.eCopia(v) ? v : '';
}

// Gli ultimi cambi dello sfondo che si possono ancora annullare: la foto di prima deve esserci anche dopo un riavvio.
const CAMBI_TENUTI = 30;
async function rifDeiCambi() {
  const lista = await require('./registroCambi').lista();
  const suoi = lista.filter((e) => (e.cambi || []).some((c) => /^(themeTokens\.home\.sfondo|caroselloSfondo\.immagini)$/.test(String(c && c.chiave))));
  return suoi.slice(-CAMBI_TENUTI).flatMap((e) => JSON.stringify(e.cambi).match(/filo:\/\/icone\/[0-9a-f]{40}\.[a-z]+/g) || []);
}

// Un magazzino che non risponde si lascia fallire: chi toglie le copie senza padrone riprova invece di togliere le foto.
Copie.usaCopie('sfondo-home', async () => {
  const s = await globalThis.SN_STORAGE.getSettings();
  return [salvato(s), ...globalThis.SN_SFONDO_HOME.giro(s && s.caroselloSfondo).immagini.map((i) => i.src), ...await rifDeiCambi()];
});

// La copia su disco di un'immagine che Filo ha già in mano: in incognito quelle della chat stanno solo in memoria, ma lo
// sfondo scelto è un'impostazione e resta. '' se non è un'immagine, o se la sua copia non c'è più.
async function aCopia(src) {
  if (Copie.eCopia(src)) return (await Copie.comeDato(src)) ? src : '';
  if (typeof src !== 'string' || !/^data:image\//i.test(src)) return '';
  return fuoriIncognito(() => Copie.conserva(src, { tetto: TETTO_BYTE }));
}

// Quello che il giro ricorda fra un avvio e l'altro: { src, ultimo } dell'orologio e `chi`, gli ultimi sfondi messi con
// autore, licenza e file. Uno sfondo che entra nel carosello dopo un riavvio dice ancora di chi è.
const CHIAVE = () => globalThis.SN_CONST.STORAGE_KEYS.SFONDO_CAROSELLO;
const stato = () => fuoriIncognito(async () => (await globalThis.chrome.storage.local.get(CHIAVE()))[CHIAVE()] || {});
let scritture = Promise.resolve();
const aggiornaStato = (fn) => {
  scritture = scritture.catch(() => {}).then(() => fuoriIncognito(async () => {
    const adesso = await stato();
    await globalThis.chrome.storage.local.set({ [CHIAVE()]: { ...adesso, ...fn(adesso) } });
  }));
  return scritture;
};
const chi = async (src) => { const c = (await stato()).chi; return (c && Object.prototype.hasOwnProperty.call(c, src) && c[src]) || {}; };
async function ricordaChi(src, voce) {
  const { src: _src, ...campi } = globalThis.SN_SFONDO_HOME.giro({ immagini: [{ ...voce, src }] }).immagini[0] || {};
  if (!Object.keys(campi).length) return;
  await aggiornaStato(({ chi: c }) => ({ chi: Object.fromEntries([...Object.entries(c || {}).filter(([k]) => k !== src).slice(1 - CAMBI_TENUTI), [src, campi]]) }));
}

// Un'immagine già copiata (le alternative sotto una risposta, il carosello, la prima trovata) diventa lo sfondo.
// `voce`: chi è, se si sa.
async function metti(src, voce) {
  let r;
  if (Copie.eCopia(src)) {
    const rif = await aCopia(src);
    if (!rif || !globalThis.SN_THEME_TOKENS.validate(TOKEN, rif)) return { ok: false, frase: 'Questa immagine non c\'è più sul computer: scegline un\'altra.' };
    r = await salva(rif);
  } else r = await imposta(src);
  if (r.ok && voce) await ricordaChi(r.rif, voce).catch((e) => console.warn('[Filo] autore dello sfondo non ricordato:', (e && e.message) || e));
  return r;
}

async function salva(rif) {
  const { applySettingsUpdate } = require('./impostazioniEffettive');
  const correnti = await globalThis.SN_STORAGE.getSettings();
  await applySettingsUpdate({ themeTokens: globalThis.SN_THEME_TOKENS.conModifica(correnti.themeTokens, { [TOKEN]: rif }) }, { scelta: true });
  return { ok: true, rif };
}

// `dataUrl`: l'immagine scelta. Torna { ok, rif } o { ok: false, frase } con una frase per l'utente.
// La scelta vale anche dall'incognito, come le altre impostazioni: la copia va sul disco vero.
async function imposta(dataUrl) {
  if (typeof dataUrl !== 'string' || !/^data:image\//i.test(dataUrl)) {
    return { ok: false, frase: 'Questa non è un\'immagine che Filo sa leggere.' };
  }
  const byte = Math.floor((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75);
  if (byte > TETTO_BYTE) {
    return { ok: false, frase: `L'immagine è troppo grande per lo sfondo (circa ${Math.round(byte / 1048576)} MB, il massimo è ${TETTO_BYTE / 1048576} MB).` };
  }
  // Il tipo lo dicono i byte; un'icona o un disegno svg non fanno da sfondo (la whitelist del token li rifiuta).
  const { tipoImmagine, bytesDaDataUrl } = require('./iconaScheda');
  if (!TIPI.has(tipoImmagine(bytesDaDataUrl(dataUrl)))) {
    return { ok: false, frase: 'Questo formato non va bene per lo sfondo: usa una foto JPEG, PNG o WebP.' };
  }
  const rif = await fuoriIncognito(() => Copie.conserva(dataUrl, { tetto: TETTO_BYTE }));
  const T = globalThis.SN_THEME_TOKENS;
  if (!rif || !T.validate(TOKEN, rif)) return { ok: false, frase: 'Non sono riuscito a salvare l\'immagine sul computer: riprova tra poco.' };
  return salva(rif);
}

// Nel backup le immagini viaggiano intere: il rimando da solo, su un altro computer, non porta a niente.
async function perEsportare(settings) {
  const out = { ...settings };
  const rif = salvato(settings);
  const dato = rif ? await Copie.comeDato(rif) : '';
  if (dato) out.themeTokens = { ...settings.themeTokens, [TOKEN]: dato };
  const giro = globalThis.SN_SFONDO_HOME.giro(settings && settings.caroselloSfondo);
  if (giro.immagini.length) {
    const immagini = [];
    for (const i of giro.immagini) { const d = await Copie.comeDato(i.src); if (d) immagini.push({ ...i, src: d }); }
    out.caroselloSfondo = { ...giro, immagini };
  }
  return out;
}

// All'importazione le immagini del backup tornano copie: senza, la whitelist dei token le scarterebbe.
async function daImportare(settings) {
  let out = settings;
  const carosello = settings && settings.caroselloSfondo;
  if (carosello && Array.isArray(carosello.immagini)) {
    const immagini = [];
    for (const i of carosello.immagini.slice(0, globalThis.SN_SFONDO_HOME.MAX_CAROSELLO)) {
      const src = i ? await aCopia(i.src) : '';
      if (src) immagini.push({ ...i, src });
    }
    out = { ...out, caroselloSfondo: globalThis.SN_SFONDO_HOME.giro({ ...carosello, immagini }) };
  }
  const v = settings && settings.themeTokens && settings.themeTokens[TOKEN];
  if (typeof v !== 'string' || !/^data:image\//i.test(v)) return out;
  const rif = await aCopia(v);
  const tokens = { ...settings.themeTokens };
  if (rif && globalThis.SN_THEME_TOKENS.validate(TOKEN, rif)) tokens[TOKEN] = rif;
  else delete tokens[TOKEN];
  return { ...out, themeTokens: tokens };
}

module.exports = { imposta, metti, chi, stato, aggiornaStato, aCopia, perEsportare, daImportare, TOKEN, TETTO_BYTE };
