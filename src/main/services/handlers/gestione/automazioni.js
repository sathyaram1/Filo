// Le automazioni dell'owner: modelli predefiniti e di supporto, interruttori e numeri delle routine, il manutentore,
// i registri. Le impostazioni stanno in defaultsStore, il resto lo tiene il server.

const auth = require('../../../auth/google-auth');
const Defaults = require('../../defaultsStore');
const SupportModels = require('../../supportModelsStore');
const { callSecurityFunction, ownerOnly } = require('./porta');
const { erroreDomande, erroreCrediti, erroreOwner } = require('../../erroriChiamate');
const { righeSpesa, contoSpesa } = require('../../costiModelli');
require('../../../../shared/routineCrediti.js');

// Dallo stato dei crediti la scheda usa questi campi per account; le sessioni restano sul server.
const CREDITI_CAMPI_ACCOUNT = Object.freeze(['pct', 'lettura', 'stima', 'fonte', 'limite', 'taratura', 'taraturaDa',
  'letturaAtMs', 'usdSettimana', 'settimanaDaMs', 'rinnovoAtMs', 'passo', 'fermo', 'basseAperte',
  'usd24h', 'accensioniSettimana', 'accensioni24h', 'prova', 'oltreStima', 'pctStimata', 'misura', 'resetAtMs', 'annullabileFinoMs']);
function accountsCrediti(r) {
  const out = {};
  for (const a of ['A', 'B']) {
    const v = r && r.accounts && r.accounts[a];
    if (!v || typeof v !== 'object') continue;
    out[a] = {};
    for (const k of CREDITI_CAMPI_ACCOUNT) if (v[k] !== undefined) out[a][k] = v[k];
  }
  return out;
}

module.exports = function registraAutomazioni(on, ctx) {
  const { MSG } = ctx;

  // La lettura non espone le chiavi vere, solo se sono configurate.
  // La scrittura è riservata agli admin e si propaga a tutte le installazioni.
  on(MSG.DEFAULTS_GET, ownerOnly(async () => {
    try {
      await Defaults.refresh().catch(() => {});
      // `letto: false` — la config è una copia, non quella di adesso: la chat dell'owner non ci scrive sopra.
      return { ok: true, config: Defaults.getPublicForAdmin(), ...(Defaults.ultimaLetturaRiuscita() ? {} : { letto: false }) };
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  // Versione leggibile da TUTTI: solo i nomi, mai una chiave. Sono i modelli predefiniti VERI,
  // quelli della configurazione condivisa, non quelli scritti nel codice.
  on(MSG.DEFAULT_MODELS_PUBLIC, async () => {
    try {
      await Defaults.getSubito().catch(() => {});
      const d = Defaults.get();
      const FC = globalThis.SN_FILO_CONTESTO;
      const CV = globalThis.SN_CORSIA_VELOCE;
      // Anche la scelta generale degli host: senza, una pagina non sa a cosa rimanda «Automatico».
      return {
        ok: true, modelRegistry: d.modelRegistry || {}, models: d.models || {},
        // #3305 — l'elenco vuoto perché la configurazione non è arrivata: la pagina lo dice invece di restare bianca.
        configNonArrivata: d.configNonArrivata ? globalThis.SN_CONFIG_MODELLI.avviso(d.configNonArrivata.motivo) : null,
        providerSort: d.providerSort || '',
        // La lista e i suoi tipi: le Opzioni chiedono a SN_CONST.ownKeyFreedProviders se l'interruttore della chiave propria toglie qualcuno.
        excludedProviders: d.excludedProviders || [], excludedProviderReasons: d.excludedProviderReasons || [],
        contestoFilo: d.contestoFilo || {}, contestoFiloDiSerie: FC ? { ...FC.TETTI_DI_SERIE } : {},
        lunghezzaRisposte: d.lunghezzaRisposte || {},
        lunghezzaRisposteDiSerie: globalThis.SN_LUNGHEZZA_RISPOSTE ? { ...globalThis.SN_LUNGHEZZA_RISPOSTE.DI_SERIE } : {},
        // La soglia della corsia veloce che vale col campo vuoto: dell'owner, o quella di partenza del suo modello.
        corsiaSogliaPredefinita: CV ? (CV.sogliaIn((d.corsiaVeloce || {}).soglia)
          ?? CV.sogliaDiPartenzaDelRef((d.models || {})[globalThis.SN_CONST.ACTIONS.FILO_CHAT_CORSIA], d.modelRegistry)) : null,
      };
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  });

  on(MSG.DEFAULTS_UPDATE, ownerOnly(async (msg) => {
    try {
      const idToken = await auth.getIdToken();
      if (!idToken) return { ok: false, error: 'Sessione scaduta: rifai l\'accesso.' };
      const config = await Defaults.update(msg.config || {}, idToken);
      return { ok: true, config };
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  // Interruttore master dell'auto-miglioramento (config/automation), owner-only.
  // Default OFF: da spento anche i feedback «sicuri» richiedono verifica umana.
  on(MSG.AUTOMATION_GET, ownerOnly(async () => {
    try {
      const idToken = await auth.getIdToken();
      if (!idToken) return { ok: false, error: 'Sessione scaduta: rifai l\'accesso.' };
      const enabled = await Defaults.getAutomationGate(idToken);
      const autoApprove = await Defaults.getAutomationAutoApprove(idToken);
      const routinesEnabled = await Defaults.getRoutinesEnabled(idToken);
      const lavoriServer = await Defaults.getLavoriServer(idToken);
      return { ok: true, enabled, autoApprove, routinesEnabled, lavoriServer };
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  // Accetta `enabled` (interruttore master) e/o `autoApprove` (mappa per fiducia
  // dell'auto-approvazione, #446 e §10), e tocca SOLO ciò che riceve: la vecchia
  // pagina feedback manda ancora il solo `enabled` e non deve azzerare la mappa.
  on(MSG.AUTOMATION_SET, ownerOnly(async (msg) => {
    try {
      const idToken = await auth.getIdToken();
      if (!idToken) return { ok: false, error: 'Sessione scaduta: rifai l\'accesso.' };
      let enabled;
      if (typeof msg.enabled === 'boolean') {
        enabled = await Defaults.setAutomationGate(msg.enabled, idToken);
      } else {
        enabled = await Defaults.getAutomationGate(idToken);
      }
      const autoApprove = (msg.autoApprove && typeof msg.autoApprove === 'object')
        ? await Defaults.setAutomationAutoApprove(msg.autoApprove, idToken)
        : await Defaults.getAutomationAutoApprove(idToken);
      // Interruttore master delle routine (config/routines): è ciò che ferma il
      // lavoro autonomo, mentre `enabled` qui sopra riguarda solo chi entra in
      // coda da solo. Due decisioni diverse, due interruttori.
      const routinesEnabled = (typeof msg.routinesEnabled === 'boolean')
        ? await Defaults.setRoutinesEnabled(msg.routinesEnabled, idToken)
        : await Defaults.getRoutinesEnabled(idToken);
      // I lavori server alle routine (#1159): spento, restano alle sessioni locali.
      const lavoriServer = (typeof msg.lavoriServer === 'boolean')
        ? await Defaults.setLavoriServer(msg.lavoriServer, idToken)
        : await Defaults.getLavoriServer(idToken);
      return { ok: true, enabled, autoApprove, routinesEnabled, lavoriServer };
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  // I bilanci dei giri di correzione, uno per livello, e il testo della fase 2
  // (config/routines, campi in VERIFIER_CAP_KEYS più `fixInstructions` —
  // feedback #561). Owner-only. È la fonte di verità che il server applica
  // quando registra la critica: cambiarli qui ha effetto sul prossimo giro.
  const CAP_KEYS = (globalThis.SN_FB_TRANSITIONS && globalThis.SN_FB_TRANSITIONS.VERIFIER_CAP_KEYS) || ['cap3', 'cap2', 'cap1'];
  const capsReply = (caps) => {
    const out = { ok: true, fixInstructions: caps.fixInstructions, tettoVerifiche: caps.tettoVerifiche ?? null, costiTettoGiorno: caps.costiTettoGiorno ?? null,
      googleSogliaGiorno: caps.googleSogliaGiorno ?? null };
    for (const k of CAP_KEYS) out[k] = caps[k];
    return out;
  };
  on(MSG.AUTOMATION_CAPS_GET, ownerOnly(async () => {
    try {
      const idToken = await auth.getIdToken();
      if (!idToken) return { ok: false, error: 'Sessione scaduta: rifai l\'accesso.' };
      return capsReply(await Defaults.getRoutineCaps(idToken));
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  // Tocca SOLO i campi che riceve: salvare un bilancio non deve riscrivere gli altri.
  on(MSG.AUTOMATION_CAPS_SET, ownerOnly(async (msg) => {
    try {
      const idToken = await auth.getIdToken();
      if (!idToken) return { ok: false, error: 'Sessione scaduta: rifai l\'accesso.' };
      const patch = { fixInstructions: msg.fixInstructions, tettoVerifiche: msg.tettoVerifiche, costiTettoGiorno: msg.costiTettoGiorno,
        googleSogliaGiorno: msg.googleSogliaGiorno };
      for (const k of CAP_KEYS) patch[k] = msg[k];
      return capsReply(await Defaults.setRoutineCaps(patch, idToken));
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  // Cosa parte dopo la consegna, per classe di rischio (#2506). Owner-only; una foglia per scrittura.
  on(MSG.AUTOMATION_CLASSI_GET, ownerOnly(async () => {
    try {
      const idToken = await auth.getIdToken();
      if (!idToken) return { ok: false, error: 'Sessione scaduta: rifai l\'accesso.' };
      return Object.assign({ ok: true }, await Defaults.getRoutineClassi(idToken));
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  on(MSG.AUTOMATION_CLASSI_SET, ownerOnly(async (msg) => {
    try {
      const idToken = await auth.getIdToken();
      if (!idToken) return { ok: false, error: 'Sessione scaduta: rifai l\'accesso.' };
      return Object.assign({ ok: true }, await Defaults.setRoutineClasse({ classe: msg.classe, campo: msg.campo, valore: msg.valore }, idToken));
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  // Come partono le sessioni delle routine (config/routines): quante insieme,
  // da quale account per prima, quali esclusi. Owner-only. Le legge il server
  // quando accende le sessioni: cambiarle qui vale dalla prossima.
  // `letto: false` = ho scritto ma non ho potuto rileggere, e allora tornano
  // solo i campi scritti: gli altri restano ignoti invece di valere il default.
  const sessionsReply = (s) => {
    const r = { ok: true, letto: s.letto !== false };
    for (const k of globalThis.SN_ROUTINE_SESSIONI.CHIAVI) {
      if (s[k] !== undefined) r[k] = s[k];
    }
    return r;
  };
  on(MSG.AUTOMATION_SESSIONS_GET, ownerOnly(async () => {
    try {
      const idToken = await auth.getIdToken();
      if (!idToken) return { ok: false, error: 'Sessione scaduta: rifai l\'accesso.' };
      return sessionsReply(await Defaults.getRoutineSessions(idToken));
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  // Tocca SOLO i campi che riceve (come AUTOMATION_CAPS_SET).
  on(MSG.AUTOMATION_SESSIONS_SET, ownerOnly(async (msg) => {
    try {
      const idToken = await auth.getIdToken();
      if (!idToken) return { ok: false, error: 'Sessione scaduta: rifai l\'accesso.' };
      const patch = {};
      for (const k of globalThis.SN_ROUTINE_SESSIONI.CHIAVI) patch[k] = msg[k];
      return sessionsReply(await Defaults.setRoutineSessions(patch, idToken));
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  // Il recap del manutentore e la sua N (SPEC-MANUTENTORE § 9): due letture di ownerManutentore, indipendenti. Il
  // testo è suo, scritto leggendo testo di chiunque: la pagina lo mostra come testo, mai come markup.
  on(MSG.MANUTENTORE_RECAP_GET, ownerOnly(async () => {
    const [recap, stato] = await Promise.allSettled([
      callSecurityFunction('ownerManutentore', { op: 'recap', limite: 30 }),
      callSecurityFunction('ownerManutentore', { op: 'stato' }),
    ]);
    if (recap.status === 'rejected' || !recap.value || recap.value.ok === false) {
      const e = recap.status === 'rejected' ? recap.reason : null;
      if (e?.httpStatus === 404 && !e?.code) return { ok: false, error: 'Il recap del manutentore non è ancora pubblicato sul server.' };
      return { ok: false, error: e ? erroreDomande(e) : String(recap.value?.detail || recap.value?.reason || 'Il server non ha dato il recap.') };
    }
    const fogli = (Array.isArray(recap.value.recap) ? recap.value.recap : [])
      .filter((f) => f && /^\d{4}-\d{2}-\d{2}$/.test(String(f.giorno)) && typeof f.testo === 'string')
      .map((f) => ({ giorno: String(f.giorno), testo: f.testo, at: typeof f.at === 'string' ? f.at : null }));
    const s = stato.status === 'fulfilled' && stato.value && stato.value.ok !== false ? stato.value : null;
    const intero = (v) => (Number.isInteger(v) ? v : null);
    const ordine = s && Array.isArray(s.ordine) ? s.ordine.map(String) : null;
    return { ok: true, recap: fogli, stato: s ? { parallelismo: intero(s.parallelismo), parallelismoEffettivo: intero(s.parallelismoEffettivo), freno: intero(s.freno), ordine } : null };
  }));

  // Gli strumenti dell'owner che vivevano solo da terminale col token admin (#1926). Il main fa da tramite e rifà i
  // controlli della pagina (src/shared); l'ultima parola resta al server, che li riserva al token dell'owner.
  async function chiamaOwner(nome, data, { cosa, nonAncora } = {}) {
    try {
      const r = await callSecurityFunction(nome, data);
      if (r && r.ok === false) return { ok: false, error: String(r.detail || r.message || r.reason || 'Il server ha rifiutato.') };
      return { ok: true, r: r || {} };
    } catch (e) {
      return { ok: false, error: erroreOwner(e, { cosa, nonAncora }) };
    }
  }

  // La stima del conto Google (#2824): il server la scrive ogni mattina, qui si legge.
  on(MSG.COSTI_GOOGLE_GET, ownerOnly(async () => {
    const x = await chiamaOwner('ownerManutentore', { op: 'stimaGoogle' }, {
      cosa: 'stima del conto Google',
      nonAncora: 'Il server non misura ancora il conto Google: arriva col prossimo aggiornamento del server.',
    });
    return x.ok ? { ok: true, stima: x.r } : x;
  }));

  on(MSG.MANUTENTORE_ORDINE_SET, ownerOnly(async (msg) => {
    const grezzo = Array.isArray(msg?.ordine) ? msg.ordine.join(',') : '';
    let ordine = [];
    if (grezzo.trim()) {
      const v = globalThis.SN_MANUTENTORE_ORDINE.leggiOrdine(grezzo);
      if (!v.ok) return { ok: false, error: v.motivo };
      ordine = v.numeri;
    }
    const x = await chiamaOwner('ownerManutentore', { op: 'ordine', ordine }, {
      cosa: 'ordine del manutentore',
      nonAncora: 'Il server non sa ancora prendere l’ordine da qui: arriva col prossimo aggiornamento del server.',
    });
    if (!x.ok) return x;
    return { ok: true, ordine: Array.isArray(x.r.ordine) ? x.r.ordine.map(String) : ordine };
  }));

  const CHIAVI_NON_ANCORA = 'Il server non conosce ancora questa operazione sulle parole d’ordine: arriva col prossimo aggiornamento del server.';
  on(MSG.ROUTINE_CHIAVI_ELENCO, ownerOnly(async () => {
    const x = await chiamaOwner('routineKeys', { op: 'list' }, { cosa: 'parole d’ordine' });
    if (!x.ok) return x;
    return { ok: true, keys: globalThis.SN_ROUTINE_CHIAVI.ordina(x.r.keys) };
  }));
  on(MSG.ROUTINE_CHIAVE_CREA, ownerOnly(async (msg) => {
    const v = globalThis.SN_ROUTINE_CHIAVI.validaNuova(msg);
    if (!v.ok) return { ok: false, error: v.testo };
    const x = await chiamaOwner('routineKeys', Object.assign({ op: 'issue' }, v.dati), { cosa: 'parole d’ordine', nonAncora: CHIAVI_NON_ANCORA });
    if (!x.ok) return x;
    const passphrase = typeof x.r.passphrase === 'string' ? x.r.passphrase : '';
    if (!passphrase) return { ok: false, error: 'Il server non ha restituito la parola d’ordine.' };
    return { ok: true, slug: String(x.r.slug || v.dati.slug), scope: String(x.r.scope || v.dati.scope), passphrase };
  }));
  on(MSG.ROUTINE_CHIAVE_REVOCA, ownerOnly(async (msg) => {
    const slug = String(msg?.slug || '').trim();
    if (!slug) return { ok: false, error: 'Manca la parola d’ordine da revocare.' };
    const x = await chiamaOwner('routineKeys', { op: 'revoke', slug }, { cosa: 'parole d’ordine' });
    return x.ok ? { ok: true } : x;
  }));
  on(MSG.ROUTINE_CHIAVE_IMPOSTA, ownerOnly(async (msg) => {
    const v = globalThis.SN_ROUTINE_CHIAVI.validaImpostazione(msg);
    if (!v.ok) return { ok: false, error: v.testo };
    const x = await chiamaOwner('routineKeys', v.dati, { cosa: 'parole d’ordine', nonAncora: CHIAVI_NON_ANCORA });
    return x.ok ? { ok: true } : x;
  }));

  on(MSG.ROUTINE_CHIUSURA_GET, ownerOnly(async () => {
    const CH = globalThis.SN_ROUTINE_CHIUSURA;
    const cosa = 'domanda di fine sessione';
    const [domande, risposte] = await Promise.all([
      chiamaOwner('routineClosingAdmin', { op: 'get' }, { cosa }),
      chiamaOwner('routineClosingAdmin', { op: 'answers', limit: 50 }, { cosa }),
    ]);
    if (!domande.ok) return domande;
    const out = Object.assign({ ok: true, risposte: risposte.ok ? CH.vociRisposte(risposte.r) : [] }, CH.domandeImpostate(domande.r));
    if (!risposte.ok) out.erroreRisposte = risposte.error;
    return out;
  }));
  on(MSG.ROUTINE_CHIUSURA_SET, ownerOnly(async (msg) => {
    const slot = String(msg?.slot || '').trim();
    if (!globalThis.SN_ROUTINE_CHIUSURA.slotValido(slot)) return { ok: false, error: `«${slot || 'vuoto'}» non è uno slot: ${globalThis.SN_ROUTINE_CHIUSURA.SLOT.join(', ')} o compito:<ricorrente>.` };
    const testo = typeof msg?.testo === 'string' ? msg.testo.trim() : '';
    const data = testo ? { op: 'set', slot, text: testo } : { op: 'clear', slot };
    const x = await chiamaOwner('routineClosingAdmin', data, { cosa: 'domanda di fine sessione' });
    return x.ok ? { ok: true } : x;
  }));

  // Lo storico dei giri (#795) lo legge solo l'owner, da qui: nessuna regola Firestore lo apre a un client.
  on(MSG.STORICO_GIRI_GET, ownerOnly(async (msg) => {
    const da = Number(msg?.da); const a = Number(msg?.a);
    if (!Number.isFinite(da) || !Number.isFinite(a) || a <= da) return { ok: false, error: 'La fine della finestra deve venire dopo l’inizio.' };
    const x = await chiamaOwner('routineStateAdmin', { op: 'giri', da, a }, {
      cosa: 'storico dei giri',
      nonAncora: 'Il server non ha ancora lo storico dei giri: arriva col prossimo aggiornamento del server.',
    });
    if (!x.ok) return x;
    return { ok: true, lavori: Array.isArray(x.r.lavori) ? x.r.lavori : [], troncato: x.r.troncato === true };
  }));

  // Quanto manca a ogni aperto (SPEC-FILA § 2.10) e lo stato della fila (perché un lavoro non parte, incagliati): due
  // letture indipendenti; senza lo stato le righe hanno il loro posto, e il perché resta ignoto (`fila: null`).
  on(MSG.FILA_QUANTO_GET, ownerOnly(async () => {
    const [quanto, stato] = await Promise.allSettled([
      callSecurityFunction('ownerManutentore', { op: 'quanto' }),
      callSecurityFunction('ownerManutentore', { op: 'stato' }),
    ]);
    if (quanto.status === 'rejected') return { ok: false, error: erroreDomande(quanto.reason) };
    const r = quanto.value;
    if (!r || r.ok === false) return { ok: false, error: String(r?.detail || r?.reason || 'Il server non ha dato la fila.') };
    const s = stato.status === 'fulfilled' && stato.value && stato.value.ok !== false ? stato.value : null;
    const Q = globalThis.SN_FILA_QUANTO;
    return Object.assign({ ok: true }, Q.rispostaPulita(r), { fila: s ? Q.statoPulito(s.fila) : null });
  }));

  // I cambi ai modelli predefiniti e «Torna a prima» (#3180). Il registro passa in forma chiusa: valori di modelli,
  // numeri, e il motivo come testo, che la pagina mostra come testo. Una funzione dei due profili si riconosce con la
  // regola dei campi con cui il server la scrive. Gli slot dei modelli di supporto (#3226) li elenca il server. Una voce
  // del registro cambia chi la usa quando è riscritta (#3435): solo aggiunta o tolta, alla pagina non serve.
  const SLOT_SERVIZIO_RE = /^supportModels\.[A-Za-z0-9]{1,40}$/;
  const campoDeiModelli = (s) => SLOT_SERVIZIO_RE.test(s) || !!globalThis.SN_POLITICA_MODELLI.campoDeiModelli(s);
  const cambioPerLaPagina = (x) => !!x && campoDeiModelli(String(x.campo))
    && (!String(x.campo).startsWith('modelRegistry.') || !!(x.prima && x.prima.model && x.dopo && x.dopo.model));
  const valoreModello = (v) => (v === null || typeof v === 'string' ? v : v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : null);
  on(MSG.MODELLI_CAMBI_GET, ownerOnly(async () => {
    let r;
    try {
      r = await callSecurityFunction('ownerManutentore', { op: 'modelli.registro', limite: 500 });
    } catch (e) {
      if (e?.httpStatus === 404 && !e?.code) return { ok: false, error: 'Il registro dei cambi non è ancora pubblicato sul server.' };
      return { ok: false, error: erroreDomande(e) };
    }
    if (!r || r.ok === false) return { ok: false, error: String(r?.detail || r?.reason || 'Il server non ha dato il registro dei cambi.') };
    const righe = (Array.isArray(r.righe) ? r.righe : []).filter(cambioPerLaPagina).map((x) => ({
      id: String(x.id || ''), campo: String(x.campo), tipo: x.tipo === 'annullo' ? 'annullo' : 'cambio', chi: x.chi === 'owner' ? 'owner' : 'manutentore',
      atMs: Number.isFinite(x.atMs) ? x.atMs : null, prima: valoreModello(x.prima), dopo: valoreModello(x.dopo),
      motivo: typeof x.motivo === 'string' ? x.motivo : '', misura: x.misura && typeof x.misura === 'object' ? x.misura : null,
    }));
    const servizi = (Array.isArray(r.servizi) ? r.servizi : []).filter((k) => SLOT_SERVIZIO_RE.test(`supportModels.${k}`));
    return { ok: true, righe, servizi };
  }));
  on(MSG.MODELLI_CAMBI_ANNULLA, ownerOnly(async (msg) => {
    const campo = String((msg && msg.campo) || '');
    if (!campoDeiModelli(campo)) return { ok: false, error: 'Funzione non riconosciuta.' };
    try {
      const r = await callSecurityFunction('ownerManutentore', { op: 'modelli.annulla', campo });
      if (!r || r.ok === false) return { ok: false, error: String(r?.detail || r?.reason || 'Il server non l’ha riportata a prima.') };
      // Il server può aver riportato la voce del registro che la funzione usa: lo dice lui.
      return { ok: true, campo: campoDeiModelli(String(r.campo)) ? String(r.campo) : campo, prima: valoreModello(r.prima), dopo: valoreModello(r.dopo) };
    } catch (e) {
      return { ok: false, error: erroreDomande(e) };
    }
  }));

  on(MSG.COSTI_MODELLI_GET, ownerOnly(async () => {
    const nonRiuscito = 'Il server non ha dato la spesa dei modelli.';
    try {
      const r = await callSecurityFunction('ownerManutentore', { op: 'costi.modelli' });
      return r && r.ok !== false ? { ok: true, righe: righeSpesa(r.righe), conto: contoSpesa(r.conto) } : { ok: false, error: nonRiuscito };
    } catch (e) {
      return { ok: false, error: erroreOwner(e, { cosa: 'la spesa dei modelli', nonAncora: 'Il server non conta ancora la spesa dei modelli.', nonRiuscito }) };
    }
  }));

  // Il taccuino che il manutentore fidato non legge (#3016): l'owner lo legge e lo rimette dal suo canale. Ogni
  // scrittura torna con la rilettura, così la pagina mostra quello che c'è davvero.
  const testoO = (v) => (typeof v === 'string' ? v : '');
  const isoO = (v) => (typeof v === 'string' ? v : null);
  const OP_TACCUINO = Object.freeze({
    leggi: 'taccuino.messoDaParte', rimetti: 'taccuino.rimetti', rimettiIndicazioni: 'indicazioni.rimetti', togli: 'indicazione.togli',
  });
  const ID_INDICAZIONE = /^I-\d{1,6}$/;
  const SEGNO = /^[0-9a-f]{8,64}$/;
  async function taccuinoDaParte() {
    const r = await callSecurityFunction('ownerManutentore', { op: OP_TACCUINO.leggi });
    if (r && r.ok === false) throw new Error(String(r.detail || r.reason || 'Lettura non riuscita.'));
    const a = r && r.attuale;
    const m = r && r.messoDaParte;
    return {
      ok: true,
      attuale: a ? { testo: testoO(a.testo), at: isoO(a.at), vuotoArrivatoAt: isoO(a.vuotoArrivatoAt), versione: Number.isInteger(a.versione) ? a.versione : null } : null,
      messoDaParte: m ? { testo: testoO(m.testo), il: isoO(m.il), fiducia: m.fiducia === 'fidato' ? 'fidato' : 'non_fidato', segno: SEGNO.test(String(m.segno)) ? String(m.segno) : null } : null,
      indicazioniNonFidate: (Array.isArray(r && r.indicazioniNonFidate) ? r.indicazioniNonFidate : [])
        .filter((x) => x && ID_INDICAZIONE.test(String(x.id))).map((x) => ({ id: String(x.id), giorno: testoO(x.giorno), testo: testoO(x.testo) })),
    };
  }
  // Diventa fidato solo ciò che la pagina mostrava: la versione del testo, il segno di quello messo da parte, gli id
  // delle indicazioni. Il server rifiuta se intanto è cambiato. null se la richiesta non dice cosa l'owner ha visto.
  function richiestaRimetti(msg) {
    const quale = msg && msg.quale;
    if (quale === 'attuale') return Number.isInteger(msg.versione) && msg.versione >= 0 ? { op: OP_TACCUINO.rimetti, quale, versione: msg.versione } : null;
    if (quale === 'messoDaParte') return typeof msg.segno === 'string' && SEGNO.test(msg.segno) ? { op: OP_TACCUINO.rimetti, quale, segno: msg.segno } : null;
    if (quale !== 'indicazioni' || !Array.isArray(msg.ids) || !msg.ids.length) return null;
    const ids = msg.ids.map(String);
    return ids.every((x) => ID_INDICAZIONE.test(x)) ? { op: OP_TACCUINO.rimettiIndicazioni, ids } : null;
  }
  const erroreTaccuino = (e) => (e?.httpStatus === 404 && !e?.code ? 'Il taccuino messo da parte non è ancora pubblicato sul server.' : erroreDomande(e));
  // Un rifiuto del server arriva come eccezione dalla callable; uno nel corpo vale lo stesso.
  const scriviOwner = async (dati) => {
    const r = await callSecurityFunction('ownerManutentore', dati);
    if (r && r.ok === false) throw new Error(String(r.detail || r.reason || 'Operazione non riuscita.'));
    return r;
  };
  on(MSG.MANUTENTORE_TACCUINO_GET, ownerOnly(async () => {
    try { return await taccuinoDaParte(); } catch (e) { return { ok: false, error: erroreTaccuino(e) }; }
  }));
  on(MSG.MANUTENTORE_TACCUINO_RIMETTI, ownerOnly(async (msg) => {
    const dati = richiestaRimetti(msg);
    if (!dati) return { ok: false, error: 'Non so cosa hai letto: ricarica la pagina e riprova.' };
    try {
      await scriviOwner(dati);
      return await taccuinoDaParte();
    } catch (e) {
      // Col rifiuto torna la rilettura: la pagina mostra quello che c'è adesso, e l'owner lo rilegge prima di riprovare.
      const error = erroreTaccuino(e);
      try { return { ok: false, error, taccuino: await taccuinoDaParte() }; } catch (_) { return { ok: false, error }; }
    }
  }));
  on(MSG.MANUTENTORE_INDICAZIONI_SCARTA, ownerOnly(async (msg) => {
    const ids = (Array.isArray(msg && msg.ids) ? msg.ids : []).map(String).filter((x) => ID_INDICAZIONE.test(x));
    if (!ids.length) return { ok: false, error: 'Nessuna indicazione da scartare.' };
    try {
      for (const id of ids) await scriviOwner({ op: OP_TACCUINO.togli, id });
      return await taccuinoDaParte();
    } catch (e) { return { ok: false, error: erroreTaccuino(e) }; }
  }));

  // I numeri dell'owner sui crediti delle routine (#1356): il main fa da tramite verso ownerCrediti e rifà i
  // controlli della pagina (SN_ROUTINE_CREDITI). Si scrive solo il campo toccato; `numeri` torna sempre intero
  // dalla scrittura, lo stato per account solo se la rilettura riesce.
  function creditiDaStato(r) {
    const freni = r && (r.riserva === 'attivi' || r.riserva === 'numeri_assenti') ? r.riserva : '';
    return { numeri: globalThis.SN_ROUTINE_CREDITI.leggiNumeri(r && r.numeri), accounts: accountsCrediti(r), freni };
  }
  async function statoCreditiRoutine() {
    return creditiDaStato(await callSecurityFunction('ownerCrediti', { op: 'stato' }));
  }
  on(MSG.ROUTINE_CREDITI_GET, ownerOnly(async () => {
    try {
      return Object.assign({ ok: true }, await statoCreditiRoutine());
    } catch (e) {
      return { ok: false, error: erroreCrediti(e) };
    }
  }));
  // «Ho resettato» su un account, o il suo annulla (#2884): il server azzera il conto da adesso e risponde con lo stato.
  on(MSG.ROUTINE_CREDITI_RESET, ownerOnly(async (msg) => {
    const account = msg && (msg.account === 'A' || msg.account === 'B') ? msg.account : '';
    if (!account) return { ok: false, error: 'Quale account? A o B.' };
    let r;
    try {
      r = await callSecurityFunction('ownerCrediti', { op: 'reset', account, annulla: msg.annulla === true });
    } catch (e) {
      if (e?.reason === 'op_sconosciuta') return { ok: false, error: 'Il server non conosce ancora il reset: arriva col prossimo aggiornamento del server.' };
      return { ok: false, error: erroreCrediti(e) };
    }
    return Object.assign({ ok: true }, creditiDaStato(r));
  }));
  on(MSG.ROUTINE_CREDITI_SET, ownerOnly(async (msg) => {
    const RC = globalThis.SN_ROUTINE_CREDITI;
    const patch = {};
    for (const k of RC.CHIAVI) if (msg && Object.prototype.hasOwnProperty.call(msg, k)) patch[k] = msg[k];
    const v = RC.valida(patch);
    if (!v.ok) return { ok: false, error: v.testo };
    let scritto;
    try {
      scritto = await callSecurityFunction('ownerCrediti', Object.assign({ op: 'imposta' }, v.valori));
    } catch (e) {
      return { ok: false, error: erroreCrediti(e) };
    }
    const out = { ok: true, numeri: RC.leggiNumeri(scritto && scritto.numeri) };
    try {
      const st = await statoCreditiRoutine();
      Object.assign(out, { accounts: st.accounts, freni: st.freni });
    } catch (_) { /* scritto sì: lo stato si rilegge alla prossima apertura */ }
    return out;
  }));

  // Le pause in corso degli account e delle routine server e riservati, col motivo (#996), e lo stato della riservati
  // (#2069). Lo stato del pacemaker non lo legge nessun client: passa dal registro delle routine, con le credenziali
  // dell'owner (mai dalla callable dello storico).
  on(MSG.AUTOMATION_PAUSE_GET, ownerOnly(async () => {
    try {
      const r = await callSecurityFunction('routineLog', { op: 'pause' });
      const pause = r && r.pause && typeof r.pause === 'object' ? r.pause : {};
      const voci = r && r.voci && typeof r.voci === 'object' ? r.voci : {};
      return { ok: true, pause, voci, oraMs: Number(r && r.oraMs) || Date.now() };
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));
  // Quali voci hanno una pausa lo decide il server, che rifiuta le altre col loro elenco (#2560).
  on(MSG.AUTOMATION_PAUSE_TOGLI, ownerOnly(async (msg) => {
    const voce = msg && typeof msg.voce === 'string' ? msg.voce : '';
    if (!voce) return { ok: false, error: 'Quale pausa?' };
    // Scaduta o tolta da un'altra parte mentre la pagina era aperta: quello che si voleva c'è già.
    const finita = (reason) => reason === 'niente_da_togliere';
    try {
      const r = await callSecurityFunction('ownerManutentore', { op: 'pausa.togli', voce });
      if (r && r.ok === false) return finita(r.reason) ? { ok: true, voce, gia: true } : { ok: false, error: String(r.detail || r.reason || 'Non riuscito.') };
      return { ok: true, voce };
    } catch (e) {
      if (finita(e?.reason)) return { ok: true, voce, gia: true };
      return { ok: false, error: erroreOwner(e, { cosa: 'togliere una pausa', nonAncora: 'Il server non sa ancora togliere una pausa: arriva col suo prossimo aggiornamento.' }) };
    }
  }));

  // I lavori server che restano locali (#2826): un documento solo, letto col token dell'owner (regola: solo admin).
  on(MSG.ROUTINE_LOCALI_GET, ownerOnly(async () => {
    try {
      const idToken = await auth.getIdToken();
      if (!idToken) return { ok: false, error: 'Sessione scaduta: rifai l\'accesso.' };
      return Object.assign({ ok: true }, await Defaults.getRestaLocale(idToken));
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  // Modello e sforzo del worker per fase (config/routines.roleModels). Owner-only. Le legge il server
  // quando consegna un biglietto: cambiarle qui vale dal prossimo.
  on(MSG.AUTOMATION_ROLE_MODELS_GET, ownerOnly(async () => {
    try {
      const idToken = await auth.getIdToken();
      if (!idToken) return { ok: false, error: 'Sessione scaduta: rifai l\'accesso.' };
      return { ok: true, roleModels: await Defaults.getRoutineRoleModels(idToken) };
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  on(MSG.AUTOMATION_ROLE_MODELS_SET, ownerOnly(async (msg) => {
    try {
      const idToken = await auth.getIdToken();
      if (!idToken) return { ok: false, error: 'Sessione scaduta: rifai l\'accesso.' };
      const r = await Defaults.setRoutineRoleModel({ ruolo: msg.ruolo, campo: msg.campo, valore: msg.valore }, idToken);
      return Object.assign({ ok: true }, r);
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  // Il tetto di spesa dei giudici per i non fidati (#1515): tocca SOLO i campi che riceve.
  on(MSG.AUTOMATION_JUDGE_BUDGET_GET, ownerOnly(async () => {
    try {
      const idToken = await auth.getIdToken();
      if (!idToken) return { ok: false, error: 'Sessione scaduta: rifai l\'accesso.' };
      return Object.assign({ ok: true }, await Defaults.getJudgeBudget(idToken));
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));
  on(MSG.AUTOMATION_JUDGE_BUDGET_SET, ownerOnly(async (msg) => {
    try {
      const idToken = await auth.getIdToken();
      if (!idToken) return { ok: false, error: 'Sessione scaduta: rifai l\'accesso.' };
      const patch = {};
      for (const k of Object.values(globalThis.SN_SPESA_GIUDICI.CHIAVI)) if (msg && msg[k] !== undefined) patch[k] = msg[k];
      return Object.assign({ ok: true }, await Defaults.setJudgeBudget(patch, idToken));
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  // Log dei worker delle routine (config/automation, campo `workerLog`). Owner-
  // only, SOLA LETTURA dal client: chi spawna i worker (scripts/dispatch.mjs) lo
  // scrive lato routine con le proprie credenziali. Qui lo esponiamo alla tab
  // "Log" della dashboard.
  on(MSG.WORKER_LOG_GET, ownerOnly(async () => {
    try {
      const idToken = await auth.getIdToken();
      if (!idToken) return { ok: false, error: 'Sessione scaduta: rifai l\'accesso.' };
      const entries = await Defaults.getWorkerLog(idToken);
      return { ok: true, entries };
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  // Le due collezioni le scrive il backend e nessun client le legge: un registro dei rifiuti
  // aperto direbbe a chi abusa quanto è stato notato. Perciò si passa dalla callable.
  on(MSG.ROUTINE_LOG_GET, ownerOnly(async (msg) => {
    try {
      const limit = Number(msg && msg.limit);
      const r = await callSecurityFunction('routineLog', Number.isFinite(limit) ? { limit } : {});
      return {
        ok: true,
        rejections: (r && r.rejections) || [],
        comparisons: (r && r.comparisons) || [],
        letture: (r && r.letture) || [],
        stabile: Array.isArray(r && r.stabile) ? r.stabile : [],
      };
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  // All'editor servono anche la catena in uso negli slot spostati mai salvati e
  // i nickname del registro condiviso, che il server dei giudici unisce al loro.
  async function perEditor(models) {
    let settings = null;
    try { settings = await ctx.getEffectiveSettings(); } catch (_) {}
    if (typeof ctx.fillMovedSlots === 'function') ctx.fillMovedSlots(models, settings);
    const shared = (Defaults.get() || {}).modelRegistry || {};
    models.sharedNicknames = Object.keys(shared).map((nick) => ({ nick, label: String((shared[nick] || {}).label || '') }));
    // Gli slot spostati girano nell'app: i loro nickname si risolvono sul registro in uso qui (#465).
    models.appRegistry = (settings && settings.modelRegistry && typeof settings.modelRegistry === 'object') ? settings.modelRegistry : {};
    return models;
  }

  // Config "modelli di supporto" (doc config/supportModels). Owner-only.
  // GET legge gli slot; UPDATE scrive solo i campi passati (per-campo PATCH).
  on(MSG.SUPPORT_MODELS_GET, ownerOnly(async () => {
    try {
      const models = await perEditor(await SupportModels.get());
      return { ok: true, models, ...(models.letto === false ? { letto: false } : {}) };
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));

  on(MSG.SUPPORT_MODELS_UPDATE, ownerOnly(async (msg) => {
    try {
      const idToken = await auth.getIdToken();
      if (!idToken) return { ok: false, error: 'Sessione scaduta: rifai l\'accesso.' };
      const partial = Object.assign({}, msg.models || {});
      if (msg.judgeRegistry && typeof msg.judgeRegistry === 'object') partial.judgeRegistry = msg.judgeRegistry;
      if (typeof msg.openrouterKey === 'string') partial.openrouterKey = msg.openrouterKey;
      // Timeout per giudice: si scrive solo se passato, PATCH per-campo che non tocca il resto.
      if (msg.judgeTimeoutMs != null) partial.judgeTimeoutMs = msg.judgeTimeoutMs;
      const models = await perEditor(await SupportModels.update(partial, idToken));
      return { ok: true, models };
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }));
};
