// #1316 (#1072.2, #1072.3): la cartella di rete riportata da PowerShell col fornitore davanti resta la cartella di
// lavoro, e le lettere di rete chiedono un OK solo se le ha collegate un comando di Filo. Su Linux le lettere e la
// posizione di PowerShell si simulano: nessuna prova qui gira su un Windows vero.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { realpathSync, readFileSync } from 'node:fs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { TETTO_ATTESA_MS } from '../helpers/attese.mjs';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const servizi = join(__dirname, '..', '..', 'src', 'main', 'services');
const Shell = require(join(servizi, 'shell.js'));
const T = require(join(servizi, 'terminal.js'));
const U = require(join(servizi, 'unitaDiRete.js'));

const FORNITORE = 'Microsoft.PowerShell.Core\\FileSystem::';

test('#1072.2 — la cartella col fornitore di PowerShell davanti è quella del disco, non una cartella persa', () => {
  const dir = cartellaTemporanea('filo-fornitore-');
  try {
    assert.equal(Shell.cartellaDelDisco(`${FORNITORE}\\\\host\\x`), '\\\\host\\x');
    assert.equal(Shell.cartellaDelDisco('filesystem::\\\\host\\x'), '\\\\host\\x');
    assert.equal(Shell.cartellaDelDisco('HKCU:\\Software'), 'HKCU:\\Software', 'un altro fornitore resta com\'è');
    assert.deepEqual(Shell.cartellaPerComando(`${FORNITORE}${dir}`), { cwd: dir, persa: false });
    assert.equal(Shell.usableCwd(`${FORNITORE}${dir}`), dir);
    const mark = T.nuovoMarcatore();
    assert.equal(T.extractCwdMark(`uscita\n${mark}:0:${FORNITORE}\\\\host\\x\n`, mark).cwd, '\\\\host\\x');
  } finally { togliCartella(dir); }
});

test('#1072.2 — il comando dopo riparte dalla cartella riportata col fornitore davanti', async () => {
  const dir = cartellaTemporanea('filo-fornitore-');
  try {
    // Su Windows «sh» gira come PowerShell, dove `pwd` stampa una tabella: la posizione si chiede nella shell vera.
    const qui = T.resolveShell('sh') === 'powershell' ? '(Get-Location).Path' : 'pwd';
    const out = await T.runCommand(qui, { shell: 'sh', cwd: `${FORNITORE}${dir}`, trackCwd: true, timeoutMs: TETTO_ATTESA_MS });
    assert.equal(out.code, 0, out.stderr);
    assert.ok(!out.cwdPersa, 'la cartella non è persa');
    assert.equal(realpathSync(out.stdout.trim()), realpathSync(dir));
    assert.equal(realpathSync(out.cwd), realpathSync(dir));
  } finally { togliCartella(dir); }
});

test('#1072.3 — `net use` si legge in ogni lingua, anche col nome lungo a capo', () => {
  const inglese = [
    'New connections will be remembered.', '', '',
    'Status       Local     Remote                    Network', '',
    '-------------------------------------------------------------------------------',
    'OK           H:        \\\\server\\home             Microsoft Windows Network',
    'Unavailable  P:        \\\\nas\\foto di casa         Microsoft Windows Network',
    '             Y:        \\\\nomemoltolungodelserver\\condivisionemoltolunga',
    '                                                Microsoft Windows Network',
    'OK                     \\\\server\\IPC$              Microsoft Windows Network',
    'The command completed successfully.',
  ].join('\r\n');
  assert.deepEqual([...U.leggiNetUse(inglese)], [
    ['h:', '\\\\server\\home'], ['p:', '\\\\nas\\foto di casa'], ['y:', '\\\\nomemoltolungodelserver\\condivisionemoltolunga'],
  ]);
  const italiano = 'Stato        Locale    Remoto                    Rete\r\nOK           Z:        \\\\Host\\X                   Rete di Microsoft Windows\r\nEsecuzione comando riuscita.';
  assert.deepEqual([...U.leggiNetUse(italiano)], [['z:', '\\\\host\\x']]);
  assert.deepEqual([...U.leggiNetUse('Non ci sono voci nell\'elenco.')], []);
});

function finto(iniziali = {}) {
  const lettere = new Map(Object.entries(iniziali));
  const salvato = { v: undefined };
  let rotto = false;
  return {
    lettere,
    salvato,
    rompi: (s) => { rotto = s; },
    elenco: async () => (rotto ? null : new Map(lettere)),
    deposito: { leggi: async () => salvato.v, scrivi: async (v) => { salvato.v = v; } },
  };
}

test('#1072.3 — i dischi dell\'utente non chiedono, quelli collegati da un comando di Filo sì, anche dopo un riavvio', async () => {
  const f = finto({ 'h:': '\\\\server\\home' });
  const P = U.crea({ win: true, elenco: f.elenco, deposito: f.deposito });
  assert.equal(P.diUtente('h:'), false, 'prima di aver letto l\'elenco nessuna lettera è dell\'utente');
  await P.avvia();
  assert.equal(P.diUtente('H:'), true);
  // Un `pushd \\host\x` lanciato da Filo collega Z:.
  await P.comando(async () => { f.lettere.set('z:', '\\\\host\\x'); });
  await P.fotografa();
  assert.equal(P.diUtente('z:'), false);
  assert.deepEqual(f.salvato.v, { 'z:': '\\\\host\\x' });
  // L'utente collega P: da sé fra un comando e l'altro.
  f.lettere.set('p:', '\\\\nas\\foto');
  await P.comando(async () => {});
  await P.fotografa();
  assert.equal(P.diUtente('p:'), true);
  // Riavvio di Filo: Z: è ancora collegata, e resta di Filo.
  const Q = U.crea({ win: true, elenco: f.elenco, deposito: f.deposito });
  await Q.avvia();
  assert.equal(Q.diUtente('h:'), true);
  assert.equal(Q.diUtente('p:'), true);
  assert.equal(Q.diUtente('z:'), false);
  // `popd` la scollega; poi l'utente collega Z: a un computer suo: è sua.
  await Q.comando(async () => { f.lettere.delete('z:'); });
  await Q.fotografa();
  assert.deepEqual(f.salvato.v, {});
  f.lettere.set('z:', '\\\\mio\\lavoro');
  await Q.avvia();
  assert.equal(Q.diUtente('z:'), true);
});

test('#1072.3 — nel dubbio la lettera non è dell\'utente', async () => {
  const f = finto({ 'h:': '\\\\server\\home' });
  const P = U.crea({ win: true, elenco: f.elenco, deposito: f.deposito });
  await P.avvia();
  // Un comando di Filo ricollega H: altrove: non è più il disco dell'utente.
  await P.comando(async () => { f.lettere.set('h:', '\\\\altro\\x'); });
  await P.fotografa();
  assert.equal(P.diUtente('h:'), false);
  // L'elenco di prima non si legge: quello che compare dopo il comando è di Filo.
  f.rompi(true);
  const fatto = P.comando(async () => { f.rompi(false); f.lettere.set('q:', '\\\\host\\q'); return 7; });
  assert.equal(await fatto, 7, 'il comando gira e torna il suo esito');
  await P.fotografa();
  assert.equal(P.diUtente('q:'), false);
  // Due comandi insieme: quello che nasce mentre l'altro gira è di Filo.
  let libera;
  let partito;
  const avviato = new Promise((r) => { partito = r; });
  const lungo = P.comando(() => { partito(); return new Promise((r) => { libera = r; }); });
  await avviato;
  f.lettere.set('r:', '\\\\host\\r');
  await P.comando(async () => {});
  libera();
  await lungo;
  await P.fotografa();
  assert.equal(P.diUtente('r:'), false);
  // Elenco illeggibile all'avvio: nessuna lettera diventa dell'utente.
  const g = finto({ 'k:': '\\\\server\\k' });
  g.rompi(true);
  const Q = U.crea({ win: true, elenco: g.elenco, deposito: g.deposito });
  await Q.avvia();
  assert.equal(Q.diUtente('k:'), false);
  // Fuori da Windows non c'è niente da fotografare, e il comando gira lo stesso.
  const L = U.crea({ win: false, elenco: async () => { throw new Error('mai'); } });
  assert.equal(await L.comando(async () => 'ok'), 'ok');
  assert.equal(L.diUtente('h:'), false);
});

test('#1072.3 — il perimetro conta come rete solo le lettere che l\'utente non ha collegato da sé', () => {
  const risolte = { 'h:\\': '\\\\server\\home\\', 'z:\\': '\\\\host\\x\\' };
  const realpath = (p) => { if (!(p in risolte)) throw new Error('ENOENT'); return risolte[p]; };
  const diUtente = (u) => u === 'h:';
  assert.deepEqual(Shell.unitaDiRete('H:\\documenti', { win: true, realpath, diUtente }), []);
  assert.deepEqual(Shell.unitaDiRete('Z:\\', { win: true, realpath, diUtente }), ['z:']);
});

test('#1072.3 — il comando dell\'assistente passa da chi ricorda le lettere collegate da Filo', () => {
  const src = readFileSync(join(servizi, 'azioni', 'sistema.js'), 'utf8');
  const da = src.indexOf('async function azioneEseguiComando(');
  const esegui = src.slice(da, src.indexOf('\n}\n', da));
  assert.match(esegui, /require\('\.\.\/unitaDiRete'\)\.comando\(\(\) => runCommand\(cmd, \{ shell, cwd, trackCwd: true, confermato \}\)\)/);
});

// La ricerca dei documenti ha la sua regola (#1499): un disco di rete, anche dell'utente, solo dalle sue cartelle.
test('#1072.3 — i documenti continuano a vedere come rete anche i dischi collegati dall\'utente', () => {
  const src = readFileSync(join(servizi, 'documentRead.js'), 'utf8');
  assert.match(src, /unitaDiRete\(p, \{ win, diUtente: \(\) => false \}\)/);
});
