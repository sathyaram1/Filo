// Il contesto della chat letto dal filo (#868): gli ultimi giorni di conversazioni di tutte le schede, gli esiti
// delle letture recenti e il punto d'inizio che si tiene fra un turno e l'altro. Logica pura in
// src/shared/filoContesto.js; i pezzi vecchi li ripesca src/main/services/ricordiFilo.js.

'use strict';

const FC = () => globalThis.SN_FILO_CONTESTO;
const F = () => globalThis.SN_IL_FILO;
const TV = () => {
  if (!globalThis.SN_TRATTO_VIVO) require('../../shared/filoTrattoVivo.js');
  return globalThis.SN_TRATTO_VIVO;
};
const AM = () => {
  if (!globalThis.SN_AZIONI_PER_MODELLO) require('../../shared/azioniPerModello.js');
  return globalThis.SN_AZIONI_PER_MODELLO;
};

// Gli esiti delle azioni (pagine e documenti letti, comandi, ricerche) restano in memoria, mai su disco: quanto
// entrano nel contesto lo decide la finestra (src/shared/filoContesto.js, #553.2, #587). Le copie se ne vanno quando il
// loro messaggio esce dal tratto (`pota`); il tetto è solo una rete, lontana da ogni tratto vero (#1562).
const MAX_ESITI = 20000;
const esiti = new Map();

function ricordaEsiti(chat, ts, { azioni, reasoningDetails } = {}) {
  if (!chat || !ts) return;
  const lista = (Array.isArray(azioni) ? azioni : []).filter((a) => a && a.type);
  const rd = Array.isArray(reasoningDetails) && reasoningDetails.length ? reasoningDetails : null;
  if (!lista.length && !rd) return;
  if (require('../shim/storage').inIncognito()) chatIncognito.add(chat);
  const k = `${chat}|${ts}`;
  esiti.delete(k);
  esiti.set(k, { azioni: lista, ...(rd ? { reasoningDetails: rd } : {}) });
  while (esiti.size > MAX_ESITI) esiti.delete(esiti.keys().next().value);
}

// Le immagini mandate in chat, come gli esiti: in memoria, mai su disco, finché possono ancora tornare al modello
// (#1166). Il tetto in caratteri tiene il main lontano da un consumo esagerato; quelle tolte lasciano la nota.
const MAX_CARATTERI_FOTO = 128 * 1024 * 1024;
const foto = new Map();
let caratteriFoto = 0;
const pesoFoto = (urls) => urls.reduce((n, u) => n + u.length, 0);

function togliFoto(k) {
  const urls = foto.get(k);
  if (!urls) return;
  caratteriFoto -= pesoFoto(urls);
  foto.delete(k);
}

// Le chat dell'incognito: alla chiusura della sua ultima finestra le loro copie in memoria se ne vanno con lui.
const chatIncognito = new Set();
function dimenticaIncognito() {
  for (const c of chatIncognito) dimentica(c);
  chatIncognito.clear();
  fotografie.incognito = null;
  ancore.incognito = null;
  try { globalThis.SN_COMPATTAZIONE?.dimenticaIncognito(); } catch (_) {}
}

function ricordaImmagini(chat, ts, immagini) {
  if (!chat || !ts) return;
  const urls = (Array.isArray(immagini) ? immagini : []).filter((u) => typeof u === 'string' && /^data:image\//i.test(u));
  if (!urls.length) return;
  if (require('../shim/storage').inIncognito()) chatIncognito.add(chat);
  const k = `${chat}|${ts}`;
  togliFoto(k);
  foto.set(k, urls);
  caratteriFoto += pesoFoto(urls);
  while (caratteriFoto > MAX_CARATTERI_FOTO && foto.size > 1) togliFoto(foto.keys().next().value);
}

// L'ultima finestra guardata in una chat, solo perché l'utente la possa allegare a una segnalazione (#1668): in memoria,
// mai su disco né al modello della chat, una per chat; se ne va con la chat come le foto.
const MAX_SCHERMATE = 32;
const schermate = new Map();
function ricordaSchermata(chat, { dataUrl, nome } = {}) {
  if (!chat || typeof dataUrl !== 'string' || !/^data:image\//i.test(dataUrl)) return;
  if (require('../shim/storage').inIncognito()) chatIncognito.add(chat);
  schermate.delete(chat);
  schermate.set(chat, { dataUrl, nome: String(nome || '') });
  while (schermate.size > MAX_SCHERMATE) schermate.delete(schermate.keys().next().value);
}
const schermataDi = (chat) => (chat && schermate.get(chat)) || null;

// Un messaggio uscito dal tratto non torna più davanti al modello: le sue immagini non servono più.
function potaFoto(vecchi) {
  if (!foto.size) return;
  for (const m of vecchi) togliFoto(FC().chiave(m));
}

// Le copie dei messaggi usciti dal tratto (non ripresi): ognuno pota le chat del suo lato, l'incognito le sue.
function pota(vecchi, visti, incognito) {
  const davanti = new Set(visti.map((m) => FC().chiave(m)));
  for (const m of vecchi) {
    if (chatIncognito.has(m.chat) !== incognito) continue;
    const k = FC().chiave(m);
    if (davanti.has(k)) continue;
    esiti.delete(k);
    giri.delete(k);
    preamboli.delete(k);
    code.delete(k);
  }
}

// ── Il tratto vivo (SPEC-CONTESTO fase 3): in memoria, mai su disco ─────────
// Quello che Filo scrive in testa a un messaggio dell'utente, per messaggio: le cose successe prima (fisse dalla prima
// volta: esce solo quella cancellata), le sezioni cambiate dalla fotografia (valgono per la sua epoca), le note del turno
// (i ricordi, gli esiti cambiati dopo) e quelle dopo il testo; di una risposta, la resa già mandata (`rese`). Un messaggio
// passato si rimanda così com'era.
const MAX_PREAMBOLI = 2 * MAX_ESITI;
const preamboli = new Map();
function memoDi(k) {
  let m = preamboli.get(k);
  if (!m) {
    m = {};
    preamboli.set(k, m);
    while (preamboli.size > MAX_PREAMBOLI) preamboli.delete(preamboli.keys().next().value);
  }
  return m;
}

// Il turno di una risposta com'è andato (giri di strumenti, esiti, seguiti), per rimandarlo uguale ai turni dopo.
const giri = new Map();
function ricordaGiro(chat, ts, { messaggi, testo, reasoningDetails, azioni, seguiti } = {}) {
  if (!chat || !ts || !Array.isArray(messaggi)) return;
  if (require('../shim/storage').inIncognito()) chatIncognito.add(chat);
  const k = `${chat}|${ts}`;
  giri.delete(k);
  giri.set(k, {
    messaggi, testo: String(testo == null ? '' : testo), reasoningDetails: Array.isArray(reasoningDetails) ? reasoningDetails : [],
    azioni: Array.isArray(azioni) ? azioni : [], seguiti: Array.isArray(seguiti) ? seguiti.filter(Boolean) : [],
  });
  while (giri.size > MAX_ESITI) giri.delete(giri.keys().next().value);
}

// Le righe di memoria e del diario cancellate per sempre (#3267, #1563.2), solo in memoria: le copie da ripulire vivono quanto Filo aperto, e il
// turno in corso o la storia di una scheda possono riportarle dopo la cancellazione. `componi` le toglie a ogni richiesta.
const righeCancellate = new Set();
const rigaPulita = (r) => String(r == null ? '' : r).replace(/^\s*[-•*]\s+/, '').trim();
function dimenticaRicordi(righe) {
  const testi = (Array.isArray(righe) ? righe : []).map(rigaPulita).filter(Boolean);
  if (!testi.length) return;
  for (const t of testi) righeCancellate.add(t);
  const CA = globalThis.SN_CHAT_ARCHIVE;
  // Subito, e non alla prossima richiesta della chat: la compattazione da ferma legge fotografia e preamboli da qui.
  for (const f of Object.values(fotografie)) if (f) for (const k of ['testo', 'perCompattare']) f[k] = CA.redigiMemoria(f[k], testi);
  anticipata = null;
  for (const [k, memo] of preamboli) {
    if (memo.stato) memo.stato.testo = CA.redigiMemoria(memo.stato.testo, testi);
    const e = memo.eventi;
    if (!e || !Array.isArray(e.lista)) continue;
    const lista = e.lista.map((ev) => CA.senzaRicordi(ev, testi));
    if (lista.some((ev, i) => ev !== e.lista[i])) memo.eventi = { ...e, ...TV().rendiEventi(lista, { rif: k.slice(k.indexOf('|') + 1) }), lista };
  }
}
// Una riga che l'utente ha fatto ricordare di nuovo, o che il diario dice ancora, è memoria viva: non si toglie più.
async function ricordiCancellati() {
  if (!righeCancellate.size) return [];
  let mem = {};
  try { mem = (await globalThis.SN_FILO_MEMORY.getMemory()) || {}; } catch (_) {}
  const diario = globalThis.SN_COMPATTAZIONE?.testiVivi?.() || [];
  const vive = new Set([...Object.values(mem), ...diario].filter((v) => typeof v === 'string').flatMap((v) => v.split(/\r?\n/).map(rigaPulita)));
  return [...righeCancellate].filter((r) => !vive.has(r));
}

// Quello che la coda della scheda ha mandato dopo un messaggio del tratto (una risposta interrotta o fermata): torna dopo
// di lui finché lui è nel tratto, o il messaggio dopo lo toglierebbe e la richiesta si riscriverebbe da lì (#1562.1).
const code = new Map();
const firmaInCoda = (m) => `${m.role}|${m.ts || ''}|${String(m.text == null ? '' : m.text)}`;

// La fotografia del CONTESTO dell'utente, una per lato: si rifà quando il tratto riparte (un taglio nuovo), quando la cache
// è comunque fredda (fermo da più della sua durata), o quando un cambio non si può dire con un'aggiunta.
// L'intervista rifatta (`soloQuesta`) ha le sue, fotografia e ancora: su quelle di tutte le chat farebbe ripartire il
// loro tratto dal suo primo messaggio.
const fotografie = { normale: null, incognito: null, intervista: null };
// Il testo composto prima che il messaggio parta (contestoDellaChat.js): la fotografia nuova nasce da lui, e quello che
// intanto è cambiato va col messaggio, come dopo ogni fotografia. Mai per l'incognito.
let anticipata = null;
const ANTICIPATA_MS = 10 * 60 * 1000;
// Composto con la memoria letta un attimo prima che una riga fosse cancellata per sempre (#3267): non si manda.
function haRicordiCancellati(testo, sezioni) {
  if (!righeCancellate.size) return false;
  const CA = globalThis.SN_CHAT_ARCHIVE;
  return [...righeCancellate].some((r) => CA.riguardaMemoria(testo, [r]) && !sezioni.some((s) => CA.riguardaMemoria(s.testo, [r])));
}
function anticipataPer(sezioni, ora) {
  const a = anticipata;
  if (!a || ora - a.ora > ANTICIPATA_MS || new Date(ora).toDateString() !== new Date(a.ora).toDateString()) return null;
  if (haRicordiCancellati(a.testo, sezioni)) return null;
  const d = TV().confronta(a.viste, sezioni);
  return d.rifai ? null : { testo: a.testo, perCompattare: a.perCompattare, viste: d.viste, cambiate: d.cambiate };
}
function componiAdesso(sezioni, ora) {
  const ts = new Date(ora).toISOString();
  return {
    testo: TV().parteUtente(sezioni, { ts }),
    // Chi compatta usa memoria e diario: le sezioni col testo di altri (i titoli delle schede aperte) non gli servono, e
    // da lì una riga scritta da un sito diventerebbe memoria senza che il pezzo risulti sospetto (#3462).
    perCompattare: TV().parteUtente(sezioni.filter((s) => !s.daFuori), { ts }),
    viste: TV().confronta(new Map(), sezioni).viste,
    cambiate: [],
  };
}
function anticipa({ sezioni, ora = Date.now() }) {
  const a = anticipataPer(sezioni, ora);
  if (!a || a.cambiate.length) anticipata = { ora, ...componiAdesso(sezioni, ora) };
  return anticipata.testo;
}
const latoDi = (incognito, soloQuesta) => (incognito ? 'incognito' : soloQuesta ? 'intervista' : 'normale');
// Un numero solo per tutti i lati: le note di un messaggio dicono per quale fotografia valgono, e un messaggio si rende
// da più lati.
let ultimaEpoca = 0;
const DURATE_MS = { '5m': 5 * 60 * 1000, '1h': 60 * 60 * 1000 };
// Quanto vive la cache: la fotografia fresca e la compattazione da fermo la leggono qui.
const durataMs = (durata) => DURATE_MS[durata] || DURATE_MS['1h'];
const epocaDi = (lato) => (fotografie[lato] ? fotografie[lato].epoca : 0);
// Il tratto riparte quando il suo inizio si sposta, anche per una conversazione ripresa che entra davanti: il primo
// messaggio di un tratto vuoto non sposta niente.
const riprese = (a) => (a && Array.isArray(a.riprese) ? a.riprese.join('|') : '');
const stessaAncora = (prima, ora) => !prima || (!!ora && prima.ts === ora.ts && prima.giorni === ora.giorni && prima.token === ora.token
  && riprese(prima) === riprese(ora));

// `segna: false`: la richiesta non ha un messaggio dell'utente che porti i cambi ai turni dopo (un «Continua», un turno
// interno): restano da dire al prossimo messaggio, o si perderebbero (#1562).
function fotografa({ incognito = false, soloQuesta = false, sezioni, ancora = null, durata = '1h', ora = Date.now(), segna = true } = {}) {
  const lato = latoDi(incognito, soloQuesta);
  const f = fotografie[lato];
  const fresca = f && ora - f.usata <= durataMs(durata) && stessaAncora(f.ancora, ancora);
  if (fresca) {
    const d = TV().confronta(f.viste, sezioni);
    if (!d.rifai) {
      if (segna) f.viste = d.viste;
      f.usata = ora;
      f.ancora = f.ancora || ancora;
      return { testo: f.testo, epoca: f.epoca, cambiate: TV().rendiCambiate(d.cambiate), nuova: false, daFuori: daFuoriDi(d.viste) };
    }
  }
  const pronta = lato === 'normale' ? anticipataPer(sezioni, ora) : null;
  const base = pronta && (segna || !pronta.cambiate.length) ? pronta : componiAdesso(sezioni, ora);
  const nuova = { epoca: ++ultimaEpoca, testo: base.testo, perCompattare: base.perCompattare, viste: base.viste, ancora, usata: ora };
  fotografie[lato] = nuova;
  if (lato === 'normale') anticipata = null;
  return { testo: nuova.testo, epoca: nuova.epoca, cambiate: TV().rendiCambiate(base.cambiate), nuova: true, daFuori: daFuoriDi(nuova.viste) };
}

// Il testo di altri che il CONTESTO ha mostrato, una fonte per sezione: testo di sconosciuti per le uscite (#2293, #2305).
function daFuoriDi(viste) {
  return TV().unisciDaFuori(...[...viste.values()].map((v) => (v && v.daFuori) || []));
}

// La chat riaperta mostra le foto che il modello ha ancora davanti: quello che vede lui, l'utente lo deve vedere.
function conFotoInMemoria(chat) {
  if (!chat || !Array.isArray(chat.messages) || !foto.size) return chat;
  const messages = chat.messages.map((m) => {
    const urls = m && m.role === 'user' && Number(m.images) > 0 ? foto.get(`${chat.id}|${m.ts}`) : null;
    return urls ? { ...m, fotoInMemoria: urls.slice() } : m;
  });
  return { ...chat, messages };
}

function dimentica(chat) {
  if (!chat) {
    esiti.clear();
    foto.clear();
    caratteriFoto = 0;
    schermate.clear();
    preamboli.clear();
    giri.clear();
    code.clear();
    for (const l of Object.keys(fotografie)) fotografie[l] = null;
    anticipata = null;
    return;
  }
  for (const mappa of [esiti, preamboli, giri, code]) for (const k of [...mappa.keys()]) if (k.startsWith(`${chat}|`)) mappa.delete(k);
  for (const [k, c] of [...code]) {
    const voci = c.voci.filter((v) => v.chat !== chat);
    if (voci.length) code.set(k, { voci }); else code.delete(k);
  }
  for (const k of [...foto.keys()]) if (k.startsWith(`${chat}|`)) togliFoto(k);
  schermate.delete(chat);
}

// Tutto il filo in messaggi, in ordine di tempo. A parità d'ora decide la conversazione: lo stesso ordine a ogni turno.
async function messaggiDelFilo(opts) {
  return messaggiDi(await F().chats(opts));
}

function messaggiDi(chats) {
  const out = [];
  const perId = new Map(chats.filter((c) => c && c.id).map((c) => [c.id, c]));
  const R = globalThis.SN_RISPOSTA_A;
  const citata = (m) => (m.rispostaA && R ? R.risolviTutte(m.rispostaA, (id) => perId.get(id), { max: R.PER_IL_MODELLO }) : []);
  for (const c of chats) {
    // Una conversazione dell'Editor, dei Mazzi o dell'Aiuto (#974) entra come una riga all'ora in cui è cominciata:
    // lo scambio si rilegge con CERCA_CHAT. Non è voce dell'utente né di Filo, e i ricordi non la ripescano.
    if (c.app) {
      const A = globalThis.SN_FILO_APP;
      const t = A && A.eApp(c.app) && (c.messages || []).length ? A.inizio(c) : NaN;
      if (Number.isFinite(t)) {
        out.push({
          chat: c.id, titolo: c.title || '', role: 'user', riga: true, text: A.testoPerModello(c), app: c.app, rif: c.rif || '',
          ts: new Date(t).toISOString(), actions: [], _i: 0,
        });
      }
      continue;
    }
    (c.messages || []).forEach((m, i) => {
      if (!m) return;
      // Già risolta, anche per un archivio di prima del campo: chi rilegge non ha più le fonti della chat (#1508).
      const classe = FC().classeDelMessaggio(m, c.fonti);
      out.push({
        chat: c.id,
        titolo: c.title || '',
        role: m.role === 'user' ? 'user' : 'filo',
        text: String(m.text == null ? '' : m.text),
        ts: m.ts,
        actions: Array.isArray(m.actions) ? m.actions : [],
        // Com'è andata ogni azione: riletta, la risposta la racconta al modello (#1294).
        ...(Array.isArray(m.esiti) && m.esiti.length ? { esiti: m.esiti } : {}),
        ...(m.confermaDopo === true ? { confermaDopo: true } : {}),
        ...(Array.isArray(m.letti) ? { letti: m.letti } : {}),
        ...(typeof m.esterno === 'string' ? { esterno: m.esterno } : {}),
        ...(m.daModello ? { daModello: true } : {}),
        ...(m.role === 'user' && typeof m.osservata === 'string' && m.osservata ? { osservata: m.osservata } : {}),
        ...(m.role === 'user' && m.osservata && typeof m.osservataDove === 'string' && m.osservataDove ? { osservataDove: m.osservataDove } : {}),
        ...(classe > 1 ? { classeLetta: classe } : {}),
        ...(Number(m.images) > 0 ? { images: Number(m.images) } : {}),
        ...(m.role === 'user' && m.rispostaA ? { rispostaA: citata(m) } : {}),
        ...(m.role === 'user' && m.seguito ? { seguito: true } : {}),
        _i: i,
      });
    });
  }
  out.sort((a, b) => (Date.parse(a.ts) - Date.parse(b.ts)) || (a.chat < b.chat ? -1 : a.chat > b.chat ? 1 : a._i - b._i));
  return out;
}

const vuotoDiImmagine = (t) => {
  const s = String(t == null ? '' : t).trim();
  return s === '(immagine)' ? '' : s;
};
const stesso = (a, b) => a && b && (a.role === 'user' ? 'user' : 'filo') === (b.role === 'user' ? 'user' : 'filo')
  && vuotoDiImmagine(a.text) === vuotoDiImmagine(b.text);

// La domanda di adesso è già nel filo (la chat si scrive prima di rispondere): va in fondo, dopo il contesto, non nel tratto.
function senzaDomanda(lista, chatId, userMessage) {
  if (!chatId || userMessage == null) return lista;
  for (let i = lista.length - 1; i >= 0; i--) {
    if (lista[i].chat !== chatId) continue;
    if (lista[i].role === 'user' && vuotoDiImmagine(lista[i].text) === vuotoDiImmagine(userMessage)) return [...lista.slice(0, i), ...lista.slice(i + 1)];
    return lista;
  }
  return lista;
}

// Quello che la scheda ha e il filo no: un turno interrotto da un guasto o fermato, una ripresa. Sta in fondo, dopo
// l'ultimo messaggio che il filo conosce.
function codaDellaScheda(storia, chatMsgs) {
  const h = (Array.isArray(storia) ? storia : []).slice(-20);
  const recenti = chatMsgs.slice(-20);
  const coda = [];
  for (let i = h.length - 1; i >= 0; i--) {
    const m = h[i];
    if (!m) continue;
    if (!m.interrotto && recenti.some((x) => stesso(m, x))) break;
    if (!recenti.length && !m.interrotto && !m.interno) continue;
    coda.unshift(m);
  }
  return coda;
}

// Gli esiti che la scheda ha visto coi suoi occhi (una conferma data dopo il turno) valgono più della copia in memoria.
function esitiDellaScheda(storia, chatMsgs) {
  const out = new Map();
  const h = (Array.isArray(storia) ? storia : []).slice(-FC().MESSAGGI_CON_ESITI);
  let j = chatMsgs.length - 1;
  for (let i = h.length - 1; i >= 0 && j >= 0; i--) {
    const m = h[i];
    if (!m || m.role !== 'filo' || m.interrotto) continue;
    // Una ripresa chiusa muta non è un messaggio del filo: non deve prendere il posto della risposta che chiedeva l'OK.
    if (!String(m.text || '').trim() && !(Array.isArray(m.actions) && m.actions.length)) continue;
    let k = j;
    while (k >= 0 && !stesso(m, chatMsgs[k])) k--;
    if (k < 0) continue;
    // Un sì dato nel popup è un esito anche senza `_output` (una lezione fissata non ne ha): senza, il modello non sapeva
    // che l'utente aveva confermato (#1396). Un no anche (#1373), e un sì finito male (#1783.1).
    const conEsiti = Array.isArray(m.actions) && m.actions.some((a) => a && (a._output || a._confirmed || a._rifiutata || a._rispostaDopo));
    const rd = Array.isArray(m.reasoningDetails) && m.reasoningDetails.length ? m.reasoningDetails : null;
    if (conEsiti || rd) out.set(FC().chiave(chatMsgs[k]), { azioni: conEsiti ? m.actions : [], ...(rd ? { reasoningDetails: rd } : {}) });
    j = k - 1;
  }
  return out;
}

// Le pagine che il filo ha ancora, lette solo se un esito davanti al modello ne porta: una visita cancellata dalla
// Sicurezza o una scheda chiusa tolta dall'archivio non tornano dalla ricerca che le aveva trovate (#868.1).
const conPagine = (azioni) => (Array.isArray(azioni) ? azioni : [])
  .some((a) => a && a._output && Array.isArray(a._output.pagine) && a._output.pagine.length);
async function pagineCheCiSono(incognito) {
  const urls = new Set();
  const siti = new Set();
  const chiave = (u) => String(u || '').replace(/#.*$/, '');
  const sito = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (_) { return ''; } };
  const segna = (u) => { if (!u) return; urls.add(chiave(u)); const s = sito(u); if (s) siti.add(s); };
  for (const v of await F().pagine(null, { incognito })) segna(v && v.url);
  const A = globalThis.SN_ARCHIVED_TABS;
  if (A && typeof A.list === 'function') for (const it of await A.list()) segna(it && it.url);
  // Di una pagina delicata il risultato porta solo il sito: c'è finché il filo ha ancora una pagina di quel sito.
  return (p) => (p && p.delicata ? siti.has(sito(p.url)) : urls.has(chiave(p && p.url)));
}

const ancore = { normale: null, incognito: null, intervista: null };

// Le pagine visitate come le vede il modello (D-202): di una delicata il sito, di una della rete di casa niente (#591,
// #1004). Si decide qui, così titolo e ricerca di quelle non arrivano nemmeno a chi scrive il blocco.
// `chiuse`: conta anche come la pagina era quando la sua scheda si è chiusa. Costa la lettura dell'archivio, quindi non a
// ogni messaggio della chat.
async function vociDiPagine(visite, acc, { chiuse = false } = {}) {
  if (!visite.length) return [];
  let fuori = null;
  try { fuori = await globalThis.SN_DELICATE.filtro(); } catch (_) { fuori = null; }
  // Senza la regola non si sa: nel dubbio, vale delicata (patterns/un-interruttore-che-promette-una-garanzia-non-ha-ripieghi.md).
  if (typeof fuori !== 'function') fuori = () => 'campi';
  const N = globalThis.SN_URL_NAV;
  const diCasa = (u) => (N && typeof N.isHomeNetworkUrl === 'function' ? N.isHomeNetworkUrl(u) : true);
  const cercato = new Map(acc.filter((ev) => ev && ev.tipo === 'ricerca' && ev.visita).map((ev) => [ev.visita, ev.testo]));
  const senzaAncora = (u) => String(u || '').replace(/#.*$/, '');
  const chiusaCasa = new Set();
  const chiusaDelicata = new Set();
  for (const it of (chiuse && await globalThis.SN_ARCHIVED_TABS?.list()) || []) {
    if (!it || !it.url) continue;
    if (it.casa) chiusaCasa.add(senzaAncora(it.url));
    else if (typeof fuori.voce === 'function' && fuori.voce(it)) chiusaDelicata.add(senzaAncora(it.url));
  }
  return visite.filter((p) => p && p.id && p.url && p.ts).map((p) => {
    const url = String(p.url);
    const base = { tipo: 'navigazione', id: p.id, ts: p.ts };
    if (diCasa(url) || chiusaCasa.has(senzaAncora(url))) return { ...base, casa: true };
    let sito = '';
    let file = false;
    try { const u = new URL(url); sito = u.hostname.replace(/^www\./, ''); file = u.protocol === 'file:'; } catch (_) {}
    let delicata = false;
    try { delicata = !!fuori(url) || chiusaDelicata.has(senzaAncora(url)); } catch (_) { delicata = true; }
    if (delicata) return { ...base, sito, delicata: true };
    const titolo = String(p.titolo || '').trim();
    // Una pagina senza titolo si chiama col suo indirizzo, anche senza lo schema: può portare gettoni.
    const indirizzo = /^https?:\/\/\S+$/i.test(titolo) || (titolo.includes('/') && url.includes(titolo));
    return {
      ...base, sito, ...(file ? { file: true } : {}),
      ...(titolo && !indirizzo ? { titolo } : {}),
      ...(cercato.get(p.id) ? { cercato: cercato.get(p.id) } : {}),
    };
  });
}

// Le cose successe nel filo da `da`: gli accaduti, i cambi (un cambio ritoccato conta all'ora dell'ultimo ritocco) e le
// pagine visitate (`pagine: false`, senza: SN_FILO_CONTESTO.pagineAlModello).
async function eventiDa(da, incognito, { pagine: conVisite = true, chiuse = false } = {}) {
  const leggi = async (fn) => { try { return (await fn()) || []; } catch (_) { return []; } };
  const [acc, cambi, visite] = await Promise.all([
    leggi(() => F().accaduti({ da }, { incognito })),
    leggi(() => F().cambi({ incognito })),
    conVisite ? leggi(() => F().pagine({ da, a: null }, { incognito })) : [],
  ]);
  const t0 = Date.parse(da);
  const dalCambio = (c) => ({ tipo: 'cambio', id: c.id, ts: c.agg || c.ts, cambio: c });
  let pagine = [];
  try { pagine = await vociDiPagine(visite, acc, { chiuse }); } catch (_) { pagine = []; }
  return [...acc, ...cambi.filter((c) => c && c.id && !(Date.parse(c.agg || c.ts) <= t0)).map(dalCambio), ...pagine];
}

// Le cose successe in testa ai messaggi della lista da `dal` (ms) in poi: l'unica strada, per la chat e per la
// compattazione. Da dove si contano lo dice SN_TRATTO_VIVO. `nonPrima` (ms): niente di più vecchio, nemmeno se il
// messaggio l'aveva davanti quando è partito. Un millisecondo prima: gli accaduti si cercano dopo `da`, esclusa.
async function inTestaAiMessaggi(lista, { dal, giorni, incognito, pagine = true, nonPrima = -Infinity }) {
  const da = Math.max(nonPrima, TV().inizioEventi(lista, { dal, giorni }) - 1);
  const eventi = await eventiDa(new Date(da).toISOString(), incognito, { pagine });
  return { eventi, ...TV().eventiPerMessaggi(lista, eventi, { dal, giorni, chiave: FC().chiave }) };
}

// La domanda di adesso nella lista del filo (la chat si scrive prima di rispondere): l'ultimo messaggio della sua chat.
function domandaNelFilo(lista, chatId, userMessage) {
  if (!chatId || userMessage == null) return null;
  for (let i = lista.length - 1; i >= 0; i--) {
    if (lista[i].chat !== chatId) continue;
    return lista[i].role === 'user' && vuotoDiImmagine(lista[i].text) === vuotoDiImmagine(userMessage) ? lista[i] : null;
  }
  return null;
}

// `osserva(azioni)` scrive gli esiti per il modello (handlers.js). Ritorna il tratto da mandare e quello che serve alle
// uscite: le azioni il cui esito arriva al modello, i messaggi che porta (letti, voce dell'utente), i più vecchi.
// `immagini: false`: il modello ha rifiutato le immagini dei turni passati, al loro posto resta la nota.
// `domanda(...)`: la domanda di adesso resa come la renderà il tratto dei turni dopo, con le note di questo turno.
// `senzaEsiti`: oltre il listino, anche dopo la compattazione, gli esiti dei turni passati escono (SPEC-CONTESTO).
// `impostazioni`: quelle della chat, per l'interruttore delle pagine visitate (SN_FILO_CONTESTO.pagineAlModello).
// `soloQuesta`: l'intervista rifatta (#2536.2) ha davanti solo la sua conversazione, tutta, anche il pezzo già compattato
// (il diario che lo direbbe resta fuori con le altre chat); niente ricordi, né cose successe prima di lei o in altre chat.
async function componi({ chatId = null, inVista = null, userMessage = '', storia = [], incognito = null, tetti, osserva, ora = Date.now(), immagini = true, senzaEsiti = false, impostazioni = null, soloQuesta = false } = {}) {
  // Deciso alla richiesta, come fa il filo: dall'incognito si legge il filo in memoria, mai quello sul disco.
  if (incognito == null) incognito = require('../shim/storage').inIncognito();
  const visiteAlModello = FC().pagineAlModello(impostazioni, { incognito });
  const lato = latoDi(incognito, soloQuesta);
  const chats = await F().chats({ incognito });
  const conDomanda = messaggiDi(chats);
  const senzaLaDomanda = senzaDomanda(conDomanda, chatId, userMessage);
  const tutti = soloQuesta ? senzaLaDomanda.filter((m) => m.chat === chatId) : senzaLaDomanda;
  const laDomanda = domandaNelFilo(conDomanda, chatId, userMessage);
  const chatMsgs = chatId ? tutti.filter((m) => m.chat === chatId) : [];
  const dallaScheda = esitiDellaScheda(storia, chatMsgs);
  // Quello che è stato cancellato esce anche dalle copie, dal messaggio dopo e in ogni scheda (#868.1). Senza la lista
  // delle pagine non si rischia: le pagine trovate prima restano fuori.
  const ci = new Set(chats.map((c) => c && c.id));
  const codaGrezza = codaDellaScheda(storia, chatMsgs);
  const fissate = [...preamboli.values()].flatMap((p) => (p.rese ? [...p.rese.values()] : []));
  const inCoda = [...code.values()].flatMap((c) => c.voci);
  const candidati = [...esiti.values(), ...dallaScheda.values(), ...giri.values(), ...fissate, ...inCoda].flatMap((e) => (e && e.azioni) || [])
    .concat(codaGrezza.flatMap((m) => (Array.isArray(m.actions) ? m.actions : [])));
  let pagina = null;
  if (conPagine(candidati)) {
    try { pagina = await pagineCheCiSono(incognito); } catch (_) { pagina = () => false; }
  }
  const cancellati = await ricordiCancellati();
  const CA = globalThis.SN_CHAT_ARCHIVE;
  // Le stesse azioni si guardano più volte per richiesta: una memoria riletta è lunga, e si ripulisce una volta sola.
  const ripulite = new Map();
  const ricordi = !cancellati.length ? null : (a) => {
    if (!ripulite.has(a)) ripulite.set(a, CA.senzaRicordi(a, cancellati));
    return ripulite.get(a);
  };
  const vivi = { chat: (id) => ci.has(id), pagina, ricordi };
  const senzaTolti = (azioni) => FC().senzaCancellati(azioni, vivi);
  // Il ragionamento non si riscrive (i fornitori lo firmano): se nomina una riga cancellata esce intero.
  const nominati = new Map();
  const nominaCancellati = (rd) => {
    if (!cancellati.length || !Array.isArray(rd) || !rd.length) return false;
    if (!nominati.has(rd)) nominati.set(rd, CA.nominaMemoria(rd, cancellati));
    return nominati.get(rd);
  };
  const pensieriPuliti = (messaggi) => !cancellati.length || !(messaggi || []).some((x) => x && nominaCancellati(x.reasoning_details));
  // Dal taglio dei giorni, non dall'inizio scelto del tratto: le cose successe prima del suo primo messaggio sono sue.
  // Una pagina più vecchia di adesso meno i giorni non si riscrive a Filo riaperto: lo promette l'interruttore (#1299).
  const dal = FC().taglio(ora, tetti.giorni);
  const { eventi, perMessaggio } = await inTestaAiMessaggi(conDomanda, { dal, giorni: tetti.giorni, incognito, pagine: visiteAlModello, nonPrima: dal });
  let tolte = 0;
  try { tolte = await F().cancellazioni({ incognito }); } catch (_) { tolte = 0; }
  let tolto = null;
  try { tolto = typeof F().tolto === 'function' ? await F().tolto({ incognito }) : null; } catch (_) { tolto = null; }
  const epoca = epocaDi(lato);
  // Le cose successe si scrivono quando il messaggio parte e restano quelle (#1562.2): non le ricalcolano un evento in
  // ritardo, un cambio rimesso com'era, il limite dei giorni che passa, una cancellazione d'altro. Ne esce solo quella
  // cancellata (#868.1), una pagina diventata delicata o della rete di casa perde il titolo (un sito segnato dopo, un
  // campo password), e l'interruttore delle pagine (#1299) le rifà tutte.
  const riservata = (ev) => !!ev && (!!ev.casa || !!ev.delicata);
  const pagineOra = new Map(eventi.filter((ev) => ev && ev.tipo === 'navigazione' && ev.id).map((ev) => [ev.id, ev]));
  const aggiornata = (ev) => {
    if (ricordi && ev && ev.tipo === 'azione') return ricordi(ev);
    const ora = ev && ev.tipo === 'navigazione' ? pagineOra.get(ev.id) : null;
    return ora && riservata(ora) && (!!ora.casa !== !!ev.casa || !!ora.delicata !== !!ev.delicata) ? ora : ev;
  };
  const eventiDi = (m) => {
    const k = FC().chiave(m);
    const memo = memoDi(k);
    const e = memo.eventi;
    if (!e || !Array.isArray(e.lista) || e.visite !== visiteAlModello || (!tolto && e.tolte !== tolte)) {
      const suoi = (perMessaggio.get(k) || []).map(aggiornata);
      memo.eventi = { ...TV().rendiEventi(suoi, { rif: m.ts }), lista: suoi, tolte, visite: visiteAlModello };
      return memo;
    }
    const lista = (e.tolte !== tolte ? e.lista.filter((ev) => !tolto(ev)) : e.lista).map(aggiornata);
    if (lista.length !== e.lista.length || lista.some((ev, i) => ev !== e.lista[i])) {
      memo.eventi = { ...TV().rendiEventi(lista, { rif: m.ts }), lista, tolte, visite: visiteAlModello };
    } else e.tolte = tolte;
    return memo;
  };
  // `soloQuesta` guarda le stesse cose scritte senza toccarle: le altre chat le rimandano com'erano.
  const primoSuo = soloQuesta ? conDomanda.find((m) => m.chat === chatId) : null;
  const eventiVisti = (m) => {
    const e = eventiDi(m).eventi;
    if (!soloQuesta) return e;
    const da = Date.parse(primoSuo && primoSuo.ts);
    return TV().rendiEventi(e.lista.filter((ev) => Date.parse(ev.ts) >= da && (!ev.chat || ev.chat === chatId)), { rif: m.ts });
  };
  // I ricordi ripescati per un turno restano nella sua domanda, tranne le conversazioni cancellate dopo (#868.1).
  // L'intervista solo nel suo turno: rimandata, le sue istruzioni dirigerebbero ogni chat dopo (#1297).
  const turnoDi = (memo, intervista = '') => [
    intervista,
    ...(memo.tardive || []).map((x) => {
      const azioni = senzaTolti(x.azioni);
      if (azioni !== x.azioni) Object.assign(x, tardiva(x.m, azioni));
      return x.testo;
    }),
    !soloQuesta && Array.isArray(memo.ricordi) && memo.ricordi.length ? FC().rendiRicordi(memo.ricordi.filter((r) => r && r.tratto && vivi.chat(r.tratto.chat))) : '',
  ].map((x) => String(x || '').trim()).filter(Boolean).join('\n\n');
  // Il testo di altri di ogni preambolo scritto, per messaggio: conta quello dei messaggi rimasti davanti (#2293).
  const fuoriDelPreambolo = new Map();
  const preambolo = (m) => {
    if (m.riga || m.seguito) return '';
    const visti = eventiVisti(m);
    const memo = memoDi(FC().chiave(m));
    fuoriDelPreambolo.set(FC().chiave(m), visti.daFuori || []);
    return TV().preambolo({
      eventi: visti.testo,
      stato: memo.stato && memo.stato.epoca === epoca ? memo.stato.testo : '',
      turno: turnoDi(memo),
    });
  };
  const note = (m) => {
    const memo = preamboli.get(FC().chiave(m));
    return memo && Array.isArray(memo.dopo) ? memo.dopo : null;
  };
  // Un turno con dentro qualcosa che non c'è più torna come risposta sola, dove gli esiti si ripuliscono. Un esito che la
  // scheda ha visto cambiare dopo il turno non lo riscrive: arriva in coda (`tardive`, #1562.1).
  const valido = (g) => !!g && senzaTolti(g.azioni) === g.azioni && !nominaCancellati(g.reasoningDetails) && pensieriPuliti(g.messaggi);
  const giroDi = (m) => {
    const g = giri.get(FC().chiave(m));
    return valido(g) ? g : null;
  };
  const seguitiNeiGiri = new Set();
  for (const g of giri.values()) if (g.seguiti.length && valido(g)) for (const x of g.seguiti) seguitiNeiGiri.add(x);
  // Gli esiti che la scheda ha visto coi suoi occhi (una conferma data dopo il turno) valgono più della copia in memoria,
  // ma solo alla prima resa di una risposta: dopo, la tiene `fissa`.
  const esitoDi = (m) => {
    const k = FC().chiave(m);
    const s = dallaScheda.get(k);
    const e = esiti.get(k) || null;
    const senzaNominarli = (rd) => (nominaCancellati(rd) ? undefined : rd);
    if (!s) return e && { ...e, azioni: senzaTolti(e.azioni), reasoningDetails: senzaNominarli(e.reasoningDetails) };
    return {
      azioni: senzaTolti(s.azioni.length ? s.azioni : ((e && e.azioni) || [])),
      reasoningDetails: senzaNominarli((e && e.reasoningDetails) || s.reasoningDetails),
    };
  };
  // La resa di una risposta già mandata non cambia più (#1562.1): né per la scheda da cui si scrive, né per un sì dato
  // dopo, né perché la scheda l'ha dimenticata. La rifà una cancellazione che la tocca (#868.1); con un altro messaggio
  // davanti è un'altra resa, tenuta a parte.
  const reseUsate = new Map();
  const fissa = (m, prima, fai) => {
    const k = FC().chiave(m);
    const memo = memoDi(k);
    if (!memo.rese) memo.rese = new Map();
    const davanti = prima ? FC().chiave(prima) : '';
    let r = memo.rese.get(davanti);
    if (!r || (r.giro && !valido(r.giro)) || senzaTolti(r.azioni) !== r.azioni || !pensieriPuliti(r.messaggi)) {
      const e = esitoDi(m);
      const fatto = fai();
      r = { messaggi: fatto.messaggi, giro: fatto.giro, azioni: e && Array.isArray(e.azioni) ? e.azioni : [] };
      memo.rese.set(davanti, r);
    }
    reseUsate.set(k, r);
    return r.messaggi;
  };
  // La coda già mandata dopo un messaggio del tratto, senza le voci che una cancellazione ha toccato.
  const codaDopo = (m) => {
    const c = code.get(FC().chiave(m));
    return c ? c.voci.filter((v) => vivi.chat(v.chat) && (!soloQuesta || v.chat === chatId) && senzaTolti(v.azioni) === v.azioni) : [];
  };
  // La riga di una conversazione di un'altra app sta all'ora d'inizio e cambia mentre l'app continua (messaggi, nome del
  // documento): resta com'era fino alla prossima fotografia, o riscriverebbe il tratto da lì.
  const nelTratto = tutti.map((m) => {
    if (!m.riga) {
      const voci = ricordi && Array.isArray(m.esiti) ? m.esiti.map(ricordi) : null;
      return voci && voci.some((v, i) => v !== m.esiti[i]) ? { ...m, esiti: voci } : m;
    }
    const memo = memoDi(FC().chiave(m));
    if (!memo.riga || memo.riga.epoca !== epoca) memo.riga = { epoca, testo: m.text };
    return memo.riga.testo === m.text ? m : { ...m, text: memo.riga.testo };
  });
  const Comp = globalThis.SN_COMPATTAZIONE;
  if (Comp) { try { await Comp.carica(); } catch (_) {} }
  const f = FC().finestra(nelTratto, {
    ora,
    dopo: Comp && !soloQuesta ? Comp.compattato(incognito) : null,
    senzaEsiti,
    giorni: tetti.giorni,
    token: tetti.token,
    fissi: tetti.fissi || 0,
    ancora: ancore[lato],
    chatCorrente: chatId,
    inVista,
    esiti: esitoDi,
    fissa,
    dopoIl: (m) => codaDopo(m).map((v) => v.msg),
    osserva,
    immagini: immagini ? (m) => foto.get(FC().chiave(m)) || null : null,
    preambolo,
    note,
    giro: giroDi,
    salta: (m) => m.role === 'user' && seguitiNeiGiri.has(FC().chiave(m)),
    // La domanda parte intera nel suo turno: nei turni dopo torna intera finché la fotografia è la stessa.
    intero: (m) => {
      const memo = preamboli.get(FC().chiave(m));
      return !!memo && memo.intero === epoca;
    },
  });
  ancore[lato] = f.ancora;
  // Il testo di altri che i preamboli davanti al modello portano, compreso quello della domanda (#2293).
  const daFuori = TV().unisciDaFuori(
    ...f.visti.map((m) => fuoriDelPreambolo.get(FC().chiave(m)) || []),
    (laDomanda && eventiVisti(laDomanda).daFuori) || [],
  );
  potaFoto(f.vecchi);
  pota(f.vecchi, f.visti, incognito);
  // Quello che la scheda ha visto cambiare dopo una risposta già mandata (un sì, anche finito male, o un no nel popup,
  // #1396, #1373; la pagina aperta che si sposta da sé, #590): entra una volta, nella domanda dopo (#1562.1).
  const segnoDopo = (a) => (a ? `${a._confirmed ? 's' : ''}${a._rifiutata ? 'n' : ''}${a._rispostaDopo ? 'r' : ''}${a._output && a._output.dopo ? 'd' : ''}` : '');
  const tardive = [];
  for (const m of f.visti) {
    const k = FC().chiave(m);
    const s = m.role !== 'user' ? dallaScheda.get(k) : null;
    const r = s ? reseUsate.get(k) : null;
    if (!r) continue;
    const viste = (r.giro ? r.giro.azioni : r.azioni) || [];
    const memo = memoDi(k);
    s.azioni.forEach((a, i) => {
      const segno = segnoDopo(a);
      if (!segno) return;
      const vista = a._callId ? viste.find((v) => v && v._callId === a._callId) : viste[i];
      const detta = `${a._callId || `#${i}`}|${segno}`;
      if (segnoDopo(vista) === segno || (memo.dette && memo.dette.has(detta))) return;
      tardive.push({ m, memo, detta, azione: a });
    });
  }
  function tardiva(m, azioni) {
    // Un OK finito male si dice solo qui, dove il giro lo dà ancora in attesa: in una risposta senza giro lo dicono le
    // voci salvate, che un testo in più fra le osservazioni nasconderebbe (SN_ESITO.daRaccontare).
    const o = [osserva(azioni), AM().fallite(azioni, { ricordi })].map((x) => String(x || '').trim()).filter(Boolean).join('\n\n');
    return { m, azioni, testo: o ? `Dopo la tua risposta ${FC().intestazione(m.ts, m.chat)}:\n${o}` : '' };
  }
  function rendiTardive(lista) {
    if (!lista.length || typeof osserva !== 'function') return [];
    const perRisposta = new Map();
    for (const t of lista) perRisposta.set(t.m, [...(perRisposta.get(t.m) || []), t.azione]);
    return [...perRisposta].map(([m, azioni]) => tardiva(m, senzaTolti(azioni))).filter((x) => x.testo);
  }
  // La coda della scheda che il tratto rimanda già non si ripete.
  const giaInCoda = new Set(f.visti.flatMap((m) => codaDopo(m).map((v) => v.firma)));
  const codaNuova = codaGrezza.filter((m) => !(m && giaInCoda.has(firmaInCoda(m))));
  // La domanda come la vedrà il tratto dei turni dopo: le sezioni cambiate (per questa epoca), le note del turno e
  // quelle dopo il testo si fissano qui. Senza la domanda nel filo (un turno interno, una chat senza id) resta null.
  const domanda = ({ stato = '', epoca: ep = epoca, onboarding = '', ricordi = null, dopo = null, immagini: urls = null } = {}) => {
    if (!laDomanda) return null;
    const visti = eventiVisti(laDomanda);
    const memo = memoDi(FC().chiave(laDomanda));
    // Rimandata con «Riprova», la domanda tiene i cambi del primo invio: il CONTESTO li dà già per detti (#1562).
    const prima = memo.stato && memo.stato.epoca === ep ? memo.stato.testo : '';
    memo.stato = prima || stato ? { epoca: ep, testo: [prima, stato].filter(Boolean).join('\n\n') } : null;
    stato = memo.stato ? memo.stato.testo : '';
    memo.ricordi = Array.isArray(ricordi) && ricordi.length ? ricordi : null;
    memo.dopo = Array.isArray(dopo) ? dopo.filter(Boolean) : null;
    memo.intero = ep;
    const nuove = tardive.filter((t) => !(t.memo.dette && t.memo.dette.has(t.detta)));
    const rese = rendiTardive(nuove);
    if (rese.length) memo.tardive = [...(memo.tardive || []), ...rese];
    for (const t of nuove) (t.memo.dette = t.memo.dette || new Set()).add(t.detta);
    const pre = TV().preambolo({ eventi: visti.testo, stato: stato || '', turno: turnoDi(memo, onboarding) });
    // Oltre il tetto delle foto la domanda parte già come la rimanderà il tratto: le prime, e la nota sulle altre (#1562.2).
    const tutte = foto.get(FC().chiave(laDomanda)) || (Array.isArray(urls) && urls.length ? urls : null);
    const fotoQui = tutte ? FC().fotoNeiTetti(tutte) : [];
    return FC().rendiMessaggio(laDomanda, f.ultimo, { tetto: tetti.token, foto: fotoQui.length ? fotoQui : null, preambolo: pre, dopo: memo.dopo, intero: true });
  };
  // Le voci interrotte della coda partite in questa richiesta, già rese (`resi`: { m, msg }): tornano dopo l'ultimo
  // messaggio del tratto finché lui c'è (#1562.1).
  const fissaCoda = (resi) => {
    if (!f.ultimo || !chatId) return;
    const voci = (Array.isArray(resi) ? resi : []).filter((x) => x && x.m && x.m.interrotto && x.msg).map((x) => ({
      chat: chatId, firma: firmaInCoda(x.m), msg: x.msg,
      azioni: [...(Array.isArray(x.m.actions) ? x.m.actions : []), FC().letturaDaFuori(x.m)].filter(Boolean),
    }));
    if (!voci.length) return;
    const k = FC().chiave(f.ultimo);
    code.set(k, { voci: [...((code.get(k) || {}).voci || []), ...voci] });
  };
  return {
    messaggi: f.messaggi,
    visti: f.visti,
    azioni: [...f.azioni, ...f.visti.flatMap((m) => codaDopo(m).flatMap((v) => v.azioni))],
    daFuori,
    perUnaNuova: senzaTolti(f.perUnaNuova),
    vecchi: f.vecchi,
    coda: codaNuova.map((m) => {
      const azioni = Array.isArray(m.actions) ? senzaTolti(m.actions) : m.actions;
      return azioni === m.actions ? m : { ...m, actions: azioni };
    }),
    fissaCoda,
    // Per un turno senza domanda nel filo (la ripresa dopo l'OK): le legge senza consumarle, la domanda dopo le fissa.
    tardive: rendiTardive(tardive).map((x) => x.testo).join('\n\n'),
    nuova: !chatMsgs.length,
    tutti,
    token: f.token,
    ancora: f.ancora,
    epoca,
    domanda,
    haDomanda: !!laDomanda,
  };
}

function azzeraAncore() {
  for (const l of Object.keys(ancore)) ancore[l] = null;
  for (const l of Object.keys(fotografie)) fotografie[l] = null;
  anticipata = null;
}

// ── Per la compattazione (src/main/services/compattazioneFilo.js) ──────────
// Le azioni di una risposta come le ha il tratto: il giro del turno, o gli esiti ricordati.
function esitiPerCompattare(m) {
  const k = FC().chiave(m);
  const g = giri.get(k);
  const e = esiti.get(k);
  const azioni = [...((e && e.azioni) || []), ...((g && g.azioni) || [])];
  const viste = new Set();
  return { azioni: azioni.filter((a) => { if (!a || viste.has(a)) return false; viste.add(a); return true; }) };
}
// Le cose successe scritte in testa a un messaggio dell'utente, se il tratto le ha già scritte, con le fonti del testo di
// altri che portano: senza, un titolo varrebbe come parola dell'utente (#3462).
function preamboloPerCompattare(m) {
  const { eventi } = preamboli.get(FC().chiave(m)) || {};
  if (!eventi || !eventi.testo) return { testo: '', fonti: [] };
  const daAltri = (ev) => TV().daFuoriDi(ev).some((g) => g.testi.length);
  return { testo: eventi.testo, fonti: (eventi.lista || []).filter(daAltri).map(globalThis.SN_ACTION_LEVELS.fonteDiAccaduto) };
}
// Le cose successe che il modello ha davanti in testa ai messaggi dell'utente da `dal` (ms): quelle già scritte nel
// preambolo più quelle che `componi` ci metterebbe adesso. → { perMessaggio, eventi, saltati } come inTestaAiMessaggi.
async function eventiDavanti({ dal, giorni, incognito }) {
  const lista = messaggiDi(await F().chats({ incognito }));
  const { eventi, perMessaggio: calcolati, saltati } = await inTestaAiMessaggi(lista, { dal, giorni, incognito });
  const perId = new Map(eventi.filter((ev) => ev && ev.id).map((ev) => [ev.id, ev]));
  const perMessaggio = new Map();
  for (const [k, suoi] of calcolati) {
    const memo = preamboli.get(k);
    const scritti = memo && memo.eventi && Array.isArray(memo.eventi.ids) ? memo.eventi.ids.map((i) => perId.get(i)).filter(Boolean) : [];
    perMessaggio.set(k, [...new Set([...scritti, ...suoi])]);
  }
  return { perMessaggio, eventi, saltati };
}
// Quanto pesa, in caratteri, tutto quello che il tratto scrive in testa al messaggio: i ricordi ripescati compresi, che
// da soli valgono più di metà di un turno pesante e il peso del turno deve contarli.
function caratteriPreambolo(m) {
  if (!m || m.riga || m.seguito) return 0;
  const memo = preamboli.get(FC().chiave(m));
  if (!memo) return 0;
  return TV().preambolo({
    eventi: memo.eventi ? memo.eventi.testo : '',
    stato: memo.stato ? memo.stato.testo : '',
    turno: [...(memo.tardive || []).map((x) => x.testo), Array.isArray(memo.ricordi) && memo.ricordi.length ? FC().rendiRicordi(memo.ricordi) : ''].filter(Boolean).join('\n\n'),
  }).length;
}
const diIncognito = (chatId) => chatIncognito.has(chatId);
function ultimaFotografia(incognito = false) {
  const f = fotografie[incognito ? 'incognito' : 'normale'];
  return f ? { testo: f.testo, perCompattare: f.perCompattare, usata: f.usata, epoca: f.epoca } : null;
}
// Dopo una compattazione il tratto riparte dal punto compattato e la parte dell'utente si rifotografa.
function riparti(incognito = false) {
  const lato = incognito ? 'incognito' : 'normale';
  ancore[lato] = null;
  fotografie[lato] = null;
}

module.exports = {
  anticipa, ricordaEsiti, ricordaImmagini, ricordaSchermata, schermataDi, ricordaGiro, fotografa, conFotoInMemoria, dimentica, dimenticaRicordi, dimenticaIncognito, messaggiDelFilo, messaggiDi, componi,
  senzaDomanda, codaDellaScheda, esitiDellaScheda, azzeraAncore, esitiPerCompattare, preamboloPerCompattare, caratteriPreambolo, ultimaFotografia, riparti, vociDiPagine, eventiDa, eventiDavanti, diIncognito, durataMs,
};
globalThis.SN_CONTESTO_FILO = module.exports;
