// La mappa prova → file (#2502): dalle registrazioni della suite (src/main/copertura.js, scripts/lib/copertura-prove.mjs)
// alla tabella pubblicata, e dalla tabella e da un diff agli spec da lanciare, dal più specifico al più largo. PURO:
// i file li legge chi chiama, salvo per tradurre gli indirizzi registrati (indirizzi-prove.mjs).

import { gzipSync, gunzipSync } from 'node:zlib';
import { chiLegge, nomiNominati } from './chiLegge.mjs';
import { iniziDiRiga, rigaDi, traduttore } from './indirizzi-prove.mjs';

export const VERSIONE_MAPPA = 1;
export const SEGNO_RIGA = '[mappa-prove]';
const PEZZO = 8000;
// Una funzione che eseguono più prove di così (l'avvio, la barra) non ne sceglie nessuna: non dice chi la prova, e a un
// ritocco all'avvio, 3 minuti di prove sue, aggiungerebbe fino al tempo massimo prove prese a caso dalla suite.
export const SOGLIA_TROPPE = 200;
// La chiave di una voce che nominano più prove di così (`id`, `testo`) è una parola comune: non dice chi prova la voce.
const NOME_COMUNE = 25;

/**
 * Le registrazioni di una parte della suite, una per prova: i lanci della stessa prova (un'app per caso, main e
 * pagine) diventano un record solo, con gli indirizzi già portati ai file del repo. Restano offset: le righe le fa
 * costruisciMappa, coi sorgenti del commit provato.
 */
export function unisciRegistrazioni(registrazioni, root) {
  const traduci = traduttore(root);
  const perProva = new Map();
  for (const reg of registrazioni || []) {
    const prova = String(reg?.prova || '');
    let file = perProva.get(prova);
    if (!file) perProva.set(prova, (file = new Map()));
    const metti = (rel, intervalli) => {
      let set = file.get(rel);
      if (!set) file.set(rel, (set = new Set()));
      for (const [da, a] of intervalli || []) set.add(`${da}:${a}`);
    };
    for (const [u, iv] of Object.entries(reg?.indirizzi || {})) for (const [rel, suoi] of traduci(u, iv)) metti(rel, suoi);
  }
  return [...perProva].map(([prova, file]) => ({
    prova,
    file: Object.fromEntries([...file].map(([rel, set]) => [rel, [...set].map((k) => k.split(':').map(Number))])),
  }));
}

/** I millisecondi di ogni spec (tests/<nome>.spec.mjs) dal JSON di Playwright: l'ultimo tentativo di ogni caso. */
export function durateDaRapporto(rapporto) {
  const out = new Map();
  const giro = (suite, file) => {
    const f = suite.file || file;
    for (const spec of suite.specs || []) {
      for (const t of spec.tests || []) {
        const r = (t.results || [])[Math.max(0, (t.results || []).length - 1)];
        if (!r || !f) continue;
        const chiave = `tests/${String(f).replace(/\\/g, '/').replace(/^tests\//, '')}`;
        out.set(chiave, (out.get(chiave) || 0) + (Number(r.duration) || 0));
      }
    }
    for (const s of suite.suites || []) giro(s, f);
  };
  for (const s of rapporto?.suites || []) giro(s, s.file);
  return out;
}

/**
 * La tabella da registrazioni [{ prova, processo, file?: {rel: [[da,a]…]}, indirizzi?: {url: [[da,a]…]} }]
 * (`file` è la forma di `unisciRegistrazioni`, `indirizzi` quella dei processi). Un indirizzo senza intervalli è un
 * file servito alla pagina (un foglio di stile, un HTML): lo carica chi l'ha chiesto. `sorgente(rel)` dà il testo del
 * file al commit provato (null se non c'è). Le funzioni passano da offset a righe; gli insiemi di spec uguali si
 * scrivono una volta. Le registrazioni senza prova si contano e basta.
 */
export function costruisciMappa({ registrazioni, sorgente, root, durate = new Map(), commit = '', corsa = '' }) {
  const traduci = traduttore(root);
  const prove = [];
  const indiceProva = new Map();
  const perFile = new Map();
  const caricati = new Map();
  const inizi = new Map();
  let senzaProva = 0;
  const idProva = (p) => {
    if (!indiceProva.has(p)) { indiceProva.set(p, prove.length); prove.push(p); }
    return indiceProva.get(p);
  };
  const aggiungi = (rel, intervalli, p) => {
    if (!inizi.has(rel)) { const t = sorgente(rel); inizi.set(rel, t == null ? null : iniziDiRiga(t)); }
    const righe = inizi.get(rel);
    if (!righe) return;
    let funzioni = perFile.get(rel);
    if (!funzioni) perFile.set(rel, (funzioni = new Map()));
    let chiCarica = caricati.get(rel);
    if (!chiCarica) caricati.set(rel, (chiCarica = new Set()));
    chiCarica.add(p);
    for (const [da, a] of intervalli || []) {
      const chiave = `${rigaDi(righe, da)}:${rigaDi(righe, Math.max(da, a - 1))}`;
      let chi = funzioni.get(chiave);
      if (!chi) funzioni.set(chiave, (chi = new Set()));
      chi.add(p);
    }
  };
  for (const reg of registrazioni || []) {
    const nome = String(reg?.prova || '').replace(/\\/g, '/');
    if (!/^tests\/.+\.spec\.(?:m?js)$/.test(nome)) { senzaProva += 1; continue; }
    const p = idProva(nome);
    for (const [rel, iv] of Object.entries(reg.file || {})) if (rel.startsWith('src/')) aggiungi(rel, iv, p);
    for (const [u, iv] of Object.entries(reg.indirizzi || {})) for (const [rel, suoi] of traduci(u, iv)) aggiungi(rel, suoi, p);
  }
  const insiemi = [];
  const indiceInsieme = new Map();
  const idInsieme = (set) => {
    const elenco = [...set].sort((a, b) => a - b);
    const k = elenco.join(',');
    if (!indiceInsieme.has(k)) { indiceInsieme.set(k, insiemi.length); insiemi.push(elenco); }
    return indiceInsieme.get(k);
  };
  const file = {};
  for (const rel of [...perFile.keys()].sort()) {
    const tutte = caricati.get(rel);
    const funzioni = [];
    for (const [k, chi] of perFile.get(rel)) {
      const [da, a] = k.split(':').map(Number);
      funzioni.push([da, a, idInsieme(chi)]);
    }
    funzioni.sort((x, y) => x[0] - y[0] || y[1] - x[1]);
    file[rel] = { carico: idInsieme(tutte), funzioni };
  }
  return {
    versione: VERSIONE_MAPPA,
    commit,
    corsa,
    prove: prove.map((spec) => ({ spec, ms: Math.round(durate.get(spec) || 0) })),
    insiemi,
    file,
    senzaProva,
  };
}

// Il codice che gira solo nelle pagine (src/content/ no: qualche suo modulo lo carica anche il main).
const NELLE_PAGINE = [['src/pages/', 'le pagine di Filo'], ['src/renderer/', 'la barra'], ['src/preload/page-preload.js', 'i siti']];

/**
 * Cosa manca a una mappa appena fatta, in frasi: le parti della suite senza registrazioni, e le pagine dove nessuna prova
 * risulta aver eseguito niente, cioè un aggancio rotto. La scelta ripiega da sola sulle aree: senza dirlo, nessuno lo sa.
 */
export function mancanzeDellaMappa(mappa, { attese = 0, arrivate = [] } = {}) {
  const out = [];
  const parti = [...Array(attese)].map((_, i) => i + 1).filter((k) => !arrivate.includes(k));
  if (parti.length) out.push(`ci sono le registrazioni di ${attese - parti.length} parti della suite su ${attese} (senza: ${parti.join(', ')})`);
  const conosciuti = Object.entries(mappa.file).filter(([, f]) => f.funzioni.length).map(([rel]) => rel);
  const mute = NELLE_PAGINE.filter(([da]) => !conosciuti.some((rel) => rel.startsWith(da))).map(([, nome]) => nome);
  if (mute.length) out.push(`nessuna funzione registrata dentro ${mute.join(', ')}: la registrazione delle pagine è rotta`);
  return out;
}

/** La tabella come righe di registro: gzip, base64, a pezzi numerati. */
export function righeDellaMappa(mappa) {
  const b = gzipSync(Buffer.from(JSON.stringify(mappa))).toString('base64');
  const n = Math.max(1, Math.ceil(b.length / PEZZO));
  const out = [];
  for (let i = 0; i < n; i += 1) out.push(`${SEGNO_RIGA} ${i + 1}/${n} ${b.slice(i * PEZZO, (i + 1) * PEZZO)}`);
  return out;
}

/** Dal registro (anche coi tempi di GitHub davanti) alla tabella, o un errore che dice cosa manca. */
export function mappaDaRegistro(testo) {
  const pezzi = new Map();
  let totale = 0;
  for (const riga of String(testo || '').split('\n')) {
    const i = riga.indexOf(SEGNO_RIGA);
    if (i < 0) continue;
    const m = riga.slice(i + SEGNO_RIGA.length).trim().match(/^(\d+)\/(\d+) (\S+)$/);
    if (!m) continue;
    totale = Number(m[2]);
    pezzi.set(Number(m[1]), m[3]);
  }
  if (!totale) return { errore: 'nel registro non c\'è nessuna riga della mappa' };
  for (let i = 1; i <= totale; i += 1) if (!pezzi.has(i)) return { errore: `manca il pezzo ${i} di ${totale}` };
  let mappa;
  try {
    mappa = JSON.parse(gunzipSync(Buffer.from([...Array(totale)].map((_, i) => pezzi.get(i + 1)).join(''), 'base64')).toString('utf8'));
  } catch (e) { return { errore: `la mappa non si legge: ${e.message}` }; }
  if (mappa?.versione !== VERSIONE_MAPPA) return { errore: `mappa di versione ${mappa?.versione}, questo strumento legge la ${VERSIONE_MAPPA}` };
  return { mappa };
}

/**
 * I blocchi di un `git diff -U0`: per file (percorso di prima) le righe toccate, nella numerazione di prima.
 * File nuovi in `nuovi` (anche il nome nuovo di uno spostato), tolti in `tolti`; `spostati`: percorso di prima → di adesso;
 * `oggetti`: percorso di prima → l'oggetto git del file dopo il cambio.
 */
export function blocchiDelDiff(testo) {
  const file = new Map();
  const oggetti = new Map();
  let oggetto = '';
  const nuovi = new Set();
  const tolti = new Set();
  const spostati = new Map();
  let prima = null;
  let dopo = null;
  for (const riga of String(testo || '').split('\n')) {
    if (riga.startsWith('diff --git ')) { prima = null; dopo = null; oggetto = ''; continue; }
    if (riga.startsWith('index ')) { oggetto = riga.match(/^index [0-9a-f]+\.\.([0-9a-f]+)/)?.[1] || ''; continue; }
    if (riga.startsWith('--- ')) { prima = riga === '--- /dev/null' ? null : riga.slice(4).replace(/^a\//, '').replace(/\t.*$/, ''); continue; }
    if (riga.startsWith('+++ ')) {
      dopo = riga === '+++ /dev/null' ? null : riga.slice(4).replace(/^b\//, '').replace(/\t.*$/, '');
      if (dopo && dopo !== prima) nuovi.add(dopo);
      if (prima && !dopo) tolti.add(prima);
      if (prima && dopo && dopo !== prima) spostati.set(prima, dopo);
      if (prima && dopo) oggetti.set(prima, oggetto);
      if (prima && !file.has(prima)) file.set(prima, []);
      continue;
    }
    const m = riga.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
    if (m && prima) {
      const da = Number(m[1]);
      const n = m[2] === undefined ? 1 : Number(m[2]);
      file.get(prima).push({ da, n, nuovoDa: Number(m[3]), nuovoN: m[4] === undefined ? 1 : Number(m[4]) });
    }
  }
  return { file, nuovi: [...nuovi], tolti: [...tolti], spostati, oggetti };
}

/** Le righe (numerazione di prima) che un blocco tocca; un'aggiunta pura cade fra due, e non ne cambia nessuna: `6.5`. */
export function righeDelBlocco(b) {
  return b.n > 0 ? [...Array(b.n)].map((_, i) => b.da + i) : [b.da + 0.5];
}

/**
 * Riporta la riga `r` di un file nella numerazione di prima di `blocchi` (il diff dal commit della mappa al file di
 * adesso): una riga dentro un cambio va al suo inizio, una dopo si sposta di quanto il diff ha aggiunto o tolto.
 */
export function rigaSullaMappa(r, blocchi) {
  if (!Number.isInteger(r)) return rigaSullaMappa(Math.floor(r), blocchi) + 0.5;
  let scarto = 0;
  for (const b of blocchi || []) {
    const fine = b.nuovoDa + Math.max(b.nuovoN, 1) - 1;
    if (b.nuovoN === 0 ? r <= b.nuovoDa : r < b.nuovoDa) break;
    if (b.nuovoN > 0 && r <= fine) return b.da + Math.min(r - b.nuovoDa, Math.max(b.n - 1, 0));
    // Un lato vuoto conta dalla riga dopo quella che git nomina.
    scarto = (b.da + b.n + (b.n === 0 ? 1 : 0)) - (b.nuovoDa + b.nuovoN + (b.nuovoN === 0 ? 1 : 0));
  }
  return r + scarto;
}

/**
 * Gli spec che passano dalle righe cambiate. `cambi`: Map file → righe nella numerazione della mappa, o null per il
 * file intero, cioè tutte le sue funzioni. Ogni riga prende la funzione più stretta che la contiene fra quelle eseguite:
 * `funzione` se è una funzione vera, `larga` se la eseguono più di SOGLIA_TROPPE spec, `file` se è solo il caricamento
 * del modulo. Con `sorgente(rel)` (il testo al commit della mappa) una riga fuori dalle funzioni vale anche per le
 * funzioni che leggono i nomi che dichiara, tolti quelli rimasti uguali in `adesso(rel)` (chiLegge). Uno spec non
 * specifico vale lo stesso (`nome`) se nomina la cosa cambiata, col nome del file (`omonime(rel)`: spec → quanto è suo)
 * o con la chiave della voce nel testo.
 * `nome`, `stretto` e `peso` servono all'ordine (piuVicine). `senzaProve`: i file che nessuna prova carica.
 */
export function proveDelCambio(mappa, cambi, { sorgente = null, adesso = undefined, omonime = () => new Map() } = {}) {
  const punti = new Map();
  const nominano = new Map();
  const senzaProve = [];
  const nomiDellaProva = new Map();
  const nomina = (p, k) => {
    if (!nomiDellaProva.has(p)) nomiDellaProva.set(p, nomiNominati(sorgente(mappa.prove[p].spec)));
    return nomiDellaProva.get(p).has(k);
  };
  const dai = (insieme, livello, rel) => {
    const chi = mappa.insiemi[insieme] || [];
    for (const p of chi) {
      const v = punti.get(p) || { livello: 'file', stretto: 0, peso: 0, file: new Set() };
      if (ORDINE[livello] < ORDINE[v.livello]) v.livello = livello;
      if (livello === 'funzione') v.stretto = Math.max(v.stretto, 1 / chi.length);
      v.peso += 1 / chi.length;
      v.file.add(rel);
      punti.set(p, v);
    }
  };
  const interi = new Map();
  // Il modulo intero, o l'IIFE che lo avvolge, gira a ogni caricamento: vale come il file, non come una funzione.
  const vera = (rel, [da, a]) => {
    if (!interi.has(rel)) interi.set(rel, mappa.file[rel].funzioni.reduce((m, x) => Math.max(m, x[1]), 1));
    return a - da + 1 < 0.9 * interi.get(rel);
  };
  const livelloDi = (insieme) => (mappa.insiemi[insieme].length > SOGLIA_TROPPE ? 'larga' : 'funzione');
  const funzioneDi = (rel, r) => {
    const { funzioni } = mappa.file[rel];
    let meglio = null;
    for (const x of funzioni) {
      if (x[0] > r) break;
      if (x[1] >= r && (!meglio || x[1] - x[0] < meglio[1] - meglio[0])) meglio = x;
    }
    return { meglio, vera: Boolean(meglio) && vera(rel, meglio) };
  };
  for (const [rel, righe] of cambi) {
    const f = mappa.file[rel];
    if (!f) { senzaProve.push(rel); continue; }
    if (!righe) {
      dai(f.carico, 'file', rel);
      for (const x of f.funzioni) if (vera(rel, x)) dai(x[2], livelloDi(x[2]), rel);
      continue;
    }
    const { lette, chiavi } = sorgente ? chiLegge({ rel, righe, file: Object.keys(mappa.file), sorgente, adesso, dentro: (g, r) => funzioneDi(g, r).vera }) : { lette: [], chiavi: [] };
    const prese = new Set();
    for (const [g, r] of [...righe.map((x) => [rel, x]), ...lette]) {
      const { meglio, vera: eseguita } = funzioneDi(g, r);
      // Chi carica un altro file che legge il nome non passa per forza da lui: conta solo chi esegue la funzione.
      if (g !== rel && !eseguita) continue;
      const chiave = `${g}:${meglio ? `${meglio[0]}:${meglio[1]}` : 'carico'}`;
      if (prese.has(chiave)) continue;
      prese.add(chiave);
      const insieme = meglio ? meglio[2] : f.carico;
      dai(insieme, eseguita ? livelloDi(insieme) : 'file', rel);
      for (const k of eseguita ? chiavi : []) {
        const chi = mappa.insiemi[insieme].filter((p) => nomina(p, k));
        if (chi.length > NOME_COMUNE) continue;
        for (const [p, q] of quantoSuo(chi, (x) => mappa.prove[x].ms)) nominano.set(p, Math.max(nominano.get(p) || 0, q));
      }
    }
  }
  const prove = [...punti].map(([p, v]) => {
    const { spec, ms } = mappa.prove[p];
    const suoi = [...v.file].map((rel) => omonime(rel).get(spec.replace(/\.spec\.m?js$/, '')));
    const nomina = nominano.has(p) || suoi.some((x) => x !== undefined);
    return { spec, ms, livello: v.livello !== 'funzione' && nomina ? 'nome' : v.livello, nome: Math.max(nominano.get(p) || 0, ...suoi.map((x) => x || 0)), stretto: v.stretto, peso: v.peso, file: [...v.file] };
  });
  return { prove, senzaProve };
}

const breve = (ms) => ms || Number.MAX_VALUE;

/**
 * Fra chi porta lo stesso nome il più breve vale 1, il secondo 1/2 e così via: col tempo contato ogni file e ogni voce
 * cambiata ha la sua prima prova avanti alla seconda di un altro. PURA. → Map voce → quanto
 */
export function quantoSuo(elenco, ms) {
  return new Map([...elenco].sort((a, b) => breve(ms(a)) - breve(ms(b))).map((x, i) => [x, 1 / (i + 1)]));
}

/**
 * L'ordine in cui le prove si scelgono: chi porta il nome del file o della voce (quantoSuo), poi chi passa dalla funzione
 * eseguita da meno prove, poi chi passa da più cose cambiate, poi le più brevi (quelle mai misurate dopo). In fondo i
 * livelli che non si lanciano.
 */
export function piuVicine(a, b) {
  return SI_LANCIA.has(b.livello) - SI_LANCIA.has(a.livello) || b.nome - a.nome || (a.nome ? breve(a.ms) - breve(b.ms) : 0)
    || b.stretto - a.stretto || b.peso - a.peso || breve(a.ms) - breve(b.ms) || a.spec.localeCompare(b.spec);
}

/** Dal legame più stretto al più largo; `regola` e `area` li mette spec-che-usano.mjs, dove la mappa non sa. */
export const ORDINE = { funzione: 0, nome: 1, regola: 2, area: 3, larga: 4, file: 5 };
/** I livelli fra cui sceglie finish:check, finché c'è tempo: gli altri li corre la suite su main. */
export const SI_LANCIA = new Set(['funzione', 'nome', 'regola']);
