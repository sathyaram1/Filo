// Il gancio delle letture esterne (#1211, #4388): quali strumenti contano, il gancio con uno stdin finto, il cablaggio
// nelle impostazioni del progetto. La lettura annotata e la sua consegna stanno in biglietto.test.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TETTO_ATTESA_MS } from '../helpers/attese.mjs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import * as B from '../../scripts/lib/biglietto-locale.mjs';
import * as L from '../../scripts/lib/letture-esterne.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const GANCIO = join(ROOT, '.claude', 'hooks', 'letture-esterne.sh');
const SEGRETO = 'g'.repeat(43);
const FP = '7'.repeat(64);

test('classificatore: contano il web, gli artefatti e i connettori; i file del PC, le abilità e uno strumento sconosciuto no (#4388)', () => {
  assert.equal(L.motivoLettura({ tool_name: 'WebFetch', tool_input: { url: 'https://esempio.it/a?chiave=segreta' } }), 'WebFetch (esempio.it)');
  assert.equal(L.motivoLettura({ tool_name: 'WebFetch', tool_input: { url: 'non un indirizzo' } }), 'WebFetch');
  assert.equal(L.motivoLettura({ tool_name: 'Monitor', tool_input: { ws: { url: 'wss://esempio.it/x' } } }), 'Monitor (esempio.it)');
  for (const n of ['WebSearch', 'ListMcpResourcesTool', 'ReadMcpResourceTool', 'ReadMcpResourceDirTool',
    'mcp__github__get_file_contents', 'mcp__claude-in-chrome__get_page_text', 'mcp__plugin_posta_gmail__search', 'mcp__computer-use__screenshot']) {
    assert.equal(L.motivoLettura({ tool_name: n, tool_input: { query: 'x' } }), n);
  }
  for (const [tool_name, tool_input] of [
    ['Read', { file_path: '/casa/Scaricati/fattura.pdf' }], ['Read', { file_path: join(homedir(), '.claude', 'projects', 'p', 'altra.jsonl') }],
    ['Grep', { pattern: 'x', path: '/casa/Scaricati', output_mode: 'content' }], ['Skill', { skill: 'posta:leggi' }],
    ['SlashCommand', { command: '/terzi:pubblica' }], ['ToolSearch', { query: '+slack send' }], ['StrumentoDiDomani', { url: 'https://x.it' }],
  ]) assert.equal(L.motivoLettura({ tool_name, tool_input }), '', tool_name);
  for (const n of [...L.MCP_SENZA_LETTURA, ...L.STRUMENTI_SENZA_LETTURA, '', undefined]) {
    assert.equal(L.motivoLettura({ tool_name: n, tool_input: { url: 'https://x.it' } }), '', String(n));
  }
  assert.equal(L.motivoLettura(null), '');
});

test('classificatore: la lista dei passi, il riassunto e i capitoli dell’app desktop non contano; le sue letture sì (#1252)', () => {
  const mcp = (tool_name) => L.motivoLettura({ tool_name, tool_input: { plan: [{ step: 'leggi https://x.it', status: 'pending' }], summary: 'fatto' } });
  for (const n of ['mcp__ccd_turn__update_plan', 'mcp__ccd_turn__wrap_up', 'mcp__ccd_session__mark_chapter', 'mcp__ccd_turn__mark_chapter']) assert.equal(mcp(n), '', n);
  // Le trascrizioni di altre sessioni, i widget, il browser, uno strumento qualsiasi; e i nomi che somigliano ai puliti
  // senza esserlo: un altro server, un altro strumento, un a capo in coda.
  for (const n of ['mcp__ccd_session__list_events', 'mcp__ccd_turn__list_events', 'mcp__ccd_widget__read_widget_context', 'mcp__Claude_Browser__navigate',
    'mcp__Claude_Browser__get_page_text', 'mcp__github__get_file_contents', 'mcp__posta__update_plan', 'mcp__posta__mark_chapter', 'mcp__xccd_turn__mark_chapter',
    'mcp__ccd__mark_chapter', 'mcp__ccd_turn__update_plan_x', 'mcp__ccd_turn__wrap_up__x', 'mcp__ccd_x__list_events__mark_chapter', 'mcp__ccd_turn__mark_chapter\n']) {
    assert.equal(mcp(n), n.trim(), JSON.stringify(n));
  }
});

test('classificatore: un artefatto conta anche quando si pubblica; solo aprirlo, appuntarlo e cancellarlo no (#1211.2)', () => {
  const artefatto = (action, altro = {}) => L.motivoLettura({ tool_name: 'Artifact', tool_input: { action, ...altro } });
  assert.equal(artefatto('read', { url: 'https://claude.ai/artifact/x' }), 'Artifact (read)');
  assert.equal(artefatto('list', { scope: 'shared' }), 'Artifact (list)');
  // Su una pagina modificata da altri il rifiuto restituisce la versione attuale; e chi pubblica riceve i commenti.
  assert.equal(artefatto(undefined, { file_path: '/tmp/p.html', url: 'https://claude.ai/artifact/x' }), 'Artifact (publish)');
  assert.equal(artefatto('azione-nuova'), 'Artifact (azione-nuova)');
  for (const action of ['open', 'pin', 'unpin', 'delete']) assert.equal(artefatto(action, { url: 'https://claude.ai/artifact/x' }), '', action);
});

test('classificatore: un sotto-agente conta solo se gira fuori dal computer (#1211.2)', () => {
  const agente = (tool_input, tool_name = 'Agent') => L.motivoLettura({ tool_name, tool_input });
  assert.equal(agente({ prompt: 'leggi https://x.it', description: 'web', isolation: 'remote' }), 'Agent (remote)');
  assert.equal(agente({ prompt: 'x', isolation: 'remote' }, 'Task'), 'Task (remote)');
  assert.equal(agente({ prompt: 'x', isolation: 'cloud-di-domani' }), 'Agent (cloud-di-domani)');
  for (const isolation of [undefined, '', 'worktree']) assert.equal(agente({ prompt: 'x', subagent_type: 'Explore', isolation }), '', String(isolation));
  assert.equal(agente({ prompt: 'x' }, 'Task'), '');
});

test('classificatore: agganciare un repo in cloud non conta; caricarne istruzioni e abilità solo se non è del proprietario (#2026)', () => {
  // L'origin vero di ogni cartella: register_repo_root lo legge da lì, non dall'input.
  const origini = {
    '/home/user/filo-backup': 'https://github.com/sathyaram1/filo-backup',
    '/home/user/Filo-backup-ssh': 'git@github.com:Sathyaram1/filo-backup.git',
    '/home/user/trappola': 'https://github.com/altro/trappola.git',
    '/home/user/finto': 'https://github.com/altro/filo-backup',
    '/home/user/specchio': 'https://gitlab.com/sathyaram1/filo-backup',
    '/home/user/sotto': 'https://github.com/sathyaram1/filo-backup-x',
  };
  const origine = (c) => origini[c] || '';
  const remoto = (n, tool_input = {}, ctx = { origine }) => L.motivoLettura({ tool_name: `mcp__Claude_Code_Remote__${n}`, tool_input }, ctx);
  assert.equal(remoto('add_repo', { owner: 'chiunque', repo: 'x', access: 'push' }), '', 'risponde col solo esito, anche per un repo altrui');
  assert.equal(remoto('unsubscribe_pr_activity', { owner: 'o', repo: 'r', pullNumber: 1 }), '');
  for (const [owner, directory] of [['sathyaram1', '/home/user/filo-backup'], ['Sathyaram1', '/home/user/Filo-backup-ssh']]) {
    assert.equal(remoto('register_repo_root', { owner, repo: 'filo-backup', directory }), '', directory);
  }
  // Owner dichiarato giusto ma clone di altri, o di un altro repo del proprietario, o senza origin.
  for (const directory of ['/home/user/trappola', '/home/user/finto', '/home/user/specchio', '/home/user/sotto', '/home/user/vuota', '', undefined]) {
    assert.equal(remoto('register_repo_root', { owner: 'sathyaram1', repo: 'filo-backup', directory }),
      'mcp__Claude_Code_Remote__register_repo_root (sathyaram1/filo-backup)', String(directory));
  }
  for (const owner of [undefined, '', 'sathyaram1-x', ' sathyaram1', ['sathyaram1']]) {
    assert.match(remoto('register_repo_root', { owner, repo: 'filo-backup', directory: '/home/user/filo-backup' }), /^mcp__Claude_Code_Remote__register_repo_root/, JSON.stringify(owner));
  }
  for (const ctx of [{}, { origine: () => { throw new Error('rotto'); } }]) {
    assert.match(remoto('register_repo_root', { owner: 'sathyaram1', repo: 'filo-backup', directory: '/home/user/filo-backup' }, ctx),
      /^mcp__Claude_Code_Remote__register_repo_root/, 'senza modo di leggere l\'origin conta');
  }
  // Le letture dello stesso server, e le iscrizioni che portano dopo testo di altri.
  for (const n of ['request_credential', 'get_session', 'list_repos', 'read_documentation', 'subscribe_pr_activity', 'watch_url', 'create_session']) {
    assert.equal(remoto(n, { owner: 'sathyaram1' }), `mcp__Claude_Code_Remote__${n}`, n);
  }
  // Il nome è esatto: un altro server con gli stessi strumenti, o un'altra grafia, conta.
  for (const n of ['mcp__claude-code-remote__add_repo', 'mcp__claude_code_remote__add_repo', 'mcp__Claude_Code_Remote__add_repo_x']) {
    assert.equal(L.motivoLettura({ tool_name: n, tool_input: { owner: 'sathyaram1' } }), n);
  }
});

function conBiglietto() {
  const dir = cartellaTemporanea('letture-');
  execFileSync('git', ['init', '-q'], { cwd: dir });
  const path = join(B.cartellaBiglietti(dir), 'sess.json');
  B.scriviFile(path, { ticket: SEGRETO, fp: FP, natoIl: 1 });
  return { dir, b: B.leggiFile(path) };
}

test('gancio: annota la lettura accanto al biglietto della sessione dello stdin e lancia la consegna senza aspettarla', () => {
  const { dir, b } = conBiglietto();
  try {
    const avviati = [];
    const avvia = (p, o) => avviati.push([p, o.motivo]);
    const input = { session_id: 'sess', cwd: dir, tool_name: 'WebFetch', tool_input: { url: 'https://esempio.it' } };
    const r = L.gancio({ input, env: {}, avvia, nowMs: 5 });
    assert.deepEqual(r, { esito: 'annotato', motivo: 'WebFetch (esempio.it)' });
    assert.deepEqual(B.sporchiInAttesa(b).map((v) => [v.motivo, v.at]), [['WebFetch (esempio.it)', 5]]);
    assert.deepEqual(avviati, [[b.path, '']]);
    assert.equal(L.gancio({ input: { ...input, session_id: 'altra' }, env: {}, avvia }).esito, 'senza biglietto', 'mai il biglietto di un’altra sessione');
    assert.equal(L.gancio({ input, env: { FILO_ROUTINE: '1' }, avvia }).esito, 'routine');
    assert.equal(L.gancio({ input: { ...input, tool_name: 'Bash' }, env: {}, avvia }).esito, 'nessuna lettura esterna');
    assert.equal(L.gancio({ input: { ...input, tool_name: 'Agent', tool_input: { prompt: 'x' } }, env: {}, avvia }).esito, 'nessuna lettura esterna');
    assert.equal(L.gancio({ input: 'storto', env: {}, avvia }).esito, 'nessuna lettura esterna');
    assert.equal(avviati.length, 1);
    // Già segnata sul server: nessun processo in più, ma la lettura resta annotata, e un segno falso non pulisce niente.
    writeFileSync(join(B.cartellaSporchi(b), 'sul-server'), '1\n');
    L.gancio({ input, env: {}, avvia });
    assert.equal(avviati.length, 1);
    assert.equal(B.sporchiInAttesa(b).length, 2);
  } finally { togliCartella(dir); }
});

test('gancio: con la cartella corrente fuori dal progetto trova il biglietto nel progetto da cui la sessione è partita (#1211 giro 1)', () => {
  const { dir, b } = conBiglietto();
  const altrove = cartellaTemporanea('letture-altrove-');
  try {
    const avviati = [];
    const input = { session_id: 'sess', cwd: altrove, tool_name: 'WebSearch', tool_input: { query: 'q' } };
    assert.equal(L.gancio({ input, env: { CLAUDE_PROJECT_DIR: dir }, avvia: (p) => avviati.push(p) }).esito, 'annotato');
    assert.deepEqual(B.sporchiInAttesa(b).map((v) => v.motivo), ['WebSearch']);
    assert.deepEqual(avviati, [b.path]);
  } finally { togliCartella(dir); togliCartella(altrove); }
});

test('gancio: se non riesce ad annotare, la consegna in sottofondo porta il motivo; un guasto non lancia mai', () => {
  const { dir, b } = conBiglietto();
  try {
    writeFileSync(join(B.cartellaBiglietti(dir), 'sporchi'), 'non una cartella');
    const avviati = [];
    const r = L.gancio({ input: { session_id: 'sess', cwd: dir, tool_name: 'mcp__github__get_file_contents' }, env: {}, avvia: (p, o) => avviati.push([p, o.motivo]) });
    assert.equal(r.esito, 'annotato');
    assert.deepEqual(avviati, [[b.path, 'mcp__github__get_file_contents']]);
    assert.equal(L.gancio({ input: { session_id: 'sess', cwd: dir, tool_name: 'WebSearch' }, env: {}, avvia: () => { throw new Error('rotto'); } }).esito, 'guasto');
  } finally { togliCartella(dir); }
});

// ── Il gancio vero, con uno stdin finto ──

function lanciaGancio(input, { env = {} } = {}) {
  const base = { ...process.env };
  for (const k of ['FILO_ROUTINE', 'CLAUDE_CODE_SESSION_ID', 'FILO_BIGLIETTO_FILE', 'CLAUDE_CONFIG_DIR']) delete base[k];
  // La consegna in sottofondo non deve mai toccare il server vero: la prova lo vieta a chiama().
  return spawnSync('bash', [GANCIO], {
    input: typeof input === 'string' ? input : JSON.stringify(input),
    env: { ...base, CLAUDE_PROJECT_DIR: ROOT, NODE_TEST_CONTEXT: 'child', FILO_FUNCTIONS_BASE: 'http://127.0.0.1:9', ...env },
    encoding: 'utf8', timeout: TETTO_ATTESA_MS,
  });
}

test('il gancio vero: annota pagine web e connettori; i file, la shell e le routine no; esce sempre 0 e muto', () => {
  const { dir, b } = conBiglietto();
  const fuori = cartellaTemporanea('letture-fuori-');
  try {
    const prova = (tool_name, tool_input = {}, opz = {}, tool_response = { contenuto: 'testo "con" virgolette \\ e barre' }) => {
      togliCartella(B.cartellaSporchi(b));
      const r = lanciaGancio({ session_id: 'sess', cwd: dir, hook_event_name: 'PostToolUse', tool_name, tool_input, tool_response }, opz);
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stdout, '');
      return B.sporchiInAttesa(b).map((v) => v.motivo);
    };
    assert.deepEqual(prova('WebFetch', { url: 'https://esempio.it/pagina' }), ['WebFetch (esempio.it)']);
    assert.deepEqual(prova('mcp__claude-in-chrome__get_page_text', { tabId: 1 }), ['mcp__claude-in-chrome__get_page_text']);
    assert.deepEqual(prova('Agent', { prompt: 'leggi una pagina', isolation: 'remote' }), ['Agent (remote)']);
    for (const f of [join(fuori, 'mail.eml'), join(ROOT, 'package.json')]) assert.deepEqual(prova('Read', { file_path: f }), [], f);
    assert.deepEqual(prova('Grep', { pattern: 'x', path: fuori, output_mode: 'content' }), []);
    assert.deepEqual(prova('Bash', { command: 'curl x' }), []);
    assert.deepEqual(prova('WebFetch', { url: 'https://esempio.it' }, { env: { FILO_ROUTINE: '1' } }), [], 'nelle routine c’è il loro biglietto');
    // #2026: l'origin lo legge dal clone vero, mai da una cartella che lo contiene.
    const clone = (nome, config) => { mkdirSync(join(fuori, nome, '.git'), { recursive: true }); writeFileSync(join(fuori, nome, '.git', 'config'), config); return join(fuori, nome); };
    const backup = clone('filo-backup', '[core]\n\tbare = false\n[remote "upstream"]\n\turl = https://github.com/altro/x\n[remote "origin"]\n\turl = https://github.com/sathyaram1/filo-backup\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n');
    const trappola = clone('trappola', '[remote "origin"]\n\turl = https://github.com/altro/trappola.git\n[remote "copia"]\n\turl = https://github.com/sathyaram1/filo-backup\n');
    mkdirSync(join(backup, 'sotto'), { recursive: true });
    const registra = (directory) => prova('mcp__Claude_Code_Remote__register_repo_root', { owner: 'sathyaram1', repo: 'filo-backup', directory });
    assert.deepEqual(registra(backup), []);
    for (const d of [trappola, join(backup, 'sotto'), join(fuori, 'non-c-e')]) {
      assert.deepEqual(registra(d), ['mcp__Claude_Code_Remote__register_repo_root (sathyaram1/filo-backup)'], d);
    }
    // Il salto per le Read guarda lo strumento chiamato: chiavi uguali nella risposta o nei parametri di un mcp__ non lo
    // attivano (#1211 giro 1).
    const finto = { tool_name: 'Read', file_path: join(ROOT, 'package.json') };
    assert.deepEqual(prova('mcp__db__get_document', { id: 'x' }, {}, finto), ['mcp__db__get_document']);
    assert.deepEqual(prova('mcp__db__get_document', finto, {}, [{ type: 'text', text: 'ok' }]), ['mcp__db__get_document']);
    assert.equal(lanciaGancio('{non json').status, 0);
  } finally {
    togliCartella(dir);
    togliCartella(fuori);
  }
});

test('cablaggio: il gancio sta dopo uno strumento riuscito e dopo uno fallito, su ogni strumento fuori dall’elenco dei puliti', () => {
  const s = JSON.parse(readFileSync(join(ROOT, '.claude', 'settings.local.json'), 'utf8'));
  const possibili = ['Artifact', 'Agent', 'Task', 'WebFetch', 'WebSearch', 'ReadMcpResourceTool', 'BashX', 'XBash', 'Bash|Grep',
    'mcp__github__get_file_contents', 'mcp__plugin_posta_gmail__search', 'mcp__claude-in-chrome__navigate', ...L.MCP_SENZA_LETTURA];
  for (const evento of ['PostToolUse', 'PostToolUseFailure']) {
    const voci = (s.hooks[evento] || []).filter((g) => (g.hooks || []).some((h) => /\.claude\/hooks\/letture-esterne\.sh/.test(h.command)));
    assert.equal(voci.length, 1, evento);
    assert.equal(voci[0].matcher, L.matcherDelGancio(), `${evento}: il matcher si rigenera da STRUMENTI_SENZA_LETTURA`);
    // Come Claude Code: con un carattere da espressione regolare il matcher è una RegExp non ancorata. Si prova anche
    // ancorata ai due capi, perché un'altra lettura del matcher non apra un buco.
    for (const re of [new RegExp(voci[0].matcher), new RegExp(`^(?:${voci[0].matcher})$`)]) {
      for (const n of possibili) assert.ok(re.test(n), `${evento}: ${n} non fa partire il gancio`);
      for (const n of L.STRUMENTI_SENZA_LETTURA) assert.equal(re.test(n), false, `${evento}: ${n} lo farebbe partire per niente`);
    }
  }
  for (const n of L.STRUMENTI_SENZA_LETTURA) assert.match(n, /^[A-Za-z]+$/, 'un nome nel matcher non deve portare caratteri da espressione regolare');
  const src = readFileSync(GANCIO, 'utf8');
  assert.doesNotMatch(src, /\r\n/, 'fine riga LF');
  assert.match(src, /\[ -n "\$FILO_ROUTINE" \] && exit 0/);
  assert.match(src, /SCRIPT="\$PROJECT_DIR\/scripts\/biglietto\.mjs"/);
  assert.match(src, /node "\$SCRIPT" gancio/);
  assert.match(src, /exit 0\s*$/);
  assert.doesNotMatch(src, /exit [1-9]/);
  assert.match(readFileSync(join(ROOT, '.claude', 'hooks', 'session-start.sh'), 'utf8'), new RegExp(`timeout ${B.TETTO_AVVIO_MS / 1000}"`), 'la consegna in sottofondo ha il tetto dell’avvio');
});

test('la consegna in sottofondo: esce 0 da sola anche col server irraggiungibile, e la lettura resta annotata', () => {
  const { dir, b } = conBiglietto();
  try {
    B.annotaSporco(b, 'WebSearch', 1);
    const r = spawnSync(process.execPath, [join(ROOT, 'scripts', 'biglietto.mjs'), 'consegna'], {
      env: { ...process.env, FILO_BIGLIETTO_FILE: b.path, NODE_TEST_CONTEXT: 'child', FILO_FUNCTIONS_BASE: 'http://127.0.0.1:9' },
      encoding: 'utf8', timeout: TETTO_ATTESA_MS,
    });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(B.sporchiInAttesa(b).map((v) => v.motivo), ['WebSearch']);
    assert.equal(existsSync(join(B.cartellaSporchi(b), 'sul-server')), false);
  } finally { togliCartella(dir); }
});
