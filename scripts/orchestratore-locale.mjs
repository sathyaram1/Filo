// L'orchestratore dei lavori locali (#956): worktree, lavoratore, verificatori, chiusura e deploy, senza una sessione in mezzo.
// La sessione resta per le decisioni: legge `stato` e risponde con `riprendi`. Logica e regole in scripts/lib/orchestratore.mjs.
// Uso: npm run orchestra -- aggiungi <N>… | avvia [opzioni] [--dry-run] | stato | riprendi <N> ["risposta"] | togli <N>
//      | fusioni-server [--dry-run] (i lavori server passati in cloud: fusione e deploy dal PC, #1159; li fa anche avvia)

import { spawn, spawnSync, execFileSync } from './lib/lanci-nascosti.cjs';
import {
  existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmdirSync, symlinkSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { cpus, freemem, homedir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  OPZIONI_BASE, apriDerivatiDi, apriTuttoDi, coda, creaMotore, modoDerivati, nuovaPratica, oraLocale, rigaStato, riprendi, slugDi, togliWorktree,
} from './lib/orchestratore.mjs';
import { daAprire } from './lib/domande-locali.mjs';
import { cartellaDelServer } from './server-fondi-pratica.mjs';
import { ENV_FILE as ENV_BIGLIETTO, attesePcConStato, fineAttesa, fondiApp, percorsoDiChiLancia, rigaSporco } from './lib/biglietto-locale.mjs';
import { fusioniServer } from './lib/fusioni-server.mjs';
import { REGOLE_DEI_SOTTOAGENTI } from './lib/letture-esterne.mjs';
import { MODELLI, SFORZI } from './lib/orchestratore-cieco.mjs';
import { preparaCopia } from './lib/prepara-copia.mjs';
import { VIETATI_A_CHI_LEGGE } from './lib/sola-lettura.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const USO = 'Uso: npm run orchestra -- aggiungi <N> [<N>…] [--slug <nome>] [--file <regola,regola>] [--richiesta "<testo>"]\n'
  + '                          avvia [--paralleli N] [--tetto N] [--derivati non-locale|locale|nessuno] [--tieni-worktree] [--budget-istanza <$>]\n'
  + '                                [--ore-istanza <ore>] [--cpu-max <%>] [--cpu-chiusura <%>] [--dry-run [<N>…]]\n'
  + '                          stato | riprendi <N> ["<risposta dell’owner>"] | togli <N> | fusioni-server [--dry-run]';

// Un lettore solo per ogni comando (#1027): un argomento che non torna ferma tutto prima di qualsiasi lavoro, mai preso per buono o saltato.
const TESTO = { atteso: 'un testo', leggi: (v) => v.trim() || undefined };
const SI = { flag: true };
const intero = (min) => ({ atteso: `un numero intero da ${min} in su`, leggi: (v) => (/^\d+$/.test(v.trim()) && Number(v) >= min ? Number(v) : undefined) });
const numero = (atteso, ok) => ({
  atteso,
  leggi: (v) => { const n = /^\d+(?:[.,]\d+)?$/.test(v.trim()) ? Number(v.trim().replace(',', '.')) : NaN; return ok(n) ? n : undefined; },
});
const percentuale = numero('una percentuale da 1 a 100', (n) => n >= 1 && n <= 100);
export const OPZIONI_DI = Object.freeze({
  aggiungi: {
    '--slug': TESTO,
    '--richiesta': TESTO,
    '--file': { atteso: 'una o più regole separate da virgole', leggi: (v) => { const l = v.split(',').map((x) => x.trim()).filter(Boolean); return l.length ? l : undefined; } },
  },
  avvia: {
    '--paralleli': intero(1),
    '--tetto': intero(1),
    '--derivati': { atteso: 'non-locale, locale o nessuno', leggi: (v) => (['non-locale', 'locale', 'nessuno'].includes(v.trim()) ? v.trim() : undefined) },
    '--tieni-worktree': SI,
    '--budget-istanza': numero('un importo in dollari sopra zero', (n) => n > 0),
    '--ore-istanza': numero('un numero di ore da 0.5 in su', (n) => n >= 0.5),
    '--cpu-max': percentuale,
    '--cpu-chiusura': percentuale,
    '--dry-run': SI,
  },
  stato: {},
  riprendi: {},
  togli: {},
  'fusioni-server': { '--dry-run': SI },
});
// Il trattino lungo è quello che un correttore automatico fa di «--».
const TRATTINI = '\u2010-\u2015\u2212';
const SEMBRA_OPZIONE = new RegExp(`^(?:--|[${TRATTINI}]\\p{L})`, 'u');

function erroreDiUso(msg) {
  const e = new Error(`${msg}. Non ho fatto niente.`);
  e.uso = true;
  return e;
}

// Distanza fra due nomi con lo scambio di due lettere vicine contato come uno: è il refuso più comune.
function distanza(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j += 1) d[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

function sconosciuta(cmd, nome) {
  const norm = nome.replace(new RegExp(`^[-${TRATTINI}]+`), '--');
  const [vicina] = Object.keys(OPZIONI_DI[cmd] || {}).map((k) => [k, distanza(norm, k)]).filter(([, n]) => n <= 2).sort((x, y) => x[1] - y[1]);
  const altrove = Object.keys(OPZIONI_DI).find((c) => c !== cmd && OPZIONI_DI[c][norm]);
  const consiglio = vicina ? ` (forse ${vicina[0]}?)` : altrove ? ` (${norm} vale per ${altrove})` : '';
  return erroreDiUso(`${cmd}: opzione sconosciuta ${nome}${consiglio}`);
}

/** Opzioni e argomenti di un comando, con la regola di #1027: sconosciuta, senza valore, valore che è un'altra opzione o che non torna → errore. PURA. */
export function leggiArgomenti(cmd, args) {
  const spec = OPZIONI_DI[cmd] || {};
  const opz = {};
  const posizionali = [];
  for (let i = 0; i < args.length; i += 1) {
    const a = String(args[i]);
    if (!SEMBRA_OPZIONE.test(a)) { posizionali.push(a); continue; }
    const uguale = a.indexOf('=');
    const nome = uguale > 0 ? a.slice(0, uguale) : a;
    const s = spec[nome];
    if (!s) throw sconosciuta(cmd, nome);
    const chiave = nome.slice(2).replace(/-(\w)/g, (_, c) => c.toUpperCase());
    if (chiave in opz) throw erroreDiUso(`${cmd}: ${nome} data due volte, tienine una`);
    if (s.flag) {
      if (uguale > 0) throw erroreDiUso(`${cmd}: ${nome} non vuole un valore`);
      opz[chiave] = true;
      continue;
    }
    let v = uguale > 0 ? a.slice(uguale + 1) : args[i + 1];
    if (uguale < 0) i += 1;
    v = v === undefined ? '' : String(v);
    if (SEMBRA_OPZIONE.test(v)) throw erroreDiUso(`${cmd}: ${nome} vuole ${s.atteso}, e «${v}» è un’altra opzione`);
    if (!v.trim()) throw erroreDiUso(`${cmd}: ${nome} vuole ${s.atteso}${v ? ', non solo spazi' : ''}`);
    const letto = s.leggi(v);
    if (letto === undefined) throw erroreDiUso(`${cmd}: ${nome} vuole ${s.atteso}, non «${v}»`);
    opz[chiave] = letto;
  }
  return { opz, posizionali };
}

// Impostazioni di npm stesso a un refuso da un'opzione nostra: arrivano anche dal suo file di configurazione, e un refuso non sono (#1027).
// La sentinella in tests/unit/orchestratore.test.mjs le ricava dal npm installato.
export const IMPOSTAZIONI_NPM_VICINE = Object.freeze(['cafile']);

/**
 * Le opzioni (o i loro refusi) che npm si è tenuto perché manca il «--» dopo `npm run orchestra`: arrivano solo nell'ambiente,
 * e senza questo controllo `avvia --dry-run` farebbe un giro vero. PURA.
 */
export function opzioniTenuteDaNpm(env = process.env) {
  if (!/orchestratore-locale/.test(env.npm_lifecycle_script || '')) return [];
  const note = [...new Set(Object.values(OPZIONI_DI).flatMap((s) => Object.keys(s)))];
  const diNpm = (o) => IMPOSTAZIONI_NPM_VICINE.includes(o.slice(2));
  return Object.keys(env)
    .filter((k) => k.startsWith('npm_config_'))
    .map((k) => `--${k.slice('npm_config_'.length).replace(/_/g, '-')}`)
    .filter((o) => note.includes(o) || (!diNpm(o) && note.some((n) => distanza(o, n) <= 2)))
    .sort();
}

/** Il numero di un feedback («41» o «#41»), o un errore che dice quale argomento non lo è. PURA. */
export function numeroDiFeedback(cmd, a) {
  const m = /^#?(\d+)$/.exec(String(a).trim());
  if (!m || Number(m[1]) <= 0) throw erroreDiUso(`${cmd}: argomento non capito «${a}» (serve il numero di un feedback)`);
  return Number(m[1]);
}

// I ruoli prendono modello e sforzo dagli agenti delle routine: una scelta sola per lo stesso lavoro, in locale e in cloud.
export const AGENTE_DEL_RUOLO = Object.freeze({ lavoratore: 'routine-nuovo-lavoro', verificatore: 'routine-worker' });

export function radicePrincipale(root = ROOT) {
  const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: root, encoding: 'utf8' }).trim();
  return resolve(common, '..');
}

export function percorsi(env = process.env, root = ROOT) {
  const radice = radicePrincipale(root);
  const funzioni = cartellaDelServer(radice);
  const serverRadice = funzioni ? dirname(funzioni) : '';
  const note = resolve(env.FILO_ORCH_DIR || join(radice, '..', 'orchestratore-locale'));
  const fileRegole = join(radice, '..', REGOLE_DEI_SOTTOAGENTI);
  return {
    radice,
    serverRadice,
    note,
    regole: existsSync(fileRegole) ? readFileSync(fileRegole, 'utf8') : '',
    wt: (slug) => join(radice, '.claude', 'worktrees', slug),
    wtServer: (slug) => join(serverRadice, '.claude', 'worktrees', slug),
  };
}

/** Modello e sforzo dal frontmatter di un agente (.claude/agents/<nome>.md). PURA sul testo. */
export function frontmatter(testo) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(String(testo || ''));
  const out = {};
  if (!m) return out;
  for (const riga of m[1].split(/\r?\n/)) {
    const kv = /^([a-zA-Z_-]+):\s*(.*)$/.exec(riga);
    if (kv) out[kv[1]] = kv[2].trim();
  }
  return out;
}

/** Modello e sforzo di un ruolo: quelli che il server ha deciso per il lavoro (#1189), campo per campo, se ci sono; altrimenti il frontmatter. */
export function modelloDelRuolo(ruolo, root = ROOT, dalServer = null) {
  const nome = AGENTE_DEL_RUOLO[ruolo];
  const f = join(root, '.claude', 'agents', `${nome}.md`);
  if (!existsSync(f)) throw new Error(`manca ${f}: modello e sforzo del ${ruolo} si leggono da lì`);
  const fm = frontmatter(readFileSync(f, 'utf8'));
  if (!fm.model || !fm.effort) throw new Error(`${f} senza model o effort nel frontmatter`);
  const d = dalServer || {};
  // Un valore che non conosciamo non ripiega in silenzio sul frontmatter: sarebbe un'istanza col modello sbagliato.
  if (d.model && !MODELLI.includes(d.model)) throw new Error(`modello deciso dal server sconosciuto: «${d.model}» (noti: ${MODELLI.join(', ')})`);
  if (d.effort && !SFORZI.includes(d.effort)) throw new Error(`sforzo deciso dal server sconosciuto: «${d.effort}» (noti: ${SFORZI.join(', ')})`);
  return { model: d.model || fm.model, effort: d.effort || fm.effort };
}

const confrontaVersioni = (a, b) => {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
};

/** Il binario di Claude Code: FILO_CLAUDE_BIN, poi il PATH, poi dove lo installa l'app desktop. */
export function trovaClaude(env = process.env, piattaforma = process.platform) {
  if (env.FILO_CLAUDE_BIN) return env.FILO_CLAUDE_BIN;
  const nomi = piattaforma === 'win32' ? ['claude.exe'] : ['claude'];
  for (const d of String(env.PATH || env.Path || '').split(delimiter).filter(Boolean)) {
    for (const n of nomi) if (existsSync(join(d, n))) return join(d, n);
  }
  if (piattaforma === 'win32') {
    const base = join(env.APPDATA || join(homedir(), 'AppData', 'Roaming'), 'Claude', 'claude-code');
    const versioni = existsSync(base) ? readdirSync(base).filter((v) => /^\d+(\.\d+)*$/.test(v)).sort(confrontaVersioni).reverse() : [];
    for (const v of versioni) {
      for (const h of readdirSync(join(base, v))) if (existsSync(join(base, v, h, 'claude.exe'))) return join(base, v, h, 'claude.exe');
    }
  } else {
    for (const c of [join(homedir(), '.local', 'bin', 'claude'), join(homedir(), '.claude', 'local', 'claude')]) if (existsSync(c)) return c;
  }
  return '';
}

/**
 * Gli argomenti di `claude -p` per un ruolo. `strumenti` (lista, di solito STRUMENTI_DI_SOLA_LETTURA): i soli che
 * l'istanza ha, già permessi, coi file chiusi nelle cartelle di lavoro (`--restricted`), senza MCP e con
 * VIETATI_A_CHI_LEGGE negati per nome (lib/sola-lettura.mjs). `flusso`: le risposte una per una (stream-json). PURA.
 */
export function argomentiClaude({ model, effort, nome, addDirs = [], permessi = 'auto', budget = '', strumenti = null, flusso = false }) {
  const soli = Array.isArray(strumenti) ? strumenti.join(',') : '';
  const vietati = Array.isArray(strumenti) ? VIETATI_A_CHI_LEGGE.filter((t) => !strumenti.includes(t)).join(',') : '';
  return [
    '-p', '--output-format', flusso ? 'stream-json' : 'json', ...(flusso ? ['--verbose'] : []), '--model', model, ...(effort ? ['--effort', effort] : []),
    '--permission-mode', permessi, '-n', nome,
    ...(Array.isArray(strumenti) ? ['--restricted', '--strict-mcp-config', '--tools', soli, '--allowedTools', soli, '--disallowedTools', vietati] : []),
    ...addDirs.flatMap((d) => ['--add-dir', d]),
    ...(budget ? ['--max-budget-usd', String(budget)] : []),
  ];
}

/** L'uscita JSON di `claude -p` → { ok, testo, costo, errore }. PURA. */
export function leggiUscitaClaude(stdout, stderr = '', code = 0) {
  const t = String(stdout || '').trim();
  let j = null;
  for (const pezzo of [t, t.slice(t.lastIndexOf('\n{') + 1)]) {
    try { j = JSON.parse(pezzo); break; } catch (_) { /* il prossimo */ }
  }
  if (!j || typeof j !== 'object') return { ok: false, testo: '', costo: 0, errore: coda(`${stderr}\n${t}`, 6) || `uscita ${code}` };
  const ok = !j.is_error && code === 0 && (j.subtype === undefined || j.subtype === 'success');
  return { ok, testo: String(j.result || ''), costo: Number(j.total_cost_usd) || 0, errore: ok ? '' : String(j.result || j.subtype || `uscita ${code}`) };
}

// Le variabili della sessione che lancia: un'istanza figlia che le eredita si crede dentro di lei (e CLAUDE_EFFORT batte --effort).
const DELLA_SESSIONE = /^(CLAUDECODE|CLAUDE_PID|CLAUDE_EFFORT|CLAUDE_CODE_(SESSION_ID|HOST_SESSION_ID|CHILD_SESSION|SESSION_ATTENDED|ENTRYPOINT|EXECPATH|MESSAGING_\w+|SDK_HAS_HOST_AUTH_REFRESH))$/;
/** L'ambiente di un'istanza figlia: senza la sessione che lancia, ma col suo biglietto (#1148). */
export function envFiglio(env, { cwd = process.cwd() } = {}) {
  const out = Object.fromEntries(Object.entries(env || {}).filter(([k]) => !DELLA_SESSIONE.test(k)));
  const biglietto = percorsoDiChiLancia({ env: env || {}, cwd });
  if (biglietto) out[ENV_BIGLIETTO] = biglietto;
  return out;
}

/** `claude auth status` → l'istanza figlia avrà un accesso suo? PURA. */
export function accessoDaStatus(stdout) {
  try { return JSON.parse(String(stdout || '').trim()).loggedIn === true; } catch (_) { return false; }
}

// L'app desktop dà l'accesso alle sue sessioni senza passarlo ai processi che lanciano: la riga di comando ne vuole uno suo.
export const SENZA_ACCESSO = [
  'Claude Code da riga di comando non ha un accesso suo, e le istanze figlie risponderebbero «Not logged in».',
  'Una volta sola, dall’owner, in un terminale: `claude auth login` (o `claude setup-token` e la variabile CLAUDE_CODE_OAUTH_TOKEN).',
  'Non ho lanciato niente.',
].join('\n');

/** La richiesta dell'owner dalle cornici di feedback:leggi: titolo e testo. PURA. */
export function richiestaDaLettura(testo) {
  const t = String(testo || '').replace(/\r\n/g, '\n');
  const pezzo = (nome) => {
    const m = new RegExp(`\\[${nome}:[^\\]\\n]*Inizio (\\w+)\\]\\n([\\s\\S]*?)\\n\\[Fine \\1\\]`).exec(t);
    return m ? m[2].trim() : '';
  };
  return [pezzo('Titolo'), pezzo('Testo')].filter(Boolean).join('\n\n');
}

/**
 * La regola di verify-local start --feedback per il lavoro `num`, col rifiuto già scritto (#1514). Senza credenziali è un
 * no detto, non un'uscita del processo: l'orchestratore ferma la pratica e prosegue. `auth`: le prove ci mettono le credenziali finte.
 */
export async function praticaVera(num, { auth: authFinto } = {}) {
  const auth = authFinto || await import('./lib/firestore-auth.mjs');
  if (!auth.loadServiceAccount() && !auth.findAdminRefreshToken()) {
    return { ok: false, motivo: 'nessuna credenziale per leggere la pratica (FILO_ADMIN_REFRESH_TOKEN o service account): non so di chi è' };
  }
  const { risolviFeedback } = await import('./lib/pratica-locale.mjs');
  const { praticaPerLaSessione, rifiutoPratica } = await import('./owner-feedback.mjs');
  const bearer = await auth.acquireBearer();
  const r = await risolviFeedback(String(num), { bearer, base: auth.FIRESTORE_BASE });
  if (!r.ok) return { ok: false, motivo: r.motivo };
  const l = await praticaPerLaSessione(r.id, { bearer });
  return l.ok ? { ok: true, fiducia: l.fiducia, id: r.id } : { ...l, motivo: rifiutoPratica(r.id, l) };
}

/**
 * Mette in coda i lavori `nums` nello stato `s`, che modifica: prima di tutto di chi è la pratica (#1514), e un rifiuto
 * la lascia fuori. Un ramo già di un altro lavoro scelto con --slug è un errore. → { righe, rifiutate }.
 */
export async function aggiungiInCoda(s, nums, opz, { praticaDi, ora = '' }) {
  const righe = [];
  const rifiutate = [];
  for (const n of nums) {
    if (s.pratiche[n] && !['fuso'].includes(s.pratiche[n].fase)) { righe.push(`#${n} è già in coda (${s.pratiche[n].fase})`); continue; }
    // Due lavori aperti sullo stesso ramo dividerebbero worktree, verifica e fusione.
    const di = (slug) => Object.values(s.pratiche).find((q) => q && q.num !== n && q.fase !== 'fuso' && q.slug === slug);
    let slug = opz.slug || '';
    if (slug && di(slug)) throw new Error(`il ramo claude/${slug} è già del lavoro #${di(slug).num}: scegli un altro --slug`);
    let r;
    try { r = await praticaDi(n); } catch (e) { r = { ok: false, motivo: String((e && e.message) || e) }; }
    if (!r || !r.ok) {
      rifiutate.push(n);
      righe.push(`#${n} non messo in coda:\n${(r && r.motivo) || 'pratica non controllata'}`);
      continue;
    }
    if (!slug) for (let k = 1; !slug || di(slug); k += 1) slug = k === 1 ? slugDi(n) : `${slugDi(n)}-${k}`;
    s.pratiche[n] = nuovaPratica({ num: n, slug, richiesta: opz.richiesta, file: opz.file, ora });
    s.coda = (s.coda || []).filter((x) => x !== n).concat([n]);
    righe.push(`#${n} in coda: ramo claude/${s.pratiche[n].slug}`);
  }
  return { righe, rifiutate };
}

export function esegui(cmd, args, { cwd, input, timeoutMs, env } = {}) {
  return new Promise((ok) => {
    const bin = cmd === 'node' ? process.execPath : cmd;
    let stdout = '';
    let stderr = '';
    let scaduto = false;
    const figlio = spawn(bin, args, { cwd, env: env || process.env, windowsHide: true });
    const timer = timeoutMs ? setTimeout(() => { scaduto = true; figlio.kill(); }, timeoutMs) : null;
    figlio.stdout.on('data', (d) => { stdout += d; });
    figlio.stderr.on('data', (d) => { stderr += d; });
    figlio.on('error', (e) => { stderr += String(e.message || e); });
    figlio.on('close', (code) => {
      if (timer) clearTimeout(timer);
      if (scaduto) stderr += `\ntempo scaduto (${Math.round(timeoutMs / 60_000)} min): processo fermato`;
      ok({ code: code === null ? 1 : code, stdout, stderr, out: `${stdout}\n${stderr}`.trim() });
    });
    if (input !== undefined) figlio.stdin.end(String(input));
    else figlio.stdin.end();
  });
}

function carico() {
  const misura = () => cpus().reduce((a, c) => {
    const tot = Object.values(c.times).reduce((x, y) => x + y, 0);
    return { tot: a.tot + tot, idle: a.idle + c.times.idle };
  }, { tot: 0, idle: 0 });
  const a = misura();
  return new Promise((ok) => setTimeout(() => {
    const b = misura();
    const tot = b.tot - a.tot;
    ok({ cpu: tot > 0 ? Math.round(100 * (1 - (b.idle - a.idle) / tot)) : 0, liberaGB: freemem() / 2 ** 30 });
  }, 2000));
}

function negozio(file) {
  const vuoto = () => ({ coda: [], pratiche: {} });
  const leggi = () => {
    try { return existsSync(file) ? { ...vuoto(), ...JSON.parse(readFileSync(file, 'utf8')) } : vuoto(); } catch (e) {
      throw new Error(`${file} illeggibile (${e.message}): non lo sovrascrivo`);
    }
  };
  const scrivi = (s) => {
    mkdirSync(dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, `${JSON.stringify(s, null, 2)}\n`);
    renameSync(tmp, file);
  };
  return { leggi, scrivi, salvaPratica: (p) => { const s = leggi(); s.pratiche[p.num] = p; scrivi(s); } };
}

function memoria(iniziale) {
  const s = JSON.parse(JSON.stringify(iniziale));
  return { leggi: () => JSON.parse(JSON.stringify(s)), salvaPratica: (p) => { s.pratiche[p.num] = JSON.parse(JSON.stringify(p)); } };
}

const sistemaFs = {
  esiste: (p) => { try { lstatSync(p); return true; } catch (_) { return false; } },
  collega: (verso, link) => symlinkSync(verso, link, process.platform === 'win32' ? 'junction' : 'dir'),
  // Mai ricorsivo: si toglie il collegamento, non quello a cui punta.
  scollega: (link) => {
    const st = lstatSync(link);
    if (!st.isSymbolicLink()) return;
    if (process.platform === 'win32') rmdirSync(link);
    else unlinkSync(link);
  },
};

function pubblicaDavvero(P) {
  const cwd = join(P.serverRadice, 'functions');
  // Su Windows il deploy del server va lanciato da PowerShell (giro locale del 04/10, LOCAL.md § Deploy).
  if (process.platform === 'win32') return esegui('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'npm run server:pubblica'], { cwd, timeoutMs: 60 * 60_000 });
  return esegui('npm', ['run', 'server:pubblica'], { cwd, timeoutMs: 60 * 60_000 });
}

/** L'automazione `file` è su main di filo-security: deploy.yml pubblica ogni spinta, regole.yml le regole a ogni fusione che le tocca, con l'orario come rete (#1159 fase 2, #3187). In dubbio no. */
async function automazioneSuMain(P, file) {
  if (!P.serverRadice) return false;
  const f = await esegui('git', ['fetch', '--quiet', 'origin', '+refs/heads/main:refs/remotes/origin/main'], { cwd: P.serverRadice });
  if (f.code !== 0) return false;
  return (await esegui('git', ['cat-file', '-e', `refs/remotes/origin/main:.github/workflows/${file}`], { cwd: P.serverRadice })).code === 0;
}

/**
 * main di Filo appena letto da origin, in una cartella sua fuori dal repo (un worktree staccato): le prove di server:fondi
 * lo leggono con le parti dell'app appena fuse (#1222). → { dir, togli() } | null.
 */
async function filoDiMain(P) {
  const f = await esegui('git', ['fetch', '--quiet', 'origin', '+refs/heads/main:refs/remotes/origin/main'], { cwd: P.radice });
  if (f.code !== 0) return null;
  const dir = join(P.note, `filo-main-${Date.now()}`);
  mkdirSync(P.note, { recursive: true });
  const w = await esegui('git', ['worktree', 'add', '--detach', '--quiet', dir, 'refs/remotes/origin/main'], { cwd: P.radice });
  if (w.code !== 0) return null;
  return { dir, togli: () => esegui('git', ['worktree', 'remove', '--force', dir], { cwd: P.radice }) };
}

function depVere(P, opz, log) {
  const bin = trovaClaude();
  if (!bin) throw new Error('Claude Code non trovato: imposta FILO_CLAUDE_BIN col percorso del binario');
  const ruoli = { lavoratore: modelloDelRuolo('lavoratore'), verificatore: modelloDelRuolo('verificatore') };
  const env = envFiglio(process.env);
  const auth = spawnSync(bin, ['auth', 'status'], { encoding: 'utf8', env, timeout: 60_000, windowsHide: true });
  if (!accessoDaStatus(auth.stdout)) throw new Error(SENZA_ACCESSO);
  mkdirSync(join(P.note, 'log'), { recursive: true });
  return {
    store: negozio(join(P.note, 'stato.json')),
    esegui,
    async claude({ ruolo, prompt, cwd, addDirs, nome, dalServer }) {
      let scelta;
      try { scelta = dalServer ? modelloDelRuolo(ruolo, ROOT, dalServer) : ruoli[ruolo]; } catch (e) {
        return { ok: false, testo: '', costo: 0, errore: e.message };
      }
      for (const d of addDirs || []) mkdirSync(d, { recursive: true });
      const r = await esegui(bin, argomentiClaude({ ...scelta, nome, addDirs, budget: opz.budgetIstanza }), {
        cwd, input: prompt, env, timeoutMs: opz.oreIstanza * 60 * 60_000,
      });
      const f = join(P.note, 'log', `${nome.replace(/[^a-z0-9]+/gi, '-')}-${new Date().toISOString().replace(/[:.]/g, '')}.json`);
      writeFileSync(f, `${r.stdout}\n${r.stderr ? `\n--- stderr ---\n${r.stderr}` : ''}`);
      return leggiUscitaClaude(r.stdout, r.stderr, r.code);
    },
    verifica: (wt) => {
      if (!existsSync(wt)) return {};
      return { ...verifyLocal.verdictForCurrentBranch(wt), dirty: verifyLocal.isDirty(wt) };
    },
    pubblica: () => pubblicaDavvero(P),
    pubblicaGitHub: () => automazioneSuMain(P, 'deploy.yml'),
    regoleGitHub: () => automazioneSuMain(P, 'regole.yml'),
    carico,
    dormi: (ms) => new Promise((ok) => setTimeout(ok, ms)),
    log,
    ora: () => new Date().toISOString(),
    percorsi: P,
    fs: sistemaFs,
    annota: async (id, testo) => {
      const { annotaPratica } = await import('./owner-feedback.mjs');
      return annotaPratica(id, testo);
    },
    richiestaDi: async (num) => richiestaDaLettura((await esegui('node', ['scripts/leggi-feedback.mjs', String(num)], { cwd: ROOT })).stdout),
    praticaDi: praticaVera,
  };
}

/** Le dipendenze della prova a vuoto: stampano quello che farebbero, e il giro va dritto al «superata». */
function depAVuoto(P, stato, log) {
  const fatti = new Set();
  const giri = new Map();
  const finto = (cmd, args, cwd) => {
    const a = args.join(' ');
    if (cmd === 'git' && /rev-parse --verify/.test(a)) return { code: 1, out: '' };
    if (cmd === 'git' && /rev-list --count origin\/main\.\.(HEAD|refs)/.test(a)) return { code: 0, out: '1' };
    if (cmd === 'git' && /diff --name-only/.test(a)) return { code: 0, out: 'scripts/esempio.mjs' };
    if (cmd === 'node' && /verify-local\.mjs start/.test(a)) { giri.set(cwd, 'avviata'); return { code: 0, out: '(il compito del verificatore)' }; }
    return { code: 0, out: '' };
  };
  return {
    store: memoria(stato),
    esegui: async (cmd, args, { cwd } = {}) => {
      log(`[a vuoto] ${cwd ? `(${cwd}) ` : ''}${cmd} ${args.map((x) => (/\s/.test(x) ? JSON.stringify(x.length > 200 ? `${x.slice(0, 197)}…` : x) : x)).join(' ')}`);
      const r = finto(cmd, args, cwd);
      return { ...r, stdout: r.out };
    },
    claude: async ({ ruolo, cwd, nome, dalServer }) => {
      log(`[a vuoto] claude -p (${ruolo}, ${JSON.stringify(modelloDelRuolo(ruolo, ROOT, dalServer))}) «${nome}» in ${cwd}`);
      if (ruolo === 'verificatore') giri.set(cwd, 'superata');
      return { ok: true, testo: 'fatto', costo: 0 };
    },
    verifica: (wt) => {
      const g = giri.get(wt);
      if (g === 'superata') return { ok: true, entry: { request: 'x', verdict: 'pass', derived: [] } };
      if (g === 'avviata') return { ok: false, entry: { request: 'x' } };
      return {};
    },
    pubblica: async () => { log(`[a vuoto] (${join(P.serverRadice, 'functions')}) npm run server:pubblica`); return { code: 0, out: '' }; },
    pubblicaGitHub: async () => false,
    regoleGitHub: async () => false,
    carico: async () => ({ cpu: 0, liberaGB: 99 }),
    dormi: () => new Promise((ok) => setImmediate(ok)),
    log,
    ora: () => new Date().toISOString(),
    percorsi: P,
    fs: {
      esiste: (p) => fatti.has(p) || sistemaFs.esiste(p),
      collega: (verso, link) => { fatti.add(link); log(`[a vuoto] collego ${link} → ${verso}`); },
      scollega: (link) => { fatti.delete(link); log(`[a vuoto] tolgo il collegamento ${link}`); },
    },
    annota: async () => {},
    richiestaDi: async (num) => `(la richiesta del feedback #${num})`,
    praticaDi: async (num) => { log(`[a vuoto] controllo di chi è la pratica #${num}: la prova la dà per lavorabile`); return { ok: true, fiducia: 'fidato' }; },
  };
}

let verifyLocal;

export function opzioniDa(args) {
  const { opz, posizionali } = leggiArgomenti('avvia', args);
  const numeri = posizionali.map((a) => numeroDiFeedback('avvia', a));
  if (numeri.length && !opz.dryRun) throw erroreDiUso(`avvia: i numeri valgono solo con --dry-run; per metterli in coda: aggiungi ${numeri.join(' ')}`);
  return { ...OPZIONI_BASE, budgetIstanza: '', oreIstanza: 4, dryRun: false, ...opz, numeri };
}

function vivo(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

async function main(argv) {
  const [cmd, ...rest] = argv;
  const tenute = opzioniTenuteDaNpm();
  if (tenute.length) throw erroreDiUso(`npm si è tenuto ${tenute.join(' ')}: dopo «npm run orchestra» serve «--» (npm run orchestra -- ${cmd || 'avvia'} …); se invece sta nella configurazione di npm, lancia «node scripts/orchestratore-locale.mjs ${cmd || 'avvia'} …»`);
  const P = percorsi();
  const store = negozio(join(P.note, 'stato.json'));
  const ora = () => new Date().toISOString();

  if (cmd === 'aggiungi') {
    const { opz, posizionali } = leggiArgomenti('aggiungi', rest);
    const nums = posizionali.map((a) => numeroDiFeedback('aggiungi', a));
    if (!nums.length) throw erroreDiUso('aggiungi vuole almeno un numero di feedback');
    if (nums.length > 1 && (opz.slug || opz.richiesta)) throw erroreDiUso('aggiungi: --slug e --richiesta valgono per un lavoro solo');
    const s = store.leggi();
    const { righe, rifiutate } = await aggiungiInCoda(s, nums, opz, { praticaDi: praticaVera, ora: ora() });
    store.scrivi(s);
    for (const r of righe) (/ non messo in coda:/.test(r) ? console.error : console.log)(r);
    return rifiutate.length ? 1 : 0;
  }

  // Il pid dell'orchestratore vivo, 0 se nessuno: un lavoro rimasto a metà da uno chiuso non lo guida più nessuno.
  const inCorso = () => {
    const lock = join(P.note, 'avvia.lock');
    const pid = existsSync(lock) ? Number(readFileSync(lock, 'utf8')) : 0;
    return pid && vivo(pid) ? pid : 0;
  };
  const aMeta = (p) => p && !['in-coda', 'fermo', 'fuso'].includes(p.fase);

  if (cmd === 'stato' || !cmd) {
    const { posizionali } = leggiArgomenti('stato', rest);
    if (posizionali.length) throw erroreDiUso(`stato: argomento non capito «${posizionali[0]}»`);
    const s = store.leggi();
    const pid = inCorso();
    console.log(pid ? `Orchestratore in corso (pid ${pid}).` : 'Orchestratore fermo.');
    if (!(s.coda || []).length) console.log('Coda vuota.');
    // Le domande le scrivono i lavoratori, che leggono testo d'utente: chi le legge si sporca prima (#1148).
    const conDomande = (s.coda || []).filter((n) => s.pratiche[n] && s.pratiche[n].fermo && s.pratiche[n].fermo.domanda);
    if (conDomande.length) console.log(await rigaSporco(`stato dei lavori locali (${conDomande.map((n) => `#${n}`).join(', ')})`, ['domande scritte dai lavoratori']));
    for (const n of s.coda || []) if (s.pratiche[n]) console.log(rigaStato(s.pratiche[n]));
    return 0;
  }

  if (cmd === 'riprendi') {
    const { posizionali } = leggiArgomenti('riprendi', rest);
    if (!posizionali.length) throw erroreDiUso('riprendi vuole il numero del lavoro');
    const n = numeroDiFeedback('riprendi', posizionali[0]);
    const risposta = posizionali.slice(1).join(' ');
    const s = store.leggi();
    if (aMeta(s.pratiche[n])) {
      const pid = inCorso();
      const fase = s.pratiche[n].fase;
      if (pid) throw new Error(`#${n} è in ${fase} e la sta guidando l’orchestratore in corso (pid ${pid}): si riprende da ferma`);
      const da = `#${n} è rimasta in ${fase} da un orchestratore che non gira più: riparte da sola col prossimo «avvia», dal punto in cui sta il ramo`;
      if (risposta.trim()) throw new Error(`${da}. Una risposta vale per un lavoro fermo: non l’ho registrata.`);
      console.log(`${da}.`);
      return 0;
    }
    s.pratiche[n] = riprendi(s.pratiche[n], risposta);
    store.scrivi(s);
    console.log(`#${n} ripresa: ${s.pratiche[n].fase}${s.pratiche[n].compito === 'decisione' ? ' (con la tua risposta)' : ''}. Riparte col prossimo «avvia».`);
    return 0;
  }

  if (cmd === 'togli') {
    const { posizionali } = leggiArgomenti('togli', rest);
    if (posizionali.length !== 1) throw erroreDiUso(`togli vuole un numero di lavoro, uno solo${posizionali.length ? `: ${posizionali.join(' ')}` : ''}`);
    const n = numeroDiFeedback('togli', posizionali[0]);
    const s = store.leggi();
    const p = s.pratiche[n];
    if (!p) throw new Error(`#${n} non è in coda`);
    const pid = aMeta(p) ? inCorso() : 0;
    if (pid) throw new Error(`#${n} è in ${p.fase} e la sta guidando l’orchestratore in corso (pid ${pid}): si toglie da ferma, in coda o fusa`);
    // Il registro della verifica sta nel worktree e se ne va con lui: esterni e messi da parte diventano feedback prima.
    const giaAperti = (p.derivatiAperti || []).length;
    if (existsSync(P.wt(p.slug))) {
      verifyLocal = await import('./verify-local.mjs');
      const depTogli = { esegui, percorsi: P, verifica: (wt) => (existsSync(wt) ? verifyLocal.verdictForCurrentBranch(wt) : {}) };
      const salva = (q) => { s.pratiche[n] = q; store.scrivi(s); };
      const come = { derivati: modoDerivati(p), salva };
      const falliti = p.fase === 'fuso' ? await apriTuttoDi(depTogli, p, come) : await apriDerivatiDi(depTogli, p, come);
      if (falliti) {
        throw new Error(`#${n} non tolta: ${falliti === 1 ? 'un rilievo o una domanda non si è aperta' : `${falliti} fra rilievi e domande non si sono aperti`}, e col worktree se ne andrebbe:\n${p.avvisi.filter((a) => /^(feedback non aperto|domanda per l’owner non aperta)/.test(a)).join('\n')}\nRiprova togli: quelli già aperti non si riaprono.`);
      }
      const { corretti } = p.fase === 'fuso' ? { corretti: [] } : daAprire(depTogli.verifica(P.wt(p.slug)).entry);
      if (corretti.length) console.log(`  lavoro non fuso: all’owner non arrivano le domande sui rilievi corretti (${corretti.map((f) => `«${f.domanda.titolo}»`).join(', ')})`);
    }
    delete s.pratiche[n];
    s.coda = (s.coda || []).filter((x) => x !== n);
    store.scrivi(s);
    const avvisi = await togliWorktree({ esegui, fs: sistemaFs, percorsi: P }, p);
    console.log(`#${n} tolta dalla coda; worktree tolti${avvisi.length ? ' salvo questi' : ''}, il ramo resta.`);
    for (const a of avvisi) console.log(`  ${a}`);
    const nuovi = (p.derivatiAperti || []).slice(giaAperti);
    if (nuovi.length) console.log(`  feedback aperti dai rilievi rimasti: ${nuovi.map((d) => (d.num ? `#${d.num}` : d.titolo)).join(', ')}`);
    return 0;
  }

  // I lavori server passati in cloud aspettano il PC (#1159): prima la parte dell'app, poi il server, poi il deploy.
  const depFusioni = (log) => ({
    attese: () => attesePcConStato(), fineAttesa: (id, opz) => fineAttesa(id, opz), esegui, pubblica: () => pubblicaDavvero(P),
    fondiApp: (id) => fondiApp(id), filoDiMain: () => filoDiMain(P), log, radice: P.radice,
  });
  const righeFerme = (esito) => esito.ferme.map((f) => `#${f.num} fermo: ${f.motivo}`);

  if (cmd === 'fusioni-server') {
    const { opz, posizionali } = leggiArgomenti('fusioni-server', rest);
    if (posizionali.length) throw erroreDiUso(`fusioni-server: argomento non capito «${posizionali[0]}»`);
    const pid = inCorso();
    if (pid) throw new Error(`un orchestratore è in corso (pid ${pid}): le fusioni del server le fa lui all’avvio, o rilancia quando ha finito`);
    const esito = await fusioniServer(depFusioni((r) => console.log(r)), { prova: opz.dryRun === true });
    for (const r of righeFerme(esito)) console.error(r);
    return esito.ferme.length ? 2 : 0;
  }

  if (cmd === 'avvia') {
    const opz = opzioniDa(rest);
    const log = (riga) => {
      const r = `${oraLocale(ora(), { conData: true })} ${riga}`;
      console.log(r);
      if (!opz.dryRun) try { mkdirSync(P.note, { recursive: true }); writeFileSync(join(P.note, 'orchestratore.log'), `${r}\n`, { flag: 'a' }); } catch (_) { /* il log non ferma il giro */ }
    };
    if (opz.dryRun) {
      const s = store.leggi();
      for (const n of opz.numeri) {
        if (!s.pratiche[n]) { s.pratiche[n] = nuovaPratica({ num: n, ora: ora() }); s.coda = (s.coda || []).concat([n]); }
      }
      if (!(s.coda || []).length) { console.log('Coda vuota: niente da provare (avvia --dry-run <N> prova un lavoro senza metterlo in coda).'); return 0; }
      const motore = creaMotore(depAVuoto(P, s, log), { ...opz, pausaMs: 0 });
      const fine = await motore.avvia();
      for (const n of fine.coda) console.log(rigaStato(fine.pratiche[n]));
      return 0;
    }
    verifyLocal = await import('./verify-local.mjs');
    const lock = join(P.note, 'avvia.lock');
    mkdirSync(P.note, { recursive: true });
    if (existsSync(lock) && vivo(Number(readFileSync(lock, 'utf8')))) throw new Error(`un orchestratore è già in corso (pid ${readFileSync(lock, 'utf8').trim()})`);
    writeFileSync(lock, String(process.pid));
    try {
      // Prima i lavori server passati in cloud: un guasto qui (callable non pubblicata, rete) non ferma i lavori locali.
      try {
        const esito = await fusioniServer(depFusioni(log));
        for (const r of righeFerme(esito)) log(r);
      } catch (e) {
        log(`lavori server in attesa del PC non letti: ${String((e && e.message) || e).slice(0, 200)}`);
      }
      // Le worktree dei lavori nascono qui sotto e leggono la config del principale.
      for (const radice of [P.radice, P.serverRadice].filter(Boolean)) preparaCopia(radice);
      const fine = await creaMotore(depVere(P, opz, log), opz).avvia();
      for (const n of fine.coda) console.log(rigaStato(fine.pratiche[n]));
      // 2 = qualche lavoro fermo: chi ha lanciato in sottofondo lo sa dal codice, senza leggere le righe.
      return fine.coda.some((n) => fine.pratiche[n] && fine.pratiche[n].fase === 'fermo') ? 2 : 0;
    } finally {
      try { unlinkSync(lock); } catch (_) { /* già tolto */ }
    }
  }

  console.error(USO);
  return 1;
}

const isMain = resolve(process.argv[1] || '') === resolve(fileURLToPath(import.meta.url));
if (isMain) {
  main(process.argv.slice(2)).then((c) => process.exit(c), (e) => {
    console.error(`✗ ${(e && e.message) || e}`);
    if (e && e.uso) console.error(USO);
    process.exit(1);
  });
}
