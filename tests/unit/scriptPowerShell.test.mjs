// #2567 — gli script PowerShell di Filo li legge PowerShell stessa, e su Windows ne compila anche il C#. Gira in GitHub:
// a ogni ramo che tocca uno script (verifica-powershell.yml) e nella prova della fusione. Nel contenitore salta.
// Che gli script funzionino su un computer vero non lo prova nessuno di questi controlli.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { TETTO_ATTESA_MS } from '../helpers/attese.mjs';
import { POWERSHELL, ENV_POWERSHELL } from '../helpers/powershell.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SERVIZI = join(ROOT, 'src', 'main', 'services');
const Sistema = require(join(SERVIZI, 'comandiSistema.js'));
const Icone = require(join(SERVIZI, 'iconeDesktop.js'));
const Lettore = require(join(SERVIZI, 'statoSistema.js'));
const Salute = require(join(SERVIZI, 'salute', 'lettura.js'));
for (const m of ['saluteComputer.js', 'saluteSistema.js']) require(join(ROOT, 'src', 'shared', m)); // gli elenchi che il copione porta con sé
const Offerte = require(join(SERVIZI, 'salute', 'offerte.js'));
const Poteri = require(join(SERVIZI, 'salute', 'poteriScript.js'));

const WINDOWS = process.platform === 'win32';
// Su Windows PowerShell c'è sempre: se non parte è un rosso, non un salto.
const salta = !WINDOWS && !POWERSHELL && 'niente PowerShell su questa macchina: li legge GitHub (Verifica script PowerShell)';

// I file con del PowerShell dentro. I nomi interi servono anche alla prova veloce su Windows della fusione, che sceglie
// gli unit da lanciare cercandoci i nomi dei file cambiati.
const FILE = ['audioSistema.js', 'batteriaSistema.js', 'bluetoothNuovi.js', 'comandiSistema.js', 'iconeDesktop.js', 'schermoIntero.js', 'statoSistema.js', 'wifiSistema.js'];

const SCRIPT = {
  ...Object.fromEntries(Object.entries(Sistema.SCRIPT.win32).map(([n, s]) => [`comando ${n}`, s])),
  ...Object.fromEntries(Object.entries(Icone.SCRIPT.win32).map(([n, s]) => [`icone ${n}`, s])),
  ...Object.fromEntries(Object.entries(Salute.scripts()).map(([n, s]) => [`salute ${n}`, s])),
  ...Object.fromEntries([Offerte, Poteri].flatMap((m) => Object.entries(m.scripts())).map(([n, s]) => [`salute da amministratore ${n}`, s])),
  'lettore di sistema': Lettore.scriptWindows(1234),
  'schermo intero': Schermo.PS_STATO,
  ...Object.fromEntries(Object.entries(Guardiano.SCRIPT).map(([n, s]) => [`aggiornamento ${n}`, s])),
};

/** I pezzi di C# che uno script fa compilare, come li riceve Add-Type. */
const csharpDi = (script) => [...script.matchAll(/Add-Type -TypeDefinition @'\r?\n([\s\S]*?)\r?\n'@/g)].map((m) => m[1]);

function lancia(comando, env) {
  assert.ok(POWERSHELL, 'PowerShell non parte');
  const r = spawnSync(POWERSHELL, ['-NoProfile', '-NonInteractive', '-Command', comando], {
    env: { ...ENV_POWERSHELL, ...env }, encoding: 'utf8', timeout: TETTO_ATTESA_MS,
  });
  assert.equal(r.status, 0, `PowerShell è uscita con ${r.status ?? r.signal}: ${r.stderr || r.error || ''}`);
  return r.stdout.trim();
}

// Una PowerShell sola per tutti: ogni avvio costa più dell'analisi. Lo script passa da un file, letto come UTF-8.
const ANALISI = `$ErrorActionPreference = 'Stop'
$prove = [System.IO.File]::ReadAllText($env:FILO_PROVE) | ConvertFrom-Json
foreach ($p in $prove) {
  $t = $null; $e = $null
  $null = [System.Management.Automation.Language.Parser]::ParseInput($p.script, [ref]$t, [ref]$e)
  'LETTO ' + $p.nome
  foreach ($x in $e) { 'ERRORE ' + $p.nome + ', riga ' + $x.Extent.StartLineNumber + ': ' + ($x.Message -replace '\\s+', ' ') }
}`;

/** → { letti: [nome], errori: ['nome, riga n: messaggio'] } */
function analizza(script) {
  const dir = cartellaTemporanea('filo-script-ps-');
  try {
    const file = join(dir, 'prove.json');
    writeFileSync(file, JSON.stringify(Object.entries(script).map(([nome, s]) => ({ nome, script: s }))), 'utf8');
    const righe = lancia(ANALISI, { FILO_PROVE: file }).split(/\r?\n/);
    const con = (segno) => righe.filter((r) => r.startsWith(segno)).map((r) => r.slice(segno.length));
    return { letti: con('LETTO '), errori: con('ERRORE ') };
  } finally {
    togliCartella(dir);
  }
}

// Un processo per pezzo: nello stesso, due pezzi con una classe dallo stesso nome si rifiutano a vicenda.
const compila = (cs) => lancia("try { Add-Type -TypeDefinition $env:FILO_PROVA; 'ok' } catch { ($Error | ForEach-Object { [string]$_ }) -join ' | ' }", { FILO_PROVA: cs });

test('PowerShell legge ogni script di Filo senza errori di sintassi', { skip: salta }, () => {
  const { letti, errori } = analizza(SCRIPT);
  assert.deepEqual(letti, Object.keys(SCRIPT), 'letti tutti');
  assert.deepEqual(errori, []);
});

test('uno script rotto si vede, col nome e la riga', { skip: salta }, () => {
  const { letti, errori } = analizza({ sano: '$a = 1', rotto: '$a = 1\nif ($a) { $a' });
  assert.deepEqual(letti, ['sano', 'rotto']);
  assert.ok(errori.length > 0, 'nessun errore trovato');
  for (const e of errori) assert.match(e, /^rotto, riga 2: \S/);
});

// #4269: dentro 255, «non si sa», c'è anche il segno di «senza batteria», e da lì un BIOS partirebbe senza caricatore.
test('una batteria che Windows non sa leggere non passa per un computer senza batteria', { skip: salta }, () => {
  const stato = (carica, linea) => lancia(`${Offerte.PS_COMUNI}
$c = Corrente @{ BatteryChargeStatus = ${carica}; PowerLineStatus = '${linea}'; BatteryLifePercent = 1 }
if ($null -eq $c) { 'ignoto' } else { [string]$c.batteria + ' ' + [string]$c.collegata }`);
  assert.deepEqual([stato(255, 'Offline'), stato(128, 'Online'), stato(8, 'Offline')], ['ignoto', 'False True', 'True False']);
});

test('Windows: il PowerShell di serie compila il C# di ogni script', { skip: !WINDOWS && 'serve il PowerShell di Windows: lo compila GitHub' }, () => {
  const pezzi = new Map();
  for (const [nome, s] of Object.entries(SCRIPT)) for (const cs of csharpDi(s)) if (!pezzi.has(cs)) pezzi.set(cs, nome);
  for (const [cs, nome] of pezzi) assert.equal(compila(cs), 'ok', `${nome}: il C# non compila`);
  assert.notEqual(compila('public class Rotta { int x = ; }'), 'ok', 'un C# rotto si vede');
});

test('nessun C# degli script sfugge alla compilazione', () => {
  for (const [nome, s] of Object.entries(SCRIPT)) {
    assert.equal(csharpDi(s).length, s.split('Add-Type -TypeDefinition').length - 1, `${nome}: un Add-Type scritto in un'altra forma`);
  }
  assert.equal(csharpDi(SCRIPT['lettore di sistema']).length, 2, 'volume e reti');
});

test('ogni file con uno script PowerShell è fra quelli provati, e cambiarlo accende la prova su Windows', () => {
  const conScript = readdirSync(SERVIZI, { recursive: true }).map((f) => String(f).replace(/\\/g, '/')).filter((f) => f.endsWith('.js'))
    .filter((f) => /\bPS_INIZIO\b|\$ErrorActionPreference|\bAdd-Type\b/.test(readFileSync(join(SERVIZI, f), 'utf8'))).sort();
  assert.deepEqual(conScript, FILE, 'un file nuovo si aggiunge a FILE, i suoi script a SCRIPT, il percorso a verifica-powershell.yml');

  const yml = readFileSync(join(ROOT, '.github', 'workflows', 'verifica-powershell.yml'), 'utf8');
  const osservati = [...yml.matchAll(/^ {6}- '([^']+)'$/gm)].map((m) => m[1]);
  for (const f of [...FILE.map((n) => `src/main/services/${n}`), 'tests/unit/scriptPowerShell.test.mjs', 'tests/helpers/powershell.mjs', '.github/workflows/verifica-powershell.yml']) {
    assert.ok(osservati.includes(f), `verifica-powershell.yml non riparte quando cambia ${f}`);
  }
  assert.match(yml, /sistema: \[windows-latest\b/);
  assert.match(yml, /runs-on: \$\{\{ matrix\.sistema \}\}/);
  assert.match(yml, /node --test .*tests\/unit\/scriptPowerShell\.test\.mjs/);
});
