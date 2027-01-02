// Le code di ciò che si è scritto col server in manutenzione (#2825): restano su disco e ripartono da sole, come i
// feedback in feedbackOutbox.js. Non sanno parlare col server: glielo dà con `init` chi le usa (handlers auth e board).
// Prove: tests/unit/codeManutenzione.test.mjs e tests/manutenzione-in-attesa.spec.mjs.
'use strict';

const RIPROVA_MS = 20 * 1000;

// Quali rifiuti si ritentano, una regola sola per le due code (#2825.1): il no è definitivo quando il server la richiesta
// l'ha giudicata. Senza stato è la rete o la sessione, che tornano; fanno eccezione i guasti che riprovare non cura.
function errorePasseggero(e, stato) {
  const FB = globalThis.SN_FEEDBACK;
  if (e && (e.code === 'identity_lost' || e.rifiutato || FB?.isEncryptionError?.(e))) return false;
  return !stato || stato === 401 || stato === 429 || stato >= 500;
}
/** Lo stesso per una risposta arrivata senza un sì: se non dice perché, il server si è inceppato. */
function rispostaPasseggera(r) {
  return !r || r.reason === 'server_error' || !(r.reason || r.errore || r.error || r.detail);
}

/** Una coda sua per nome in STORAGE_KEYS: una voce per `id`, e `data` è quello che `manda` spedirà. */
function crea(nome) {
  let voci = []; // { id, data, quando, errore? } — con `errore` il server l'ha rifiutata, e aspetta che la pagina riprenda il testo
  let lette = null;
  let timer = null;
  let giro = null;
  let inVolo = null; // { id, finita }: la voce che si sta spedendo adesso
  let riprovaMs = RIPROVA_MS;
  let manda = null;
  let esito = () => {};
  let ritirata = () => {};

  const storage = () => globalThis.SN_STORAGE;
  const chiave = () => globalThis.SN_CONST?.STORAGE_KEYS?.[nome] || nome;

  function leggi() {
    if (!lette) {
      lette = (async () => {
        try {
          const raw = await storage()?.getRaw(chiave(), []);
          const buone = (Array.isArray(raw) ? raw : []).filter((v) => v && v.id && v.data);
          // Una accodata mentre il disco si leggeva vale più della sua copia vecchia.
          voci = buone.filter((v) => !voci.some((n) => n.id === v.id)).concat(voci);
        } catch (e) { console.warn('[Filo] coda della manutenzione non letta:', nome, e?.message || e); }
      })();
    }
    return lette;
  }

  async function salva() {
    try { await storage()?.setRaw(chiave(), voci); } catch (e) { console.warn('[Filo] coda della manutenzione non salvata:', nome, e?.message || e); }
  }

  const inPartenza = () => voci.filter((v) => !v.errore);

  function programma() {
    if (timer || !inPartenza().length) return;
    timer = setTimeout(() => { timer = null; riprova().catch(() => {}); }, riprovaMs);
    if (typeof timer.unref === 'function') timer.unref();
  }

  /**
   * `manda(data)` → { ok, error?, riprovabile? }; `esito(voce, risposta, data)` quando una voce è partita o è stata
   * rifiutata; `ritirata(id)` quando qualcuno ci ripensa, da qualunque strada.
   */
  function init(dip = {}) {
    if (typeof dip.manda === 'function') manda = dip.manda;
    if (typeof dip.esito === 'function') esito = dip.esito;
    if (typeof dip.ritirata === 'function') ritirata = dip.ritirata;
    if (Number.isFinite(dip.riprovaMs)) riprovaMs = dip.riprovaMs;
    leggi().then(programma);
  }

  /** Una seconda voce con lo stesso id prende il posto della prima: l'ultima scritta è quella voluta. */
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

  /** Chi ci ripensa: i dati della voce tolta, o null se era già partita. Una in volo si aspetta: ritirarla sarebbe falso. */
  async function ritira(id) {
    await leggi();
    if (inVolo && inVolo.id === id) await inVolo.finita;
    const v = voci.find((x) => x.id === id);
    if (!v) return null;
    await togli(id);
    try { ritirata(id); } catch (_) {}
    return v.data;
  }

  /** L'id della voce in partenza con questi dati, o ''. */
  async function trova(prova) {
    await leggi();
    return (inPartenza().find((v) => prova(v.data)) || {}).id || '';
  }

  async function elenco() {
    await leggi();
    return voci.map(({ id, data, errore }) => ({
      id, testo: data.testo || '',
      ...(Number.isInteger(data.scelta) ? { scelta: data.scelta } : {}),
      ...(data.op === 'consiglio' ? { consiglio: true } : {}),
      ...(errore ? { errore } : {}),
    }));
  }

  async function spedisci(v) {
    let r;
    try { r = await manda(v.data); } catch (e) { r = { ok: false, riprovabile: true, error: e?.message || String(e) }; }
    // Mentre partiva ne è stata scritta un'altra: questa non è più quella voluta, e l'esito lo dirà quella.
    if (!voci.includes(v)) return;
    if (!r.ok && r.riprovabile) return;
    if (r.ok) voci = voci.filter((x) => x !== v);
    else v.errore = String(r.error || 'il server l’ha rifiutata');
    await salva();
    try { esito({ id: v.id, ok: !!r.ok, testo: v.data.testo || '', ...(r.ok ? {} : { errore: v.errore }) }, r, v.data); } catch (_) {}
  }

  function riprova() {
    if (giro) return giro;
    giro = (async () => {
      await leggi();
      for (const v of inPartenza()) {
        if (!manda) break;
        if (!voci.includes(v)) continue;
        inVolo = { id: v.id, finita: spedisci(v) };
        await inVolo.finita;
        inVolo = null;
      }
    })().finally(() => { giro = null; programma(); });
    return giro;
  }

  function azzera() {
    voci = []; lette = null; giro = null; inVolo = null; manda = null; esito = () => {}; ritirata = () => {}; riprovaMs = RIPROVA_MS;
    if (timer) clearTimeout(timer);
    timer = null;
  }

  return { init, accoda, togli, ritira, trova, elenco, riprova, _azzera: azzera };
}

module.exports = {
  errorePasseggero,
  rispostaPasseggera,
  risposte: crea('RISPOSTE_PENDENTI'),
  riaperture: crea('RIAPERTURE_PENDENTI'),
};
