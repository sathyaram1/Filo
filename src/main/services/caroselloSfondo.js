// Il carosello dello sfondo della home (#3498): le immagini del giro nelle impostazioni, e la prossima messa quando tocca.
// Quando cambia e se cammina lo dicono le regole di src/shared/sfondoHome.js; qui si scrive e si guarda l'orologio.
// Prove: tests/unit/caroselloSfondo.test.mjs, tests/sfondo-a-parole.spec.mjs.

'use strict';

const path = require('node:path');
const Sfondo = require('./sfondoHome');

const S = () => globalThis.SN_SFONDO_HOME;
const PASSO_MS = 60000;
const leggi = () => globalThis.SN_STORAGE.getSettings();
const giroDi = (s) => S().giro(s && s.caroselloSfondo);

// Un cambio alla volta: due immagini aggiunte in fretta partono tutte e due dal giro giusto.
let coda = Promise.resolve();
const inCoda = (fn) => { const p = coda.then(fn); coda = p.catch(() => {}); return p; };

// Il giro e, se serve, lo sfondo in una scrittura sola: è un cambio solo anche da annullare.
async function salva(correnti, giro, sfondo) {
  const { applySettingsUpdate } = require('./impostazioniEffettive');
  const pezzo = { caroselloSfondo: S().giro(giro) };
  if (sfondo) pezzo.themeTokens = globalThis.SN_THEME_TOKENS.conModifica(correnti.themeTokens, { [S().TOKEN]: sfondo });
  await applySettingsUpdate(pezzo, { scelta: true });
}

// Quelle mostrate piccole in chat entrano grandi quanto lo schermo, e ognuna porta con sé chi è.
async function copiate(voci) {
  const { perSfondo } = require('./immaginiDelleRisposte');
  const pronte = await Promise.all((Array.isArray(voci) ? voci : []).filter((v) => v && v.src).map(async (v) => {
    const piena = await perSfondo(v);
    const src = await Sfondo.aCopia(piena.src);
    return src ? { ...await Sfondo.chi(src), ...piena, src } : null;
  }));
  // La stessa foto in due copie, da sola, non è un giro: i minimi e i massimi contano quelle diverse.
  return [...new Map(pronte.filter(Boolean).map((v) => [v.src, v])).values()];
}

const esito = async () => { const s = await leggi(); const g = giroDi(s); return { ok: true, immagini: g.immagini, ogni: g.ogni, inMoto: S().inMoto(s) }; };

// Le immagini date diventano il giro intero; la prima si vede subito, se lo sfondo di adesso non è già una di loro.
const metti = async (voci, { ogni } = {}) => {
  const nuove = await copiate(voci);
  return inCoda(() => mettiCopie(nuove, ogni));
};
async function mettiCopie(nuove, ogni) {
  if (nuove.length < 2) return { ok: false, frase: 'per un carosello servono almeno due immagini' };
  const s = await leggi();
  const g = giroDi(s);
  const attuale = S().sfondoDi(s);
  await salva(s, { immagini: nuove, ogni: S().ogniValido(ogni) || g.ogni }, nuove.some((v) => v.src === attuale) ? '' : nuove[0].src);
  return esito();
}

// Una in più nel giro. Lo sfondo di adesso ne fa parte: chi aggiunge un'immagine vuole alternarla a quella che vede.
const aggiungi = async (voci, { ogni } = {}) => {
  const nuove = await copiate(voci);
  return inCoda(() => aggiungiCopie(nuove, ogni));
};
async function aggiungiCopie(nuove, ogni) {
  if (!nuove.length) return { ok: false, frase: 'questa immagine non c\'è più sul computer' };
  const s = await leggi();
  const g = giroDi(s);
  const attuale = S().sfondoDi(s);
  const lista = [...g.immagini];
  if (attuale && !lista.some((i) => i.src === attuale)) lista.unshift({ ...await Sfondo.chi(attuale), src: attuale });
  const mancano = nuove.filter((n) => !lista.some((i) => i.src === n.src));
  if (lista.length + mancano.length > S().MAX_CAROSELLO) return { ok: false, frase: `nel carosello stanno ${S().MAX_CAROSELLO} immagini: togline qualcuna da Preferenze, «Sfondo della home»` };
  await salva(s, { immagini: [...lista, ...mancano], ogni: S().ogniValido(ogni) || g.ogni }, attuale ? '' : nuove[0].src);
  return esito();
}

const togli = (src) => inCoda(async () => {
  const s = await leggi();
  const g = giroDi(s);
  const resta = g.immagini.filter((i) => i.src !== src);
  if (resta.length === g.immagini.length) return esito();
  // Tolta quella che si vede, passa la prossima: se restasse sullo sfondo, il giro si fermerebbe da solo.
  const via = S().sfondoDi(s) === src && resta.length ? S().prossima(s) || resta[0].src : '';
  await salva(s, { ...g, immagini: resta }, via);
  return esito();
});

const ogni = (quanto) => inCoda(async () => {
  const id = S().ogniValido(quanto);
  if (!id) return { ok: false, frase: `ogni quanto può essere: ${S().OGNI.map((o) => o.id).join(', ')}` };
  const s = await leggi();
  await salva(s, { ...giroDi(s), ogni: id });
  return esito();
});

const spegni = () => inCoda(async () => {
  const s = await leggi();
  await salva(s, { ...giroDi(s), immagini: [] });
  return esito();
});

// ── Una cartella come giro ──────────────────────────────────────────────────

// → { voci, trovate, saltate }: le foto della cartella e delle sue sottocartelle, copiate grandi quanto lo schermo; oltre il
// massimo si dice quante ne ha. `saltate`: la frase su quelle che non ho potuto prendere.
async function dallaCartella(cartella) {
  const { conRiduttore, siLegge } = require('./immagineRidotta');
  const { trovati, negate, pieno } = await require('./documentiIndice').elenca([cartella], siLegge);
  const file = [...trovati].filter(([, st]) => !st.nuvola).map(([p]) => p);
  let mancate = 0;
  file.sort((a, b) => a.localeCompare(b, 'it', { numeric: true }));
  const m = require('./sfondiDalWeb').schermo();
  const voci = await conRiduttore(async (riduci) => {
    const out = [];
    for (const p of file) {
      if (out.length >= S().MAX_CAROSELLO) break;
      const r = await riduci({ file: p }, { lato: Math.max(m.larghezza, m.altezza), qualita: 0.88 });
      const src = r ? await Sfondo.aCopia(r.dato) : '';
      if (!src) mancate++;
      else if (!out.some((v) => v.src === src)) out.push({ src, titolo: path.basename(p), file: p, sfondo: true });
    }
    return out;
  });
  const saltate = require('./fotoDelPc').fraseSaltate({ nuvola: trovati.size - file.length, negate, pieno, mancate });
  return { voci, trovate: file.length, saltate };
}

// ── L'orologio ──────────────────────────────────────────────────────────────

const accorciato = () => Number(require('../variabiliDiProva').variabileDiProva('FILO_CAROSELLO_MS')) || 0;

// Un giro d'orologio: lo sfondo cambia se è passato il suo tempo. Uno sfondo appena messo dall'utente fa ripartire il conto.
async function guarda(ora = Date.now()) {
  const s = await leggi();
  const prossima = S().prossima(s);
  if (!prossima) return false;
  const stato = await Sfondo.stato();
  const adesso = S().sfondoDi(s);
  // Un orologio spostato indietro lascerebbe la data dell'ultimo cambio nel futuro, e il giro fermo fino ad allora.
  if (stato.src !== adesso || !(stato.ultimo <= ora)) { await Sfondo.aggiornaStato(() => ({ src: adesso, ultimo: ora })); return false; }
  const quando = accorciato() ? stato.ultimo + accorciato() : S().quandoCambia(giroDi(s).ogni, stato.ultimo);
  if (ora < quando) return false;
  const { applySettingsUpdate } = require('./impostazioniEffettive');
  // Il cambio lo fa il tempo che passa, non una persona: nel filo non entra, come un timer che suona.
  const giroFatto = await inCoda(async () => {
    const ancora = await leggi();
    const src = S().prossima(ancora);
    if (!src || !(await Sfondo.aCopia(src))) return '';
    await require('./registroCambi').con({ via: 'migrazione' }, () => applySettingsUpdate(
      { themeTokens: globalThis.SN_THEME_TOKENS.conModifica(ancora.themeTokens, { [S().TOKEN]: src }) },
    ));
    return src;
  });
  await Sfondo.aggiornaStato(() => ({ src: giroFatto || adesso, ultimo: ora }));
  if (!giroFatto) await togli(prossima);
  return !!giroFatto;
}

let timer = null;
function avvia() {
  if (timer) return;
  const passo = () => guarda().catch((e) => console.warn('[Filo] carosello dello sfondo:', (e && e.message) || e));
  timer = setInterval(passo, accorciato() ? Math.min(PASSO_MS, Math.max(100, accorciato() / 4)) : PASSO_MS);
  if (timer.unref) timer.unref();
  passo();
}

module.exports = { metti, aggiungi, togli, ogni, spegni, dallaCartella, guarda, avvia };
