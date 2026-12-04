// Le stime di costo dei modelli (#819): listino di OpenRouter, saldo e tariffa dei crediti, registro d'uso. Solo main.
// Non inventa prezzi: senza listino la stima dice che non c'è. Il listino non porta chiavi (il catalogo è pubblico).
// Le regole della stima stanno in src/shared/stimaCosto.js.

const CATALOGO = 'https://openrouter.ai/api/v1/models';
// Il catalogo semplice elenca solo i modelli di testo: voce, dettatura, vettori e immagini stanno in liste a parte.
const LISTE = ['', '?output_modalities=speech', '?output_modalities=transcription', '?output_modalities=embeddings', '?output_modalities=image'];
const FRESCO_MS = 6 * 60 * 60 * 1000;
const RIPROVA_MS = 60 * 1000;
const ATTESA_MS = 15 * 1000;

let ultimo = null; // { listino, finestre, at }
let fallitoAt = 0;
let inVolo = null;

async function scarica() {
  const S = globalThis.SN_STIMA_COSTO;
  const liste = await Promise.allSettled(LISTE.map(async (q) => {
    const res = await globalThis.fetch(CATALOGO + q, { signal: AbortSignal.timeout(ATTESA_MS) });
    if (!res.ok) throw new Error(`listino ${res.status}`);
    const data = await res.json();
    return Array.isArray(data && data.data) ? data.data : [];
  }));
  // Senza la lista principale (quella dei modelli di testo) il listino non c'è: le altre da sole sarebbero un buco.
  if (liste[0].status !== 'fulfilled') throw liste[0].reason;
  const voci = liste.flatMap((l) => (l.status === 'fulfilled' ? l.value : []));
  try { globalThis.SN_CONST.registraCatalogoPesi(voci); } catch (_) {}
  return { listino: S.listinoDaCatalogo(voci), finestre: finestreDaCatalogo(voci), pesi: pesiDaCatalogo(voci) };
}

// Le voci a pesi aperti del catalogo, nella forma di registraCatalogoPesi: le pagine giudicano la regola dei crediti
// come il main (#830.3).
function pesiDaCatalogo(voci) {
  return (Array.isArray(voci) ? voci : [])
    .filter((m) => m && typeof m.id === 'string' && typeof m.hugging_face_id === 'string' && m.hugging_face_id.trim())
    .map((m) => ({ id: m.id, hugging_face_id: m.hugging_face_id }));
}

// La finestra di ogni modello (token in entrata e in uscita insieme), dallo stesso catalogo: misura le riletture
// della chat prima che un rifiuto la insegni (#868.7).
function finestreDaCatalogo(voci) {
  const out = Object.create(null);
  for (const m of Array.isArray(voci) ? voci : []) {
    const n = Number(m && m.context_length);
    if (m && typeof m.id === 'string' && Number.isFinite(n) && n > 0) out[m.id] = n;
  }
  return out;
}

// La finestra dell'ultimo listino letto, o null: non scarica niente (chi la vuole fresca chiede prima `listino()`).
// Le scorciatoie di smistamento valgono il modello base, come per i prezzi.
function finestra(model) {
  const f = ultimo && ultimo.finestre;
  const id = String(model || '').trim();
  if (!f || !id) return null;
  if (Object.prototype.hasOwnProperty.call(f, id)) return f[id];
  const base = id.replace(/:(nitro|floor|online)$/i, '');
  return base !== id && Object.prototype.hasOwnProperty.call(f, base) ? f[base] : null;
}

// Il listino in memoria, rifatto ogni sei ore. OpenRouter muto: vale l'ultimo letto, se c'è; altrimenti null, e si
// riprova al più una volta al minuto.
async function listino({ forza = false } = {}) {
  if (!forza && ultimo && Date.now() - ultimo.at < FRESCO_MS) return ultimo.listino;
  if (!forza && !ultimo && Date.now() - fallitoAt < RIPROVA_MS) return null;
  if (!inVolo) {
    inVolo = scarica().then((x) => {
      ultimo = { listino: x.listino, finestre: x.finestre, pesi: x.pesi, at: Date.now() };
      return x.listino;
    }, (e) => {
      fallitoAt = Date.now();
      console.warn('[Filo] listino dei modelli non letto:', (e && e.message) || e);
      return ultimo ? ultimo.listino : null;
    }).finally(() => { inVolo = null; });
  }
  return inVolo;
}

// I crediti di chi usa Filo: quelli del portafoglio sul server, o il conteggio locale senza portafoglio. Con la
// chiave scritta dall'utente paga lui a OpenRouter: dollari, e niente avviso.
async function moneta() {
  const WM = globalThis.SN_WALLET_MAIN;
  const W = globalThis.SN_WALLET;
  let fonte = 'none';
  try { fonte = WM && WM.keySource ? await WM.keySource() : 'none'; } catch (_) { fonte = 'none'; }
  if (fonte === 'own') return { modo: 'dollari', creditiPerDollaro: null, saldo: null };
  if (WM && WM.haPortafoglio && WM.haPortafoglio()) {
    let saldo = null;
    try {
      const s = await WM.saldoPerChat({ fresco: false });
      saldo = s && Number.isFinite(Number(s.balance)) && s.balance != null ? Number(s.balance) : null;
    } catch (_) { saldo = null; }
    return { modo: 'crediti', creditiPerDollaro: W.creditsPerUsd(WM.tariffaCrediti ? WM.tariffaCrediti() : {}), saldo };
  }
  const C = globalThis.SN_CREDITS;
  let saldo = null;
  try { const p = C ? await C.getPublic() : null; saldo = p && Number.isFinite(Number(p.balance)) ? Number(p.balance) : null; } catch (_) {}
  let usdToEur = 0.92;
  try { usdToEur = Number((await globalThis.SN_STORAGE.getSettings()).usdToEur) || 0.92; } catch (_) {}
  return { modo: 'crediti', creditiPerDollaro: C && C.creditiPerDollaro ? C.creditiPerDollaro(usdToEur) : null, saldo };
}

// Il primo modello della catena predefinita di ogni funzione: è il metro dell'avviso.
function predefiniti(d) {
  const S = globalThis.SN_STIMA_COSTO;
  const C = globalThis.SN_CONST;
  const out = {};
  const models = (d && d.models) || {};
  for (const action of Object.keys(models)) {
    const primo = C.parseModelRefs(models[action] || '')[0];
    const voce = primo ? S.voceDi(primo, (d && d.modelRegistry) || {}) : null;
    if (voce) out[action] = voce;
  }
  return out;
}

// I pesi che il registro condiviso dichiara, per modello: gli unici che la regola dei crediti ascolta (#830.3).
function pesiCondivisi(d) {
  const P = globalThis.SN_POLITICA_MODELLI;
  const out = {};
  for (const v of Object.values((d && d.modelRegistry) || {})) {
    if (v && v.weights != null && v.model && P) out[P.idDiCatalogo(v.model)] = String(v.weights);
  }
  return out;
}

// Tutto quello che serve a stimare, in una volta: { modo, creditiPerDollaro, saldo, soglia, registro, listino,
// predefiniti, listinoAt }. `Defaults` è il deposito della configurazione condivisa.
async function contesto({ Defaults, forzaListino = false } = {}) {
  const S = globalThis.SN_STIMA_COSTO;
  let settings = {};
  try { settings = await globalThis.SN_STORAGE.getSettings(); } catch (_) {}
  let d = {};
  try { if (Defaults) { await (Defaults.getSubito || Defaults.refreshIfStale)().catch(() => {}); d = Defaults.get() || {}; } } catch (_) { d = {}; }
  const [m, l, registro] = await Promise.all([
    moneta(),
    listino({ forza: forzaListino }),
    globalThis.SN_COSTS && globalThis.SN_COSTS.registroToken ? globalThis.SN_COSTS.registroToken().catch(() => ({})) : {},
  ]);
  return {
    ...m,
    soglia: S.soglia(settings),
    registro: registro || {},
    listino: l,
    listinoAt: ultimo ? new Date(ultimo.at).toISOString() : null,
    catalogoPesi: ultimo ? ultimo.pesi : null,
    pesiCondivisi: pesiCondivisi(d),
    predefiniti: predefiniti(d),
  };
}

// La stima di un uso di `action` col primo modello della catena che la funzione usa adesso (scelte dell'utente comprese):
// la stessa cifra della pagina Modelli, per un'opzione che la mostra altrove. null se la funzione non ha un modello.
async function stimaFunzione(action, { Defaults } = {}) {
  const S = globalThis.SN_STIMA_COSTO;
  const C = globalThis.SN_CONST;
  const eff = await require('./impostazioniEffettive').getEffectiveSettings();
  const ref = C.parseModelRefs(((eff && eff.models) || {})[action] || '')[0];
  if (!ref) return null;
  return S.stima(action, S.voceDi(ref, (eff && eff.modelRegistry) || {}), await contesto({ Defaults }));
}

// Un cambio di modello chiesto in chat (#819), prima della conferma: deve poter partire come dalla griglia delle
// Opzioni (nomi che esistono, modello adatto alla funzione), e dice quanto costerà e cosa c'è adesso (`attuale`).
// Coi Modelli predefiniti la scelta va sopra di loro e vale solo coi nomi del loro registro (SN_CONST.effectiveModels);
// senza, col registro personale. Una famiglia («i mazzi») si controlla funzione per funzione.
// → { rifiuto, perModello } oppure { costo, attuale } (la frase del costo e dell'avviso, o perché manca).
const ATTESA_CHAT_MS = 4000;
async function verificaCambio({ action, actions, refs, diSerie, nome } = {}, { Defaults } = {}) {
  const S = globalThis.SN_STIMA_COSTO;
  const C = globalThis.SN_CONST;
  const Caps = globalThis.SN_MODEL_CAPS;
  const V = globalThis.SN_VOCI_IMPOSTAZIONI;
  let settings = {};
  try { settings = await globalThis.SN_STORAGE.getSettings(); } catch (_) {}
  // Coi modelli predefiniti cambia solo questa funzione, sopra di loro (#1346): i nomi sono quelli del registro predefinito.
  const predefiniti = settings.useDefaultModels !== false;
  const lista = (Array.isArray(refs) ? refs : []).map((r) => String(r || '').trim()).filter(Boolean);
  const torna = !!diSerie || !lista.length;
  let d = {};
  if (predefiniti || torna) {
    try { if (Defaults) { await (Defaults.getSubito || Defaults.refreshIfStale)().catch(() => {}); d = Defaults.get() || {}; } } catch (_) { d = {}; }
  }
  const registry = (predefiniti ? d.modelRegistry : settings.modelRegistry) || {};
  // Una famiglia («i mazzi») si controlla e si salva funzione per funzione; il confronto dei costi usa la prima.
  const azioni = Array.isArray(actions) && actions.length ? actions : [action];
  const a0 = azioni[0];
  let inUso = null;
  try { inUso = await require('./impostazioniEffettive').modelliInUso(); } catch (_) {}
  const attuale = inUso && V && V.modelloLeggibile ? [...new Set(azioni.map((a) => V.modelloLeggibile(a, inUso)))].join('; ') : '';
  const scelti = settings.modelliScelti || {};
  const sceltaDi = (a) => String(scelti[a] || '').trim();
  const chi = nome ? `«${nome}» usa` : 'questa funzione usa';
  if (torna) {
    if (predefiniti) {
      if (!azioni.some(sceltaDi)) return { rifiuto: `${chi} già il modello predefinito` };
      return { costo: '', attuale };
    }
    // Coi modelli propri «predefinito» rimette la catena dei Modelli predefiniti, se ne hanno una.
    if (azioni.some((a) => !catenaDiSerie(a, settings, d))) return { rifiuto: 'i Modelli predefiniti non hanno un modello per questa funzione' };
    return { costo: '', attuale };
  }
  const adesso = predefiniti
    ? C.parseModelRefs(C.effectiveModels(d.models, scelti, registry)[a0] || '')[0]
    : C.parseModelRefs((settings.models || {})[a0] || '')[0];
  // Coi predefiniti si salva quello che salverebbe la riga della pagina: un modello uguale al predefinito non è una scelta.
  const catene = predefiniti ? Object.fromEntries(azioni.map((a) => [a, C.sceltaSopraPredefinito(lista, (d.models || {})[a])])) : null;
  if (predefiniti && azioni.every((a) => !catene[a] && !sceltaDi(a))) return { rifiuto: `${chi} già questo modello, quello predefinito: non cambia niente` };
  const ignoti = lista.filter((r) => !S.voceDi(r, registry));
  if (ignoti.length) {
    const nomi = Object.keys(registry);
    const dove = predefiniti ? 'fra i modelli predefiniti' : 'fra i tuoi modelli';
    return {
      rifiuto: `${ignoti.map((r) => `«${r}»`).join(', ')} non ${ignoti.length > 1 ? 'sono' : 'è'} ${dove}`,
      perModello: `I modelli del registro sono: ${nomi.length ? nomi.join(', ') : 'nessuno'} (li descrive impostazioni(leggi) con «modelli»). Usa uno di questi, o un id di OpenRouter (con «/»), se è chiaro quale vuole l'utente; altrimenti chiediglielo.`,
    };
  }
  for (const r of lista) {
    for (const a of azioni) {
      const ok = Caps && Caps.verdettoRiferimento ? Caps.verdettoRiferimento(r, a, registry, C.entryModalities) : { ok: true };
      if (ok && ok.ok === false) return { rifiuto: `«${r}» non va bene per questa funzione: ${ok.reason || 'non sa fare quello che serve'}` };
    }
  }
  for (const r of lista) {
    const perche = await nonParte(r, registry);
    if (perche) return { rifiuto: `«${r}» ${perche}` };
  }
  // Quello che si salva davvero, coi ripieghi del predefinito dietro: l'OK lo dice, l'azione lo scrive.
  const catena = predefiniti ? catene[a0] : lista.join(', ');
  const ripieghi = predefiniti && catena ? C.parseModelRefs(catena).slice(lista.length) : [];
  const dietro = ripieghi.length ? `Se non risponde passa a ${ripieghi.map((x) => `«${x}»`).join(', ')}, come il predefinito.` : '';
  const salva = predefiniti ? { catene } : {};
  if (predefiniti && azioni.every((a) => !catene[a])) return { costo: 'È il modello predefinito: la funzione torna a seguire gli aggiornamenti di Filo.', attuale, ...salva };
  const ctx = await Promise.race([
    contesto({ Defaults }).catch(() => null),
    new Promise((res) => { const t = setTimeout(() => res(null), ATTESA_CHAT_MS); if (t.unref) t.unref(); }),
  ]);
  // Il listino in ritardo non è un costo zero: si dice, come la riga delle Opzioni, e lo scaricamento resta in volo.
  if (!ctx) return { costo: [LISTINO_IN_RITARDO, dietro].filter(Boolean).join(' '), attuale, ...salva };
  const paragone = S.confronto(a0, { ref: lista[0], registry }, adesso ? { ref: adesso, registry } : null, ctx);
  const conCifre = lista.length === 1 && / contro /.test(paragone);
  // Il confronto nomina già il modello di adesso: «Adesso» lo dice solo quando il confronto manca.
  const senzaConfronto = !paragone || azioni.length > 1;
  return { costo: [paragone, fraseCosto(a0, lista, registry, ctx, { soloAvvisi: conCifre }), dietro].filter(Boolean).join(' '), ...(senzaConfronto ? { attuale } : {}), ...salva };
}

// «Di serie» senza i Modelli predefiniti accesi: la loro catena per quella funzione, coi nomi del registro personale
// quando lì c'è lo stesso modello, se no con l'id di OpenRouter. '' se i predefiniti non ne hanno una.
function catenaDiSerie(action, settings, d) {
  const C = globalThis.SN_CONST;
  const mio = (settings && settings.modelRegistry) || {};
  const loro = (d && d.modelRegistry) || {};
  return C.parseModelRefs(((d && d.models) || {})[action] || '').map((r) => {
    const e = loro[r];
    if (!e || !e.model) return C.isRawModelId(r) ? r : '';
    return mio[r] && mio[r].model === e.model ? r : e.model;
  }).filter(Boolean).join(', ');
}

// Il pezzo di impostazioni che un cambio di modello chiesto in chat scrive: quello del setter, tranne «di serie» senza i
// predefiniti accesi, che prende la loro catena.
function pezzoDelCambio(built, settings, d) {
  const m = built && built.modelloFunzione;
  if (!m || !m.diSerie || globalThis.SN_PREF.doveModelloScelto(settings) !== 'models') return built.partial;
  return { models: Object.fromEntries((m.actions || [m.action]).map((a) => [a, catenaDiSerie(a, settings, d)])) };
}

// Chi serve ogni modello di una catena, in parole, per la risposta dopo il cambio (#1602).
function chiServe(catena, registry, settings = {}) {
  const S = globalThis.SN_STIMA_COSTO;
  const R = globalThis.SN_REGISTRO_PER_CHAT;
  return globalThis.SN_CONST.parseModelRefs(catena).map((r) => {
    const v = S.voceDi(r, registry);
    return v ? `${v.model} servito da ${R.fornitore({ ...v, weights: registry && registry[r] && registry[r].weights }, settings)}` : '';
  }).filter(Boolean).join('; ');
}

// Perché un modello scelto per una funzione non partirebbe con le impostazioni di adesso, o '' (#1698): coi crediti di
// Filo girano solo i modelli che la politica ammette, «solo pesi aperti» spegne i proprietari, e un modello servito
// soltanto da fornitori esclusi non ha chi lo serva. Lo stesso giudizio della chiamata vera, detto prima dell'OK.
const ATTESA_HOST_MS = 3000;
async function nonParte(ref, registry) {
  const S = globalThis.SN_STIMA_COSTO;
  const C = globalThis.SN_CONST;
  const voce = S.voceDi(ref, registry);
  if (!voce || voce.provider !== 'openrouter') return '';
  const reg = (registry || {})[String(ref).trim()];
  const weights = reg && reg.weights;
  let eff = {};
  try { eff = await require('./impostazioniEffettive').getEffectiveSettings(); } catch (_) { eff = {}; }
  if (C.openWeightsBlockKind && C.openWeightsBlockKind(eff.openWeightsOnly === true, { ...voce, weights })) {
    return 'non parte con «solo modelli a pesi aperti» acceso: è un modello proprietario. Scegline uno a pesi aperti, o spegni quell\'interruttore nella pagina Modelli';
  }
  let fonte = '';
  try { fonte = globalThis.SN_WALLET_MAIN ? await globalThis.SN_WALLET_MAIN.keySource() : ''; } catch (_) { fonte = ''; }
  const coiCrediti = fonte === 'personal' || fonte === 'factory';
  if (coiCrediti && !(await C.creditsAllowModelLetto(voce.model, weights))) {
    return 'non parte coi crediti di Filo: Filo paga solo i modelli di Anthropic, quelli a pesi aperti e pochi altri. Per usarlo serve una tua chiave OpenRouter, nella pagina Crediti; altrimenti scegli un altro modello';
  }
  const Gate = globalThis.SN_MODEL_GATE;
  if (!Gate || typeof Gate.hostVerdict !== 'function') return '';
  const apiKey = (eff.apiKeys && eff.apiKeys.openrouter) || '';
  const v = await Promise.race([
    Gate.hostVerdict({ provider: 'openrouter', apiKey, model: voce.model, providerRouting: C.providerRoutingFor(eff, undefined, weights), filoPays: coiCrediti }).catch(() => null),
    new Promise((res) => { const t = setTimeout(() => res(null), ATTESA_HOST_MS); if (t.unref) t.unref(); }),
  ]);
  if (v && v.ok === false && v.reason === 'excluded') {
    return `non parte: lo servono solo fornitori che Filo esclude (${(v.excluded || []).join(', ')}). Scegli un altro modello`;
  }
  return '';
}
// I modelli del registro che adesso non partirebbero, col perché (#1602): la chat propone solo gli altri.
async function nonPartonoSubito(registry) {
  const nicks = Object.keys(registry || {});
  const perche = await Promise.all(nicks.map((n) => nonParte(n, registry).catch(() => '')));
  return Object.fromEntries(nicks.map((n, i) => [n, perche[i]]).filter(([, p]) => p));
}
const LISTINO_IN_RITARDO = 'Il listino di OpenRouter non è arrivato in tempo: Filo non stima il costo senza. Lo trovi in Opzioni, accanto al modello.';

// «Circa 133 crediti per messaggio. Con questo modello i tuoi 4.300 crediti bastano per circa 32 messaggi.»
// Frase del popup: il nome scelto dal modello sta solo nel riquadro sopra, qui il modello si chiama per posto (#592.21).
const ORDINALI = ['primo', 'secondo', 'terzo', 'quarto', 'quinto', 'sesto', 'settimo', 'ottavo', 'nono', 'decimo'];
// `soloAvvisi`: le cifre le ha già dette il confronto col modello di adesso.
function fraseCosto(action, refs, registry, ctx, { soloAvvisi = false } = {}) {
  const S = globalThis.SN_STIMA_COSTO;
  const solo = refs.length === 1;
  const chi = (i) => (solo ? '' : `il ${ORDINALI[i] || `${i + 1}°`} modello`);
  const stime = refs.map((r, i) => ({ chi: chi(i), v: S.valuta(action, r, registry, ctx, chi(i)) })).filter((x) => x.v);
  if (!stime.length) return '';
  const cifre = solo
    ? (stime[0].v.ok ? `${stime[0].v.perUso.charAt(0).toUpperCase()}${stime[0].v.perUso.slice(1)}.` : stime[0].v.testo)
    : `${stime.map((x, i) => `${i ? x.chi : `Il${x.chi.slice(2)}`}: ${x.v.ok ? x.v.perUso : x.v.breve}`).join('; ')}.`;
  const avvisi = [...new Set(stime.map((x) => x.v.avviso).filter(Boolean))];
  return [...(soloAvvisi ? [] : [cifre]), ...avvisi].join(' ');
}

module.exports = { contesto, stimaFunzione, listino, finestra, verificaCambio, fraseCosto, catenaDiSerie, pezzoDelCambio, chiServe, nonPartonoSubito };
