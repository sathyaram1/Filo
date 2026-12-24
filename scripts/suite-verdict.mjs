#!/usr/bin/env node
// suite-verdict.mjs — legge l'esito JSON della suite Playwright e dice se c'è
// un rosso NUOVO, cioè fuori dai rossi noti del contenitore senza schermo.
//
// PERCHÉ ESISTE
//   La suite completa gira SOLO in GitHub Actions, a ogni fusione su main
//   (.github/workflows/suite.yml): non decide la pubblicazione (#2501), ma i
//   suoi rossi li raccoglie il lavoro settimanale, e a suite verde la versione
//   si segna «stabile». Un rosso non vale per forza «guasto»: nel contenitore
//   senza schermo ci sono casi che sono rossi da sempre e per motivi
//   d'ambiente (una cattura dello schermo, un sito esterno), scritti in
//   tests/rossi-noti.json → contenitore.specs. Senza questo confronto la
//   suite sarebbe rossa a ogni giro e nessuna versione si segnerebbe stabile;
//   col confronto fatto «a occhio» da un agente, il giudizio cambiava a ogni giro.
//
// COSA CONTA COME ROSSO
//   Un caso il cui esito finale è «unexpected» (fallito in tutti i tentativi,
//   compresi i retry). Un caso «flaky» (rosso a un tentativo, verde dopo) non è
//   un rosso: è già il compito dei retry assorbirlo. Gli «skipped» non contano.
//   Gli errori FUORI dai casi (json.errors) sono rossi anche loro, con una
//   eccezione: un «Worker teardown timeout» in una corsa senza altri rossi
//   nuovi è un avviso, non un rosso (vedi classificaErroriGlobali). Il tetto di
//   tempo di Playwright scaduto è UN rosso, `suite:tetto`: i casi non girati
//   non sono verdi.
//   In GitHub la suite gira divisa in parti (suite.yml): con --parti/--esiti
//   una parte senza il suo esito è un rosso `suite:non-partita`, e i rossi
//   delle altre si elencano lo stesso.
//
// COME SI COPRE UN ROSSO
//   Una voce di contenitore.specs con `spec` e `caso` copre QUEL caso (`caso`
//   può essere una stringa o un elenco di titoli: certe voci coprono due test
//   sorelle). Una voce con solo `spec` copre tutto lo spec. Il percorso si
//   confronta senza badare a barre, al prefisso `tests/` e al suffisso
//   `.spec.mjs`: Playwright scrive il file relativo alla cartella dei test,
//   l'elenco lo scrive con `tests/` davanti.
//
// CODICI D'USCITA
//   0  nessun rosso nuovo (verde, o solo rossi noti)
//   1  almeno un rosso nuovo: l'elenco sta nel file di --out e a schermo
//   2  il JSON manca, non si legge o non contiene casi, o una parte non ha
//      lasciato l'esito: la suite NON è arrivata in fondo, e questo non è un
//      verde (un cancello che non gira non è un cancello aperto)
//
// USO
//   node scripts/suite-verdict.mjs <risultato.json> [--out <rossi-nuovi.txt>]
//                                  [--rossi <rossi-noti.json>] [--chiavi <file>]
//                                  [--errori <file>] [--parti <N> --esiti <cartella>]
//
//   --chiavi scrive le chiavi dell'allarme (scripts/build-alarm.mjs), una per
//   riga: cosa è rotto, perché il server non apra un doppione per lo stesso guasto.
//   --prove la cartella dei file di prova (di serie tests/), per dire quali una corsa incompleta non ha raggiunto.
//   --errori scrive l'errore di ogni rosso nuovo, per il testo del feedback.
//
//   Come si produce il JSON (Playwright ≥ 1.49):
//   PLAYWRIGHT_JSON_OUTPUT_NAME=suite.json npx playwright test --reporter=list,json

import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

/**
 * Il nome di uno spec in forma confrontabile: barre normali, senza `./`,
 * senza `tests/` davanti, senza `.spec.mjs`/`.spec.js` in coda. PURA.
 */
export function normalizzaSpec(p) {
  return String(p || '')
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/^tests\//, '')
    .replace(/\.spec\.(mjs|js)$/, '')
    .trim();
}

/** Un titolo in forma confrontabile: spazi ripetuti a uno, senza bordi. PURA. */
export function normalizzaTitolo(t) {
  return String(t || '').replace(/\s+/g, ' ').trim();
}

/**
 * Lo stato finale di un test del JSON di Playwright: 'expected', 'unexpected',
 * 'flaky' o 'skipped'. Playwright lo scrive in `test.status`; se manca (un
 * JSON scritto a mano, una versione diversa) si ricava dai tentativi. PURA.
 */
export function statoFinale(test) {
  const s = test && typeof test.status === 'string' ? test.status : '';
  if (['expected', 'unexpected', 'flaky', 'skipped'].includes(s)) return s;
  const results = Array.isArray(test?.results) ? test.results : [];
  if (!results.length) return 'skipped';
  const esiti = results.map((r) => String(r?.status || ''));
  const ultimo = esiti[esiti.length - 1];
  if (ultimo === 'passed') return esiti.some((e) => e !== 'passed') ? 'flaky' : 'expected';
  if (ultimo === 'skipped') return 'skipped';
  return 'unexpected'; // failed, timedOut, interrupted
}

/** Un percorso di un errore relativo alla radice del repo, barre normali; '' per uno di node_modules. PURA. */
function relativoAllaRadice(p, radice) {
  const base = String(radice || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  let f = String(p || '').replace(/^file:\/+/, '/').replace(/\\/g, '/').replace(/^\/([a-z]:)/i, '$1')
    .replace(/(:\d+){1,2}$/, '');
  if (!f || f.includes('/node_modules/')) return '';
  if (base && f.toLowerCase().startsWith(`${base}/`)) f = f.slice(base.length + 1);
  else if (f.includes('/tests/')) f = f.slice(f.lastIndexOf('/tests/') + 1);
  return f;
}

/**
 * Il testo di un errore di Playwright senza i colori del terminale, con la posizione in testa: è quello che chi
 * prende il feedback legge, perché dalla cloud gli artifact della corsa non si scaricano (#2313). PURA.
 */
export function testoErrore(e, radice = ROOT) {
  if (!e || typeof e !== 'object') return '';
  const testo = String(e.message || e.value || e.stack || '').replace(COLORI, '').replace(/\r/g, '').trim();
  const file = e.location?.file ? relativoAllaRadice(e.location.file, radice) : '';
  const dove = file ? `in ${file}${e.location.line ? `:${e.location.line}` : ''}` : '';
  return [dove, testo].filter(Boolean).join('\n');
}

/** Gli errori dell'ultimo tentativo di un test rosso, uniti; '' per un test che non è rosso. PURA. */
export function erroreDelTest(test, radice = ROOT) {
  if (statoFinale(test) !== 'unexpected') return '';
  const results = Array.isArray(test?.results) ? test.results : [];
  const ultimo = results[results.length - 1];
  const errori = Array.isArray(ultimo?.errors) && ultimo.errors.length ? ultimo.errors : ultimo?.error ? [ultimo.error] : [];
  return [...new Set(errori.map((e) => testoErrore(e, radice)).filter(Boolean))].join('\n\n');
}

/**
 * Tutti i casi del JSON, appiattiti: { spec, titolo, titoloCompleto, stato }.
 * `titoloCompleto` porta anche i describe che lo contengono (« › » fra un
 * livello e l'altro), così una voce dei rossi noti può citare il titolo nudo o
 * quello con la sua cornice. PURA.
 */
export function raccogliCasi(json) {
  const out = [];
  const visita = (suite, file, cornice, radice) => {
    if (!suite || typeof suite !== 'object') return;
    const fileQui = suite.file || file || '';
    // Il titolo della suite radice è il nome del file: non è una cornice.
    // Sotto, ogni suite è un describe e il suo titolo entra nella cornice.
    const corniceQui = radice ? [] : [...cornice, normalizzaTitolo(suite.title)];
    for (const spec of Array.isArray(suite.specs) ? suite.specs : []) {
      const titolo = normalizzaTitolo(spec?.title);
      const specFile = spec?.file || fileQui;
      for (const t of Array.isArray(spec?.tests) ? spec.tests : []) {
        out.push({
          spec: normalizzaSpec(specFile),
          riga: Number(spec?.line) || 0,
          titolo,
          titoloCompleto: [...corniceQui, titolo].join(' › '),
          stato: statoFinale(t),
          // Il caso in corso quando scade il tetto Playwright lo conta fra i saltati: `interrupted`, e dopo l'unione delle
          // parti `skipped` con durata -1 (un caso saltato apposta ce l'ha da 0 in su).
          nonGirato: !Array.isArray(t?.results) || t.results.every((r) => r?.status === 'interrupted' || r?.duration < 0),
          errore: erroreDelTest(t),
        });
      }
    }
    for (const s of Array.isArray(suite.suites) ? suite.suites : []) visita(s, fileQui, corniceQui, false);
  };
  for (const s of Array.isArray(json?.suites) ? json.suites : []) visita(s, '', [], true);
  return out;
}

/** I titoli che una voce dei rossi noti dichiara: stringa o elenco. PURA. */
export function casiDellaVoce(voce) {
  const c = voce?.caso;
  if (Array.isArray(c)) return c.map(normalizzaTitolo).filter(Boolean);
  const s = normalizzaTitolo(c);
  return s ? [s] : [];
}

/**
 * La voce dei rossi noti che copre questo caso, o null. Spec uguale (a meno di
 * forma) e: nessun caso dichiarato → copre tutto lo spec; altrimenti uno dei
 * titoli dichiarati è il titolo del caso, o il suo titolo completo, o una
 * coda di quest'ultimo (« describe › titolo » cita il describe, la voce no).
 * PURA.
 */
export function vocePerCaso(caso, noti) {
  const spec = normalizzaSpec(caso.spec);
  for (const voce of Array.isArray(noti) ? noti : []) {
    if (normalizzaSpec(voce?.spec) !== spec) continue;
    const titoli = casiDellaVoce(voce);
    if (!titoli.length) return voce;
    for (const t of titoli) {
      if (t === caso.titolo || t === caso.titoloCompleto) return voce;
      if (caso.titoloCompleto.endsWith(` › ${t}`)) return voce;
    }
  }
  return null;
}

/** Lo spec fittizio dei rossi che non appartengono a nessun caso. */
export const FUORI_DAI_CASI = '(fuori dai casi)';

/**
 * La prima riga di un errore fuori dai casi, senza i colori del terminale
 * (Playwright li scrive nel JSON così come li stampa). PURA.
 */
export function primaRiga(e) {
  return String(e?.message || JSON.stringify(e))
    .replace(/\[[0-9;]*m/g, '')
    .split('\n')[0]
    .trim();
}

const COLORI = /\u001b\[[0-9;]*m/g;
// L'elenco che Playwright appende all'errore fatale di un worker: una riga per test, «[progetto] › file:riga:col › …».
const ELENCO_DEL_WORKER = /Failed worker ran [^\n]*:((?:\n(?:\[[^\]\n]*\] › )?[^\n]+?:\d+:\d+ › [^\n]*)*)/;

/**
 * L'ultimo test eseguito dal worker di un errore fatale, { spec, riga }, o null. L'elenco dice cosa il worker ha
 * eseguito, non cosa è rotto: dei dieci può c'entrare solo l'ultimo, dopo il quale il worker si è fermato. PURA.
 */
export function ultimoTestDelWorker(e) {
  const m = `${e?.message || ''}\n${e?.stack || ''}`.replace(COLORI, '').match(ELENCO_DEL_WORKER);
  const righe = m ? m[1].split('\n').filter(Boolean) : [];
  const ultima = righe.length ? righe[righe.length - 1].match(/^(?:\[[^\]]*\] › )?(.+?):(\d+):\d+ › /) : null;
  return ultima ? { spec: normalizzaSpec(ultima[1]), riga: Number(ultima[2]) } : null;
}

/**
 * Il file che il testo di un errore nomina, relativo alla radice, o '', senza l'elenco dei test del worker. Prima la
 * posizione di Playwright, poi chi importava il modulo che manca, poi il primo percorso sotto tests/. PURA.
 */
function fileNelTesto(e, radice) {
  const testo = `${e?.message || ''}\n${e?.stack || ''}`.replace(COLORI, '').replace(new RegExp(ELENCO_DEL_WORKER, 'g'), '');
  // Un percorso può avere spazi (una cartella utente): «imported from» si prende fino a fine riga.
  const percorsi = [...testo.matchAll(/[^\s'"`()]+\.m?[jt]s\b/g)].map((m) => m[0]);
  const candidati = [e?.location?.file, testo.match(/imported from\s+(.+?)['"]?\s*$/m)?.[1],
    ...percorsi.filter((p) => /\.spec\.m?js$/.test(p)), ...percorsi];
  for (const c of candidati) {
    const f = relativoAllaRadice(c, radice);
    if (f.startsWith('tests/')) return f;
  }
  return '';
}

/**
 * Il file di tests/ di un errore fuori dai casi, relativo alla radice, o ''. Quello che il testo nomina (per un file
 * che non si carica è lo spec, anche se l'errore sta in un aiuto); se non ne nomina, lo spec dell'ultimo test del
 * worker. PURA.
 */
export function fileDellErrore(e, radice = ROOT) {
  const ultimo = ultimoTestDelWorker(e);
  return fileNelTesto(e, radice) || (ultimo ? `tests/${ultimo.spec}.spec.mjs` : '');
}

/**
 * Il caso dopo il quale si è fermato il worker di un errore che il testo non lega a nessun file, se quel caso è
 * rosso o ripassato solo ai tentativi: l'errore è il suo strascico, non un guasto a sé. null altrimenti. PURA.
 */
export function casoDelloStrascico(e, casi, radice = ROOT) {
  const ultimo = ultimoTestDelWorker(e);
  if (!ultimo || fileNelTesto(e, radice)) return null;
  return (Array.isArray(casi) ? casi : []).find((c) => normalizzaSpec(c.spec) === ultimo.spec && c.riga === ultimo.riga
    && (c.stato === 'unexpected' || c.stato === 'flaky')) || null;
}

/** La chiave dell'allarme di un file di tests/: quella dei suoi casi se è uno spec. PURA. */
export function chiaveDelFile(file) {
  return /\.spec\.m?js$/.test(file) ? `suite:tests/${normalizzaSpec(file)}.spec.mjs` : `suite:${file}`;
}

/**
 * Gli errori fuori dai casi (un file che non si carica, un fixture rotto, un
 * worker che non chiude) divisi in ROSSI e AVVISI. Playwright li mette in
 * `json.errors`, e i casi del file colpito possono non comparire affatto: per
 * questo di regola contano come rossi nuovi, tacerli farebbe passare un file
 * intero sparito dalla suite. L'eccezione è «Worker teardown timeout»:
 * un teardown scaduto è lo strascico di un caso appeso, e se quel caso è già un
 * rosso noto il cancello non deve restare chiuso per il suo strascico. Quindi
 * i teardown sono rossi solo se nella stessa corsa c'è almeno un rosso nuovo
 * (un caso, o un altro errore fuori dai casi); altrimenti restano avvisi, col
 * numero e il testo. PURA.
 */
export function classificaErroriGlobali(errori, ciSonoRossiNuovi) {
  const teardown = [];
  const altri = [];
  for (const e of Array.isArray(errori) ? errori : []) {
    const riga = primaRiga(e);
    (/^Worker teardown timeout/i.test(riga) ? teardown : altri).push(riga);
  }
  const teardownSonoRossi = Boolean(ciSonoRossiNuovi) || altri.length > 0;
  return {
    rossi: teardownSonoRossi ? [...altri, ...teardown] : altri,
    avvisi: teardownSonoRossi ? [] : teardown,
  };
}

/**
 * Il verdetto: conta i casi per esito e separa i rossi in coperti (da una voce
 * dei rossi noti) e NUOVI. Gli errori fuori dai casi entrano fra i nuovi
 * (spec FUORI_DAI_CASI) o fra gli avvisi, secondo classificaErroriGlobali.
 * PURA.
 */
export function verdetto(json, noti) {
  const casi = raccogliCasi(json);
  const v = { totale: casi.length, verdi: 0, flaky: 0, saltati: 0, notiCoperti: [], nuovi: [], avvisi: [], instabili: [] };
  for (const c of casi) {
    if (c.stato === 'expected') v.verdi += 1;
    else if (c.stato === 'flaky') { v.flaky += 1; v.instabili.push(c); }
    else if (c.stato === 'skipped') v.saltati += 1;
    else {
      const voce = vocePerCaso(c, noti);
      if (voce) v.notiCoperti.push({ ...c, feedback: voce.feedback || '' });
      else v.nuovi.push(c);
    }
  }
  const tutti = Array.isArray(json?.errors) ? json.errors : [];
  const tetto = tutti.filter((e) => eTettoDellaCorsa(primaRiga(e)));
  const errori = tutti.filter((e) => !tetto.includes(e));
  const globali = classificaErroriGlobali(errori, v.nuovi.length > 0 || tetto.length > 0);
  // Stesso ordine e stessa scelta di classificaErroriGlobali, ma errore per errore: tre teardown con la stessa prima
  // riga possono venire da tre worker diversi.
  const eTeardown = (e) => /^Worker teardown timeout/i.test(primaRiga(e));
  const rossi = [...errori.filter((e) => !eTeardown(e)), ...(globali.avvisi.length ? [] : errori.filter(eTeardown))];
  for (const e of rossi) {
    const riga = primaRiga(e);
    const strascico = casoDelloStrascico(e, casi);
    v.nuovi.push({
      spec: FUORI_DAI_CASI, titolo: riga, titoloCompleto: riga, file: strascico ? '' : fileDellErrore(e),
      errore: testoErrore({ ...e, message: e?.stack || e?.message }),
      ...(strascico ? { strascicoDi: `tests/${strascico.spec}.spec.mjs:${strascico.riga}` } : {}),
    });
  }
  if (tetto.length) {
    const nonGirati = casi.filter((c) => c.nonGirato).length;
    const titolo = `la suite ha passato il suo tetto di tempo (${primaRiga(tetto[0])}): ${nonGirati} casi non sono girati, e il loro esito non si sa`;
    v.nuovi.push({ spec: FUORI_DAI_CASI, titolo, titoloCompleto: titolo, file: '', tetto: true });
  }
  v.avvisi = globali.avvisi;
  return v;
}

/** Il tetto della corsa intera scaduto (`--global-timeout`), coi testi delle versioni di Playwright. PURA. */
export function eTettoDellaCorsa(riga) {
  return /^Timed out waiting \S+ for the (?:entire test run|(?:teardown for )?test suite to run)/i.test(String(riga || ''));
}

/** Il file dell'esito che la parte `k` lascia (PLAYWRIGHT_BLOB_OUTPUT_NAME in suite.yml). PURA. */
export function nomeEsitoParte(k) {
  return `parte-${k}.zip`;
}

/** Le parti, da 1 a `n`, il cui esito non sta fra i file `nomi`. PURA. */
export function partiSenzaEsito(n, nomi) {
  const ci = new Set(Array.isArray(nomi) ? nomi : []);
  return Array.from({ length: Math.max(0, Number(n) || 0) }, (_, i) => i + 1).filter((k) => !ci.has(nomeEsitoParte(k)));
}

/** Un rosso per ogni parte senza esito: i suoi casi non sono stati provati, e il silenzio sembrerebbe un verde. PURA. */
export function rossiDellePartiMancanti(mancanti, n) {
  return (Array.isArray(mancanti) ? mancanti : []).map((k) => {
    const titolo = `parte ${k} di ${n} della suite senza esito: non è partita, o è stata fermata al tetto del passo (di norma un Electron rimasto appeso); i suoi casi non sono stati provati`;
    return { spec: FUORI_DAI_CASI, titolo, titoloCompleto: titolo, file: '', parteMancante: k };
  });
}

/**
 * Una riga per rosso: «tests/<spec>.spec.mjs › <titolo completo>», oppure
 * «errore fuori dai casi: <testo>» per un rosso senza caso. PURA.
 */
export function rigaRosso(c) {
  if (c.tetto || c.parteMancante) return c.titolo;
  if (c.spec === FUORI_DAI_CASI) {
    return `errore fuori dai casi: ${c.titolo}${c.strascicoDi ? ` (strascico di ${c.strascicoDi}, non un guasto a sé)` : ''}`;
  }
  return `tests/${c.spec}.spec.mjs › ${c.titoloCompleto || c.titolo}`;
}

/**
 * Il file `tests/<…>` è una prova della suite completa, con le regole di playwright.config.js: unit, prove del server e
 * dei giri di verifica no. L'unica copia: la prova che la confronta con Playwright passa da specSuDisco. PURA.
 */
export function dellaSuite(file) {
  const m = String(file || '').match(/^tests\/((?:[^/]+\/)*)[^/]+\.spec\.(?:js|mjs)$/);
  if (!m) return false;
  const cartelle = m[1].split('/').filter(Boolean);
  return cartelle[0] !== 'verifica' && !cartelle.some((d) => d.startsWith('.') || d === 'node_modules');
}

/** I file di prova della suite su disco (`tests/<…>.spec.mjs`). */
export function specSuDisco(cartella = resolve(ROOT, 'tests')) {
  if (!existsSync(cartella)) return [];
  const out = [];
  const visita = (dir, prima) => {
    for (const d of readdirSync(dir, { withFileTypes: true })) {
      const nome = `${prima}${d.name}`;
      if (d.isDirectory()) {
        if (!d.name.startsWith('.') && d.name !== 'node_modules' && nome !== 'verifica') visita(resolve(dir, d.name), `${nome}/`);
      } else if (/\.spec\.(js|mjs)$/.test(d.name)) out.push(`tests/${normalizzaSpec(nome)}.spec.mjs`);
    }
  };
  visita(cartella, '');
  return out.sort();
}

/**
 * I file di prova che la corsa non ha raggiunto, o solo in parte (#3411): quelli con almeno un caso mai girato, e quelli
 * `suDisco` che nell'esito non compaiono (la loro parte non l'ha lasciato). → [{ file, mancano, casi }], `casi` 0 se il
 * file non compare. PURA.
 */
export function fileNonRaggiunti(casi, suDisco = []) {
  const per = new Map(suDisco.map((file) => [file, { file, mancano: 0, casi: 0 }]));
  for (const c of Array.isArray(casi) ? casi : []) {
    const file = `tests/${normalizzaSpec(c.spec)}.spec.mjs`;
    const x = per.get(file) || { file, mancano: 0, casi: 0 };
    x.casi += 1;
    if (c.nonGirato) x.mancano += 1;
    per.set(file, x);
  }
  return [...per.values()].filter((x) => x.mancano || !x.casi).sort((a, b) => a.file.localeCompare(b.file));
}

/** L'elenco dei file non raggiunti per chi legge il verdetto, intero. PURA. */
export function testoNonRaggiunti(elenco) {
  const quanto = (x) => (!x.casi ? 'senza esito' : x.mancano === x.casi ? 'nessun caso girato' : `${x.mancano} casi su ${x.casi} non girati`);
  return [`File di prova NON raggiunti, o solo in parte: ${elenco.length}`, ...elenco.map((x) => `  ? ${x.file} (${quanto(x)})`)].join('\n');
}

/** La corsa non è arrivata in fondo: il tetto di tempo, o una parte senza esito. PURA. */
export function corsaIncompleta(v) {
  return (Array.isArray(v?.nuovi) ? v.nuovi : []).some((c) => c.tetto || c.parteMancante);
}

/** Il segno delle righe del registro: le legge scripts/rossi-della-suite.mjs dal registro del lavoro, dalla cloud. */
export const SEGNO_REGISTRO = '[registro-suite]';

/**
 * Le righe a macchina di una corsa (#2501): l'esito (`completo` solo se ogni caso ha girato, così un caso che manca
 * vale verde), i rossi nuovi e le prove instabili, rosse a un tentativo e verdi a un altro sullo stesso commit. Il
 * commit provato si scrive: in una corsa chiesta per una versione non è quello della corsa (la punta di main). Una corsa
 * incompleta nomina i file non raggiunti: una prova di un altro file che non è fra i rossi lì è verde. PURA.
 */
export function righeRegistro(v, { completo = true, commit = '', nonRaggiunti = [] } = {}) {
  const nuovi = Array.isArray(v?.nuovi) ? v.nuovi : [];
  const intera = completo && !corsaIncompleta(v);
  return [
    ...(/^[0-9a-f]{40}$/.test(commit) ? [`${SEGNO_REGISTRO} commit\t${commit}`] : []),
    `${SEGNO_REGISTRO} esito\t${intera ? 'completo' : 'incompleto'}`,
    ...(intera ? [] : nonRaggiunti.map((x) => `${SEGNO_REGISTRO} non-raggiunto\t${x.file}`)),
    ...nuovi.filter((c) => !c.strascicoDi).map((c) => `${SEGNO_REGISTRO} rosso\t${rigaRosso(c)}`),
    ...(Array.isArray(v?.instabili) ? v.instabili : []).map((c) => `${SEGNO_REGISTRO} instabile\t${rigaRosso(c)}`),
  ];
}

/** I tetti del testo degli errori, che finisce nel feedback: il server ne tiene 10.000 caratteri in tutto. */
export const RIGHE_PER_ERRORE = 15;
export const CARATTERI_PER_ERRORE = 1500;
export const TETTO_ERRORI = 5000;

/** Un errore entro le sue righe e i suoi caratteri, rientrato sotto il suo rosso; un taglio si dice col numero. PURA. */
function erroreRientrato(errore, righe, caratteri) {
  const tutte = String(errore || '').split('\n').map((r) => r.trimEnd()).filter((r, i, a) => r || (a[i - 1] && i < a.length - 1));
  const tenute = [];
  let lunghezza = 0;
  for (const r of tutte) {
    if (tenute.length >= righe || lunghezza + r.length > caratteri) break;
    tenute.push(r);
    lunghezza += r.length + 1;
  }
  // Una prima riga più lunga di tutto il tetto si accorcia: senza nemmeno quella il rosso resterebbe muto.
  if (!tenute.length && tutte.length) tenute.push(`${tutte[0].slice(0, caratteri)} … (riga accorciata)`);
  const tolte = tutte.length - tenute.length;
  if (tolte > 0) tenute.push(`… altre ${tolte} righe: l'errore intero sta nel registro della parte della suite`);
  return tenute.map((r) => (r ? `    ${r}` : '')).join('\n');
}

/**
 * L'errore di ogni rosso nuovo, sotto la sua riga: dalla cloud gli artifact della corsa non si scaricano, e senza
 * l'errore nel feedback chi lo prende rilancia la suite per vederlo (#2313). I rossi senza un errore (una parte
 * senza esito, il tetto della corsa) non ci sono: la loro riga dice già tutto. Oltre il tetto si dice quanti mancano.
 * PURA.
 */
export function testoErrori(nuovi, { righe = RIGHE_PER_ERRORE, caratteri = CARATTERI_PER_ERRORE, tetto = TETTO_ERRORI } = {}) {
  const conErrore = (Array.isArray(nuovi) ? nuovi : []).filter((c) => String(c?.errore || '').trim());
  const blocchi = [];
  let lunghezza = 0;
  for (const c of conErrore) {
    const blocco = `✗ ${rigaRosso(c)}\n${erroreRientrato(c.errore, righe, caratteri)}`;
    if (blocchi.length && lunghezza + blocco.length > tetto) break;
    blocchi.push(blocco);
    lunghezza += blocco.length + 2;
  }
  const mancano = conErrore.length - blocchi.length;
  if (mancano > 0) {
    blocchi.push(`… altri ${mancano} rossi senza il loro errore qui (tetto di ${tetto} caratteri): gli errori stanno nei registri delle parti della suite`);
  }
  return blocchi.join('\n\n');
}

/** La chiave dell'allarme quando la suite non è partita o non ha lasciato un esito. */
export const CHIAVE_NON_PARTITA = 'suite:non-partita';
/** La chiave della suite fermata dal suo tetto di tempo: non è un'installazione rotta, è la suite troppo lunga o appesa. */
export const CHIAVE_TETTO = 'suite:tetto';

/**
 * Le chiavi dell'allarme per i rossi nuovi: `suite:tests/<spec>.spec.mjs` per
 * ogni spec, e per un errore senza caso quella del file che nomina, o
 * `suite:fuori-dai-casi` se non ne nomina nessuno. Una per spec e non per
 * caso: dieci casi rotti dalla stessa modifica sono un guasto. Lo strascico
 * di un caso rosso non ha chiave sua: il guasto è quel caso. PURA.
 */
export function chiaviDelVerdetto(v) {
  const nuovi = Array.isArray(v?.nuovi) ? v.nuovi : [];
  const chiavi = [];
  for (const c of nuovi) {
    if (c.strascicoDi) continue;
    const k = c.tetto ? CHIAVE_TETTO : c.parteMancante ? CHIAVE_NON_PARTITA
      : c.spec !== FUORI_DAI_CASI ? `suite:tests/${normalizzaSpec(c.spec)}.spec.mjs`
        : c.file ? chiaveDelFile(c.file) : 'suite:fuori-dai-casi';
    if (!chiavi.includes(k)) chiavi.push(k);
  }
  // Un rosso nuovo c'è: l'allarme vuole una chiave, e «non partita» direbbe il falso.
  if (!chiavi.length && nuovi.length) chiavi.push('suite:fuori-dai-casi');
  return chiavi;
}

/**
 * Le chiavi di una suite che non ha eseguito nessun caso: un file che non si carica ferma tutta la suite, ed è un
 * guasto suo, non quello di un'installazione fallita. Nessun file riconoscibile: la suite non partita. PURA.
 */
export function chiaviSenzaCasi(errori, radice = ROOT) {
  const chiavi = [];
  for (const e of Array.isArray(errori) ? errori : []) {
    const f = fileDellErrore(e, radice);
    if (f && !chiavi.includes(chiaveDelFile(f))) chiavi.push(chiaveDelFile(f));
  }
  return chiavi.length ? chiavi : [CHIAVE_NON_PARTITA];
}

/** Il riassunto a schermo. Non taglia niente: l'elenco è quello intero. PURA. */
export function testoRiassunto(v) {
  const avvisi = Array.isArray(v.avvisi) ? v.avvisi : [];
  const righe = [
    `Casi: ${v.totale} · verdi: ${v.verdi} · flaky (verdi dopo un tentativo): ${v.flaky} · saltati: ${v.saltati}`,
    `Rossi noti del contenitore, coperti: ${v.notiCoperti.length}`,
    ...v.notiCoperti.map((c) => `  (noto ${c.feedback || '?'}) ${rigaRosso(c)}`),
    `Rossi NUOVI: ${v.nuovi.length}`,
    ...v.nuovi.map((c) => `  ✗ ${rigaRosso(c)}`),
    `AVVISI (teardown scaduti dopo un rosso noto, non fermano): ${avvisi.length}`,
    ...avvisi.map((a) => `  ! ${a}`),
  ];
  return righe.join('\n');
}

/** Le opzioni della riga di comando. PURA. */
export function leggiArgomenti(argv) {
  const out = { file: '', out: '', rossi: '', chiavi: '', errori: '', parti: 0, esiti: '', prove: '' };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--parti') {
      const n = Number(argv[i + 1]);
      if (!Number.isInteger(n) || n < 1) throw new Error('--parti vuole il numero delle parti della suite');
      out.parti = n;
      i += 1;
    } else if (a === '--out' || a === '--rossi' || a === '--chiavi' || a === '--errori' || a === '--esiti' || a === '--prove') {
      const k = a.slice(2);
      const val = argv[i + 1];
      if (!val || val.startsWith('--')) throw new Error(`${a} vuole un percorso`);
      out[k] = val;
      i += 1;
    } else if (a.startsWith('--')) {
      throw new Error(`Opzione non capita: ${a}. Opzioni: --out <file> --rossi <file> --chiavi <file> --errori <file> --parti <N> --esiti <cartella> --prove <cartella>`);
    } else if (!out.file) {
      out.file = a;
    } else {
      throw new Error(`Argomento di troppo: ${a}`);
    }
  }
  if (Boolean(out.parti) !== Boolean(out.esiti)) throw new Error('--parti e --esiti vanno insieme: quante parti, e dove stanno i loro esiti');
  return out;
}

function leggiNoti(percorso) {
  const j = JSON.parse(readFileSync(percorso, 'utf8'));
  const specs = j?.contenitore?.specs;
  return Array.isArray(specs) ? specs : [];
}

function scriviChiavi(opt, chiavi) {
  if (opt.chiavi) writeFileSync(resolve(opt.chiavi), chiavi.length ? `${chiavi.join('\n')}\n` : '', 'utf8');
}

function scriviErrori(opt, nuovi) {
  const testo = testoErrori(nuovi);
  if (opt.errori) writeFileSync(resolve(opt.errori), testo ? `${testo}\n` : '', 'utf8');
}

const COMMIT_PROVATO = process.env.SUITE_COMMIT || process.env.GITHUB_SHA || '';

async function main() {
  const USO = 'Uso: node scripts/suite-verdict.mjs <risultato.json> [--out <file>] [--rossi <file>] [--chiavi <file>] [--errori <file>] [--parti <N> --esiti <cartella>] [--prove <cartella>]';
  let opt;
  try {
    opt = leggiArgomenti(process.argv.slice(2));
  } catch (e) {
    console.error(String(e.message || e));
    console.error(USO);
    process.exit(2);
  }
  if (!opt.file) {
    console.error(`Manca il JSON dei risultati. ${USO}`);
    process.exit(2);
  }
  const cartellaEsiti = opt.esiti ? resolve(opt.esiti) : '';
  const parti = opt.parti
    ? rossiDellePartiMancanti(partiSenzaEsito(opt.parti, existsSync(cartellaEsiti) ? readdirSync(cartellaEsiti) : []), opt.parti)
    : [];
  // Senza un verdetto sui casi, le parti mancanti sono l'unica cosa che si sa: si dicono, e finiscono nel file dei nuovi.
  const fermo = (messaggio, chiavi, nuovi = []) => {
    console.error(messaggio);
    for (const c of parti) console.error(`  ✗ ${rigaRosso(c)}`);
    const nonRaggiunti = fileNonRaggiunti([], specSuDisco(opt.prove ? resolve(opt.prove) : undefined));
    console.log(testoNonRaggiunti(nonRaggiunti));
    console.log(righeRegistro({ nuovi: [...parti, ...nuovi] }, { completo: false, commit: COMMIT_PROVATO, nonRaggiunti }).join('\n'));
    if (opt.out && parti.length) writeFileSync(resolve(opt.out), `${parti.map(rigaRosso).join('\n')}\n`, 'utf8');
    scriviChiavi(opt, parti.length && !chiavi.includes(CHIAVE_NON_PARTITA) ? [...chiavi, CHIAVE_NON_PARTITA] : chiavi);
    scriviErrori(opt, nuovi);
    process.exit(2);
  };
  const fileJson = resolve(opt.file);
  if (!existsSync(fileJson)) {
    fermo(parti.length === opt.parti && opt.parti
      ? `Nessuna delle ${opt.parti} parti della suite ha lasciato l'esito, e il JSON dei risultati non c'è (${fileJson}). Non è un verde.`
      : `La suite NON è partita: il JSON dei risultati non c'è (${fileJson}). Non è un verde.`, [CHIAVE_NON_PARTITA]);
  }
  let json;
  try {
    json = JSON.parse(readFileSync(fileJson, 'utf8'));
  } catch (e) {
    fermo(`La suite NON ha lasciato un esito leggibile (${fileJson}): ${String(e.message || e)}. Non è un verde.`, [CHIAVE_NON_PARTITA]);
  }
  let noti;
  const fileNoti = opt.rossi ? resolve(opt.rossi) : resolve(ROOT, 'tests', 'rossi-noti.json');
  try {
    noti = leggiNoti(fileNoti);
  } catch (e) {
    fermo(`L'elenco dei rossi noti non si legge (${fileNoti}): ${String(e.message || e)}.`, ['suite:rossi-noti']);
  }

  const v = verdetto(json, noti);
  if (v.totale === 0) {
    const errori = Array.isArray(json.errors) ? json.errors : [];
    fermo(['La suite NON ha eseguito nessun caso: non è un verde.', ...errori.map((e) => `  errore: ${primaRiga(e)}`)].join('\n'),
      chiaviSenzaCasi(json.errors), v.nuovi);
  }
  // Gli errori fuori dai casi stanno già dentro `v`: fra i nuovi (rossi) o fra
  // gli avvisi (i soli teardown scaduti in una corsa senza rossi nuovi).
  v.nuovi.unshift(...parti);
  console.log(testoRiassunto(v));
  const nonRaggiunti = corsaIncompleta(v) ? fileNonRaggiunti(raccogliCasi(json), specSuDisco(opt.prove ? resolve(opt.prove) : undefined)) : [];
  if (nonRaggiunti.length) console.log(testoNonRaggiunti(nonRaggiunti));
  console.log(righeRegistro(v, { commit: COMMIT_PROVATO, nonRaggiunti }).join('\n'));
  if (opt.out) {
    const righe = v.nuovi.map(rigaRosso);
    writeFileSync(resolve(opt.out), righe.length ? `${righe.join('\n')}\n` : '', 'utf8');
  }
  scriviChiavi(opt, chiaviDelVerdetto(v));
  scriviErrori(opt, v.nuovi);
  process.exit(parti.length ? 2 : v.nuovi.length ? 1 : 0);
}

const eseguitoDirettamente = process.argv[1]
  && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (eseguitoDirettamente) main();
