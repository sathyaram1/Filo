// Le risposte dell'owner a una domanda mandate col server in manutenzione (#2825): restano su disco e ripartono da sole,
// come i feedback in feedbackOutbox.js. Non sa parlare col server: glielo dà handlers/auth.js con `init`.
// Prove: tests/unit/rispostePendenti.test.mjs e tests/manutenzione-in-attesa.spec.mjs.
'use strict';

const RIPROVA_MS = 20 * 1000;

let voci = []; // { id, data, quando, errore? } — con `errore` il server l'ha rifiutata, e aspetta che la pagina riprenda il testo
let lette = null;
let timer = null;
let giro = null;
let riprovaMs = RIPROVA_MS;
let manda = null;
let esito = () => {};

const storage = () => globalThis.SN_STORAGE;
const chiave = () => globalThis.SN_CONST?.STORAGE_KEYS?.RISPOSTE_PENDENTI || 'rispostePendenti';

function leggi() {
  if (!lette) {
    lette = (async () => {
      try {
        const raw = await storage()?.getRaw(chiave(), []);
        const buone = (Array.isArray(raw) ? raw : []).filter((v) => v && v.id && v.data);
        // Una accodata mentre il disco si leggeva vale più della sua copia vecchia.
        voci = buone.filter((v) => !voci.some((n) => n.id === v.id)).concat(voci);
      } catch (e) { console.warn('[Filo] risposte in attesa non lette:', e?.message || e); }
    })();
  }
  return lette;
}

async function salva() {
  try { await storage()?.setRaw(chiave(), voci); } catch (e) { console.warn('[Filo] risposte in attesa non salvate:', e?.message || e); }
}

const inPartenza = () => voci.filter((v) => !v.errore);

function programma() {
  if (timer || !inPartenza().length) return;
  timer = setTimeout(() => { timer = null; riprova().catch(() => {}); }, riprovaMs);
  if (typeof timer.unref === 'function') timer.unref();
}

/** `manda(data)` → { ok, error?, riprovabile? }; `esito(voce)` quando una voce è partita o è stata rifiutata. */
function init(dip = {}) {
  if (typeof dip.manda === 'function') manda = dip.manda;
  if (typeof dip.esito === 'function') esito = dip.esito;
  if (Number.isFinite(dip.riprovaMs)) riprovaMs = dip.riprovaMs;
  leggi().then(programma);
}

/** Una seconda risposta alla stessa domanda prende il posto della prima: l'ultima scritta è quella voluta. */
async function accoda(id, data) {
  await leggi();
  voci = voci.filter((v) => v.id !== id).concat({ id, data, quando: Date.now() });
  await salva();
  programma();
}

async function togli(id) {
  await leggi();
  if (!voci.some((v) => v.id === id)) return;
  voci = voci.filter((v) => v.id !== id);
  await salva();
}

async function elenco() {
  await leggi();
  return voci.map((v) => ({ id: v.id, testo: v.data.testo || '', ...(v.errore ? { errore: v.errore } : {}) }));
}

function riprova() {
  if (giro) return giro;
  giro = (async () => {
    await leggi();
    for (const v of inPartenza()) {
      if (!manda) break;
      let r;
      try { r = await manda(v.data); } catch (e) { r = { ok: false, riprovabile: true, error: e?.message || String(e) }; }
      // Mentre partiva l'owner ne ha scritta un'altra: questa non è più la sua risposta, e l'esito lo dirà quella.
      if (!voci.includes(v)) continue;
      if (!r.ok && r.riprovabile) continue;
      if (r.ok) voci = voci.filter((x) => x !== v);
      else v.errore = String(r.error || 'il server l’ha rifiutata');
      await salva();
      try { esito({ id: v.id, ok: !!r.ok, testo: v.data.testo || '', ...(r.ok ? {} : { errore: v.errore }) }); } catch (_) {}
    }
  })().finally(() => { giro = null; programma(); });
  return giro;
}

module.exports = {
  init, accoda, togli, elenco, riprova,
  _azzera() { voci = []; lette = null; giro = null; manda = null; esito = () => {}; riprovaMs = RIPROVA_MS; if (timer) clearTimeout(timer); timer = null; },
};
