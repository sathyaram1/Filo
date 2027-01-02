// Le impostazioni effettive (default, chiavi, modello per azione, catena dei tentativi) e il gate dei modelli.
// Libreria nata da handlers.js: niente registrazioni di messaggi qui.

const { BrowserWindow } = require('electron');
const Defaults = require('./defaultsStore');
const { ownerSlotFor } = require('./resolveSupportModel');
const SegretiLetti = require('./segretiLetti');
const ContatoriSicurezza = require('./contatoriSicurezza');
const ContatoriServizio = require('./contatoriServizio');
require('../../shared/numeri.js');
const FiloParla = require('./filoParla');
const { SN_CONST, SN_MSG } = globalThis;
const { ACTIONS } = SN_CONST;
const { MSG } = SN_MSG;
const Storage = globalThis.SN_STORAGE;
const Costs = globalThis.SN_COSTS;
const I18n = globalThis.SN_I18N;
const { broadcastToTabs, annunciaAlLato } = require('./broadcast');
// Questi vivono in moduli che caricano questo: si chiedono al momento della chiamata, non al caricamento.
const segretiCustoditi = (...a) => require('./porteUscita').segretiCustoditi(...a);
const wireSafebrowse = (...a) => require('./handlers').wireSafebrowse(...a);

const Gate = globalThis.SN_MODEL_GATE.create({
  getSettings: () => getEffectiveSettings(),
  buildChain: (s, ref, action) => buildAttemptChain(s, ref, action),
  modelFor: (s, action) => modelForAction(s, action),
  routing: (s, a) => providerRouting(s, a && a.sort, a && a.weights),
  noteServed: (s, action, r) => noteServedProvider(s, action, r),
  costs: Costs,
  segreti: async () => segretiCustoditi(),
  segretiTolti: (action, tipi) => ContatoriSicurezza.misura('segretiTolti', action, tipi),
  ricordaEsterni: (messages) => SegretiLetti.ricordaBuste(messages),
  // La prova di una riga delle Opzioni non è una funzione: la frase nomina solo il modello.
  funzioneDi: (action) => (action === ACTIONS.PROVIDER_TEST ? '' : actionLabelForSettings(action)),
  rimedioDi: (s, action, err) => globalThis.SN_CHAT_ERRORS.rimedioNessunHost(doveSiSceglieIlModello(s, action), err, s),
  // Lo crea handlers/contatori.js, registrato più sotto: lo si chiede a ogni chiamata.
  contatore: () => globalThis.SN_CONTATORI_MAIN,
  durataCache: (s) => globalThis.SN_FILO_CONTESTO.tetti(s && s.contestoFilo, Defaults.get().contestoFilo).cache,
  ordinaHost: (a, action) => globalThis.SN_VELOCITA_HOST.applica(a, { misuraSola: action === ACTIONS.PROVIDER_TEST }),
});

// Chiave GSB effettiva: la condivisa (build, o quella dell'admin finché è dentro) vince sulla personale.
function safeBrowsingKeyFor(settings, d = Defaults.get()) {
  return d.safeBrowsingKey || settings?.security?.safeBrowse?.safeBrowsingKey || '';
}

// Quando "usa modelli predefiniti" è attivo (default), la risoluzione di
// modelli/registry/provider usa la config predefinita condivisa, e le chiavi
// sono quelle di default (build env / override admin via Firestore), con
// fallback alle eventuali chiavi personali dell'utente se i default mancano
// (es. build locale senza chiavi iniettate). Quando è disattivo, l'utente
// gestisce tutto dalle Opzioni e usiamo i suoi settings così come sono.
function withDefaults(settings) {
  const d = Defaults.get();
  // La chiave Safe Browsing è SEMPRE condivisa, anche con modelli propri: non esiste più un
  // campo per-utente, e arriva incastonata dal build (#581). Non è un doppione.
  const sec = settings.security || {};
  const sbKey = safeBrowsingKeyFor(settings, d);
  const security = sbKey
    ? { ...sec, safeBrowse: { ...(sec.safeBrowse || {}), safeBrowsingKey: sbKey } }
    : sec;

  // Politica sui fornitori: è una regola di Filo, non una preferenza, quindi viene sempre dai
  // default condivisi e mai dallo storage utente, così l'owner la aggiorna senza rilasciare.
  const baseExcluded = Array.isArray(d.excludedProviders) ? d.excludedProviders : [];
  // L'ordinamento degli host invece lo può scegliere chi usa Filo: la sua scelta vale sopra quella condivisa.
  const sortPersonale = SN_CONST.normalizeProviderSort(settings.ordineHost);
  const providerSort = sortPersonale || (typeof d.providerSort === 'string' ? d.providerSort : '');

  // «Solo modelli a pesi aperti» è invece una scelta di CHI USA Filo e sta sopra la config
  // condivisa: allunga l'esclusione con Anthropic, perché rifiuta anche la scelta dell'owner.
  const openWeightsOnly = settings.openWeightsOnly === true;
  const excludedProviders = SN_CONST.effectiveExcludedProviders(baseExcluded, openWeightsOnly);
  // Con la chiave propria e il suo interruttore (#962) le richieste pagate con lei hanno una lista loro; quale vale lo
  // decide la chiave con cui una chiamata parte davvero (SN_CONST.excludedProvidersForKey).
  // I tipi scritti dall'owner viaggiano con la lista: la frase «nessun host» li rilegge per sapere se accenderlo serve.
  const excludedProviderReasons = Array.isArray(d.excludedProviderReasons) ? d.excludedProviderReasons : [];
  const excludedProvidersOwnKey = SN_CONST.ownKeyExcludedProviders(settings, openWeightsOnly, baseExcluded, excludedProviderReasons);

  if (settings.useDefaultModels === false) {
    // Anche chi gestisce i modelli da sé usa la chiave personale se non ne ha scritta una:
    // quali modelli e con che chiave pagarli sono due scelte diverse (#598).
    const own = settings.apiKeys || {};
    const personal = personalOpenrouterKey();
    const apiKeys = own.openrouter || !personal ? own : { ...own, openrouter: personal };
    // Un fornitore salvato che Filo non ha più (Gemini) spegnerebbe ogni funzione che cerca la sua chiave.
    const provider = Defaults.fornitoreUsabile(settings.provider) ? settings.provider : d.provider;
    const modelRegistry = SN_CONST.registroConPesiCondivisi(settings.modelRegistry, d.modelRegistry);
    return { ...settings, modelRegistry, provider, apiKeys, openWeightsOnly, excludedProviders, excludedProviderReasons, excludedProvidersOwnKey, providerSort, security };
  }
  // OpenRouter (#598): fra la chiave dell'utente e quella di fabbrica c'è la
  // PERSONALE creata dal server al riscatto dell'invito (il suo tetto sono i
  // suoi crediti). La regola dell'ordine sta in SN_CONST.effectiveApiKeys.
  const apiKeys = SN_CONST.effectiveApiKeys(settings.apiKeys, personalOpenrouterKey(), d.apiKeys);
  return {
    ...settings,
    ...(d.configNonArrivata ? { configNonArrivata: d.configNonArrivata } : {}),
    provider: d.provider,
    models: SN_CONST.effectiveModels(d.models, settings.modelliScelti, d.modelRegistry),
    modelRegistry: sortPersonale ? SN_CONST.registroSenzaOrdinamento(d.modelRegistry) : d.modelRegistry,
    openWeightsOnly,
    excludedProviders,
    excludedProviderReasons,
    excludedProvidersOwnKey,
    providerSort,
    apiKeys,
    security,
  };
}

function personalOpenrouterKey() {
  try { return require('../auth/wallet-store').personalKey(); } catch (_) { return ''; }
}

// Come getSettings(), ma coi default condivisi applicati se useDefaultModels è attivo.
async function getEffectiveSettings() {
  const s = await Storage.getSettings();
  // Senza configurazione dei modelli la si richiede prima di arrendersi: così una chiamata o «Riprova» a rete tornata
  // risponde senza riavviare (#3305). Con la configurazione già in mano non costa niente.
  if (s.useDefaultModels !== false && Defaults.rileggiSeMai) await Defaults.rileggiSeMai().catch(() => {});
  return withDefaults(s);
}

// I modelli delle funzioni come girano adesso, per chi li racconta (LEGGI_IMPOSTAZIONI, il registro per la chat): le
// catene in uso, quelle scelte sopra i Modelli predefiniti che valgono davvero, e il registro che le risolve.
async function modelliInUso() {
  return modelliInUsoDa(await Storage.getSettings());
}
function modelliInUsoDa(settings, eff = withDefaults(settings)) {
  const predefiniti = settings.useDefaultModels !== false;
  const scelti = {};
  if (predefiniti) {
    for (const [azione, catena] of Object.entries(settings.modelliScelti || {})) {
      const refs = SN_CONST.parseModelRefs(catena);
      if (refs.length && refs.join(', ') === SN_CONST.parseModelRefs((eff.models || {})[azione]).join(', ')) scelti[azione] = refs.join(', ');
    }
  }
  return { modelli: eff.models || {}, scelti, predefiniti, registro: eff.modelRegistry || {}, settings: eff };
}

// NIENTE ripiego su un modello scritto nel codice: senza modello per questa funzione la
// stringa torna vuota e l'errore dice quale funzione è scoperta e dove si imposta.
function modelForAction(settings, action) {
  const raw = settings.models?.[action] || '';
  return SN_CONST.DEPRECATED_MODELS?.[raw] || raw;
}

// Errore di CONFIGURAZIONE scritto per l'utente: quale funzione non parte, perché e dove
// si imposta. Il nome è quello della griglia delle Opzioni, dove il messaggio manda: lo dà la griglia.
function actionLabelForSettings(action) {
  try {
    const nome = globalThis.SN_MODEL_CHAIN?.etichetta?.(action);
    if (nome && nome !== action) return nome;
  } catch (_) {}
  return (SN_CONST.actionLabel && SN_CONST.actionLabel(action)) || action || '';
}

// Dove si sceglie il modello di una funzione: lo dicono sia l'errore di configurazione sia il «nessun host ammesso» (#828).
function doveSiSceglieIlModello(settings, action) {
  if (ownerSlotFor(action)) return 'gestione';
  return settings && settings.useDefaultModels === false ? 'opzioni' : 'predefiniti';
}
const DOVE_MODELLO_I18N = { gestione: 'err_model_where_owner', opzioni: 'err_model_where_own', predefiniti: 'err_model_where_default' };

// Il modello di questa funzione l'ha scelto l'utente (#3444): solo allora un errore può mandarlo a cambiarlo. `settings`
// sono quelle effettive; una scelta sopra i predefiniti conta solo se è quella che gira.
function modelloSceltoDallUtente(settings, action) {
  if (!settings || !action || ownerSlotFor(action)) return false;
  if (settings.useDefaultModels === false) return true;
  const scelta = SN_CONST.parseModelRefs((settings.modelliScelti || {})[action]);
  return scelta.length > 0 && scelta.join(', ') === SN_CONST.parseModelRefs((settings.models || {})[action]).join(', ');
}

function modelConfigError(settings, action, missingRefs) {
  // Senza configurazione non c'è nessun modello da scegliere: mandare alle Opzioni era la strada sbagliata (#3305).
  // Il codice resta quello di «nessun modello»: chi ferma la funzione la ferma uguale; cambiano frase e rimedio.
  if (settings && settings.configNonArrivata) {
    const a = globalThis.SN_CONFIG_MODELLI.avviso(settings.configNonArrivata.motivo);
    return Object.assign(new Error(a.frase), {
      code: 'NO_MODEL_FOR_ACTION', action: action || '', missingRefs: [], configAssente: true,
      spiega: { parola: a.parola, testo: a.spiegazione },
    });
  }
  const label = actionLabelForSettings(action);
  const where = I18n.t(DOVE_MODELLO_I18N[doveSiSceglieIlModello(settings, action)]);
  const missing = missingRefs || [];
  const e = new Error(missing.length
    ? I18n.t('err_unknown_model_for_action', label, SN_CONST.formatModelRefsForMessage(missing), where)
    : I18n.t('err_no_model_for_action', label, where));
  e.code = 'NO_MODEL_FOR_ACTION';
  e.action = action || '';
  e.missingRefs = missing;
  return e;
}

// Dice QUALE funzione si ferma e come sbloccarla: un «errore del modello» generico
// manderebbe a cercare un guasto dove non c'è.
function openWeightsConfigError(settings, action, droppedRefs) {
  const label = actionLabelForSettings(action);
  const refs = droppedRefs || [];
  const e = new Error(I18n.t(
    ownerSlotFor(action) ? 'err_open_weights_only_no_model_owner' : 'err_open_weights_only_no_model',
    label,
    SN_CONST.formatModelRefsForMessage(refs),
  ));
  e.code = 'NO_OPEN_WEIGHTS_MODEL';
  e.action = action || '';
  e.droppedRefs = refs;
  return e;
}

// Catena di tentativi per servire una richiesta. L'UNICA sorgente dei modelli è
// la configurazione effettiva (condivisa o personale): il registry scritto nel
// codice NON viene più rifuso qui sotto. Rifonderlo significava che un modello
// cancellato dalla configurazione continuava a girare — scelto dal codice, mai
// da una persona — e per giunta poteva essere di un fornitore escluso dalla
// politica sui modelli.
//
// Se la funzione non ha nessun modello, o cita solo scorciatoie che non
// esistono, la richiesta si ferma con un errore leggibile invece di ripiegare in
// silenzio. La catena di ripiego fra i modelli CONFIGURATI resta intatta.
function buildAttemptChain(settings, modelRef, action) {
  const registry = settings.modelRegistry || {};
  // Più nickname separati da virgola: il primo è il primario, gli altri ripieghi in ordine.
  const refs = SN_CONST.parseModelRefs(modelRef);
  if (!refs.length) throw modelConfigError(settings, action, []);

  // Scorciatoie citate ma inesistenti: mai risolte di nascosto. Se ne resta almeno una
  // valida si parte con quelle, altrimenti la funzione non parte e lo dice.
  const missing = SN_CONST.missingModelRefs(refs, registry);
  let usable = SN_CONST.usableModelRefs(refs, registry);
  if (!usable.length) throw modelConfigError(settings, action, missing);
  if (missing.length) {
    console.warn(`[Filo modelli] "${action || modelRef}" cita modelli inesistenti: ${missing.join(', ')}`);
  }

  // «Solo modelli a pesi aperti»: ogni modello proprietario è SOSTITUITO col suo equivalente
  // aperto, e chi non ne ha esce. Un ripiego su un proprietario non si costruisce proprio.
  const openWeightsOnly = settings.openWeightsOnly === true;
  let pesiAperti = null;
  if (openWeightsOnly) {
    // Il sostituto deve saper fare QUEL mestiere, o la dettatura finisce su un modello muto.
    const pol = SN_CONST.applyOpenWeightsPolicy(usable, registry, action);
    if (pol.substituted.length) {
      console.log(`[Filo policy] "${action || modelRef}" (solo pesi aperti): `
        + pol.substituted.map((s) => `${s.from} → ${s.to}`).join(', '));
    }
    if (!pol.refs.length) throw openWeightsConfigError(settings, action, pol.dropped);
    usable = pol.refs;
    pesiAperti = { sostituiti: pol.substituted.length, tolti: pol.dropped.length };
  }

  // Stesso ordine di fornitori di SN_CONST.canServeAction: se le due liste
  // divergono, «pronto» e «servibile» si contraddicono in silenzio (#663).
  let out = SN_CONST.buildModelAttempts(usable, registry, SN_CONST.PROVIDER_ORDER, settings.apiKeys || {});
  let leggera = out.length ? voceLeggera(settings, action) : null;
  // Spenta vale per ciò che parte da solo: chiesta di persona, parte col ragionamento più basso (§ 6.3).
  if (leggera && leggera.spenta) {
    if (!require('./suRichiesta').richiesta()) throw spentaInLeggera(action);
    leggera = { reasoning: 'off' };
  }
  if (leggera) out = globalThis.SN_PROFILO_LEGGERO.applica(out, leggera);
  if (!out.length) {
    // Senza chiave la frase dice perché: in lista d'attesa, o l'accesso ancora in preparazione (#3148).
    let frase = '';
    try { frase = globalThis.SN_INGRESSO_MAIN?.fraseSenzaChiave() || ''; } catch (_) {}
    if (!globalThis.SN_INGRESSO_LIBERO) require('../../shared/ingressoLibero');
    const e = new Error(frase || globalThis.SN_INGRESSO_LIBERO.FRASE_PREPARA);
    e.code = 'NO_API_KEY';
    throw e;
  }

  // Politica sui fornitori (#421): ai tentativi OpenRouter alleghiamo la lista di
  // esclusione (forme base dei produttori) e l'eventuale ordinamento. Il provider
  // Gemini è DIRETTO (non passa da un router che sceglie l'host) e ignora il
  // campo. Se dopo l'esclusione OpenRouter non trova un host ammesso, risponde
  // con un errore: la richiesta fallisce in modo evidente invece di essere
  // servita da un fornitore escluso.
  for (const a of out) {
    if (a.provider !== 'openrouter') continue;
    const routing = providerRouting(settings, a.sort, a.weights);
    if (routing) a.providerRouting = routing;
  }
  // Il tetto della risposta per la famiglia della funzione (#1097.3): Preferenze, poi Modelli predefiniti, poi il codice.
  const LR = globalThis.SN_LUNGHEZZA_RISPOSTE;
  let owner = null;
  try { owner = Defaults.get().lunghezzaRisposte; } catch (_) {}
  const tetto = LR ? LR.perAzione(action, settings.lunghezzaRisposte, owner) : null;
  if (tetto) for (const a of out) a.maxTokens = tetto;
  // I modelli che l'interruttore ha cambiato: li contano i contatori del servizio (#1472) quando la catena parte davvero.
  if (pesiAperti) Object.defineProperty(out, 'pesiAperti', { value: pesiAperti, enumerable: false });
  return out;
}

// Modalità leggera (#3148 § 6): solo sulla chiave personale di Filo, e solo finché il limite dice che è accesa; il
// profilo è quello di config/models, o la partenza del codice. null = come il normale.
function leggeraPer(settings) {
  const M = globalThis.SN_LIMITE_MAIN;
  if (!globalThis.SN_PROFILO_LEGGERO || !M || typeof M.leggeraAdesso !== 'function') return false;
  const personale = personalOpenrouterKey();
  if (!personale || ((settings && settings.apiKeys) || {}).openrouter !== personale) return false;
  try { return M.leggeraAdesso() === true; } catch (_) { return false; }
}
function voceLeggera(settings, action) {
  if (!action || !leggeraPer(settings)) return null;
  const P = globalThis.SN_PROFILO_LEGGERO;
  let raw;
  try { raw = Defaults.get().profiloLeggero; } catch (_) { raw = undefined; }
  return P.voce(P.profiloDa(raw), action);
}
// Una funzione spenta dal profilo non parte: chi l'ha avviata da sola lo ignora, chi la mostra legge una frase vera.
function spentaInLeggera(action) {
  let giorno = '';
  try { giorno = globalThis.SN_LIMITE_MAIN.stato().giorno || ''; } catch (_) {}
  const e = new Error(`In modalità leggera «${actionLabelForSettings(action)}» è in pausa${giorno ? ` fino a ${giorno}` : ''}.`);
  e.code = 'SPENTA_IN_LEGGERA';
  e.action = action || '';
  return e;
}

// Istruzioni di routing (chi NON deve servire + ordinamento) da allegare a una
// chiamata OpenRouter. Vive fuori da buildAttemptChain perché la politica sui
// fornitori non riguarda solo le funzioni: anche una PROVA fatta dalle Opzioni è
// una richiesta vera che finisce su un host, e senza queste istruzioni sarebbe
// l'unica richiesta di Filo libera di essere servita da un fornitore escluso.
// Ritorna null se non c'è niente da dire.
// La regola (la voce vince sul globale, `ignore` resta com'è) sta in SN_CONST.
function providerRouting(settings, entrySort, entryWeights) {
  return SN_CONST.providerRoutingFor(settings, entrySort, entryWeights);
}

// Cancello della politica per chi NON passa da buildAttemptChain: i pulsanti «Prova» mandano
// richieste vere che finiscono su un host, e sarebbero le uniche servite da un escluso.
function openWeightsBlockReason(settings, entry) {
  const kind = SN_CONST.openWeightsBlockKind(
    settings && settings.openWeightsOnly === true, entry,
  );
  if (kind) ContatoriServizio.misura('bloccoPesi', kind);
  if (kind === 'provider') return I18n.t('err_open_weights_only_provider_blocked');
  if (kind === 'model') {
    return I18n.t('err_open_weights_only_model_blocked', (entry && entry.model) || '—');
  }
  return null;
}

// Registra e verifica CHI ha davvero servito una risposta (#421). Il fornitore
// upstream (es. "Together", "DeepInfra", oppure — se la politica è stata aggirata
// — un produttore escluso) è la controprova della lista di esclusione: senza
// registrarlo, l'esclusione è solo una speranza. Viola la politica un host
// escluso e, per un modello da comprare solo dal produttore, un host che non è
// suo (#904): Claude servito da Amazon Bedrock o da Azure.
// Ritorna { servedBy, violation }. Il caso non resta nei log: la voce di cronologia
// resta marchiata e chi usa Filo lo vede in un avviso (#1478).
function noteServedProvider(settings, action, result) {
  const servedBy = (result && result.servedBy) || null;
  const model = (result && result.model) || '';
  // Con la lista della chiave che ha pagato (#962): coi crediti, anche dopo un ripiego, vale l'intera.
  const why = SN_CONST.servedViolationOf(settings, { ...result, servedBy, model });
  const violation = Boolean(why);
  if (why === 'not-producer') {
    console.error(
      `[Filo policy] Richiesta "${action}" per "${model}" servita da "${servedBy}", che non è `
      + 'del produttore: il vincolo provider.only non ha tenuto, o l\'host ha un nome nuovo '
      + '(PRODUCER_ONLY_MODELS in constants.js).',
    );
  } else if (violation) {
    console.error(
      `[Filo policy] Richiesta "${action}" servita da un fornitore ESCLUSO: "${servedBy}". `
      + 'La politica sui modelli è stata aggirata (nome host non intercettato dalla lista di '
      + 'esclusione): aggiornare excludedProviders in config/models.',
    );
  }
  if (violation) {
    avvisaFuoriPolitica(settings, why, servedBy, model, action);
    const fonte = (result && (result.keySource || (result.usage && result.usage.keySource))) || '';
    ContatoriServizio.misura('violazione', { action, modello: model, host: servedBy, motivo: why, fonte });
  }
  return { servedBy, violation };
}

// Un avviso per host e motivo, in coda finché una finestra di Filo davanti lo mostra nella sua barra: la pausa di dieci
// minuti parte da lì (#1478.1). Mai nel documento della pagina, che lo leggerebbe (#1509).
const { componiFuoriPolitica, crea: creaAvvisiFuoriPolitica } = require('./avvisiFuoriPolitica');
const { avvisoDiFilo } = require('./avvisoFinestra');
const AvvisiFuoriPolitica = creaAvvisiFuoriPolitica({ manda: (m) => avvisoDiFilo(m, { soloDavanti: true }) });
// Tornati su Filo da un'altra applicazione: quelli rimasti in coda si offrono di nuovo.
globalThis.SN_AVVISI_FUORI_POLITICA = AvvisiFuoriPolitica;
try { require('electron').app.on('browser-window-focus', () => AvvisiFuoriPolitica.riproponi()); } catch (_) {}
function avvisaFuoriPolitica(settings, why, servedBy, model, action) {
  const chiave = `${why}|${SN_CONST.normalizeProviderName(servedBy)}`;
  AvvisiFuoriPolitica.avvisa(chiave, () => {
    const regola = why === 'not-producer' ? SN_CONST.producerOnlyRule(model) : null;
    return componiFuoriPolitica({
      why, openWeightsOnly: !!(settings && settings.openWeightsOnly === true), servedBy, model,
      azione: actionLabelForSettings(action), produttore: regola && regola.nome, tipo: MSG.SHOW_TOAST,
      t: (...a) => I18n.t(...a), conta: (k) => globalThis.SN_CONTATORI_MAIN?.erroreVisto(k),
    });
  });
}

// Applica un aggiornamento parziale delle impostazioni e propaga TUTTI gli
// effetti collaterali (broadcast ai tab, tema nativo, sicurezza, fingerprint,
// safebrowse, cookie). È lo stesso percorso usato dal salvataggio dalla pagina
// Preferenze: condividerlo garantisce che una modifica fatta da Filo via chat
// si comporti esattamente come una fatta a mano (es. il tema cambia live).
// Filo passa da «non ho un modello da chiamare» a «ce l'ho», o viceversa. Le
// home già aperte lo devono sapere: l'accoglienza che aspettava parte e il
// cartello sparisce, senza che l'utente ricarichi o apra una scheda nuova.
// Le sorgenti sono TRE e arrivano in momenti diversi: la configurazione
// condivisa (dalla rete, dopo l'avvio), le impostazioni (chiave, modelli,
// interruttore dei pesi aperti) e il portafoglio, dove vive la chiave di chi
// entra con un invito. Un solo avviso per tutte e tre (#663).
// Si confronta anche il MOTIVO, non solo il sì/no: la home scrive un messaggio
// diverso per ognuno, e col solo sì/no restava a chiedere una cosa già fatta.
let _statoProntezza = null;
let _avvisiChiesti = 0;
async function statoProntezza() {
  const s = await getEffectiveSettings();
  const ora = SN_CONST.canServeAction(s, ACTIONS.FILO_CHAT)
    || SN_CONST.canServeAction(s, ACTIONS.FILO_DASHBOARD);
  return { ora, stato: ora ? 'ok' : `no:${SN_CONST.whyCannotServe(s, [ACTIONS.FILO_DASHBOARD, ACTIONS.FILO_CHAT])}` };
}
async function avvisaSeLaProntezzaCambia() {
  _avvisiChiesti += 1;
  let p;
  try { p = await statoProntezza(); } catch (_) { return; }
  if (_statoProntezza === p.stato) return;
  _statoProntezza = p.stato;
  broadcastToTabs({ type: MSG.FILO_READY_CHANGED, ready: p.ora });
}
// All'avvio, prima di ogni finestra: senza un punto di partenza il primo salvataggio qualunque annunciava un cambio
// che non c'era (#2949). Se intanto è arrivato un avviso (la configurazione condivisa, #663) il seme si scarta: un
// avviso in più costa un giro a vuoto, uno perso lascia la home sul cartello.
async function seminaProntezza() {
  const giro = _avvisiChiesti;
  let p;
  try { p = await statoProntezza(); } catch (_) { return; }
  if (_statoProntezza === null && giro === _avvisiChiesti) _statoProntezza = p.stato;
}

// La configurazione condivisa si ascolta da subito, perché arriva mentre la
// prima home è già aperta. Il portafoglio chiama da sé: sta sotto, e non può
// richiedere questo modulo senza chiudere il cerchio.
// Le righe che la chat legge per «che modello usi per la chat?» e per il registro (#1346): il modello che ogni funzione
// visibile usa davvero adesso, con da dove viene, e i soprannomi del registro in vigore col modello vero.
// Col listino ogni modello del registro porta il suo prezzo: «usa un modello più economico per X» ha di che scegliere.
// `fuori`: i soprannomi che adesso non partirebbero, col perché (#1602): non si propongono, si contano.
function righeModelli(settings, effettive, listino = null, fuori = null) {
  const reg = effettive.modelRegistry || {};
  const funzioni = (globalThis.SN_MODEL_CHAIN?.actionLabels?.() || []).map(([a]) => a);
  // Il modello di adesso lo conta SN_VOCI_IMPOSTAZIONI.modelloLeggibile, lo stesso della conferma prima dell'OK.
  const inUso = modelliInUsoDa(settings, effettive);
  const modelliFunzioni = funzioni.map((a) => `${actionLabelForSettings(a)}: ${globalThis.SN_VOCI_IMPOSTAZIONI.modelloLeggibile(a, inUso)}`);
  const R = globalThis.SN_REGISTRO_PER_CHAT;
  const esclusi = fuori && typeof fuori === 'object' ? fuori : {};
  const registroModelli = Object.entries(reg).filter(([nick]) => !esclusi[nick]).map(([nick, e]) => {
    const vero = (e && (e.model || e.openrouter)) || '?';
    const p = listino && globalThis.SN_STIMA_COSTO ? globalThis.SN_STIMA_COSTO.prezzoDi(listino, vero) : null;
    const usd = (x) => globalThis.SN_NUMERI.dollari(x * 1e6);
    const prezzo = p ? `, ${usd(p.prompt)} entrata / ${usd(p.completion)} uscita per milione di token` : '';
    const chi = R ? `; servito da: ${R.fornitore({ ...e, model: vero }, effettive)}; ragionamento: ${R.ragionamento(e)}` : '';
    return `${nick} → ${vero}${e && e.label ? ` (${e.label})` : ''}${prezzo}${chi}`;
  });
  const n = Object.keys(esclusi).filter((k) => Object.prototype.hasOwnProperty.call(reg, k)).length;
  if (n) registroModelli.push(`(${n} ${n === 1 ? 'altro non parte' : 'altri non partono'} adesso, per la politica sui modelli o le impostazioni: non proporli)`);
  return { modelliFunzioni, registroModelli };
}

// Una funzione cambiata a mano (#1346) il cui modello l'owner ha tolto dal registro torna al predefinito: lo farebbe già
// effectiveModels, ma in silenzio. Qui la scelta si toglie (resta nel registro dei cambi, annullabile) e si dice.
// Un ripiego sparito dal registro cade senza avviso: il modello scelto resta (#1698.1).
async function riportaSceltePerse() {
  const settings = await Storage.getSettings();
  if (settings.useDefaultModels === false) return [];
  const d = Defaults.get();
  // Un registro vuoto perché la configurazione non è arrivata non ha tolto niente: le scelte restano (#3305).
  if (d.configNonArrivata) return [];
  const { perse, ripulite } = SN_CONST.scelteDaRiallineare(settings.modelliScelti, d.modelRegistry, d.models);
  if (!perse.length && !ripulite.length) return [];
  await applySettingsUpdate({ modelliScelti: Object.fromEntries([
    ...ripulite.map((p) => [p.azione, p.catena]),
    ...perse.map((p) => [p.azione, '']),
  ]) });
  if (!perse.length) return [];
  const nomi = perse.map((p) => `«${actionLabelForSettings(p.azione)}»`).join(', ');
  const text = perse.length === 1
    ? `Il modello che avevi scelto per ${nomi} non c'è più: torna quello predefinito.`
    : `I modelli che avevi scelto per ${nomi} non ci sono più: tornano quelli predefiniti.`;
  avvisoDiFilo({ text, duration: 8000, tipo: 'modello_scelto_perso' });
  return perse;
}

// Una partenza dell'owner cambiata (#3072) vale subito, nelle pagine aperte e nei moduli del main.
async function seguiPartenze(prima, dopo) {
  if (JSON.stringify(prima.partenze) !== JSON.stringify(dopo.partenze)) await applySettingsUpdate({});
}

try {
  Defaults.onChanged((dopo, prima) => {
    avvisaSeLaProntezzaCambia().catch(() => {});
    riportaSceltePerse().catch(() => {});
    seguiPartenze(prima || {}, dopo || {}).catch(() => {});
    // La pagina Modelli ha già risposto con la copia in memoria: il dato nuovo arriva così (#1094).
    try { require('./broadcast').broadcastToFiloPages({ type: MSG.DEFAULT_MODELS_CHANGED }); } catch (_) {}
  });
} catch (_) {}
globalThis.SN_PRONTEZZA_CAMBIATA = () => { avvisaSeLaProntezzaCambia().catch(() => {}); };

// Quali scorciatoie di Filo di una mappa (già nella forma salvata: Ctrl vale Cmd anche su Mac) si scrivono, con la
// regola a catena di «tutte di serie» (#1265): una scartata tiene il suo tasto, e quel tasto può fermarne un'altra
// (#2817.1, un backup). Torna l'esito di SN_TASTI.applicaScorciatoieFilo; una voce illeggibile è scartata senza motivo.
function scorciatoieDaScrivere(mappa) {
  const T = globalThis.SN_TASTI;
  const richiesto = {};
  const illeggibili = [];
  for (const a of T.AZIONI_FILO) {
    if (!mappa || !Object.prototype.hasOwnProperty.call(mappa, a.id)) continue;
    const v = mappa[a.id];
    if (v == null || (typeof v === 'string' && v.length <= 80)) richiesto[a.id] = v || '';
    else illeggibili.push([a.id, null]);
  }
  const esito = T.applicaScorciatoieFilo(richiesto);
  return { ...esito, rifiutate: [...esito.rifiutate, ...illeggibili] };
}

// I campi che Filo riempie da sé navigando (accessi visti, riquadri riattivati, venditori): da una finestra incognito
// restano nella sua memoria e non arrivano al disco.
const RACCOLTI_NAVIGANDO = ['security.cookies.loggedSites', 'security.cookies.embedSites', 'acquistiPagina.venditori'];
function senzaRaccolti(parziale) {
  const copia = JSON.parse(JSON.stringify(parziale || {}));
  for (const p of RACCOLTI_NAVIGANDO) {
    const seg = p.split('.');
    const ramo = seg.slice(0, -1).reduce((n, k) => (n && typeof n === 'object' ? n[k] : undefined), copia);
    if (ramo && typeof ramo === 'object') delete ramo[seg[seg.length - 1]];
  }
  return copia;
}

// `mentreScrive`: la lista dei bloccati arriva a metà riga, e le schede aperte aspettano che stia ferma (#590.2).
// `ripristino`: le pagine aperte scartano quello che avevano scritto e non ancora spedito (#1343.8).
// `scelta`: l'ha cambiata l'utente (una pagina di impostazioni, la chat). L'incognito non ricorda le visite, non le
// scelte (#590.13): da lì va anche sul disco, senza i campi raccolti navigando.
// `detti`, `partenza`: le voci scelte per nome e quelle che tornano a seguire la partenza (src/shared/partenze.js).
async function applySettingsUpdate(partial, { mentreScrive = false, ripristino = false, scelta = false, detti = [], partenza = [] } = {}) {
  const scelte = { detti, partenza };
  // Gli override dei token estetici finiscono dentro <style> iniettati in
  // tutte le superfici (incluse pagine web esterne): qui, nel choke point
  // delle scritture, teniamo solo i valori che passano la whitelist per tipo.
  if (partial && partial.themeTokens && globalThis.SN_THEME_TOKENS) {
    partial = { ...partial, themeTokens: globalThis.SN_THEME_TOKENS.sanitize(partial.themeTokens).clean };
  }
  // Una scorciatoia di Filo che non partirebbe mai non si salva: chi scrive (Preferenze, chat) l'ha già rifiutata col
  // perché, questo è il confine per tutte le altre strade (#842).
  if (partial && partial.scorciatoie && typeof partial.scorciatoie === 'object' && globalThis.SN_TASTI) {
    const esito = scorciatoieDaScrivere(partial.scorciatoie);
    for (const [id, r] of esito.rifiutate) console.warn('[Filo] scorciatoia non salvata', id, r && r.tipo);
    partial = { ...partial, scorciatoie: esito.valori };
  }
  if (partial && partial.combinazioni && typeof partial.combinazioni === 'object' && globalThis.SN_COMBINAZIONI) {
    const esito = globalThis.SN_COMBINAZIONI.daScrivere(partial.combinazioni, (await Storage.getSettings())?.combinazioni);
    for (const [id, r] of esito.rifiutate) console.warn('[Filo] combinazione non salvata', id, r && r.tipo);
    partial = { ...partial, combinazioni: esito.valori };
  }
  // La chiave OpenRouter propria si mette e si toglie da due posti
  // (Impostazioni e pagina Crediti, #629): se cambia, il rifiuto registrato
  // per quella di prima non vale più, e la pagina Crediti aperta accanto si
  // aggiorna da sé. Si guarda il valore, non il campo: le Impostazioni
  // rimandano la stessa chiave a ogni salvataggio automatico.
  let ownKeyBefore = null;
  if (partial && partial.apiKeys && Object.prototype.hasOwnProperty.call(partial.apiKeys, 'openrouter')) {
    try { ownKeyBefore = String((await Storage.getSettings())?.apiKeys?.openrouter || '').trim(); } catch (_) { ownKeyBefore = null; }
  }
  const Disco = require('../shim/storage');
  const daIncognito = Disco.inIncognito();
  for (const [voce, mostra] of Object.entries((partial && partial.homeSistema) || {})) {
    try {
      const Home = require('./carteHome');
      const prima = globalThis.SN_SISTEMA.vociVisibili(await Storage.getSettings())[voce] !== false;
      if (mostra === true) {
        const { cambiato, layout } = await Home.mostraVoce(voce);
        if (cambiato) annunciaAlLato(daIncognito, { type: MSG.CARTE_HOME_CAMBIATE, layout });
      }
      if (prima !== !!mostra) Home.ricordaVoce(voce, prima);
    } catch (_) {}
  }
  if (scelta && daIncognito) await Disco.runNormale(() => Storage.updateSettings(senzaRaccolti(partial), scelte));
  const merged = await Storage.updateSettings(partial, scelte);
  if (!daIncognito) {
    const chiave = globalThis.SN_CONST.STORAGE_KEYS.SETTINGS;
    Disco.seguiNelIncognito(chiave, (v) => Storage.conPezzo(v, senzaRaccolti(partial), scelte).daScrivere);
  }
  if (ownKeyBefore !== null && ownKeyBefore !== String(merged?.apiKeys?.openrouter || '').trim()) {
    try { await globalThis.SN_WALLET_MAIN?.ownKeyChanged?.(); } catch (_) {}
  }
  try { require('../movimento').segui(merged); } catch (_) {}
  try { require('../popup-menu').segui(merged); } catch (_) {}
  try { require('../tastieraSchermo').segui(merged); } catch (_) {}
  try { require('../shortcuts').configura(merged); } catch (_) {}
  if (partial && partial.menuIcone) require('./layoutIcone').seguiImpostazioni(merged).catch((e) => console.warn('[Filo] ordine delle icone:', e?.message || e));
  if (partial?.pannelloDestro?.cartellino === true) {
    try { await require('./pannelliApp').dimenticaConosciute(); } catch (e) { console.warn('[Filo] cartellino della barra destra:', e?.message || e); }
  }
  if (partial?.barraLaterale?.cartellino === true) require('../barra/cartellino').rivedi();
  try { require('../confermeSopraPagina').seguiTema(merged); } catch (_) {}
  try { require('../schedaPortaPassword').seguiTema(merged); } catch (_) {}
  try { require('../strisciaLavoro').seguiTema(merged); } catch (_) {}
  try { require('../avvisoRiavvio').seguiTema(merged); } catch (_) {}
  if (partial && partial.riavvioPc) require('./riavvioPc').cambiata();
  try { globalThis.SN_AVVISI_CENTRO_MAIN?.seguiImpostazioni(merged, partial); } catch (_) {}
  try { require('../barraIndirizzo').seguiTema(merged); } catch (_) {}
  broadcastToTabs({ type: MSG.SETTINGS_UPDATED, settings: merged, ...(ripristino ? { ripristino: true } : {}) });
  avvisaSeLaProntezzaCambia().catch(() => {});
  try {
    const { nativeTheme } = require('electron');
    const t = merged.theme;
    nativeTheme.themeSource = t === 'dark' ? 'dark' : t === 'light' ? 'light' : 'system';
  } catch (_) {}
  // Dopo il tema nativo: con «come il sistema» il colore si legge da lì.
  try { require('../sfondoDelTema').segui(merged); } catch (_) {}
  try {
    for (const w of BrowserWindow.getAllWindows()) {
      if (w._filoTabs && typeof w._filoTabs.setSecurity === 'function') {
        w._filoTabs.setSecurity(merged.security || {});
      }
      try { w._filoTabs?.barra?.impostazioni(merged.barraLaterale, merged.appFile); } catch (_) {}
      try { w._filoTabs?.barra?.destro?.impostazioni(merged.pannelloDestro); } catch (_) {}
      try { w._filoTabs?.anteprime?.impostazioni(merged.tabPreview); } catch (_) {}
      try { w._filoTabs?.impostaCtrlTab?.(merged.ctrlTab); } catch (_) {}
      try { w._filoTabs?.scrivi?.impostazioni(merged); } catch (_) {}
      // Un sito tolto dalla barra in incognito resta una scelta di quella finestra.
      try { if (!daIncognito || w._filoIncognito) w._filoTabs?.scriviOvunque?.impostazioni(merged); } catch (_) {}
    }
  } catch (_) {}
  try { require('./fingerprint').setMode(merged); } catch (_) {}
  try { require('../updater').seguiImpostazioni(merged); } catch (_) {}
  try { globalThis.SN_CONTATORI_MAIN?.seguiImpostazioni(merged); } catch (_) {}
  wireSafebrowse(merged).catch(() => {});
  try {
    const Cookies = require('./cookies');
    const cookiesChanged = Cookies.configureFromSettings(merged);
    require('./cookieIncorporati').configureFromSettings(merged);
    require('./riquadriRotti').configureFromSettings(merged);
    require('./cookieBanners').configureFromSettings(merged);
    // Ogni frame di ogni scheda rilegge la sua config: solo se la modalità o i siti coi banner sono cambiati.
    if (cookiesChanged) {
      broadcastToTabs({ type: MSG.COOKIES_CONFIG_UPDATE, mode: Cookies.getMode(merged) });
      // Il menu della scheda dice se su quel sito i banner si vedono: la barra deve saperlo subito.
      for (const w of BrowserWindow.getAllWindows()) { try { w._filoTabs && w._filoTabs._broadcast(); } catch (_) {} }
    }
  } catch (_) {}
  try { require('./adblock').configureFromSettings(merged); } catch (_) {}
  // Le eccezioni per sito (#1813) valgono subito anche nelle pagine già aperte.
  try {
    const cambiate = require('./eccezioniSiti').configureFromSettings(merged);
    if (cambiate.pubblicita) require('./adblock').avvisaLePagine();
    if (cambiate.riquadri) for (const w of BrowserWindow.getAllWindows()) w._filoTabs?.riapplicaRiquadriNascosti?.();
  } catch (_) {}
  try {
    if (require('./adSkip').configureFromSettings(merged)) broadcastToTabs({ type: MSG.AD_SKIP_CONFIG_UPDATE });
  } catch (_) {}
  try { require('./bloccoYouTube').configureFromSettings(merged); } catch (_) {}
  try { require('./siteBlock').configureFromSettings(merged); } catch (_) {}
  try { require('./schedeGiudizio').configureFromSettings(merged); } catch (_) {}
  try { require('../propostaEmail').impostazioni(merged); } catch (_) {}
  try { require('./testoDeiCampi').impostazioni(merged); } catch (_) {}
  // Una scheda già aperta su un sito appena messo in lista si porta via subito (#590).
  try {
    for (const w of BrowserWindow.getAllWindows()) w._filoTabs?.riapplicaListaBloccati?.({ mentreScrive });
  } catch (_) {}
  try { require('./downloads').configureFromSettings(merged); } catch (_) {}
  try { require('./altreApp').seguiImpostazioni(merged); } catch (_) {}
  try { FiloParla.configura(merged); } catch (_) {}
  try { require('./guardiaAppunti').seguiImpostazioni(merged); } catch (_) {}
  return merged;
}

// I default di alcuni token cambiano fra chiaro e scuro: la verifica di leggibilità
// (#146.4) deve confrontare i valori del tema giusto.
function resolveTheme(settings) {
  return require('../sfondoDelTema').temaRisolto(settings || null);
}

module.exports = {
  Gate,
  safeBrowsingKeyFor,
  withDefaults,
  getEffectiveSettings,
  modelliInUso,
  modelForAction,
  modelloSceltoDallUtente,
  buildAttemptChain,
  leggeraPer,
  providerRouting,
  openWeightsBlockReason,
  AvvisiFuoriPolitica,
  applySettingsUpdate,
  scorciatoieDaScrivere,
  resolveTheme,
  funzioneDi: actionLabelForSettings,
  erroreModello: modelConfigError,
  riportaSceltePerse,
  seminaProntezza,
  righeModelli,
  doveSiSceglieIlModello,
  rimedioDi: (s, action, err = null) => globalThis.SN_CHAT_ERRORS.rimedioNessunHost(doveSiSceglieIlModello(s, action), err, s),
};
