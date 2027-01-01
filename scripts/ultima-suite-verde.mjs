// ultima-suite-verde.mjs — il commit da pubblicare: il più nuovo di main (primo genitore) con importanti.yml verde (#2501).
// Non pubblica e non scrive su git; pubblicazione ferma da troppo, per qualunque motivo: un feedback.
// `--stabile`: la minor del lunedì, che esce anche sullo stesso commit dell'ultima versione.
// Garanzie: tests/unit/ultimaSuiteVerde.test.mjs e tests/unit/releaseSuite.test.mjs.

import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chiaviDelRegistroUnit, inviaAllarme, spedisciAllarme } from './build-alarm.mjs';
import { fusioniUrgenti } from './rilascio-subito.mjs';
import { fileDaRifare } from './rossi-sulla-punta.mjs';
import { CATENA_AGGIORNAMENTI, SPEC } from './test-importanti.mjs';

/** Oltre questa età dell'ultima versione, con codice nuovo dopo di lei e niente uscito, si grida. */
export const SOGLIA_ORE = 48;
/** Un verde pubblicabile da più di queste ore (una notte intera) che non è uscito: la pubblicazione si ferma dopo la scelta. */
export const SOGLIA_VERDE_ORE = 30;
/** L'ora UTC da cui un'uscita vale come quella della notte: la stessa del primo cron di release.yml. */
export const ORA_DELLA_NOTTE_UTC = 1;
export const CHIAVE_FERMO = 'rilascio:fermo';
export const CHIAVE_FERMO_DOPO_VERDE = 'rilascio:fermo-dopo-il-verde';

/**
 * La chiave di un fermo: il tipo e la versione a cui la pubblicazione è ferma. Un fermo dopo una versione uscita è un
 * guasto nuovo, e il feedback del fermo di prima rimasto aperto (parcheggiato, come #569) non deve assorbirlo. PURA.
 */
export function chiaveDelFermo(tipo, tag) {
  return tag ? `${tipo}:${tag}` : tipo;
}
const EVENTI = new Set(['push', 'workflow_dispatch']);
const PROFONDITA = 3000;

/** Il workflow il cui verde fa pubblicabile un commit. */
export const WORKFLOW_VERDE = 'importanti.yml';
/** Il suo lavoro che rifà il cancello di pubblicazione: gli unit test su Windows. */
export const LAVORO_UNIT_WINDOWS = 'unit-windows';

/**
 * Una corsa verde si pubblica solo se ha passato anche gli unit su Windows: senza (una corsa di prima del lavoro, o col
 * lavoro saltato) il cancello di release.yml può rifiutare quel commit a ogni giro, e nessuno lo sistema più (#1184). PURA.
 */
export function passaIlCancello(lavori) {
  return lavoroPassato(lavori, LAVORO_UNIT_WINDOWS);
}

const lavoroPassato = (lavori, nome) => (Array.isArray(lavori) ? lavori : []).some((j) => j?.name === nome && j.conclusion === 'success');

/** Le corse finite del workflow del verde su main, con qualunque esito. */
const corseFinite = (runs) => (Array.isArray(runs) ? runs : []).filter((r) => r?.head_sha
  && (!r.status || r.status === 'completed') && (!r.event || EVENTI.has(r.event)) && (!r.head_branch || r.head_branch === 'main'));

/** Le corse riuscite del workflow del verde su main, per commit (la più nuova per prima). PURA. */
export function corseVerdi(runs) {
  const perSha = new Map();
  for (const r of corseFinite(runs)) {
    if (r.conclusion === 'success' && !perSha.has(r.head_sha)) perSha.set(r.head_sha, r);
  }
  return perSha;
}

/**
 * Il primo sha di `primoGenitore` (main, dal più nuovo) che ha una corsa verde accettata da `valida`,
 * o ''. Un verde su un commit fuori da quella storia non conta: non è main. PURA (con la domanda iniettata).
 */
export function scegliUltimoVerde(runs, primoGenitore, valida = () => true) {
  const verdi = corseVerdi(runs);
  for (const sha of Array.isArray(primoGenitore) ? primoGenitore : []) {
    if (verdi.has(sha) && valida(verdi.get(sha))) return sha;
  }
  return '';
}

/**
 * Il verde si pubblica solo se è DOPO l'ultima versione: uno uguale non ha niente
 * di nuovo, uno più vecchio ripubblicherebbe codice vecchio sotto un numero nuovo.
 * `eAntenato(a, b)` dice se a sta nella storia di b. PURA (con la domanda iniettata).
 */
export function verdePiuNuovoDelTag(verde, tagSha, eAntenato) {
  if (!verde) return false;
  if (!tagSha) return true;
  return verde !== tagSha && Boolean(eAntenato(tagSha, verde));
}

/**
 * Il commit da pubblicare, '' se niente. La minor del canale stabile (`--stabile`) esce anche senza codice nuovo dopo
 * l'ultima versione, ma mai da un verde più vecchio di lei: a chi sta sul canale veloce tornerebbe indietro. PURA.
 */
export function shaDaPubblicare({ verde, tagSha, eAntenato, stabile = false }) {
  if (verdePiuNuovoDelTag(verde, tagSha, eAntenato)) return verde;
  return stabile && verde && verde === tagSha ? verde : '';
}

/**
 * Da quante ore c'è su main un commit verde più nuovo dell'ultima versione: conta il PRIMO diventato verde,
 * perché da allora ogni giro aveva qualcosa da pubblicare. NaN se non ce n'è. PURA (con la domanda iniettata).
 */
export function oreDalPrimoVerde(runs, primoGenitore, tagSha, eAntenato, adesso = Date.now(), valida = () => true) {
  const main = new Set(Array.isArray(primoGenitore) ? primoGenitore : []);
  let primo = NaN;
  for (const r of Array.isArray(runs) ? runs : []) {
    if (!r || !corseVerdi([r]).size || !main.has(r.head_sha)) continue;
    if (!verdePiuNuovoDelTag(r.head_sha, tagSha, eAntenato) || !valida(r)) continue;
    const quando = Date.parse(r.updated_at || r.created_at || '');
    if (Number.isFinite(quando) && !(quando >= primo)) primo = quando;
  }
  return Number.isFinite(primo) ? (adesso - primo) / 3.6e6 : NaN;
}

/**
 * Pubblicazione ferma: l'ultima versione ha più di `soglia` ore e su main c'è codice nuovo dopo di lei.
 * 'senza-verde' se nessun commit più nuovo è verde; 'dopo-il-verde' se un verde da pubblicare
 * c'è da più di `sogliaVerde` ore e non è uscito (cancello unit, numero, costruzione…); altrimenti ''. PURA.
 */
export function rilascioFermo({
  oreDallUltima, commitDopoTag, verdeDopoTag, oreDalVerde, soglia = SOGLIA_ORE, sogliaVerde = SOGLIA_VERDE_ORE,
} = {}) {
  if (!(Number.isFinite(oreDallUltima) && oreDallUltima > soglia && commitDopoTag > 0)) return '';
  if (!verdeDopoTag) return 'senza-verde';
  return Number.isFinite(oreDalVerde) && oreDalVerde > sogliaVerde ? 'dopo-il-verde' : '';
}

/**
 * Le corse pianificate di release.yml che oggi, dall'ora della notte, hanno pubblicato. Non basta la data dell'ultima
 * versione: un'uscita immediata di stamattina non racconta niente, e toglierebbe quella della notte che racconta (#4295).
 * `lavoriDi(corsa)` i suoi lavori. PURA (con la domanda iniettata).
 */
export function notteUscita(corse, lavoriDi, adesso = Date.now()) {
  const da = new Date(adesso).setUTCHours(ORA_DELLA_NOTTE_UTC, 0, 0, 0);
  return (Array.isArray(corse) ? corse : []).some((r) => r?.event === 'schedule' && Date.parse(r.created_at) >= da
    && lavoroPassato(lavoriDi(r), 'release'));
}

/**
 * Perché questa corsa non pubblica un verde che pure c'è: 'gia-uscita' per una corsa pianificata quando quella di
 * stanotte ha già pubblicato (è la riserva), 'niente-di-urgente' per una lanciata da una priorità 3 che intanto è già
 * uscita; '' se pubblica. L'avvio a mano pubblica sempre. PURA.
 */
export function perchePassaLaMano({ evento = '', soloUrgenti = false, urgenti = 0, notte = false } = {}) {
  if (soloUrgenti) return urgenti > 0 ? '' : 'niente-di-urgente';
  return evento === 'schedule' && notte ? 'gia-uscita' : '';
}

/** Una corsa in una riga: esito, commit, quando, link. PURA. */
export function rigaCorsa(r) {
  const esito = r?.conclusion || r?.status || '?';
  return `${esito} · ${String(r?.head_sha || '').slice(0, 9)} · ${r?.created_at || '?'} · ${r?.html_url || ''}`.trim();
}

/** Titolo e testo del feedback della pubblicazione ferma. Con `erroreApi` «nessun verde» sarebbe falso: non si è letto. PURA. */
export function testoRilascioFermo({ tag, oreDallUltima, commitDopoTag, verde, corsaVerde, scartata, corse, esecuzione, erroreApi } = {}) {
  const giorni = Math.floor((oreDallUltima || 0) / 24);
  const esito = erroreApi
    ? `ma se uno ha le prove importanti verdi non si sa: le corse su GitHub non si sono lette (${erroreApi})`
    : 'ma nessuno ha le prove importanti verdi';
  const righe = [
    `Nessuna versione nuova di Filo da ${giorni} giorni: l'ultima è ${tag}, e da allora su main sono entrati ${commitDopoTag} commit, ${esito} (.github/workflows/${WORKFLOW_VERDE}: prove importanti e catena degli aggiornamenti su Linux, unit test su Windows). Il lavoro di pubblicazione pubblica solo un commit con quella corsa verde, quindi gli utenti restano fermi a ${tag}.`,
  ];
  if (verde) righe.push('', `Ultimo commit di main con le prove importanti verdi${erroreApi ? ' fra quelli letti' : ''}: ${verde}${corsaVerde?.html_url ? ` (${corsaVerde.html_url})` : ''}, che non è più nuovo di ${tag}.`);
  else if (!erroreApi) righe.push('', 'Fra le ultime corse riuscite delle prove importanti su main non c\'è nessun commit verde.');
  if (scartata?.head_sha) {
    righe.push(`La corsa riuscita più nuova, su ${scartata.head_sha}${scartata.html_url ? ` (${scartata.html_url})` : ''}, non ha passato gli unit test su Windows: il cancello di pubblicazione rifarebbe quei controlli su Windows, quindi non conta come verde.`);
  }
  righe.push('', 'Ultime corse delle prove importanti su main:');
  const elenco = Array.isArray(corse) ? corse : [];
  righe.push(...(elenco.length ? elenco.map((r) => `  ${rigaCorsa(r)}`) : ['  (nessuna letta)']));
  righe.push(
    '',
    ...(erroreApi ? ['Prima di cercare rossi, guarda perché le corse non si leggono (GitHub giù, permesso mancante): se era un guasto passeggero, la prossima corsa della pubblicazione sceglie da sola. Il resto vale solo se, lette le corse, un verde manca davvero.'] : []),
    'Cosa fare: apri le corse rosse qui sopra, capisci quali rossi si ripetono e correggili finché un commit di main non torna verde. Ogni corsa rossa delle prove importanti su main ha già aperto il suo feedback, anche quando il rosso sono gli unit test su Windows: parti da quelli.',
    'I rossi di una corsa stanno nelle annotazioni dei suoi lavori, che dalla cloud si leggono con l\'API (gh api repos/<repo>/actions/runs/<corsa>/jobs, poi gh api repos/<repo>/check-runs/<id del lavoro>/annotations); il registro intero di un lavoro lo stampa gh api repos/<repo>/actions/jobs/<id del lavoro>/logs. Gli allegati dalla cloud non si scaricano.',
  );
  if (esecuzione) righe.push('', `Registro di questa esecuzione: ${esecuzione}`);
  return { titolo: `Pubblicazione ferma${tag ? ` alla ${tag}` : ''} da ${giorni} giorni: ${erroreApi ? 'le corse delle prove importanti non si sono lette' : 'nessun commit di main con le prove importanti verdi'}`, testo: righe.join('\n') };
}

/** Titolo e testo del feedback quando un verde c'è ma la pubblicazione non lo fa uscire. PURA. */
export function testoFermoDopoIlVerde({ tag, oreDallUltima, commitDopoTag, verde, corsaVerde, oreDalVerde, pubblicazioni, esecuzione, erroreApi } = {}) {
  const giorni = Math.floor((oreDallUltima || 0) / 24);
  const righe = [
    `Nessuna versione nuova di Filo da ${giorni} giorni: l'ultima è ${tag}, e da allora su main sono entrati ${commitDopoTag} commit. Un commit con le prove importanti verdi da pubblicare c'è da ${Math.round(oreDalVerde || 0)} ore, quindi la pubblicazione si ferma DOPO aver scelto il commit: nel lavoro per Windows (controlli unit, chiavi di default, numero di versione, costruzione, file nella bozza) o nel passaggio da bozza a pubblicata.`,
    '',
    `Il commit verde più nuovo: ${verde}${corsaVerde?.html_url ? ` (${corsaVerde.html_url})` : ''}.`,
  ];
  if (erroreApi) righe.push(`Attenzione: le corse non si sono lette tutte (${erroreApi}).`);
  righe.push('', 'Ultime corse del lavoro di pubblicazione:');
  const elenco = Array.isArray(pubblicazioni) ? pubblicazioni : [];
  righe.push(...(elenco.length ? elenco.map((r) => `  ${rigaCorsa(r)}`) : ['  (nessuna letta)']));
  righe.push(
    '',
    'Cosa fare: apri l\'ultima corsa rossa qui sopra e guarda quale passo si ferma. Se è un passo che apre già il suo feedback (controlli unit, chiavi di default), quel feedback esiste ma è fermo: portalo avanti o chiedi all\'owner. Se il passo non apre niente (numero di versione rifiutato o server che non risponde, costruzione fallita, file mancanti nella bozza), il guasto sta tutto qui.',
  );
  if (esecuzione) righe.push('', `Registro di questa esecuzione: ${esecuzione}`);
  return { titolo: `Pubblicazione ferma${tag ? ` alla ${tag}` : ''} da ${giorni} giorni: c'è un commit verde ma la versione non esce`, testo: righe.join('\n') };
}

/** Quanti commit sospetti entrano in un avviso, fra tutti i suoi elenchi: il testo di un feedback ha un tetto, e il taglio si dice. */
export const TETTO_COMMIT = 40;

/** I lavori di importanti.yml che fanno un allarme: come si dicono, e i file di prova che lanciano (gli unit li dice il registro). */
export const CONTROLLI = Object.freeze({
  importanti: { nome: 'delle prove importanti', file: [SPEC] },
  aggiornamenti: { nome: 'della catena degli aggiornamenti', file: CATENA_AGGIORNAMENTI },
  [LAVORO_UNIT_WINDOWS]: { nome: 'degli unit su Windows', file: [] },
});

/**
 * L'ultimo commit di main su cui il solo controllo `nome` è passato, o '': la corsa può essere rossa per un altro
 * controllo, che non deve allungare l'elenco dei sospetti (#1184.4). `lavoriDi(corsa)` i suoi lavori. PURA (con la domanda iniettata).
 */
export function ultimoVerdeDelControllo(nome, runs, primoGenitore, lavoriDi) {
  const finite = corseFinite(runs);
  for (const sha of primoGenitore) {
    if (finite.some((r) => r.head_sha === sha && lavoroPassato(lavoriDi(r), nome))) return sha;
  }
  return '';
}

/**
 * I commit entrati dopo l'ultimo verde dei `controlli`, per il feedback di un rosso su main: `righe` i più nuovi, `totale`
 * quanti sono, `errore` perché le corse non si sono lette: allora «nessun verde» sarebbe falso. PURA.
 */
export function testoDopoIlVerde({ controlli = [], verde = '', righe = [], totale = 0, errore = '' } = {}) {
  const chi = controlli.map((c) => CONTROLLI[c].nome).join(' e ');
  if (!verde) {
    return errore
      ? `L'ultimo verde ${chi} su main non si è letto (${errore}): da quale commit parta il guasto non si sa da qui.`
      : `Nessun verde ${chi} su main fra le ultime cento corse finite: da quale commit parta il guasto non si sa da qui.`;
  }
  const out = [`Commit entrati su main dopo l'ultimo verde ${chi} (${verde}), ${totale}:`, ...righe];
  const fuori = totale - righe.length;
  if (fuori > 0) out.push(`… elenco tagliato: altri ${fuori} commit, git log --first-parent ${verde}..HEAD`);
  return out.join('\n');
}

/** Quante fusioni arrivate dopo il commit provato si nominano nell'avviso. */
const TETTO_DOPO = 10;

/**
 * Le fusioni arrivate su main dopo il commit provato che toccano un file rosso: forse una correzione, ma non provata, quindi
 * l'allarme si apre lo stesso (#1229). `fusioni`: { riga, file }, dalla più nuova. '' se non ce n'è. PURA.
 */
export function testoGiaEntrati(fusioni) {
  if (!fusioni.length) return '';
  const fuori = fusioni.length - TETTO_DOPO;
  return [
    'Dopo il commit provato sono già entrati su main commit che toccano le prove rosse: può essere la correzione, rifalle sulla punta di main prima di lavorarci.',
    ...fusioni.slice(0, TETTO_DOPO).map((f) => `${f.riga} · tocca ${f.file.slice(0, 3).join(', ')}${f.file.length > 3 ? ` e altri ${f.file.length - 3} file rossi` : ''}`),
    ...(fuori > 0 ? [`… elenco tagliato: altri ${fuori} commit`] : []),
  ].join('\n');
}

/** Il tetto di una risposta di `gh api`: quello di Node (1 MB) le cento corse intere l'hanno superato, ENOBUFS (#1989). */
const GH_TETTO_BYTE = 64 * 1024 * 1024;
/** I soli campi di corse e lavori che la scelta e i testi leggono: la risposta non cresce coi campi che GitHub aggiunge. */
export const CAMPI_CORSA = ['id', 'head_sha', 'conclusion', 'status', 'event', 'head_branch', 'html_url', 'created_at', 'updated_at'];
export const CAMPI_LAVORO = ['name', 'conclusion'];
const SOLO_CORSE = `{workflow_runs: [(.workflow_runs // [])[] | {${CAMPI_CORSA.join(', ')}}]}`;
const SOLO_LAVORI = `{jobs: [(.jobs // [])[] | {${CAMPI_LAVORO.join(', ')}}]}`;

const git = (...a) => execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }).trim();
const gitForse = (...a) => { try { return git(...a); } catch { return ''; } };
const ghApi = (percorso, jq = '') => JSON.parse(execFileSync('gh', ['api', percorso, ...(jq ? ['--jq', jq] : [])], {
  encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: GH_TETTO_BYTE, windowsHide: true,
}));
const eAntenato = (a, b) => { try { git('merge-base', '--is-ancestor', a, b); return true; } catch { return false; } };
// Le fusioni su main, non i commit dei rami fusi; il commit del numero di versione non è codice.
const soloCodice = (da, a) => Number(gitForse('rev-list', '--count', '--first-parent', '--invert-grep', '--grep=^release: v[0-9]', `${da}..${a}`) || 0);

function leggiCorse(repo, filtro) {
  const j = ghApi(`repos/${repo}/actions/workflows/${WORKFLOW_VERDE}/runs?branch=main&${filtro}`, SOLO_CORSE);
  return Array.isArray(j?.workflow_runs) ? j.workflow_runs : [];
}

const leggiLavori = (repo, id) => ghApi(`repos/${repo}/actions/runs/${id}/jobs?per_page=100`, SOLO_LAVORI)?.jobs;
const primaRiga = (e) => String(e.stderr || e.message || e).trim().split('\n')[0];
const righeDi = (testo) => testo.split('\n').filter(Boolean);

/** Le fusioni su main dopo il commit provato (HEAD) che toccano `file`, coi file toccati. Lancia se main non si legge. */
function entratiDopo(file) {
  git('fetch', '--quiet', 'origin', 'main');
  const out = git('log', '--first-parent', '-m', '--name-only', '--format=%x00%h %s', 'HEAD..FETCH_HEAD', '--', ...file);
  return out.split('\0').map(righeDi).filter((r) => r.length).map(([riga, ...toccati]) => ({ riga, file: toccati }));
}

/** Gli indizi di un avviso di importanti.yml: le fusioni già arrivate sui file rossi, poi i sospetti di ogni controllo rosso. */
function indiziDelRosso({ controlli, registro, repo, primoGenitore }) {
  const pezzi = [];
  const rossi = controlli.flatMap((c) => CONTROLLI[c].file);
  if (registro && existsSync(registro)) rossi.push(...fileDaRifare(chiaviDelRegistroUnit(readFileSync(registro, 'utf8'), process.cwd())).file);
  if (rossi.length) {
    try { pezzi.push(testoGiaEntrati(entratiDopo(rossi))); } catch (e) {
      pezzi.push(`Se dopo il commit provato sia già entrata una correzione non si è letto (${primaRiga(e)}).`);
    }
  }

  let runs = [];
  let errore = '';
  try {
    if (!repo) throw new Error('GITHUB_REPOSITORY assente');
    runs = leggiCorse(repo, 'status=completed&per_page=100');
  } catch (e) { errore = primaRiga(e); }
  const letti = new Map();
  const lavoriDi = (r) => {
    if (!letti.has(r.id)) {
      letti.set(r.id, []);
      try { letti.set(r.id, leggiLavori(repo, r.id)); } catch (e) { errore ||= `lavori della corsa ${r.id}: ${primaRiga(e)}`; }
    }
    return letti.get(r.id);
  };
  const perVerde = new Map();
  for (const c of controlli) {
    const verde = ultimoVerdeDelControllo(c, runs, primoGenitore, lavoriDi);
    perVerde.set(verde, [...(perVerde.get(verde) || []), c]);
  }
  if (errore) console.error(`[verde] corse non lette tutte: ${errore}`);
  const tetto = Math.floor(TETTO_COMMIT / perVerde.size);
  for (const [verde, insieme] of perVerde) {
    const dopo = `${verde}..HEAD`;
    pezzi.push(testoDopoIlVerde({
      controlli: insieme, verde, errore,
      righe: verde ? righeDi(gitForse('log', '--first-parent', `--max-count=${tetto}`, '--format=%h %s', dopo)) : [],
      totale: verde ? Number(gitForse('rev-list', '--count', '--first-parent', dopo) || 0) : 0,
    }));
  }
  return pezzi.filter(Boolean).join('\n\n');
}

/** `--commit-dopo <controllo>… [--registro-unit <file>]`: i controlli rossi di cui dare gli indizi; null senza l'opzione. PURA. */
function opzioniDegliIndizi(argv) {
  const i = argv.indexOf('--commit-dopo');
  if (i < 0) return null;
  const r = argv.indexOf('--registro-unit');
  const controlli = argv.slice(i + 1, r > i ? r : undefined);
  const ignoti = controlli.filter((c) => !Object.hasOwn(CONTROLLI, c));
  if (!controlli.length || ignoti.length) throw new Error(`--commit-dopo vuole i controlli rossi fra ${Object.keys(CONTROLLI).join(', ')}, non «${ignoti.join(' ')}»`);
  return { controlli, registro: r < 0 ? '' : argv[r + 1] };
}

async function main() {
  const repo = process.env.GITHUB_REPOSITORY || '';
  const primoGenitore = righeDi(gitForse('rev-list', '--first-parent', `--max-count=${PROFONDITA}`, 'HEAD'));
  const indizi = opzioniDegliIndizi(process.argv.slice(2));
  if (indizi) {
    const testo = indiziDelRosso({ ...indizi, repo, primoGenitore });
    console.log(testo);
    // Il passo che lo cattura lo mette in un feedback, che può tagliarlo: nel registro resta intero.
    console.error(testo);
    return;
  }
  let runs = [];
  let erroreApi = '';
  try {
    if (!repo) throw new Error('GITHUB_REPOSITORY assente');
    runs = leggiCorse(repo, 'status=success&per_page=100');
  } catch (e) {
    erroreApi = primaRiga(e);
  }
  const passate = new Map();
  let erroreLavori = '';
  const valida = (r) => {
    if (!passate.has(r?.id)) {
      let ok = false;
      try {
        ok = r?.id != null && passaIlCancello(leggiLavori(repo, r.id));
      } catch (e) {
        erroreLavori ||= `lavori della corsa ${r?.id}: ${primaRiga(e)}`;
        ok = null;
      }
      passate.set(r?.id, ok);
    }
    return passate.get(r?.id) === true;
  };
  const verde = scegliUltimoVerde(runs, primoGenitore, valida);
  // Un verde trovato basta; senza, un errore nel leggere i lavori può essere il motivo, e si dice.
  if (!verde && erroreLavori && !erroreApi) erroreApi = erroreLavori;

  const testa = gitForse('rev-parse', 'HEAD');
  const tag = gitForse('describe', '--tags', '--abbrev=0', '--match', 'v*', 'HEAD');
  const tagSha = tag ? gitForse('rev-parse', `${tag}^{commit}`) : '';
  let pubblicataIl = '';
  if (tag && repo) {
    try { pubblicataIl = ghApi(`repos/${repo}/releases/tags/${tag}`)?.published_at || ''; } catch { /* sotto, la data del commit */ }
  }
  if (tag && !pubblicataIl) pubblicataIl = gitForse('log', '-1', '--format=%cI', tagSha);
  const oreDallUltima = pubblicataIl ? (Date.now() - Date.parse(pubblicataIl)) / 3.6e6 : NaN;
  const commitDopoTag = tag ? soloCodice(tag, 'HEAD') : 0;
  const verdeDopoTag = verdePiuNuovoDelTag(verde, tagSha, eAntenato);
  // Un verde vecchio trovato non basta a dire che dopo il tag non ce n'è, se i lavori di una corsa più nuova non si sono letti.
  const nonLette = erroreApi || (verdeDopoTag ? '' : erroreLavori);
  const stabile = process.argv.includes('--stabile');
  const soloUrgenti = process.env.SOLO_URGENTI === 'true';
  // La minor dovuta esce da qualunque corsa del lunedì, anche dalla riserva o da quella di una priorità 3 già uscita.
  const evento = process.env.GITHUB_EVENT_NAME;
  let notte = false;
  if (evento === 'schedule' && verdeDopoTag && !stabile) {
    // Illeggibili: si pubblica. Una versione in più costa meno di una notte senza.
    try { notte = notteUscita(ghApi(`repos/${repo}/actions/workflows/release.yml/runs?branch=main&event=schedule&per_page=20`, SOLO_CORSE)?.workflow_runs, (r) => leggiLavori(repo, r.id)); } catch (e) {
      console.error(`[verde] se stanotte è già uscita non si è letto: ${primaRiga(e)}`);
    }
  }
  const salta = verdeDopoTag && !stabile ? perchePassaLaMano({
    evento, soloUrgenti, notte,
    urgenti: soloUrgenti ? fusioniUrgenti({ da: tag, a: verde }).length : 0,
  }) : '';
  const sha = salta ? '' : shaDaPubblicare({ verde, tagSha, eAntenato, stabile });
  const corsaVerde = verde ? corseVerdi(runs).get(verde) : null;
  const soloPlaywright = scegliUltimoVerde(runs, primoGenitore);
  const corsaSoloPlaywright = soloPlaywright ? corseVerdi(runs).get(soloPlaywright) : null;
  // Scartata davvero, non solo illeggibile: di una corsa i cui lavori non si sono letti non si dice che non ha passato.
  const scartata = soloPlaywright !== verde && verdePiuNuovoDelTag(soloPlaywright, tagSha, eAntenato)
    && passate.get(corsaSoloPlaywright?.id) === false ? corsaSoloPlaywright : null;
  const esecuzione = process.env.GITHUB_RUN_ID
    ? `${process.env.GITHUB_SERVER_URL || 'https://github.com'}/${repo}/actions/runs/${process.env.GITHUB_RUN_ID}`
    : '';

  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `sha=${sha}\n`);

  const nonProvati = verde ? soloCodice(verde, 'HEAD') : null;
  const riassunto = [
    '## Quale commit si pubblica',
    '',
    sha
      ? `- Si pubblica \`${sha}\`, il commit più nuovo di main con le prove importanti verdi${corsaVerde?.html_url ? ` ([corsa](${corsaVerde.html_url}))` : ''}`
        + `${stabile ? `, come minor del canale stabile${verdeDopoTag ? '' : ` (lo stesso codice di ${tag})`}` : ''}.`
      : salta === 'gia-uscita'
        ? `- Niente da fare: la versione di stanotte è già uscita (${tag}). \`${verde}\` esce col prossimo giro.`
      : salta === 'niente-di-urgente'
        ? `- Niente da fare: la priorità 3 per cui era partita questa corsa è già uscita. \`${verde}\` esce col prossimo giro.`
      : verde
        ? `- Niente da pubblicare: il commit più nuovo con le prove importanti verdi${nonLette ? ', fra quelli letti,' : ''} è \`${verde}\`, non più nuovo di ${tag}.`
        : nonLette
          ? '- Niente da pubblicare: se un commit di main ha le prove importanti verdi non si sa.'
          : '- Niente da pubblicare: nessun commit di main ha le prove importanti verdi fra le ultime corse riuscite.',
    `- main adesso: \`${testa}\`.`,
    `- Commit di main dopo il verde, non ancora verdi o non ancora provati: ${nonProvati ?? (nonLette ? 'non si sa' : 'tutti (nessun verde)')}.`,
    tag
      ? `- Ultima versione: ${tag}, ${Number.isFinite(oreDallUltima) ? `${Math.round(oreDallUltima)} ore fa` : 'età sconosciuta'}; commit di codice dopo di lei: ${commitDopoTag}.`
      : '- Nessuna versione ancora pubblicata.',
  ];
  if (scartata) riassunto.push(`- \`${scartata.head_sha}\` ha la corsa verde ma non gli unit test su Windows: il cancello lo rifiuterebbe, non conta.`);
  if (nonLette) riassunto.push(`- Le corse delle prove importanti non si sono lette: ${nonLette}.`);

  const oreDalVerde = verdeDopoTag ? oreDalPrimoVerde(runs, primoGenitore, tagSha, eAntenato, Date.now(), valida) : NaN;
  const fermo = rilascioFermo({ oreDallUltima, commitDopoTag, verdeDopoTag, oreDalVerde });
  if (!fermo && tag && commitDopoTag > 0 && !verdeDopoTag && Number.isFinite(oreDallUltima)) {
    riassunto.push(`- Nessun commit verde ${nonLette ? 'letto ' : ''}dopo ${tag} da ${Math.round(oreDallUltima)} ore: sopra le ${SOGLIA_ORE} si apre un feedback.`);
  }
  if (Number.isFinite(oreDalVerde)) {
    riassunto.push(`- Il primo verde dopo ${tag || 'nessuna versione'} c'è da ${Math.round(oreDalVerde)} ore: se non esce entro ${SOGLIA_VERDE_ORE}, con l'ultima versione più vecchia di ${SOGLIA_ORE}, si apre un feedback.`);
  }
  if (fermo === 'senza-verde') riassunto.push('', `**Pubblicazione ferma da più di ${SOGLIA_ORE} ore: si apre un feedback e la corsa resta rossa.**`);
  if (fermo === 'dopo-il-verde') riassunto.push('', `**Pubblicazione ferma da più di ${SOGLIA_ORE} ore anche se un verde c'è: si apre un feedback e si prova lo stesso a pubblicare.**`);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${riassunto.join('\n')}\n`);
  console.log(riassunto.join('\n'));

  // Il guasto sta a valle, e può essere già passato: l'allarme parte, ma la pubblicazione si tenta lo stesso.
  // Un allarme che non arriva non deve fermarla: la corsa resta rossa solo se la pubblicazione fallisce.
  if (fermo === 'dopo-il-verde') {
    let pubblicazioni = [];
    try {
      const j = ghApi(`repos/${repo}/actions/workflows/release.yml/runs?branch=main&per_page=8`, SOLO_CORSE);
      pubblicazioni = Array.isArray(j?.workflow_runs) ? j.workflow_runs : [];
    } catch { /* il testo lo dice: nessuna letta */ }
    const { titolo, testo } = testoFermoDopoIlVerde({
      tag, oreDallUltima, commitDopoTag, verde, corsaVerde, oreDalVerde, pubblicazioni, esecuzione, erroreApi,
    });
    console.log(`::error::${titolo}`);
    if (!(await spedisciAllarme(titolo, testo, [chiaveDelFermo(CHIAVE_FERMO_DOPO_VERDE, tag)]))) {
      console.log('::error::l\'allarme della pubblicazione ferma non è partito: il guasto resta solo in questa corsa.');
    }
  }
  if (fermo === 'senza-verde') {
    let corse = [];
    try { corse = repo ? leggiCorse(repo, 'per_page=8') : []; } catch { /* il testo lo dice: nessuna letta */ }
    const { titolo, testo } = testoRilascioFermo({ tag, oreDallUltima, commitDopoTag, verde, corsaVerde, scartata, corse, esecuzione, erroreApi: nonLette });
    console.log(`::error::${titolo}`);
    await inviaAllarme(titolo, testo, [chiaveDelFermo(CHIAVE_FERMO, tag)]);
    process.exit(1);
  }
  if (erroreApi) {
    console.log(`::error::le corse delle prove importanti non si sono lette (${erroreApi}): senza, nessun commit risulta verde.`);
    process.exit(1);
  }
}

const eseguitoDirettamente = process.argv[1]
  && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (eseguitoDirettamente) await main();
