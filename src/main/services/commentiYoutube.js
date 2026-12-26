// Tutti i commenti di un video o di uno Short di YouTube, risposte comprese (#3063): le pagine che il sito chiede mentre
// si scorre, chieste in fila coi loro gettoni. Non sceglie cosa ne legge il modello (lo fa commentiTutti.js).
// Prove: tests/unit/commentiYoutube.test.mjs e tests/commenti-tutti.spec.mjs.

'use strict';

const { estraiJson, chiamataInterna, ORIGINE } = require('./trascrizioneYoutube');
require('../../shared/commentiRaccolta.js');

// Uno Short da 1.731 commenti sono ~50 pagine più le risposte: il tetto lascia fuori solo i video con decine di migliaia.
const { MAX_COMMENTI } = globalThis.SN_COMMENTI_RACCOLTA;
const TEMPO_MS = 120000;
const INSIEME = 6;
const TENTATIVI = 4;

const pausa = (ms) => new Promise((r) => { setTimeout(r, ms); });

// Tutti i valori della proprietà `nome`, ovunque stiano: YouTube sposta spesso i contenitori, molto meno i nomi.
function trova(radice, nome) {
  const out = [];
  const pila = [radice];
  while (pila.length) {
    const x = pila.pop();
    if (!x || typeof x !== 'object') continue;
    if (Array.isArray(x)) { for (let i = x.length - 1; i >= 0; i--) pila.push(x[i]); continue; }
    if (Object.prototype.hasOwnProperty.call(x, nome)) out.push(x[nome]);
    const chiavi = Object.keys(x);
    for (let i = chiavi.length - 1; i >= 0; i--) if (chiavi[i] !== nome) pila.push(x[chiavi[i]]);
  }
  return out;
}

const testoDi = (t) => {
  if (typeof t === 'string') return t;
  if (!t || typeof t !== 'object') return '';
  if (typeof t.simpleText === 'string') return t.simpleText;
  if (typeof t.content === 'string') return t.content;
  return Array.isArray(t.runs) ? t.runs.map((r) => (r && typeof r.text === 'string' ? r.text : '')).join('') : '';
};

function gettone(nodo) {
  const c = trova(nodo, 'continuationCommand').find((x) => x && typeof x.token === 'string' && x.token);
  return c ? c.token : '';
}

const gettoneDiSeguito = (nodo) => trova(nodo, 'continuationItemRenderer').map(gettone).find(Boolean) || '';

// Il gettone della sezione dei commenti: sotto il video, o nel pannello che apre lo Short. L'intestazione del pannello
// ha anche quelli dell'ordinamento («Più recenti»), che non sono il seguito.
function gettoneIniziale(dati) {
  for (const s of trova(dati, 'itemSectionRenderer')) {
    if (s && /comment/i.test(`${s.sectionIdentifier || ''} ${s.targetId || ''}`)) {
      const t = gettoneDiSeguito(s);
      if (t) return t;
    }
  }
  for (const p of trova(dati, 'engagementPanelSectionListRenderer')) {
    if (p && /comment/i.test(`${p.panelIdentifier || ''} ${p.targetId || ''}`)) {
      const t = gettoneDiSeguito(p.content);
      if (t) return t;
    }
  }
  return '';
}

// Una risposta dell'endpoint → `{ voci: [{ c, seguito }], altra, totale }`: `seguito` porta alle risposte di quel
// commento, `altra` alla pagina dopo. Il testo sta in un elenco a parte (formato nuovo) o nel commento (vecchio).
function leggiPagina(dati) {
  const entita = new Map();
  for (const p of trova(dati, 'commentEntityPayload')) if (p && p.key) entita.set(p.key, p);
  const daEntita = (vm) => {
    const v = vm && vm.commentViewModel ? vm.commentViewModel : vm;
    const e = v && entita.get(v.commentKey);
    if (!e) return null;
    const pr = e.properties || {};
    const tb = e.toolbar || {};
    return {
      id: String(pr.commentId || v.commentId || ''), autore: String((e.author && e.author.displayName) || ''), testo: testoDi(pr.content),
      voti: testoDi(tb.likeCountNotliked).trim(), quando: String(pr.publishedTime || ''),
    };
  };
  const daVecchio = (r) => (r ? {
    id: String(r.commentId || ''), autore: testoDi(r.authorText), testo: testoDi(r.contentText),
    voti: testoDi(r.voteCount).trim(), quando: testoDi(r.publishedTimeText),
  } : null);

  const esito = { voci: [], altra: '', totale: '' };
  const elenchi = [...trova(dati, 'reloadContinuationItemsCommand'), ...trova(dati, 'appendContinuationItemsAction')];
  for (const el of elenchi) {
    for (const v of (el && Array.isArray(el.continuationItems) ? el.continuationItems : [])) {
      if (!v || typeof v !== 'object') continue;
      if (v.commentsHeaderRenderer) {
        esito.totale = testoDi(v.commentsHeaderRenderer.countText) || testoDi(v.commentsHeaderRenderer.commentsCount) || esito.totale;
      } else if (v.commentThreadRenderer) {
        const th = v.commentThreadRenderer;
        const c = daEntita(th.commentViewModel) || daVecchio(th.comment && th.comment.commentRenderer);
        if (c) esito.voci.push({ c, seguito: gettone(th.replies) });
      } else if (v.commentViewModel || v.commentRenderer) {
        const c = daEntita(v.commentViewModel) || daVecchio(v.commentRenderer);
        if (c) esito.voci.push({ c, seguito: '' });
      } else if (v.continuationItemRenderer) esito.altra = gettone(v.continuationItemRenderer) || esito.altra;
    }
  }
  return esito;
}

/**
 * I commenti del video `id`. `scarica(url, { metodo, corpo, anonima })` → `{ ok, stato, testo }`, come per la trascrizione.
 * → `{ commenti, totale, titolo, completo, motivo }`, o `{ errore }` se non ne arriva nessuno.
 */
async function raccogli(scarica, id, { anonima = false, avanzamento = null, segnale = null, tempo = TEMPO_MS, massimo = MAX_COMMENTI, attesa = 1000 } = {}) {
  const fine = Date.now() + tempo;
  const finita = () => Date.now() > fine || !!(segnale && segnale.aborted);
  const pagina = await scarica(`${ORIGINE}/watch?v=${id}`, { anonima });
  const html = pagina && pagina.ok ? String(pagina.testo || '') : '';
  const interna = chiamataInterna(html);
  let insieme = INSIEME;

  // Un rifiuto per troppe richieste rallenta tutta la raccolta, non solo quella rifiutata.
  const chiedi = async (corpo) => {
    for (let n = 0; n < TENTATIVI; n++) {
      if (n) await pausa(attesa * 2 ** (n - 1));
      if (n && finita()) return null;
      const r = await scarica(interna.indirizzo('next'), { metodo: 'POST', anonima, corpo: JSON.stringify({ context: interna.contesto, ...corpo }) });
      if (r && r.ok) { try { return JSON.parse(r.testo); } catch (_) { return null; } }
      if (r && r.stato && r.stato !== 429 && r.stato < 500) return null;
      if (r && r.stato === 429) insieme = Math.max(1, Math.floor(insieme / 2));
    }
    return null;
  };

  const dati = estraiJson(html, 'ytInitialData');
  let inizio = gettoneIniziale(dati);
  if (!inizio) {
    const primo = await chiedi({ videoId: id });
    if (!primo) return { errore: 'YouTube non ha risposto alla richiesta dei commenti' };
    inizio = gettoneIniziale(primo);
    if (!inizio) return { errore: 'YouTube non dà commenti per questo video: sono disattivati, o il video non è disponibile' };
  }

  const radice = [];
  const visti = new Set();
  const gettoni = new Set([inizio]);
  const coda = [{ token: inizio, dest: radice, risposta: false }];
  let totale = '';
  let mancate = 0;
  let pieno = false;
  let arrivate = 0;

  const metti = (token, dest, risposta) => {
    if (!token || gettoni.has(token)) return;
    gettoni.add(token);
    // Le pagine principali vanno in fila una dietro l'altra: passano davanti, così le risposte riempiono le attese.
    if (risposta) coda.push({ token, dest, risposta }); else coda.unshift({ token, dest, risposta });
  };
  const prendi = async ({ token, dest, risposta }) => {
    const d = await chiedi({ continuation: token });
    if (!d) { mancate++; return; }
    arrivate++;
    const p = leggiPagina(d);
    if (p.totale && !totale) totale = p.totale;
    for (const { c, seguito } of p.voci) {
      if (!c.testo.trim() || (c.id && visti.has(c.id))) continue;
      if (visti.size >= massimo) { pieno = true; break; }
      visti.add(c.id || `senza-id-${visti.size}`);
      const nodo = { c: { autore: c.autore, testo: c.testo, voti: c.voti, quando: c.quando, risposta }, sotto: [] };
      dest.push(nodo);
      metti(seguito, nodo.sotto, true);
    }
    metti(p.altra, dest, risposta);
    if (avanzamento) avanzamento(visti.size, totale);
  };

  const fermato = new Promise((r) => { if (segnale) segnale.addEventListener('abort', r, { once: true }); });
  const inVolo = new Set();
  while ((coda.length || inVolo.size) && !pieno && !finita()) {
    while (coda.length && inVolo.size < insieme) {
      const p = prendi(coda.shift()).finally(() => inVolo.delete(p));
      inVolo.add(p);
    }
    let sveglia;
    await Promise.race([...inVolo, fermato, new Promise((r) => { sveglia = setTimeout(r, Math.max(0, fine - Date.now()) + 1); })]).finally(() => clearTimeout(sveglia));
  }
  const fermata = coda.length > 0 || inVolo.size > 0;

  const commenti = [];
  const stendi = (nodi) => { for (const n of nodi) { commenti.push(n.c); stendi(n.sotto); } };
  stendi(radice);
  if (!commenti.length && !arrivate) return { errore: 'YouTube non ha consegnato i commenti' };
  const motivo = pieno ? `mi sono fermato a ${massimo} commenti`
    : fermata ? (segnale && segnale.aborted ? 'la raccolta è stata interrotta' : 'il tempo per raccoglierli è finito')
      : mancate ? 'YouTube non ha consegnato alcune pagine di commenti' : '';
  const lettore = estraiJson(html, 'ytInitialPlayerResponse');
  const titolo = testoDi(lettore && lettore.videoDetails && lettore.videoDetails.title);
  return { commenti, totale, titolo, completo: !motivo, motivo };
}

module.exports = { raccogli, leggiPagina, gettoneIniziale, MAX_COMMENTI };
