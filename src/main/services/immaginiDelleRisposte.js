// Le immagini che la chat mette nelle risposte (#2272): trovate sul web (Tavily, Wikimedia Commons) o create da un
// modello. Le scarica e le copia il main, così la pagina mostra solo copie locali e nessun indirizzo scelto dal modello.
// Regole del disegno: src/shared/immaginiRisposta.js. Prove: tests/unit/immaginiDelleRisposte.test.mjs, tests/chat-immagini.spec.mjs.

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { safeFetch } = require('./safe-fetch');
const { tipoImmagine } = require('./iconaScheda');
const Copie = require('./copieIcone');
const Commons = require('./commons');

const { unaRiga, UA } = Commons;
const ATTESA_RICERCA_MS = 8000;
const ATTESA_IMMAGINE_MS = 10000;
const MAX_QUERY = 300;
// Un carosello pieno senza far aspettare: oltre, le immagini non si guardano.
const QUANTE = 10;
const IN_PARALLELO = 5;
// Una foto vera del web sta sotto qualche MB; una creata da un modello può essere più grossa.
const TETTO_WEB = 6 * 1024 * 1024;
const TETTO_CREATA = 16 * 1024 * 1024;
const TETTO_SFONDO = require('./sfondoHome').TETTO_BYTE;
// Oltre questa larghezza una foto si rimpicciolisce prima di copiarla: in chat non si vede più grande.
const LARGHEZZA_MAX = 1280;
if (!globalThis.SN_IMMAGINI_RISPOSTA) require('../../shared/immaginiRisposta.js');
const formatoDaMostrare = (tipo) => Object.prototype.hasOwnProperty.call(globalThis.SN_IMMAGINI_RISPOSTA.FORMATI, tipo);

let contatore = 0;
const nuovoId = (p) => `${p}${++contatore}`;

// Un id dato al modello resta valido finché vive il processo, come le osservazioni che glielo rimettono davanti ai
// turni dopo (in memoria, src/main/services/contestoFilo.js): una foto già mostrata si può rimettere (#2272.1). Le
// copie in incognito (data: URL) no: restano in memoria solo col loro turno.
const MAX_VISTE = 2000;
const viste = new Map();
function ricorda(immagini) {
  for (const i of immagini) {
    if (!Copie.eCopia(i.src)) continue;
    viste.delete(i.id);
    viste.set(i.id, i);
  }
  while (viste.size > MAX_VISTE) viste.delete(viste.keys().next().value);
  return immagini;
}
// Le immagini dei turni passati che si possono ancora mostrare: una copia tolta (la sua chat cancellata) non torna.
function giaViste() {
  const I = globalThis.SN_IMMAGINI_RISPOSTA;
  const out = new Map();
  for (const [id, v] of viste) {
    const nome = Copie.nomeDa(v.src);
    const voce = I && nome && fs.existsSync(path.join(Copie.cartella(), nome)) ? I.voce(v) : null;
    if (voce) out.set(id, { ...voce, id });
  }
  return out;
}

const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (_) { return ''; } };

async function conTempo(ms, fn) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try { return await fn(ac.signal); } finally { clearTimeout(t); }
}

async function cercaTavily(query, chiave) {
  return conTempo(ATTESA_RICERCA_MS, async (signal) => {
    const data = await globalThis.SN_WEB_SEARCH.richiestaTavily({
      query, apiKey: chiave, maxResults: 5, signal, extra: { include_images: true, include_image_descriptions: true },
    });
    return (Array.isArray(data && data.images) ? data.images : []).map((i) => {
      const url = typeof i === 'string' ? i : (i && i.url) || '';
      return { immagine: url, titolo: unaRiga(i && i.description, 200), sito: host(url) };
    }).filter((v) => /^https?:\/\//i.test(v.immagine));
  });
}

async function cercaCommons(query) {
  const trovate = await Commons.cerca(`${query} filetype:bitmap`, { quante: QUANTE, larghezza: 800 });
  return trovate.map(({ ii, titolo }) => ({
    immagine: ii.thumburl || ii.url || '', titolo, sito: Commons.SITO,
    pagina: ii.descriptionurl || '', larghezza: ii.thumbwidth || ii.width, altezza: ii.thumbheight || ii.height,
  })).filter((v) => /^https:\/\//i.test(v.immagine));
}

// I byte di un'immagine del web, se lo è davvero: niente reti di casa (safe-fetch), niente oltre il tetto.
async function scaricaByte(url, tetto, attesa = ATTESA_IMMAGINE_MS) {
  return conTempo(attesa, async (signal) => {
    const res = await dip.scarica(url, { signal, headers: { 'User-Agent': UA, Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8' } });
    if (!res || !res.ok || !res.body) return null;
    if (Number(res.headers.get('content-length')) > tetto) return null;
    const lettore = res.body.getReader();
    const pezzi = [];
    let tot = 0;
    for (;;) {
      const { done, value } = await lettore.read();
      if (done) break;
      tot += value.byteLength;
      if (tot > tetto) { try { await lettore.cancel(); } catch (_) {} return null; }
      pezzi.push(Buffer.from(value));
    }
    return Buffer.concat(pezzi);
  });
}

// Una foto troppo larga diventa una JPEG più piccola; se Electron non c'è (le prove) o non la sa leggere, resta com'è.
function rimpicciolita(buf, tipo) {
  if (!(tipo === 'image/jpeg' || tipo === 'image/png') || buf.length < 400 * 1024) return { buf, tipo };
  try {
    const { nativeImage } = require('electron');
    const img = nativeImage.createFromBuffer(buf);
    const { width } = img.getSize();
    if (!width || width <= LARGHEZZA_MAX) return { buf, tipo };
    return { buf: img.resize({ width: LARGHEZZA_MAX, quality: 'good' }).toJPEG(85), tipo: 'image/jpeg' };
  } catch (_) { return { buf, tipo }; }
}

async function copiaDa(buf, tetto) {
  const tipo = buf ? tipoImmagine(buf) : '';
  if (!formatoDaMostrare(tipo)) return '';
  const r = rimpicciolita(buf, tipo);
  return Copie.conserva(r.buf, { tetto });
}

// Quante cose alla volta, nell'ordine dato: l'ordine dei risultati è quello del motore.
async function inFila(voci, n, fn) {
  const out = new Array(voci.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, voci.length) }, async () => {
    while (i < voci.length) { const k = i++; out[k] = await fn(voci[k]).catch(() => null); }
  }));
  return out;
}

// → { ok, provider, immagini: [{ id, src, titolo, sito, pagina?, larghezza?, altezza? }], reason? }
async function cerca(query, { tavilyKey = '' } = {}) {
  const WS = globalThis.SN_WEB_SEARCH;
  const q = String(query || '').trim().slice(0, MAX_QUERY);
  if (!q) return { ok: false, immagini: [], reason: 'ricerca vuota' };
  const pavimento = WS ? await WS.riservata(query) : 'ricerca non disponibile';
  if (pavimento) return { ok: false, immagini: [], reason: pavimento, pavimento: true };
  let ricerca = null;
  let scarico = null;
  const [daTavily, daCommons] = await Promise.all([
    tavilyKey ? dip.tavily(q, tavilyKey).catch(() => []) : Promise.resolve([]),
    dip.commons(q).catch((e) => { ricerca = e; return []; }),
  ]);
  const candidate = [...daTavily.slice(0, 6), ...daCommons].slice(0, QUANTE + 4);
  const provider = [daTavily.length ? 'tavily' : '', daCommons.length ? 'commons' : ''].filter(Boolean).join('+');
  let arrivate = 0;
  const copiate = await inFila(candidate, IN_PARALLELO, async (v) => {
    const buf = await scaricaByte(v.immagine, TETTO_WEB).catch((e) => { scarico = scarico || e; return null; });
    if (buf) arrivate++;
    const src = await copiaDa(buf, TETTO_WEB);
    return src ? { ...v, src } : null;
  });
  const immagini = ricorda(copiate.filter(Boolean).slice(0, QUANTE).map((v) => ({
    id: nuovoId('i'), src: v.src, titolo: v.titolo, sito: v.sito, originale: v.immagine,
    ...(v.pagina ? { pagina: v.pagina } : {}),
    ...(v.larghezza ? { larghezza: Number(v.larghezza) } : {}), ...(v.altezza ? { altezza: Number(v.altezza) } : {}),
  })));
  WS.annota(q, provider || 'immagini', immagini.length);
  return { ok: immagini.length > 0, provider, immagini, ...(immagini.length ? {} : percheNiente({ trovate: candidate.length, arrivate, ricerca, scarico }, 'nessuna delle immagini trovate si apre')) };
}

// Perché non c'è nessuna immagine. `guasto`: non si è potuto cercare o scaricare, e cambiare parole non serve; dirlo
// come «non trovata» farebbe credere che l'immagine non esista.
function percheNiente({ trovate, provate = trovate, arrivate, ricerca, scarico }, scartate) {
  if (ricerca) return { guasto: true, reason: fraseErrore(ricerca, 'non sono riuscito a cercare le immagini') };
  if (provate && !arrivate) return { guasto: true, reason: fraseErrore(scarico, 'ho trovato delle immagini, ma non sono riuscito a scaricarle') };
  return { reason: trovate ? scartate : 'nessuna immagine trovata' };
}

// La copia di una foto da sfondo resta grande quanto lo schermo: qui non si rimpicciolisce per la chat.
async function copiaGrande(buf) {
  const tipo = tipoImmagine(buf);
  if (!formatoDaMostrare(tipo)) return '';
  if (buf.length <= TETTO_SFONDO) return Copie.conserva(buf, { tetto: TETTO_SFONDO });
  const r = await require('./immagineRidotta').conRiduttore((riduci) => riduci({ buf, tipo }, { lato: globalThis.SN_SFONDO_HOME.LATO_MAX, qualita: 0.88 }));
  return r ? Copie.conserva(r.dato, { tetto: TETTO_SFONDO }) : '';
}

// In chat una foto è una copia ridotta: per lo schermo si riprende intera, dal disco o da dove viene. Se non arriva resta
// la copia di adesso. `v`: { src, … } come la mostra una pagina; quello che Filo ne sa ancora si aggiunge.
async function perSfondo(v) {
  const { id: _id, ...vista } = [...viste.values()].find((x) => x.src === v.src) || {};
  const voce = { ...vista, ...v };
  if (voce.sfondo || voce.generata) return voce;
  const Web = require('./sfondiDalWeb');
  const m = dip.schermo();
  let src = '';
  try {
    if (voce.file) {
      if (!path.isAbsolute(voce.file) || require('./documentRead').percorsoDiRete(voce.file)) return voce;
      const r = await require('./immagineRidotta').conRiduttore((riduci) => riduci({ file: voce.file }, { lato: Math.max(m.larghezza, m.altezza), qualita: 0.88 }));
      if (r) src = await copiaGrande(Buffer.from(r.dato.replace(/^data:[^,]*,/, ''), 'base64'));
    } else if (voce.originale) {
      for (const u of Web.piuGrandi(voce.originale, m)) {
        const buf = await scaricaByte(u, Web.TETTO_SCARICA, Web.ATTESA_FOTO_MS).catch(() => null);
        src = buf ? await copiaGrande(buf) : '';
        if (src) break;
      }
    }
  } catch (_) {}
  return src ? { ...voce, src, sfondo: true } : voce;
}

// Le foto per lo sfondo (#3498): grandi almeno quanto lo schermo, con autore e licenza dove si sanno.
// `prima(voce)` parte appena la prima è pronta. → come `cerca`, con `piccole` se c'erano solo immagini troppo piccole.
async function cercaSfondi(query, { tavilyKey = '', quante = globalThis.SN_SFONDO_HOME.QUANTE, prima = null } = {}) {
  const WS = globalThis.SN_WEB_SEARCH;
  const q = String(query || '').trim().slice(0, MAX_QUERY);
  if (!q) return { ok: false, immagini: [], reason: 'ricerca vuota' };
  const pavimento = WS ? await WS.riservata(query) : 'ricerca non disponibile';
  if (pavimento) return { ok: false, immagini: [], reason: pavimento, pavimento: true };
  const Web = require('./sfondiDalWeb');
  const dimensioni = (buf) => {
    const m = globalThis.SN_MISURE_IMMAGINE.di(buf);
    return { larghezza: m ? m.w : 0, altezza: m ? m.h : 0 };
  };
  const misura = dip.schermo();
  const gia = new Set([...viste.values()].map((v) => v.originale).filter(Boolean));
  const finita = (v) => ricorda([{
    id: nuovoId('i'), src: v.src, titolo: v.titolo, sito: v.sito, originale: v.immagine, sfondo: true,
    ...(v.pagina ? { pagina: v.pagina } : {}), ...(v.autore ? { autore: v.autore } : {}), ...(v.licenza ? { licenza: v.licenza } : {}),
    larghezza: Number(v.larghezza), altezza: Number(v.altezza),
  }])[0];
  let provider = '';
  const conNome = (nome, fn) => async () => { const l = await fn(); if (l.length) provider = [provider, nome].filter(Boolean).join('+'); return l; };
  const { voci, ...conto } = await Web.raccogli([
    { cerca: conNome('commons', () => dip.commonsSfondi(q, misura)) },
    ...(tavilyKey ? [{ cerca: conNome('tavily', () => dip.tavily(q, tavilyKey)), daMisurare: dimensioni }] : []),
  ], {
    quante, misura, gia, prima,
    scarica: (url) => scaricaByte(url, Web.TETTO_SCARICA, Web.ATTESA_FOTO_MS),
    copia: async (v, buf) => { const src = await copiaGrande(buf); return src ? finita({ ...v, src }) : null; },
  });
  WS.annota(q, provider || 'immagini', voci.length);
  return {
    ok: voci.length > 0, provider, immagini: voci,
    ...(voci.length ? {} : percheNiente(conto, 'nessuna immagine abbastanza grande per lo schermo')),
  };
}

// Molto oltre qualsiasi descrizione vera: chi la supera ha incollato un documento, e lo si dice invece di tagliarlo.
const DESCRIZIONE_MAX = 20000;
const NON_DISEGNATA = 'non sono riuscito a disegnarla';

// Il perché di un disegno mancato, come lo legge l'utente: i codici e il testo del servizio restano nei log. Dove l'utente
// può rimediare la frase è quella della chat (SN_CHAT_ERRORS), che dice il motivo e la pagina.
function fraseErrore(e, NON_RIUSCITA = NON_DISEGNATA) {
  const W = globalThis.SN_WALLET;
  const CE = globalThis.SN_CHAT_ERRORS;
  if (e && e.code === 'LIMIT_REACHED') return unaRiga(e.message, 400);
  if (W && W.isTettoRaggiunto(e)) return e.userMessage || W.tettoRaggiuntoMessage({ usingOwnKey: e.keySource === 'own' });
  if (W && W.isModerationBlock(String((e && e.message) || ''))) {
    return `${NON_RIUSCITA}: chi fa il modello ha rifiutato questa richiesta. Prova a descriverla in un altro modo.`;
  }
  if (e && e.code === 'ATTESA_IMMAGINE') return `${NON_RIUSCITA}: il modello non ha finito in tempo.`;
  if (CE && (CE.isTransientNetwork(e) || CE.haFraseSua(e))) return CE.friendly(e);
  return `${NON_RIUSCITA}.`;
}

// Ogni disegno si paga: oltre questi in una volta se ne chiedono altri, e chi ne voleva di più lo legge.
const DISEGNI_AL_MASSIMO = 4;

// `sfondo`: a 2K, intera, nella proporzione dello schermo. `quante`: disegni diversi della stessa descrizione, insieme.
// → { ok, immagini: [{ id, src, titolo, generata: true }], chieste? (oltre il massimo), testo?, reason?, riprova?, costEur? }
async function genera(descrizione, { settings, gate, proporzioni = '', sfondo = false, quante = 1, prima = null } = {}) {
  const prompt = String(descrizione || '').trim();
  if (!prompt) return { ok: false, immagini: [], reason: 'descrizione vuota' };
  const s = settings || {};
  if (s.creaImmagini && s.creaImmagini.enabled === false) return { ok: false, immagini: [], spenta: true, reason: 'la creazione di immagini è spenta nelle Preferenze' };
  if (prompt.length > DESCRIZIONE_MAX) {
    const it = (n) => n.toLocaleString('it-IT', { useGrouping: true });
    return { ok: false, immagini: [], reason: `la descrizione è di ${it(prompt.length)} caratteri, e il massimo è ${it(DESCRIZIONE_MAX)}` };
  }
  const C = globalThis.SN_CONST;
  if (!C.canServeAction(s, C.ACTIONS.IMAGE_GEN)) {
    return { ok: false, immagini: [], senzaModello: true, reason: 'nessun modello che crea immagini è impostato' };
  }
  const IM = globalThis.SN_IMMAGINI_MODELLI;
  const misura = sfondo ? dip.schermo() : null;
  const forma = proporzioni || (misura ? IM.proporzioneDi(misura.larghezza, misura.altezza) : '');
  const titolo = unaRiga(prompt, 200);
  const immagini = [];
  let avviata = null;
  const disegna = async () => {
    const r = await gate.complete({
      action: C.ACTIONS.IMAGE_GEN, messages: [{ role: 'user', content: prompt }], modalities: ['image', 'text'],
      ...(forma ? { proporzioni: forma } : {}), ...(sfondo ? { risoluzione: IM.RISOLUZIONE_SFONDO } : {}),
    });
    for (const u of (r && Array.isArray(r.images)) ? r.images.slice(0, sfondo ? 1 : 4) : []) {
      const buf = Buffer.from(String(u).replace(/^data:[^,]*;base64,/i, ''), 'base64');
      const src = await (sfondo ? copiaGrande(buf) : copiaDa(buf, TETTO_CREATA)).catch(() => '');
      if (!src) continue;
      const v = ricorda([{ id: nuovoId('g'), src, titolo, generata: true, ...(sfondo ? { sfondo: true } : {}) }])[0];
      immagini.push(v);
      if (immagini.length === 1 && prima) avviata = prima(v);
    }
    return r;
  };
  const chieste = Math.max(1, Math.round(Number(quante)) || 1);
  const esiti = await Promise.allSettled(Array.from({ length: Math.min(DISEGNI_AL_MASSIMO, chieste) }, disegna));
  await avviata;
  const fallite = esiti.filter((e) => e.status === 'rejected').map((e) => e.reason);
  for (const e of fallite) console.warn('[Filo] immagine non creata:', (e && e.message) || e);
  if (fallite.length === esiti.length) {
    const CE = globalThis.SN_CHAT_ERRORS;
    return { ok: false, immagini: [], riprova: !CE || CE.riprovareServe(fallite[0]), reason: fraseErrore(fallite[0]) };
  }
  const riuscite = esiti.filter((e) => e.status === 'fulfilled').map((e) => e.value);
  const testo = riuscite.map((r) => r && r.text).find(Boolean);
  return {
    ok: immagini.length > 0, immagini, costEur: riuscite.reduce((n, r) => n + (Number(r && r.costEur) || 0), 0),
    ...(immagini.length ? {} : { riprova: true, reason: `${NON_DISEGNATA}.` }),
    ...(fallite.length && immagini.length ? { mancate: fallite.length } : {}),
    ...(chieste > DISEGNI_AL_MASSIMO ? { chieste, massimo: DISEGNI_AL_MASSIMO } : {}),
    ...(testo ? { testo: unaRiga(testo, 600) } : {}),
  };
}

// Le prove sostituiscono rete e motori: qui sotto ci sono quelli veri.
const dip = {
  scarica: safeFetch, tavily: cercaTavily, commons: cercaCommons,
  commonsSfondi: (q, misura) => require('./sfondiDalWeb').commons(q, misura), schermo: () => require('./sfondiDalWeb').schermo(),
};

// Le copie che le chat nominano restano; quelle di una chat cancellata se ne vanno.
function registraCopie() {
  Copie.usaCopie('immagini-chat', async () => {
    const FC = globalThis.SN_FILO_CHATS;
    const I = globalThis.SN_IMMAGINI_RISPOSTA;
    if (!FC || !I) throw new Error('chat non pronte');
    const chats = await FC.list({ nascoste: true });
    return chats.flatMap((c) => I.copieDi(c && c.messages));
  });
}
registraCopie();

module.exports = { cerca, cercaSfondi, perSfondo, genera, giaViste, ricorda, nuovoId, copiaGrande, fraseErrore, _dip: dip, TETTO_WEB, TETTO_CREATA, QUANTE };
if (process.env.NODE_ENV === 'test') globalThis.__filoImmaginiDelleRisposte = module.exports;
