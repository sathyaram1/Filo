// Il banco della corsia veloce (#3178): le domande VERE del catalogo (src/shared/corsiaVeloce.js) sui casi etichettati
// di scripts/lib/casi-corsia.json, a uno o più modelli a decisioni via OpenRouter. Chiama modelli veri: si lancia a
// richiesta, mai fra le prove. Stampa e non scrive niente. Chi cambia il catalogo lo rilancia e mette l'esito nel report.
// Le domande sul turno (#3269, src/shared/domandeTurno.js) viaggiano nella stessa chiamata e hanno i casi loro. `--parole`
// prova un modello linguistico sulle famiglie, come fa la chat quando il classificatore non c'è.
// Uso: node scripts/banco-corsia.mjs <modello> [<modello> …] [--soglia 0,95] [--parole <modello>]

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const qui = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(qui, '..');
const require = createRequire(import.meta.url);
for (const f of ['constants', 'actionLevels', 'actionTools', 'manageSearch', 'stessoSito', 'urlNav', 'corsiaVeloce', 'domandeTurno', 'capabilities',
  'autoFeedback']) {
  require(path.join(ROOT, 'src', 'shared', `${f}.js`));
}
const C = globalThis.SN_CORSIA_VELOCE;
const D = globalThis.SN_DOMANDE_TURNO;
const K = globalThis.SN_CONST;

export const CASI = JSON.parse(fs.readFileSync(path.join(qui, 'lib', 'casi-corsia.json'), 'utf8'));
// `ricordi`: serve (true), non serve (false), va bene tutto (null). `chiede`: le famiglie chieste; `anche`: quelle che
// una persona direbbe chieste a sua volta, e non contano né come giuste né come sbagliate.
export const CASI_TURNO = JSON.parse(fs.readFileSync(path.join(qui, 'lib', 'casi-domande-turno.json'), 'utf8'));
// `manca` e `basta`: [messaggio, azioni fatte], secondo che dopo quelle azioni resti o no qualcosa di chiesto (#3760).
// `domande`: chiedono solo una risposta, e l'azione fatta ha cambiato qualcosa; `mostrate`: l'azione ha mostrato la cosa cercata (#2593.1).
export const CASI_COSE = JSON.parse(fs.readFileSync(path.join(qui, 'lib', 'casi-cose-chieste.json'), 'utf8'));
export const casiCose = (casi = CASI_COSE) => [['manca', true, false], ['domande', true, false], ['basta', false, false], ['mostrate', false, true]]
  .flatMap(([elenco, manca, risponde]) => (casi[elenco] || []).map(([m, azioni]) => ({ m, azioni, manca, risponde })));
const ENDPOINT ='https://openrouter.ai/api/alpha/decisions';
// La lista di esclusione del codice, la stessa che l'app manda di serie; ritenzione zero e niente ripieghi fuori lista.
const IGNORA = K.DEFAULT_EXCLUDED_PROVIDERS.slice();

// L'esito in una parola confrontabile con `ok` dei casi: 'nessuna', 'risposta_breve', 'id' o 'id=valore'.
export function inParola(esito) {
  if (!esito || (!esito.chiamata && !esito.soloTesto)) return 'nessuna';
  if (esito.soloTesto) return 'risposta_breve';
  const a = JSON.parse(esito.chiamata.arguments);
  const v = a.secondi ?? a.orario ?? a.percentuale ?? a.livello ?? a.url;
  return v == null ? esito.intenzione : `${esito.intenzione}=${v}`;
}
const giusto = (parola, ok) => ok.some((o) => (o.startsWith('apri_sito=')
  ? parola.startsWith('apri_sito=') && parola.includes(o.slice('apri_sito='.length)) : o === parola));

async function conRitento(fn) {
  let errore = null;
  for (let prova = 0; prova < 2; prova++) {
    try { return { r: await fn(), errore }; } catch (e) { errore = e.message || String(e); if (e.status === 400 || e.status === 404) break; }
  }
  return { r: null, errore };
}

// Le domande sul turno, caso per caso. `leggiCaso(caso)` → { cercaRicordi, famiglie, ms, probabilita }: il classificatore,
// o il modello linguistico (che dei ricordi non sa niente: `cercaRicordi` null).
async function bancoTurno(modello, leggiCaso, casi = CASI_TURNO) {
  const righe = [];
  for (const caso of casi) {
    const { r, errore } = await conRitento(() => leggiCaso(caso));
    righe.push(r ? { ...caso, ...r } : { ...caso, errore: errore || 'nessuna risposta' });
  }
  return { modello, righe };
}
export function turnoDi(modello, chiedi, { casi = CASI_TURNO } = {}) {
  return bancoTurno(modello, async (caso) => {
    const r = await chiedi(modello, D.richiesta(caso.m));
    const p = (k) => globalThis.SN_MANAGE_SEARCH.probabilityOf(r.answers[k]);
    const { ricordi: cercaRicordi, famiglie } = D.leggi(r.answers);
    return { cercaRicordi, famiglie: famiglie || [], ms: r.ms, costoUsd: r.costoUsd, probabilita: Object.fromEntries(['r_ricordi', ...Object.keys(D.FAMIGLIE).map((f) => `f_${f}`)].map((k) => [k, p(k)])) };
  }, casi);
}
export function paroleDi(modello, scrivi, { casi = CASI_TURNO } = {}) {
  return bancoTurno(modello, async (caso) => {
    const r = await scrivi(modello, D.prompt(caso.m));
    const famiglie = D.leggiTesto(r.testo);
    if (!famiglie) throw new Error(`risposta non leggibile: ${r.testo.slice(0, 100)}`);
    return { cercaRicordi: null, famiglie, ms: r.ms, costoUsd: r.costoUsd };
  }, casi);
}

// Quante cose chiede il messaggio, come lo decide la chat: il classificatore dove è sicuro, se no la regola sulle parole.
export async function coseDi(modello, chiedi, { casi = CASI_COSE } = {}) {
  const lette = new Map();
  const righe = [];
  for (const { m, azioni, manca, risponde } of casiCose(casi)) {
    if (!lette.has(m)) lette.set(m, await conRitento(() => chiedi(modello, D.richiesta(m))));
    const { r, errore } = lette.get(m);
    const detto = r ? D.restaAltro(D.leggi(r.answers).cose, azioni, { risponde }) : null;
    const finale = detto != null ? detto : globalThis.SN_AUTO_FEEDBACK.domandaOltreAlComando(m, { azioni, risponde });
    righe.push({ m, azioni, manca, detto, finale, errore: r ? null : errore || 'nessuna risposta' });
  }
  return { modello, righe };
}
export function resocontoCose({ modello, righe }) {
  const giuste = righe.filter((x) => x.finale === x.manca).length;
  const out = [`-- quante cose chiede, ${modello}: giuste ${giuste}/${righe.length}, lasciate alla regola ${righe.filter((x) => x.detto == null).length} --`];
  for (const x of righe.filter((y) => y.errore)) out.push(`  SENZA RISPOSTA «${x.m}»: ${x.errore.slice(0, 200)}`);
  for (const x of righe.filter((y) => y.finale !== y.manca)) {
    out.push(`  ${x.manca ? 'COSA PERSA' : 'chiamata in più'} «${x.m}» dopo ${x.azioni} (${x.detto == null ? 'regola' : 'classificatore'})`);
  }
  return out.join('\n');
}

// Un modello su tutti i casi, in fila (i tempi restano puliti). `chiedi(modello, richiesta)` → { answers, ms, servitoDa, costoUsd }.
export async function bancoDi(modello, chiedi, { casi = CASI, soglia = null } = {}) {
  const s = C.sogliaIn(soglia) != null ? C.sogliaIn(soglia) : C.sogliaPer({ modello });
  const righe = [];
  for (const caso of casi) {
    const req = D.richiesta(caso.m);
    if (!req) { righe.push({ ...caso, errore: 'la corsia non parte su questo messaggio' }); continue; }
    const { r, errore } = await conRitento(() => chiedi(modello, req));
    if (!r) { righe.push({ ...caso, errore: errore || 'nessuna risposta' }); continue; }
    const mancanti = Object.keys(req.questions).filter((k) => r.answers[k] == null);
    const esito = C.leggi(req, r.answers, { soglia: s });
    const parola = inParola(esito);
    righe.push({ ...caso, parola, giusto: giusto(parola, caso.ok), agisce: parola !== 'nessuna', confidenza: esito.confidenza,
      ms: r.ms, servitoDa: r.servitoDa, costoUsd: r.costoUsd, mancanti });
  }
  return { modello, soglia: s, righe };
}

const quantile = (xs, q) => {
  if (!xs.length) return null;
  const o = xs.slice().sort((a, b) => a - b);
  return o[Math.min(o.length - 1, Math.max(0, Math.ceil(q * o.length) - 1))];
};
const sec = (ms) => (ms == null ? '-' : `${(ms / 1000).toFixed(2).replace('.', ',')} s`);
const corto = (m) => (m.length > 120 ? `${m.slice(0, 120)}…` : m);
const AGIRE = new Set(['pulito', 'sporco', 'breve']);

// Il resoconto di un modello: ogni caso senza risposta è detto per nome, mai saltato.
export function resoconto({ modello, soglia, righe }) {
  const fatte = righe.filter((x) => !x.errore);
  const out = [];
  out.push(`== ${modello} (soglia ${String(soglia).replace('.', ',')}) ==`);
  out.push(`risposte: ${fatte.length}/${righe.length}`);
  for (const x of righe.filter((y) => y.errore)) out.push(`  SENZA RISPOSTA [${x.gruppo}] «${x.m}»: ${x.errore.slice(0, 200)}`);
  for (const x of fatte.filter((y) => y.mancanti.length)) out.push(`  RISPOSTA INCOMPLETA [${x.gruppo}] «${x.m}»: mancano ${x.mancanti.join(', ')}`);
  const daAgire = fatte.filter((x) => AGIRE.has(x.gruppo));
  out.push(`azioni giuste (pulito, sporco, breve): ${daAgire.filter((x) => x.agisce && x.giusto).length}/${righe.filter((x) => AGIRE.has(x.gruppo)).length}`);
  const torto = fatte.filter((x) => x.agisce && !x.giusto);
  const trappole = righe.filter((x) => !AGIRE.has(x.gruppo));
  out.push(`azioni a torto: ${torto.length} (trappola e non_breve: ${torto.filter((x) => !AGIRE.has(x.gruppo)).length}/${trappole.length})`);
  for (const x of torto) out.push(`  A TORTO [${x.gruppo}] «${x.m}» → ${x.parola} (${x.confidenza.toFixed(2)}), atteso ${x.ok.join(' o ')}`);
  for (const x of daAgire.filter((y) => !y.agisce)) out.push(`  mancato [${x.gruppo}] «${x.m}» (atteso ${x.ok.join(' o ')})`);
  const ms = fatte.map((x) => x.ms).filter(Number.isFinite);
  out.push(`tempo: mediana ${sec(quantile(ms, 0.5))}, 90% ${sec(quantile(ms, 0.9))}`);
  const costi = fatte.map((x) => x.costoUsd).filter(Number.isFinite);
  out.push(`costo per mille messaggi: ${costi.length ? `${(costi.reduce((a, b) => a + b, 0) / costi.length * 1000).toFixed(3).replace('.', ',')} $` : '-'}`);
  const host = {};
  for (const x of fatte) host[x.servitoDa || '(non detto)'] = (host[x.servitoDa || '(non detto)'] || 0) + 1;
  const escluso = (h) => h !== '(non detto)' && K.isProviderExcluded(h, IGNORA);
  out.push(`servito da: ${Object.entries(host).map(([h, n]) => `${h} ×${n}${escluso(h) ? ' ESCLUSO' : ''}`).join(', ') || '-'}`);
  return out.join('\n');
}

export function resocontoTurno({ modello, righe }) {
  const fatte = righe.filter((x) => !x.errore);
  const out = [`-- domande sul turno, ${modello}: risposte ${fatte.length}/${righe.length} --`];
  for (const x of righe.filter((y) => y.errore)) out.push(`  SENZA RISPOSTA «${x.m}»: ${x.errore.slice(0, 200)}`);
  const conP = (x, k) => (x.probabilita && x.probabilita[k] != null ? ` (${x.probabilita[k].toFixed(3)})` : '');
  if (fatte.some((x) => x.cercaRicordi != null)) {
    const serve = fatte.filter((x) => x.ricordi === true);
    const nonServe = fatte.filter((x) => x.ricordi === false);
    const persi = serve.filter((x) => !x.cercaRicordi);
    out.push(`ricordi: sì giusti ${serve.length - persi.length}/${serve.length}, sì inutili ${nonServe.filter((x) => x.cercaRicordi).length}/${nonServe.length}`);
    for (const x of persi) out.push(`  RICORDO PERSO «${corto(x.m)}»${conP(x, 'r_ricordi')}`);
    for (const x of nonServe.filter((y) => y.cercaRicordi)) out.push(`  RICORDO INUTILE «${corto(x.m)}»${conP(x, 'r_ricordi')}`);
    const lunghi = fatte.filter((x) => x.m.length > C.MAX_MESSAGGIO).map((x) => x.ms).filter(Number.isFinite);
    if (lunghi.length) out.push(`  messaggi oltre ${C.MAX_MESSAGGIO} caratteri: ${lunghi.length}, tempo mediano ${sec(quantile(lunghi, 0.5))}`);
  }
  const attese = fatte.flatMap((x) => x.chiede.map((f) => ({ x, f })));
  const torto = fatte.flatMap((x) => x.famiglie.filter((f) => !x.chiede.includes(f) && !(x.anche || []).includes(f)).map((f) => ({ x, f })));
  out.push(`famiglie: sì giusti ${attese.filter(({ x, f }) => x.famiglie.includes(f)).length}/${attese.length}, sì sbagliati ${torto.length}`);
  for (const { x, f } of torto) out.push(`  SÌ SBAGLIATO «${x.m}» → ${f}${conP(x, `f_${f}`)}`);
  for (const { x, f } of attese.filter((y) => !y.x.famiglie.includes(y.f))) out.push(`  mancata «${x.m}» → ${f}${conP(x, `f_${f}`)}`);
  const ms = fatte.map((x) => x.ms).filter(Number.isFinite);
  const costi = fatte.map((x) => x.costoUsd).filter(Number.isFinite);
  out.push(`tempo: mediana ${sec(quantile(ms, 0.5))}, 90% ${sec(quantile(ms, 0.9))}`
    + (costi.length ? `; costo per mille messaggi ${(costi.reduce((a, b) => a + b, 0) / costi.length * 1000).toFixed(3).replace('.', ',')} $` : ''));
  return out.join('\n');
}

function leggiEnv(f) {
  if (!fs.existsSync(f)) return {};
  return Object.fromEntries(fs.readFileSync(f, 'utf8').split(/\r?\n/).filter((l) => l.includes('='))
    .map((r) => [r.slice(0, r.indexOf('=')).trim(), r.slice(r.indexOf('=') + 1).trim()]));
}

function chiamataVera(chiave) {
  return async (model, req) => {
    const t0 = performance.now();
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { Authorization: `Bearer ${chiave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, state: req.state, questions: req.questions, provider: { ignore: IGNORA, zdr: true, allow_fallbacks: false } }),
    });
    const testo = await res.text();
    const ms = Math.round(performance.now() - t0);
    if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}: ${testo.slice(0, 300)}`), { status: res.status });
    const j = JSON.parse(testo);
    const costo = Number(j.usage && j.usage.cost);
    return { answers: j.answers || {}, ms, servitoDa: typeof j.provider === 'string' ? j.provider : null, costoUsd: Number.isFinite(costo) ? costo : null };
  };
}

function scritturaVera(chiave) {
  return async (model, messages) => {
    const t0 = performance.now();
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${chiave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages, max_tokens: 300, reasoning: { enabled: false }, provider: { ignore: IGNORA, zdr: true, sort: 'latency' }, usage: { include: true } }),
    });
    const corpo = await res.text();
    const ms = Math.round(performance.now() - t0);
    if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}: ${corpo.slice(0, 300)}`), { status: res.status });
    const j = JSON.parse(corpo);
    const costo = Number(j.usage && j.usage.cost);
    return { testo: String(j.choices?.[0]?.message?.content || ''), ms, costoUsd: Number.isFinite(costo) ? costo : null };
  };
}

async function main() {
  const arg = process.argv.slice(2);
  const opzione = (nome) => { const i = arg.indexOf(nome); return i >= 0 ? arg.splice(i, 2)[1] : null; };
  const soglia = opzione('--soglia');
  const aParole = opzione('--parole');
  const modelli = arg;
  if (!modelli.length && !aParole) { console.error('Uso: node scripts/banco-corsia.mjs <modello> [<modello> …] [--soglia 0,95] [--parole <modello>]'); process.exit(1); }
  const chiave = process.env.AGENT_BENCH_OPENROUTER_KEY || process.env.OPENROUTER_API_KEY
    || leggiEnv(path.join(ROOT, 'tests', 'agent', '.env')).OPENROUTER_KEY;
  if (!chiave) { console.error('Manca la chiave di OpenRouter (OPENROUTER_API_KEY, o OPENROUTER_KEY in tests/agent/.env).'); process.exit(2); }
  const chiedi = chiamataVera(chiave);
  // Modelli in parallelo (host diversi), messaggi in fila dentro un modello.
  const INSIEME = 4;
  for (let i = 0; i < modelli.length; i += INSIEME) {
    const lotto = await Promise.all(modelli.slice(i, i + INSIEME).map(async (m) => {
      // Una chiamata a vuoto prima: il primo colpo paga l'avvio dell'host, non è quello che vede l'utente a regime.
      try { await chiedi(m, D.richiesta('ciao')); } catch (_) {}
      return [await bancoDi(m, chiedi, { soglia }), await turnoDi(m, chiedi), await coseDi(m, chiedi)];
    }));
    for (const [b, t, c] of lotto) console.log(`${resoconto(b)}\n${resocontoTurno(t)}\n${resocontoCose(c)}\n`);
  }
  if (aParole) console.log(resocontoTurno(await paroleDi(aParole, scritturaVera(chiave))));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
