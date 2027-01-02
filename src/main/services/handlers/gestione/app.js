// Le app di Gestione scritte a parole (#4302): il motore di services/appGestione.js coi file e i modelli veri, le mosse che
// chiedono la pagina e la chat, e il giro in sottofondo che tiene i feedback e i conti pronti a pagina chiusa.

const auth = require('../../../auth/google-auth');
const storage = require('../../../shim/storage');
const AppGestione = require('../../appGestione');
const Recinto = require('../../recintoApp');
const Pannelli = require('../../pannelliApp');
const { ownerOnly } = require('./porta');

const APP = 'gestione';
// Una lettura del conto e i soli cambiati: 7 letture ogni volta su 6.000 feedback, circa 0,04 $ al mese a Filo sempre aperto.
const GIRO_MS = 5 * 60 * 1000;
const PRIMO_GIRO_MS = 20 * 1000;
const AVVISO_MS = 250;

const daGestione = (origin) => /^filo:\/\/manage\//i.test(String(origin || ''));

// Una frase per l'owner: quelle del motore lo sono già, gli errori del modello e della rete le prendono da chatErrors.
function spiega(e) {
  if (!e || e.name === 'Error' && !e.provider && !e.code && !e.status && !e.httpStatus) return String((e && e.message) || e);
  const s = globalThis.SN_CHAT_ERRORS;
  return s ? s.sentence(e) : String(e.message || e);
}

module.exports = function registraApp(on, ctx, { copie }) {
  const { MSG } = ctx;
  const CHIAVE = globalThis.SN_CONST.STORAGE_KEYS.GESTIONE_APP;

  // Gli avvisi si fondono: una classificazione ne farebbe uno a risposta.
  let timerAvviso = null;
  function cambiata() {
    if (timerAvviso) return;
    timerAvviso = setTimeout(() => {
      timerAvviso = null;
      if (auth.isAdmin()) ctx.broadcastToFiloPages({ type: MSG.GESTIONE_APP_CAMBIATA });
    }, AVVISO_MS);
    if (timerAvviso.unref) timerAvviso.unref();
  }

  // Le app sono dell'owner, non della finestra da cui le chiede: anche da un incognito si leggono e si scrivono sul disco.
  const fuori = (fn) => storage.fuoriDaIncognito(fn);
  const motore = AppGestione.crea({
    archivio: {
      leggi: () => fuori(async () => (await storage.get([CHIAVE]))[CHIAVE] || null),
      scrivi: (v) => fuori(() => storage.set({ [CHIAVE]: v })),
    },
    risultati: copie.risultatiApp, giudizi: copie.giudiziApp,
    esegui: (x) => Recinto.esegui(x),
    ...AppGestione.deiModelli(),
    cambiata, spiega,
  });

  // ── i feedback ──
  let preparaLista = null;   // la lettura della lista di feedback.js
  let pagineVive = () => false;
  let ultimoGiro = 0;
  // Una riga ancora cifrata non si conta e soprattutto non si fa classificare: si pagherebbe per leggere una busta.
  const leggibile = (fb) => !globalThis.SN_FEEDBACK_CRYPTO?.isEncrypted?.(fb && fb.text);
  function nutri(chiare) { ultimoGiro = Date.now(); return motore.nutri(chiare.filter(leggibile)).catch((e) => console.warn('[gestione] app:', e?.message || e)); }
  function aggiorna(righe, tolti) { return motore.aggiorna(righe.filter(leggibile), tolti).catch((e) => console.warn('[gestione] app:', e?.message || e)); }
  async function giro() {
    if (!preparaLista || !auth.isAdmin()) return;
    await preparaLista();
  }
  async function pronta() { if (!motore.nutrito()) await giro(); }

  // ── le mosse, per la pagina e per la chat ──
  const native = () => globalThis.SN_PANNELLI_APP.catalogo(APP).elementi.map((e) => ({ id: e.id, nome: e.nome, cosa: e.cosa || '' }));
  const eraA = new Map();    // id → il suo posto nella griglia, per rimetterla lì
  const posa = (id) => {
    const p = eraA.get(id);
    return fuori(() => Pannelli.modifica(APP, { op: 'posa', id, ...(p ? { cella: p.c, misura: [p.w, p.h] } : {}) }));
  };
  async function togli(id) {
    const e = await fuori(() => Pannelli.modifica(APP, { op: 'togli', id }));
    const p = e && e.prima && e.prima.griglia && e.prima.griglia.find((x) => x.id === id);
    if (p) eraA.set(id, p);
  }
  const OPS = {
    async elenco() { return { ...(await motore.elenco()), copia: await copie.misura() }; },
    async nuova({ frase, nuova }) {
      const r = await motore.scriviNuova({ frase, nuova: nuova === true, native: native() });
      if (r.id) { await posa(r.id); pronta().catch(() => {}); }
      return r;
    },
    cambia: ({ id, frase }) => motore.cambia({ id, frase }),
    correggi: ({ id }) => motore.correggi({ id }),
    rinomina: ({ id, nome }) => motore.rinomina({ id, nome }),
    versione: ({ id }) => motore.versionePrima({ id }),
    async elimina({ id }) { const r = await motore.elimina({ id }); await togli(id); return r; },
    async rimetti({ id }) { const r = await motore.rimetti({ id }); await posa(id); return r; },
    ferma: ({ id, si }) => motore.ferma({ id, si: si !== false }),
    accetta: ({ id, si }) => motore.accetta({ id, si: si !== false }),
    categoria: ({ id, feedbackId, categoria }) => motore.correggiCategoria({ id, feedbackId, categoria }),
    categorie: ({ id, ids }) => ({ categorie: motore.categorieDi({ id, ids }) }),
    // Con questo un'app divide i feedback come le liste della pagina, che lo manda quando cambia.
    async ambiente({ releasedVersion, fusioni, locali, lavoriServer }) {
      const elenco = (k) => (fusioni && Array.isArray(fusioni[k]) ? fusioni[k] : []);
      await motore.ambiente({
        releasedVersion: String(releasedVersion || ''), fusioni: { pending: elenco('pending'), failed: elenco('failed'), recent: elenco('recent') }, fusioniLette: true,
        locali: locali && typeof locali === 'object' ? locali : null, lavoriServer: lavoriServer === true,
      });
      return {};
    },
    async annulla({ n }) {
      const r = await motore.annulla({ n: Number.isInteger(n) ? n : null });
      if (!r) return { niente: true };
      if (r.id) await (r.via ? togli(r.id) : posa(r.id));
      return r;
    },
  };
  async function fai(op, dati = {}) {
    if (!Object.prototype.hasOwnProperty.call(OPS, op)) return { ok: false, error: `operazione non prevista: ${op}` };
    try { return { ok: true, ...(await OPS[op](dati)) }; } catch (e) { return { ok: false, error: spiega(e) }; }
  }

  on(MSG.GESTIONE_APP, ownerOnly(async (msg, sender, origin) => {
    if (!daGestione(origin)) return { ok: false, code: 'forbidden', error: 'forbidden' };
    const { type: _t, op, ...dati } = msg || {};
    return fai(String(op || ''), dati);
  }));

  AppGestione.registra({ ...motore, fai });

  // ── in sottofondo ──
  const staccato = (t) => { if (t && t.unref) t.unref(); return t; };
  let giorno = new Date().getDate();
  function battito() {
    if (!auth.isAdmin()) return;
    // A mezzanotte «oggi» cambia anche senza un feedback nuovo.
    if (new Date().getDate() !== giorno) { giorno = new Date().getDate(); motore.ricalcola().catch(() => {}); }
    if (pagineVive() || Date.now() - ultimoGiro < GIRO_MS) return;
    ultimoGiro = Date.now();
    giro().catch((e) => console.warn('[gestione] giro in sottofondo:', e?.message || e));
  }
  if (process.env.NODE_ENV === 'test') globalThis.__filoAppGestione = { motore, giro, fai, battito };
  else {
    staccato(setTimeout(battito, PRIMO_GIRO_MS));
    staccato(setInterval(battito, 60 * 1000));
  }

  return {
    nutri, aggiorna,
    collega(x) { preparaLista = x.preparaLista; pagineVive = x.pagineVive; },
  };
};
