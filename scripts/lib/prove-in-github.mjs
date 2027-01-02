// Gli spec e gli unit di finish:check su più macchine di GitHub insieme (#4475): in fila nel contenitore erano mezz'ora di
// attesa. Vale solo l'esito di una corsa sul commit provato; ciò che GitHub non dice si corre qui, come prima.
// Workflow: .github/workflows/prove-ramo.yml. Regole: tests/unit/proveInGithub.test.mjs.

import { execFileSync } from './lanci-nascosti.cjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sessioneCloud } from './sessione-cloud.mjs';

const WORKFLOW = 'prove-ramo.yml';
/** Il passo del workflow il cui rosso è una prova rossa; un rosso altrove è un guasto della macchina. */
export const PASSO_PROVE = 'Prove';
export const VAR_QUI = 'FILO_PROVE_QUI';

// Una macchina spende circa 45 secondi a prepararsi: pezzi molto più corti di così li ripagano male. I minuti della mappa
// sono quelli della suite, che registra anche la copertura: senza, lo stesso spec dura poco più della metà.
export const MINUTI_PER_PARTE = 2.5;
// Uno spec che la mappa non ha mai misurato può durare anche tre minuti: ne riempie una da solo, finché ce ne sono.
const MINUTI_MAI_MISURATO = MINUTI_PER_PARTE;
// Con gli unit fanno al più una ventina: GitHub ne ha date 28 insieme senza coda, e di solito ne sono occupate 11.
export const PARTI_SPEC_MAX = 10;
// Gli unit sono circa 28 minuti di prove, che una macchina corre a tre per volta.
export const PARTI_UNIT = 8;
// Una macchina libera parte in meno di mezzo minuto: dopo tre c'è coda, e correre qui costa meno che aspettare.
export const ATTESA_MACCHINA_MS = 3 * 60_000;
// Oltre, qualcosa è appeso. Largo: la parte più lunga prevista sta sotto i dieci minuti.
export const ATTESA_CORSA_MS = 25 * 60_000;
const OGNI_MS = 10_000;

/** Perché le prove restano qui, '' se vanno in GitHub. Solo in cloud: sul PC dell'owner il ramo non si spinge da sé. PURA. */
export function motivoPerQui({ env = {}, checkOnly }) {
  if (!checkOnly || !sessioneCloud(env)) return 'fuori dalle routine';
  return env[VAR_QUI] === '1' ? `${VAR_QUI}=1` : '';
}

/**
 * Uno spec che si può correre a pezzi su macchine diverse: ogni prova apre il suo Filo e non conta su quella di prima.
 * Nel dubbio no: un pezzo senza la sua preparazione sarebbe un falso rosso. PURA.
 */
export const siDivide = (testo) => Boolean(testo) && !/\b(?:before|after)All\b|\.configure\s*\(|\.serial\b|^let\s/m.test(testo);

/**
 * Gli spec divisi fra le macchine, i più lunghi per primi sulla più scarica. → [{ nome, lanci, specs, minuti }].
 * `tempi`: i millisecondi della mappa; `testoDi(spec)`: il sorgente, per sapere se uno lungo si può dividere. PURA.
 */
export function dividiSpec(specs, { nome = 'spec', tempi = new Map(), testoDi = () => '', max = PARTI_SPEC_MAX } = {}) {
  const pezzi = specs.flatMap((s) => {
    const file = `${s}.spec.mjs`;
    const min = tempi.get(file) ? tempi.get(file) / 60_000 : MINUTI_MAI_MISURATO;
    const n = min > MINUTI_PER_PARTE && siDivide(testoDi(file)) ? Math.ceil(min / MINUTI_PER_PARTE) : 1;
    return Array.from({ length: n }, (_, i) => ({ s, min: min / n, lancio: n > 1 ? `--fully-parallel --shard=${i + 1}/${n} ${file}` : '' }));
  }).sort((a, b) => b.min - a.min);
  const totale = pezzi.reduce((t, p) => t + p.min, 0);
  const parti = Array.from({ length: Math.min(max, pezzi.length, Math.ceil(totale / MINUTI_PER_PARTE)) }, () => ({ min: 0, pezzi: [] }));
  for (const p of pezzi) {
    const meno = parti.reduce((a, b) => (b.min < a.min ? b : a));
    meno.min += p.min;
    meno.pezzi.push(p);
  }
  return parti.map(({ min, pezzi: suoi }, i) => {
    const interi = suoi.filter((p) => !p.lancio).map((p) => `${p.s}.spec.mjs`);
    return { nome: `${nome} ${i + 1}`, minuti: min, specs: suoi.map((p) => p.s), lanci: [...(interi.length ? [interi.join(' ')] : []), ...suoi.filter((p) => p.lancio).map((p) => p.lancio)] };
  });
}

/** Le parti degli unit, per il `--test-shard` di node. PURA. */
export const dividiUnit = (n = PARTI_UNIT) => Array.from({ length: n }, (_, i) => ({ nome: `unit ${i + 1}`, unit: `${i + 1}/${n}` }));

/** Com'è andata una parte: 'verde', 'rossa', 'aperta', o 'senza' se la macchina non ha dato un esito delle prove. PURA. */
export function esitoDellaParte(job) {
  if (!job || job.status !== 'completed') return 'aperta';
  const passo = (job.steps || []).find((s) => s.name === PASSO_PROVE);
  if (!passo) return 'senza';
  if (job.conclusion === 'success' && passo.conclusion === 'success') return 'verde';
  return passo.conclusion === 'failure' ? 'rossa' : 'senza';
}

/**
 * Gli esiti di una corsa, parte per parte. Una corsa di un altro commit non dice niente di questo. `verdi`: gli spec le
 * cui parti sono tutte verdi. `unit`: 'verdi', 'rossi' o 'senza'. PURA.
 */
export function leggiEsiti({ corsa, jobs, parti, sha }) {
  if (!corsa || corsa.head_sha !== sha) return { esiti: [], verdi: [], rosse: [], unit: 'senza' };
  const di = new Map((jobs || []).map((j) => [j.name, j]));
  const esiti = parti.map((p) => ({ ...p, job: di.get(p.nome), esito: esitoDellaParte(di.get(p.nome)) }));
  const unit = esiti.filter((p) => p.unit);
  return {
    esiti,
    verdi: specVerdi(esiti),
    rosse: esiti.filter((p) => p.esito === 'rossa'),
    unit: unit.some((p) => p.esito === 'rossa') ? 'rossi' : unit.length && unit.every((p) => p.esito === 'verde') ? 'verdi' : 'senza',
  };
}

/** Gli spec verdi in ogni parte che li corre: la parte è verde, o è rossa e il suo registro li dà passati (`passati`). PURA. */
function specVerdi(esiti) {
  const conSpec = esiti.filter((p) => p.specs);
  const nonVerdi = new Set(conSpec.flatMap((p) => (p.esito === 'verde' ? [] : p.specs.filter((s) => !(p.passati || []).includes(s)))));
  return [...new Set(conSpec.flatMap((p) => p.specs))].filter((s) => !nonVerdi.has(s));
}

const righePulite = (testo) => String(testo || '').split('\n').map((r) => r.replace(/^\uFEFF?\d{4}-\d\d-\d\dT[\d:.]+Z /, '').replace(/\u001b\[[\d;]*m/g, ''));

/**
 * Gli spec passati su una macchina rossa, dal racconto di Playwright: almeno un caso verde e nessuno rosso all'ultimo
 * tentativo. Nessuno se il registro non torna (un lancio senza conclusione, un errore fuori dai casi, rossi contati che
 * non si ritrovano): un verde di troppo farebbe passare un ramo rotto. PURA.
 */
export function passatiDalRegistro(testo, { specs, lanci }) {
  const righe = righePulite(testo);
  const conta = (cosa) => righe.flatMap((r) => { const m = new RegExp(`^ {2}(\\d+) ${cosa}\\b`).exec(r); return m ? [Number(m[1])] : []; });
  const casi = new Map();
  for (const r of righe) {
    const m = /^\s+(✓|✘)\s+\d+ (tests\/\S+)\.spec\.mjs(:\d+:\d+ › .*?)(?: \(retry #\d+\))?(?: \([\d.]+m?s\)| \([\d.]+m\))?\s*$/.exec(r);
    if (m) casi.set(m[2] + m[3], { spec: m[2], verde: m[1] === '✓' });
  }
  const rossi = [...casi.values()].filter((c) => !c.verde);
  const torna = conta('passed').length === lanci.length && !conta('(?:interrupted|did not run|errors? (?:was|were))').length
    && rossi.length > 0 && conta('failed').reduce((a, b) => a + b, 0) === rossi.length;
  if (!torna) return [];
  const conRossi = new Set(rossi.map((c) => c.spec));
  const visti = new Set([...casi.values()].map((c) => c.spec));
  return specs.filter((s) => visti.has(s) && !conRossi.has(s));
}

/** Le righe di una parte rossa di spec che dicono cosa è rosso, dal registro del lavoro; il resto sta nel file. PURA. */
export function rossiDalRegistro(testo, max = 120) {
  const righe = righePulite(testo);
  const fine = righe.findIndex((r) => r.startsWith('##[error]Process completed'));
  const delPasso = fine < 0 ? righe : righe.slice(0, fine);
  const primo = delPasso.findIndex((r) => /^\s+1\) tests\//.test(r));
  const buone = primo < 0 ? delPasso.slice(-40) : delPasso.slice(primo);
  return buone.length > max ? [...buone.slice(0, max), `… altre ${buone.length - max} righe nel registro`] : buone;
}

const SEGNO_UNIT = '[registro-unit] ';

/** Le righe di riepilogo-unit.mjs stampate da una parte degli unit, per giudicarne i rossi come quelli di qui. PURA. */
export function registroUnit(testo) {
  return String(testo || '').split('\n').flatMap((r) => {
    const i = r.indexOf(SEGNO_UNIT);
    if (i < 0) return [];
    try { return [JSON.parse(r.slice(i + SEGNO_UNIT.length))]; } catch (_) { return []; }
  });
}

const ghVero = (args) => execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], timeout: 60_000 });
const primaRiga = (e) => String((e && (e.stderr || e.message)) || e).trim().split('\n')[0].slice(0, 200);
const dormi = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/**
 * Lancia la corsa su `sha`, che dev'essere la punta del ramo in GitHub. → { errore } o la corsa aperta:
 * `attendi()` aspetta e dà gli esiti di leggiEsiti (con `nota` se qualcosa resta da correre qui), `chiudi()` la ferma se
 * nessuno la aspetta più. `gh`, `ora` e `aspetta` li sostituiscono le prove.
 */
export function lanciaInGithub({ repo, branch, sha, parti, cartella, gh = ghVero, ora = Date.now, aspetta = dormi }) {
  const api = (...args) => gh(['api', ...args]);
  const partita = ora();
  let id;
  try {
    const mandate = parti.map(({ nome, lanci, unit }) => ({ nome, ...(lanci ? { lanci } : {}), ...(unit ? { unit } : {}) }));
    const r = JSON.parse(api('-X', 'POST', `repos/${repo}/actions/workflows/${WORKFLOW}/dispatches`, '-f', `ref=${branch}`, '-F', 'return_run_details=true',
      '-f', `inputs[richiesta]=${sha.slice(0, 8)}`, '-f', `inputs[parti]=${JSON.stringify(mandate)}`) || '{}');
    id = Number(r.workflow_run_id);
  } catch (e) { return { errore: primaRiga(e) }; }
  if (!id) return { errore: 'GitHub non dice quale corsa ha aperto' };
  let chiusa = false;
  const chiudi = () => {
    if (chiusa) return;
    chiusa = true;
    try { api('-X', 'POST', `repos/${repo}/actions/runs/${id}/cancel`); } catch (_) { /* finita intanto, o la ferma il suo tetto */ }
  };
  const leggi = () => ({
    corsa: JSON.parse(api(`repos/${repo}/actions/runs/${id}`)),
    jobs: JSON.parse(api(`repos/${repo}/actions/runs/${id}/jobs?per_page=100`)).jobs,
  });
  const attendi = () => {
    let letto = null;
    let guasti = 0;
    let nota = '';
    for (;;) {
      try { letto = leggi(); guasti = 0; } catch (e) {
        guasti += 1;
        if (guasti >= 6) { nota = `GitHub non risponde (${primaRiga(e)})`; break; }
      }
      if (letto && letto.corsa.head_sha !== sha) { nota = `GitHub ha provato ${String(letto.corsa.head_sha).slice(0, 8)}, non questo commit`; break; }
      const aperte = letto ? letto.jobs.filter((j) => j.status !== 'completed') : [];
      // La corsa si chiude qualche secondo dopo l'ultima parte: gli esiti ci sono già tutti.
      if (letto && (letto.corsa.status === 'completed' || (letto.jobs.length >= parti.length && !aperte.length))) { chiusa = true; break; }
      const passati = ora() - partita;
      if (passati > ATTESA_MACCHINA_MS && letto && !aperte.some((j) => j.status === 'in_progress')) { nota = 'GitHub non ha una macchina libera'; break; }
      if (passati > ATTESA_CORSA_MS) { nota = `GitHub non ha finito in ${ATTESA_CORSA_MS / 60_000} minuti`; break; }
      aspetta(OGNI_MS);
    }
    chiudi();
    const esiti = leggiEsiti({ corsa: letto?.corsa, jobs: letto?.jobs, parti, sha });
    const registroDi = (p) => api(`repos/${repo}/actions/jobs/${p.job.id}/logs`);
    for (const p of esiti.rosse.filter((x) => x.specs)) {
      try {
        const testo = registroDi(p);
        p.registro = join(cartella, `filo-prove-github-${id}-${p.nome.replace(/\W+/g, '-')}.log`);
        writeFileSync(p.registro, testo);
        p.righe = rossiDalRegistro(testo);
        p.passati = passatiDalRegistro(testo, p);
      } catch (e) { p.righe = [`il registro non si legge (${primaRiga(e)}): ${p.job.html_url}`]; }
    }
    // Un rosso fra gli unit si giudica sul registro di tutte le parti; se uno manca, si rifanno interi sulla fusione.
    let righeUnit = [];
    if (esiti.unit === 'rossi') {
      try { righeUnit = esiti.esiti.filter((p) => p.unit).flatMap((p) => registroUnit(registroDi(p))); } catch (_) { righeUnit = []; }
    }
    return { ...esiti, verdi: specVerdi(esiti.esiti), righeUnit, nota, minuti: (ora() - partita) / 60_000 };
  };
  return { id, parti, url: `https://github.com/${repo}/actions/runs/${id}`, attendi, chiudi };
}

/**
 * Manda in GitHub gli unit e gli spec scelti che nessun lancio ha già visto verdi. → la corsa aperta, o null se si corre
 * tutto qui (il perché si stampa). `spingi()` porta il commit in GitHub, '' o il perché no; `dir` è l'albero provato.
 */
export function proveInGithub({ env = process.env, checkOnly, repo, branch, sha, blocking = [], informative = [], verdi = new Set(), tempi, dir, cartella, spingi, scrivi = console.log, ...prove }) {
  if (motivoPerQui({ env, checkOnly }) || !repo) return null;
  const qui = (perche) => { scrivi(`\n▸ Le prove girano tutte qui, in fila: ${perche}.`); return null; };
  const fermo = spingi();
  if (fermo) return qui(`GitHub non ha questo commit (${primaRiga(fermo)})`);
  const testoDi = (file) => { try { return readFileSync(join(dir, file), 'utf8'); } catch (_) { return ''; } };
  const restano = (specs) => specs.filter((s) => !verdi.has(s));
  const spec = dividiSpec(restano(blocking), { tempi, testoDi });
  // I rossi noti stanno in macchine loro: il loro rosso non ferma.
  const noti = dividiSpec(restano(informative), { nome: 'rossi noti', tempi, testoDi, max: 2 }).map((p) => ({ ...p, noti: true }));
  const parti = [...spec, ...noti, ...dividiUnit()];
  const corsa = lanciaInGithub({ repo, branch, sha, parti, cartella, ...prove });
  if (corsa.errore) return qui(`GitHub non le ha fatte partire (${corsa.errore})`);
  const quanti = new Set([...spec, ...noti].flatMap((p) => p.specs)).size;
  scrivi(`\n▸ Le prove girano in GitHub su ${parti.length} macchine insieme: gli unit${quanti ? ` e ${quanti} spec` : ''}. Di solito bastano 5 minuti. ${corsa.url}`);
  return corsa;
}

/** Il racconto degli esiti, coi rossi degli spec per esteso. PURA. */
export function testoEsiti({ esiti, verdi, rosse, unit, nota, minuti }) {
  const conSpec = esiti.filter((p) => p.specs);
  const quanti = new Set(conSpec.flatMap((p) => p.specs)).size;
  const righe = [`▸ GitHub, in ${minuti.toFixed(1)} minuti: unit ${unit === 'senza' ? 'senza esito' : unit}${quanti ? `, spec verdi ${verdi.length} su ${quanti}` : ''}.`];
  for (const p of rosse.filter((x) => x.specs)) {
    righe.push('', `✗ ${p.nome}${p.noti ? ', fra i rossi noti (non ferma)' : ''}: ${p.specs.filter((s) => !(p.passati || []).includes(s)).join(', ')}`, ...(p.righe || []), ...(p.registro ? [`  Registro intero: ${p.registro}`] : []));
  }
  const senza = unit === 'senza' || conSpec.some((p) => p.esito !== 'verde' && p.esito !== 'rossa');
  if (nota || senza) righe.push('', `▸ ${nota || 'Una macchina non ha dato un esito'}: quello che manca lo corro qui.`);
  return righe.join('\n');
}
