// I casi di una prova del giro: i numeri dei rilievi nel nome e nei titoli, l'esito per caso dal rapporto di Playwright
// e il confronto fra due esiti della stessa prova. Tutto PURO: il rilancio sta in prove-tolte.mjs, che riesporta.
// Regola: patterns/le-prove-di-un-giro-stanno-nel-ramo-e-la-cartella-si-svuota.md.

// giro<k>-r<n>[-r<m>…]-<cosa>.spec.mjs: n è il posto del rilievo nella critica che lo riporta, il primo è 1.
export const NUMERI_NEL_NOME = /^giro\d+((?:-r[1-9]\d*)+)(?=[-.])/;
export const nomeDi = (percorso) => String(percorso || '').replace(/\\/g, '/').split('/').pop();

/** I numeri dei rilievi che una prova del giro riproduce, letti dal nome; [] se non ne porta. PURA. */
export function numeriDelNome(percorso) {
  const m = NUMERI_NEL_NOME.exec(nomeDi(percorso));
  return m ? [...new Set(m[1].split('-r').filter(Boolean).map(Number))] : [];
}

const NUMERO_NEL_TITOLO = /(?<![\p{L}\p{N}_])r([1-9]\d*)(?![\p{L}\p{N}_])/giu;

/** I numeri dei rilievi che il titolo di un caso cita (`r2 prima porta` → [2]). PURA. */
export function numeriDelTitolo(titolo) {
  return [...new Set([...String(titolo || '').matchAll(NUMERO_NEL_TITOLO)].map((m) => Number(m[1])))];
}

export const ultimo = (t) => String(t).split(' › ').pop();
const ha = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/**
 * Per ogni caso di `prima`, lo stesso caso in `dopo` (null se non c'è). Un caso è il suo titolo completo, raggruppamenti
 * compresi: un omonimo in un altro raggruppamento è un altro caso (#746.1). Col solo ultimo livello si ritrova un caso
 * il cui describe è cambiato, ma solo se quel titolo è unico prima e dopo. PURA.
 */
export function stessoCasoDopo(prima, dopo) {
  const p = prima && typeof prima === 'object' ? prima : {};
  const d = dopo && typeof dopo === 'object' ? dopo : {};
  const conta = (o) => Object.keys(o).reduce((m, k) => m.set(ultimo(k), (m.get(ultimo(k)) || 0) + 1), new Map());
  const [quantiPrima, quantiDopo] = [conta(p), conta(d)];
  return (t) => {
    if (ha(d, t)) return t;
    const u = ultimo(t);
    if (quantiPrima.get(u) !== 1 || quantiDopo.get(u) !== 1) return null;
    const k = Object.keys(d).find((x) => ultimo(x) === u);
    return k !== undefined && !ha(p, k) ? k : null;
  };
}

/**
 * Sullo stesso codice, cosa ha spento la pulizia: `spenti` i casi rossi prima e verdi dopo, `vuota` se prima c'era un
 * rosso e dopo non ce n'è più nessuno (anche: il file non carica). Senza l'esito per caso decide quello del file. PURA.
 */
export function casiSpenti(prima, dopo) {
  const p = prima || {};
  const d = dopo || {};
  if (!p.casi || !d.casi) return { spenti: [], vuota: !!p.rossa && !d.rossa };
  const rossi = Object.keys(p.casi).filter((t) => p.casi[t] === false);
  if (!rossi.length) return { spenti: [], vuota: false };
  const trova = stessoCasoDopo(p.casi, d.casi);
  return {
    spenti: rossi.filter((t) => { const k = trova(t); return k !== null && d.casi[k] === true; }),
    vuota: !Object.values(d.casi).includes(false),
  };
}

/**
 * I casi rossi alla critica che la pulizia ha tolto per intero senza che siano di un rilievo messo da parte: il titolo
 * deve citarne solo di messi da parte, o, se non ne cita, il nome del file. `messi`: i loro numeri nella critica.
 * `ancheVerdi`: dopo le correzioni un caso da correggere può essere già verde, e non esce lo stesso. PURA.
 */
export function casiToltiNonMessi(prova, prima, dopo, messi, ancheVerdi = false) {
  const p = prima && prima.casi;
  const d = dopo && dopo.casi;
  if (!p || !d || !Array.isArray(messi)) return [];
  const m = new Set(messi.filter((n) => Number.isInteger(n)));
  const daParte = (n) => n.length > 0 && n.every((x) => m.has(x));
  const trova = stessoCasoDopo(p, d);
  return Object.keys(p).filter((t) => (ancheVerdi || p[t] === false) && trova(t) === null).filter((t) => {
    const n = numeriDelTitolo(ultimo(t));
    return !daParte(n.length ? n : numeriDelNome(prova));
  });
}

/** I casi rossi in `prima` che in `dopo` non sono più rossi, o non ci sono più. PURA. */
export function rossiPersi(prima, dopo) {
  const p = prima && typeof prima === 'object' ? prima : {};
  const d = dopo && typeof dopo === 'object' ? dopo : {};
  const trova = stessoCasoDopo(p, d);
  return Object.keys(p).filter((t) => p[t] === false).filter((t) => { const k = trova(t); return k === null || d[k] !== false; });
}

const valido = (rapporto) => !!rapporto && typeof rapporto === 'object' && Array.isArray(rapporto.suites);

function visitaCasi(rapporto, fai) {
  const visita = (suite, sopra) => {
    for (const s of Array.isArray(suite?.specs) ? suite.specs : []) fai([...sopra, String(s?.title ?? '')].join(' › '), s);
    for (const figlia of Array.isArray(suite?.suites) ? suite.suites : []) visita(figlia, [...sopra, String(figlia?.title ?? '')]);
  };
  for (const file of rapporto.suites) visita(file, []);
}

const corse = (s) => (Array.isArray(s?.tests) ? s.tests.filter((t) => t && typeof t === 'object') : []);
const segnata = (t) => t.expectedStatus === 'failed';
const corpoPassato = (t) => t.status === 'skipped' || (Array.isArray(t.results) ? t.results : []).some((r) => r?.status === 'passed');

// Playwright rovescia l'esito di un caso segnato come rosso atteso (test.fail): per il giro conta quello che fa il corpo (#932).
function casoVerde(s) {
  const l = corse(s);
  if (!l.length) return s?.ok !== false;
  return l.every((t) => (segnata(t) ? corpoPassato(t) : (t.status ? t.status !== 'unexpected' : s?.ok !== false)));
}

/** Dal rapporto JSON di Playwright, `{ titolo: verde }` per ogni caso (describe compresi, il file no); null senza. PURA. */
export function casiDalReport(rapporto) {
  if (!valido(rapporto)) return null;
  const casi = {};
  visitaCasi(rapporto, (t, s) => { casi[t] = casi[t] !== false && casoVerde(s); });
  return casi;
}

/**
 * L'esito di un rilancio: `rossa`, `casi` (casiDalReport) e `attesi`, i casi segnati come rosso atteso col corpo ancora
 * rosso. Un'uscita diversa da 0 che spiegano solo rossi attesi col corpo verde non è un rosso: è una porta chiusa. PURA.
 */
export function esitoDelRilancio(status, rapporto) {
  const casi = casiDalReport(rapporto);
  const attesi = new Set();
  let inattese = 0;
  let chiuse = 0;
  if (casi) {
    visitaCasi(rapporto, (titolo, s) => {
      for (const t of corse(s)) {
        if (segnata(t) && !corpoPassato(t)) attesi.add(titolo);
        if (t.status === 'unexpected') { inattese += 1; if (segnata(t) && corpoPassato(t)) chiuse += 1; }
      }
    });
  }
  const errori = valido(rapporto) && Array.isArray(rapporto.errors) && rapporto.errors.length > 0;
  const spiegata = inattese > 0 && inattese === chiuse && !errori;
  const rossa = typeof status !== 'number' || errori || (!!casi && Object.values(casi).includes(false)) || (status !== 0 && !spiegata);
  return { rossa, casi, attesi: [...attesi] };
}
