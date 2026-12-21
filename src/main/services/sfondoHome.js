// L'immagine di sfondo della home (#2649): la copia nella cartella dati (copieIcone) e il token `home.sfondo` che la nomina.
// Le strade (Preferenze, chat, tasto destro su un'immagine) passano tutte da `imposta`; qui non si decide chi può chiamarla.
// Prove: tests/unit/sfondoHome.test.mjs, tests/sfondo-home.spec.mjs.

'use strict';

const Copie = require('./copieIcone');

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

Copie.usaCopie('sfondo-home', async () => {
  try { return [salvato(await globalThis.SN_STORAGE.getSettings())]; } catch (_) { return []; }
});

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
  const { applySettingsUpdate } = require('./impostazioniEffettive');
  const correnti = await globalThis.SN_STORAGE.getSettings();
  await applySettingsUpdate({ themeTokens: T.conModifica(correnti.themeTokens, { [TOKEN]: rif }) }, { scelta: true });
  return { ok: true, rif };
}

// Nel backup l'immagine viaggia intera: il rimando da solo, su un altro computer, non porta a niente.
async function perEsportare(settings) {
  const rif = salvato(settings);
  if (!rif) return settings;
  const dato = await Copie.comeDato(rif);
  return dato ? { ...settings, themeTokens: { ...settings.themeTokens, [TOKEN]: dato } } : settings;
}

// All'importazione l'immagine del backup torna una copia: senza, la whitelist dei token la scarterebbe.
async function daImportare(settings) {
  const v = settings && settings.themeTokens && settings.themeTokens[TOKEN];
  if (typeof v !== 'string' || !/^data:image\//i.test(v)) return settings;
  const rif = await fuoriIncognito(() => Copie.conserva(v, { tetto: TETTO_BYTE }));
  const tokens = { ...settings.themeTokens };
  if (rif && globalThis.SN_THEME_TOKENS.validate(TOKEN, rif)) tokens[TOKEN] = rif;
  else delete tokens[TOKEN];
  return { ...settings, themeTokens: tokens };
}

module.exports = { imposta, perEsportare, daImportare, TOKEN, TETTO_BYTE };
