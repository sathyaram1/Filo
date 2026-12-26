// Le stime di costo dei modelli (#819): listino di OpenRouter, saldo e tariffa dei crediti, registro d'uso. Solo main.
// Non inventa prezzi: senza listino la stima dice che non c'è. Il listino non porta chiavi (il catalogo è pubblico).
// Le regole della stima stanno in src/shared/stimaCosto.js.

require('../../shared/immaginiModelli');
require('../../shared/livelliPrivacy');

const CATALOGO = 'https://openrouter.ai/api/v1/models';
// Le liste del catalogo: le stesse da cui il server giudica i crediti di un cambio dei predefiniti (#3180).
const LISTE = () => globalThis.SN_POLITICA_MODELLI.CATALOGHI_DEI_CREDITI;
// I modelli di decisione (la corsia veloce) il catalogo li elenca solo a chiederli. Servono al prezzo e basta: il giudizio
// sui crediti resta sulle liste che ha anche il server.
const DECISIONI = '?output_modalities=decisions';
const FRESCO_MS = 6 * 60 * 60 * 1000;
const RIPROVA_MS = 60 * 1000;
const ATTESA_MS = 15 * 1000;

let ultimo = null; // { listino, finestre, at }
let fallitoAt = 0;
let inVolo = null;

async function scarica() {
  const S = globalThis.SN_STIMA_COSTO;
  const tutte = await Promise.allSettled([...LISTE(), DECISIONI].map(async (q) => {
    const res = await globalThis.fetch(CATALOGO + q, { signal: AbortSignal.timeout(ATTESA_MS) });
    if (!res.ok) throw new Error(`listino ${res.status}`);
    const data = await res.json();
    return Array.isArray(data && data.data) ? data.data : [];
  }));
  // Senza la lista principale (quella dei modelli di testo) il listino non c'è: le altre da sole sarebbero un buco.
  if (tutte[0].status !== 'fulfilled') throw tutte[0].reason;
  const liste = tutte.slice(0, -1);
  const voci = liste.flatMap((l) => (l.status === 'fulfilled' ? l.value : []));
  try { globalThis.SN_CONST.registraCatalogoPesi(voci); } catch (_) {}
  return { listino: S.listinoDaCatalogo([...voci, ...(tutte.at(-1).value || [])]), finestre: finestreDaCatalogo(voci), pesi: pesiDaCatalogo(voci), testo: testoDaCatalogo(liste[0].value) };
}

// I modelli di testo come li elenca il catalogo, per chi li fa scegliere per nome (la Chat pura, #1381).
function testoDaCatalogo(voci) {
  return (Array.isArray(voci) ? voci : []).filter((m) => m && typeof m.id === 'string')
    .map((m) => ({ id: m.id, name: m.name, created: m.created, pricing: m.pricing, architecture: m.architecture, hugging_face_id: m.hugging_face_id }));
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

// Cosa legge e cosa scrive un modello (`architecture` del catalogo) dall'ultimo listino letto, o null se non si sa.
function modalita(model) {
  const id = String(model || '').trim();
  const voci = (ultimo && ultimo.testo) || [];
  const m = voci.find((x) => x.id === id) || voci.find((x) => x.id === id.replace(/:(nitro|floor|online)$/i, ''));
  return (m && m.architecture) || null;
}

// Il listino in memoria, rifatto ogni sei ore. OpenRouter muto: vale l'ultimo letto, se c'è; altrimenti null, e si
// riprova al più una volta al minuto.
async function listino({ forza = false } = {}) {
  if (!forza && ultimo && Date.now() - ultimo.at < FRESCO_MS) return ultimo.listino;
  if (!forza && !ultimo && Date.now() - fallitoAt < RIPROVA_MS) return null;
  if (!inVolo) {
    inVolo = scarica().then((x) => {
      ultimo = { listino: x.listino, finestre: x.finestre, pesi: x.pesi, testo: x.testo, at: Date.now() };
      return x.listino;
    }, (e) => {
      fallitoAt = Date.now();
      console.warn('[Filo] listino dei modelli non letto:', (e && e.message) || e);
      return ultimo ? ultimo.listino : null;
    }).finally(() => { inVolo = null; });
  }
  return inVolo;
}

// I modelli di testo dell'ultimo listino, letto se serve: [] se OpenRouter non ha mai risposto.
async function catalogoTesto() {
  await listino();
  return (ultimo && ultimo.testo) || [];
}

// I crediti di chi usa Filo: quelli del portafoglio sul server, o il conteggio locale senza portafoglio. Se non paga
// Filo (modelloParte.pagaFiloPer, lo stesso giudizio dell'avviso sotto la catena) paga l'utente a OpenRouter: dollari.
async function moneta(pagaFilo) {
  const WM = globalThis.SN_WALLET_MAIN;
  const W = globalThis.SN_WALLET;
  if (!pagaFilo) return { modo: 'dollari', creditiPerDollaro: null, saldo: null };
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

// Tutto quello che serve a stimare, in una volta: { modo, creditiPerDollaro, saldo, soglia, registro, listino,
// predefiniti, listinoAt }. `Defaults` è il deposito della configurazione condivisa; `perPredefiniti` la pagina dei
// Modelli predefiniti, che sceglie per chi paga coi crediti.
async function contesto({ Defaults, forzaListino = false, perPredefiniti = false } = {}) {
  const S = globalThis.SN_STIMA_COSTO;
  let settings = {};
  try { settings = await globalThis.SN_STORAGE.getSettings(); } catch (_) {}
  let eff = settings;
  try { eff = await require('./impostazioniEffettive').getEffectiveSettings(); } catch (_) { eff = settings; }
  let d = {};
  try { if (Defaults) { await (Defaults.getSubito || Defaults.refreshIfStale)().catch(() => {}); d = Defaults.get() || {}; } } catch (_) { d = {}; }
  const pagaFilo = await require('./modelloParte').pagaFiloPer(eff, { predefiniti: perPredefiniti });
  const [m, l, registro] = await Promise.all([
    moneta(pagaFilo),
    listino({ forza: forzaListino }),
    globalThis.SN_COSTS && globalThis.SN_COSTS.registroToken ? globalThis.SN_COSTS.registroToken().catch(() => ({})) : {},
  ]);
  const idInCatena = globalThis.SN_CONST.parseModelRefs(((eff && eff.models) || {})[globalThis.SN_IMMAGINI_MODELLI.FUNZIONE] || '').map((model) => ({ model }));
  await conPrezziPerImmagine(l, [d.modelRegistry, eff && eff.modelRegistry, settings.modelRegistry, idInCatena]);
  return {
    ...m,
    soglia: S.soglia(settings),
    registro: registro || {},
    listino: l,
    // I predefiniti si scelgono per chi tiene la preparazione accesa, com'è di serie.
    chiamatePerUso: { [globalThis.SN_CONST.ACTIONS.FILO_CHAT_CORSIA]: perPredefiniti || require('./bozzaChat').siPrepara(eff) ? S.LETTURE_CON_BOZZA : 1 },
    listinoAt: ultimo ? new Date(ultimo.at).toISOString() : null,
    catalogoPesi: ultimo ? ultimo.pesi : null,
    pesiCondivisi: globalThis.SN_CONST.pesiDelCondiviso(d.modelRegistry),
    predefiniti: predefiniti(d),
  };
}

// I produttori di immagini si pagano a immagine, e quel prezzo sta in un indirizzo per modello (#3497): si leggono solo
// quelli dei registri in uso, e restano nel listino finché non si rilegge.
const PREZZI_IMMAGINE = (id) => `https://openrouter.ai/api/v1/images/models/${id}/endpoints`;
const ATTESA_PREZZI_MS = 8 * 1000;
const senzaPrezzo = new Map(); // id → quando la lettura è andata male
async function conPrezziPerImmagine(l, registri) {
  if (!l) return;
  const C = globalThis.SN_CONST;
  const IM = globalThis.SN_IMMAGINI_MODELLI;
  const ids = new Set(registri.flatMap((r) => Object.values(r || {})).map((v) => String((v && v.model) || '').trim())
    .filter((id) => /^[\w.-]+\/[\w.:-]+$/.test(id) && C.imageProducerRule(id)));
  await Promise.all([...ids].filter((id) => !(l[id] && l[id].immagini) && Date.now() - (senzaPrezzo.get(id) || 0) > RIPROVA_MS).map(async (id) => {
    try {
      const res = await globalThis.fetch(PREZZI_IMMAGINE(id), { signal: AbortSignal.timeout(ATTESA_PREZZI_MS) });
      if (!res.ok) throw new Error(`prezzi ${res.status}`);
      const data = await res.json();
      const immagini = IM.prezziDaRighe(righeDiPrezzo(data));
      if (!immagini) throw new Error('nessun prezzo per immagine');
      l[id] = { ...(l[id] || { prompt: 0, completion: 0 }), immagini };
    } catch (e) {
      senzaPrezzo.set(id, Date.now());
      console.warn(`[Filo] prezzo per immagine di ${id} non letto:`, (e && e.message) || e);
    }
  }));
}
// Un modello di immagini ha un host solo: con più d'uno vale il primo, quello che il router sceglierebbe.
function righeDiPrezzo(data) {
  const d = (data && data.data) || data || {};
  const primo = (Array.isArray(d.endpoints) ? d.endpoints : [])[0];
  return primo && primo.pricing;
}

// La stima di un uso di `action` col primo modello della catena che la funzione usa adesso (scelte dell'utente comprese):
// la stessa cifra della pagina Modelli, per un'opzione che la mostra altrove. null se la funzione non ha un modello.
async function stimaFunzione(action, { Defaults } = {}) {
  const voce = await voceInUso(action);
  return voce ? globalThis.SN_STIMA_COSTO.stima(action, voce, await contesto({ Defaults })) : null;
}
async function voceInUso(action) {
  const eff = await require('./impostazioniEffettive').getEffectiveSettings();
  const ref = globalThis.SN_CONST.parseModelRefs(((eff && eff.models) || {})[action] || '')[0];
  return ref ? globalThis.SN_STIMA_COSTO.voceDi(ref, (eff && eff.modelRegistry) || {}) : null;
}
// L'id del modello che usa adesso ogni funzione nominata in un documento di trasparenza: { funzione: id }, senza quelle
// che non ne hanno uno. La pagina e la chat lo dicono al posto del nome scritto nel documento.
async function modelliNominati(doc) {
  const d = globalThis.SN_TRANSPARENCY && globalThis.SN_TRANSPARENCY.get(doc);
  const out = {};
  for (const { funzione } of (d && d.modelli) || []) {
    const voce = await voceInUso(funzione).catch(() => null);
    if (voce && voce.model) out[funzione] = voce.model;
  }
  return out;
}

// Un cambio di modello chiesto in chat (#819), prima della conferma: deve poter partire come dalla griglia delle
// Opzioni (nomi che esistono, modello adatto alla funzione), e dice quanto costerà e cosa c'è adesso (`attuale`).
// Coi Modelli predefiniti la scelta va sopra di loro e vale solo coi nomi del loro registro (SN_CONST.effectiveModels);
// senza, col registro personale. Una famiglia («i mazzi») si controlla funzione per funzione.
// → { rifiuto, perModello } oppure { costo, attuale } (la frase del costo e dell'avviso, o perché manca).
const ATTESA_CHAT_MS = 4000;
async function verificaCambio({ action, actions, nomi, refs, diSerie, nome } = {}, { Defaults } = {}) {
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
  const attuale = inUso && V && V.modelliLeggibili ? V.modelliLeggibili(azioni, inUso, nomi) : '';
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
  const adessoDi = (a) => (predefiniti
    ? C.parseModelRefs(C.effectiveModels(d.models, scelti, registry)[a] || '')[0]
    : C.parseModelRefs((settings.models || {})[a] || '')[0]);
  // Una famiglia su modelli diversi non ha un «modello di adesso» solo: niente confronto, lo dice «Adesso» per ognuna.
  const adesso = new Set(azioni.map(adessoDi)).size > 1 ? null : adessoDi(a0);
  // Coi predefiniti si salva quello che salverebbe la riga della pagina: un modello uguale al predefinito non è una scelta.
  const catene = predefiniti ? Object.fromEntries(azioni.map((a) => [a, C.sceltaSopraPredefinito(lista, (d.models || {})[a])])) : null;
  if (predefiniti && azioni.every((a) => !catene[a] && !sceltaDi(a))) return { rifiuto: `${chi} già questo modello, quello predefinito: non cambia niente` };
  const ignoti = C.rifiutoNomiIgnoti(lista, registry, predefiniti ? 'fra i modelli predefiniti' : 'fra i tuoi modelli');
  if (ignoti) {
    return {
      rifiuto: ignoti,
      perModello: 'Li descrive impostazioni(leggi) con «modelli». Usa uno di questi, o un id di OpenRouter (con «/»), se è chiaro quale vuole l\'utente; altrimenti chiediglielo.',
    };
  }
  for (const r of lista) {
    for (const a of azioni) {
      const ok = Caps && Caps.verdettoRiferimento ? Caps.verdettoRiferimento(r, a, registry, C.entryModalities) : { ok: true };
      if (ok && ok.ok === false) return { rifiuto: `«${r}» non va bene per questa funzione: ${ok.reason || 'non sa fare quello che serve'}` };
    }
  }
  for (const r of lista) {
    const perche = await nonParte(r, registry, a0);
    if (perche) return { rifiuto: perche };
  }
  // Quello che si salva davvero, coi ripieghi del predefinito dietro: l'OK lo dice, l'azione lo scrive.
  const dietro = predefiniti ? fraseRipieghi(azioni, nomi, (a) => catene[a] || (d.models || {})[a], lista.length) : '';
  const salva = predefiniti ? { catene } : {};
  if (predefiniti && azioni.every((a) => !catene[a])) return { costo: 'È il modello predefinito: la funzione torna a seguire gli aggiornamenti di Filo.', attuale, ...salva };
  const ctx = await Promise.race([
    contesto({ Defaults }).catch(() => null),
    new Promise((res) => { const t = setTimeout(() => res(null), ATTESA_CHAT_MS); if (t.unref) t.unref(); }),
  ]);
  // Il listino in ritardo non è un costo zero: si dice, come la riga delle Opzioni, e lo scaricamento resta in volo.
  if (!ctx) return { costo: [LISTINO_IN_RITARDO, dietro].filter(Boolean).join(' '), attuale, ...salva };
  const paragone = adesso === null ? '' : S.confronto(a0, { ref: lista[0], registry }, adesso ? { ref: adesso, registry } : null, ctx);
  const conCifre = lista.length === 1 && / contro /.test(paragone);
  // Il confronto nomina già il modello di adesso: «Adesso» lo dice solo quando il confronto manca.
  const senzaConfronto = !paragone || azioni.length > 1;
  return { costo: [paragone, fraseCosto(a0, lista, registry, ctx, { soloAvvisi: conCifre }), dietro].filter(Boolean).join(' '), ...(senzaConfronto ? { attuale } : {}), ...salva };
}

// Un predefinito cambiato dalla chat dell'owner (#2249): il costo come la griglia dei Modelli predefiniti, che stima per
// chi paga coi crediti, e il confronto col modello di adesso. '' senza un modello nuovo.
async function stimaPredefinito({ action, nuovo, adesso, registry } = {}, { Defaults } = {}) {
  const S = globalThis.SN_STIMA_COSTO;
  const C = globalThis.SN_CONST;
  const refs = C.parseModelRefs(nuovo || '');
  if (!refs.length) return '';
  const ctx = await contesto({ Defaults, perPredefiniti: true });
  const prima = C.parseModelRefs(adesso || '')[0];
  const paragone = prima ? S.confronto(action, { ref: refs[0], registry }, { ref: prima, registry }, ctx) : '';
  const conCifre = refs.length === 1 && / contro /.test(paragone);
  return [paragone, fraseCosto(action, refs, registry, { ...ctx, predefiniti: {} }, { soloAvvisi: conCifre })].filter(Boolean).join(' ');
}

// I ripieghi del predefinito che restano dietro ai modelli scelti, funzione per funzione: una famiglia può averne di
// diversi (#1804.2), e la frase a cui l'utente dice sì non può dare quelli della prima per tutte. `catenaDi(a)`: la
// catena che la funzione avrà; la scelta, se uguale al predefinito, è il predefinito stesso.
function fraseRipieghi(azioni, nomi, catenaDi, scelti) {
  const C = globalThis.SN_CONST;
  const gruppi = new Map();
  azioni.forEach((a, i) => {
    const t = C.parseModelRefs(catenaDi(a) || '').slice(scelti).map((x) => `«${x}»`).join(', ');
    if (!gruppi.has(t)) gruppi.set(t, []);
    gruppi.get(t).push((nomi && nomi[i]) || a);
  });
  if (gruppi.size === 1) {
    const [t] = gruppi.keys();
    return t ? `Se non risponde passa a ${t}, come il predefinito.` : '';
  }
  const parti = [...gruppi].map(([t, n]) => {
    const molte = n.length > 1;
    return t ? `${n.join(', ')} ${molte ? 'passano' : 'passa'} a ${t}` : `${n.join(', ')} non ${molte ? 'hanno' : 'ha'} ripieghi`;
  });
  return `Se non risponde, come il predefinito: ${parti.join('; ')}.`;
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
  return [...new Set(globalThis.SN_CONST.parseModelRefs(catena).map((r) => {
    const v = S.voceDi(r, registry);
    return v ? `${v.model} servito da ${R.fornitore({ ...v, weights: registry && registry[r] && registry[r].weights }, settings)}` : '';
  }).filter(Boolean))].join('; ');
}

// La risposta dopo un cambio di modello (`inUso`: modelliInUso, letto dopo il salvataggio): cosa usa adesso ogni
// funzione toccata e chi serve ognuno dei suoi modelli. Una famiglia coi modelli diversi li dice tutti, ognuno col suo nome.
function modelloDopoIlCambio(m, inUso) {
  const V = globalThis.SN_VOCI_IMPOSTAZIONI;
  const azioni = (m && (m.actions || [m.action])) || [];
  const refs = [...new Set(azioni.flatMap((a) => V.modelloAdesso(a, inUso).refs))];
  return { catena: V.modelliLeggibili(azioni, inUso, m.nomi) || 'nessuno', servitoDa: chiServe(refs.join(', '), inUso.registro, inUso.settings) };
}

// Perché un modello scelto per una funzione non partirebbe con le impostazioni di adesso, o '': la regola di
// modelloParte.js, detta prima dell'OK con le parole della riga della pagina (#1698.1).
async function nonParte(ref, registry, action) {
  const voce = globalThis.SN_STIMA_COSTO.voceDi(ref, registry);
  if (!voce) return '';
  let eff = {};
  try { eff = await require('./impostazioniEffettive').getEffectiveSettings(); } catch (_) { eff = {}; }
  // I pesi della riga come li legge la chiamata: quelli che il registro condiviso conferma.
  const letta = (eff.modelRegistry || {})[String(ref).trim()];
  const Parte = require('./modelloParte');
  const v = await Parte.verdetto({ ...voce, weights: globalThis.SN_CONST.pesiDichiaratiPer(letta, voce.model) || undefined }, { action, eff });
  return v.ok || v.incerto ? '' : Parte.frase(v, String(ref).trim(), action);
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

module.exports = { contesto, conPrezziPerImmagine, stimaFunzione, modelliNominati, stimaPredefinito, listino, catalogoTesto, finestra, modalita, verificaCambio, fraseCosto, catenaDiSerie, pezzoDelCambio, chiServe, modelloDopoIlCambio, nonPartonoSubito };
