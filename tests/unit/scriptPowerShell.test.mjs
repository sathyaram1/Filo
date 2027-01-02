// #2567 — gli script PowerShell di Filo li legge PowerShell stessa, e su Windows ne compila anche il C#. Gira in GitHub:
// a ogni ramo che tocca uno script (verifica-powershell.yml) e nella prova della fusione. Nel contenitore salta.
// Solo il guardiano dell'aggiornamento (#4296) ci gira davvero, con installatore e Filo finti; gli altri si leggono.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { TETTO_ATTESA_MS, aspettaChe } from '../helpers/attese.mjs';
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
const Riavvio = require(join(SERVIZI, 'riavvioPc', 'sistema.js'));
const Schermo = require(join(SERVIZI, 'schermoIntero.js'));
const Rimasti = require(join(SERVIZI, 'processiRimasti.js'));
const Guardiano = require(join(ROOT, 'src', 'main', 'guardianoAggiornamento.js'));
const Programmi = require(join(SERVIZI, 'programmiWindows.js'));
const Apertura = require(join(ROOT, 'src', 'main', 'aperturaDalSistema.js')); // le sue voci di «Apri con», provate qui su Windows

const WINDOWS = process.platform === 'win32';
// Su Windows PowerShell c'è sempre: se non parte è un rosso, non un salto.
const salta = !WINDOWS && !POWERSHELL && 'niente PowerShell su questa macchina: li legge GitHub (Verifica script PowerShell)';

// I file con del PowerShell dentro. I nomi interi servono anche alla prova veloce su Windows della fusione, che sceglie
// gli unit da lanciare cercandoci i nomi dei file cambiati.
const FILE = ['audioSistema.js', 'batteriaSistema.js', 'bluetoothNuovi.js', 'comandiSistema.js', 'iconeDesktop.js', 'processiRimasti.js', 'programmiWindows.js', 'riavvioPc/sistema.js', 'salute/lettura.js', 'salute/offerte.js', 'salute/poteriScript.js', 'schermoIntero.js', 'statoSistema.js', 'wifiSistema.js'];

const SCRIPT = {
  ...Object.fromEntries(Object.entries(Sistema.SCRIPT.win32).map(([n, s]) => [`comando ${n}`, s])),
  ...Object.fromEntries(Object.entries(Icone.SCRIPT.win32).map(([n, s]) => [`icone ${n}`, s])),
  ...Object.fromEntries(Object.entries(Salute.scripts()).map(([n, s]) => [`salute ${n}`, s])),
  ...Object.fromEntries([Offerte, Poteri].flatMap((m) => Object.entries(m.scripts())).map(([n, s]) => [`salute da amministratore ${n}`, s])),
  ...Object.fromEntries(Object.entries(Riavvio.scripts()).map(([n, s]) => [`riavvio ${n}`, s])),
  'lettore di sistema': Lettore.scriptWindows(1234),
  'schermo intero': Schermo.PS_STATO,
  'programmi lasciati accesi': Rimasti.psFigli([1234, 5678]),
  'chi apre i file': Programmi.PS_TIPI,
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

// #4296 — mentre Filo è chiuso resta solo il guardiano: se sbaglia, l'utente torna e Filo non c'è.
for (const [caso, { installatore, impronta = 'sua', attesi }] of Object.entries({
  'installato: Filo lo riapre l\'installatore, una volta sola': { installatore: 'apre', attesi: { installato: '--updated /S --force-run', riaperto: false } },
  'installazione fallita: Filo si riapre com\'era': { installatore: 'fallisce', attesi: { installato: '--updated /S --force-run', riaperto: true } },
  'file cambiato dopo il controllo: non si lancia, e Filo si riapre': { installatore: 'apre', impronta: 'altra', attesi: { installato: null, riaperto: true } },
})) {
  test(`Windows: il guardiano, ${caso}`, { skip: !WINDOWS && 'serve il PowerShell di Windows: lo prova GitHub' }, async () => {
    // Spazio e apostrofo, come in un nome utente vero.
    const dir = join(cartellaTemporanea('filo-guardiano-'), 'Casa dell\'utente');
    mkdirSync(dir);
    const dove = (n) => join(dir, n);
    writeFileSync(dove('segno.json'), '{}');
    writeFileSync(dove('Filo Setup.cmd'), `@echo %*> "%~dp0installato.txt"\r\n${installatore === 'apre' ? '@del "%~dp0segno.json"\r\n' : ''}@exit 0\r\n`);
    writeFileSync(dove('Filo.cmd'), '@echo %*> "%~dp0riaperto.txt"\r\n@del "%~dp0segno.json"\r\n');
    const sha512 = createHash('sha512').update(impronta === 'sua' ? readFileSync(dove('Filo Setup.cmd')) : 'un altro').digest('base64');
    const finito = spawnSync(process.execPath, ['-e', '']);
    assert.equal(await Guardiano.lancia({ file: dove('Filo Setup.cmd'), sha512, segno: dove('segno.json'), filo: dove('Filo.cmd'), pid: finito.pid }), true);
    await aspettaChe(() => !existsSync(dove('segno.json')), { cosa: 'Filo riaperto' });
    // Una riapertura di troppo arriverebbe appena dopo, e si vedrebbe qui sotto.
    await new Promise((ok) => setTimeout(ok, 900));
    const letto = (n) => (existsSync(dove(n)) ? readFileSync(dove(n), 'utf8').trim() : null);
    assert.deepEqual({ installato: letto('installato.txt'), riaperto: letto('riaperto.txt') === '--updated' }, attesi);
  });
}

test('Windows: lo schermo intero si legge', { skip: !WINDOWS && 'serve Windows: lo prova GitHub' }, async () => {
  assert.equal(typeof await Schermo.occupato(), 'boolean');
});

// #4487 — chi cercava «Filo» in «Apri con» trovava la vecchia descrizione lunga, che Windows ricorda nella MuiCache.
// Scrive nel registro: solo sulla macchina usa e getta di GitHub, mai su quella di chi lancia le prove.
const APRI_CON = `$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[System.Text.Encoding]::UTF8
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
[ComImport, Guid("F04061AC-1659-4a3f-A954-775AA57FC083"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IAssocHandler { [PreserveSig] int GetName([MarshalAs(UnmanagedType.LPWStr)] out string n); [PreserveSig] int GetUIName([MarshalAs(UnmanagedType.LPWStr)] out string n); }
[ComImport, Guid("973810ae-9599-4b88-9e4d-6ee98c9552da"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IEnumAssocHandlers { [PreserveSig] int Next(uint quanti, out IAssocHandler h, out uint presi); }
public static class ApriCon {
  [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)] static extern void SHAssocEnumHandlers(string ext, int filtro, out IEnumAssocHandlers e);
  public static void Elenca(string ext) {
    IEnumAssocHandlers e; SHAssocEnumHandlers(ext, 0, out e);
    IAssocHandler h; uint n;
    while (e.Next(1, out h, out n) == 0 && n == 1) { string a, b; h.GetName(out a); h.GetUIName(out b); Console.Out.WriteLine(ext + "\\t" + a + "\\t" + b); }
  }
}
'@
foreach ($e in $env:FILO_TIPI.Split(' ')) { [ApriCon]::Elenca('.' + $e) }`;
test('Windows: in «Apri con» si legge «Filo», una volta sola, anche dove Windows ricorda il nome vecchio; la scelta di prima vale', { skip: !(WINDOWS && process.env.GITHUB_ACTIONS) && 'scrive nel registro: lo prova GitHub' }, async () => {
  const dir = join(cartellaTemporanea('filo-apri-con-'), 'Casa dell\'utente');
  mkdirSync(dir);
  const exe = join(dir, 'Filo.exe');
  copyFileSync(join(process.env.SystemRoot, 'System32', 'where.exe'), exe);
  const importa = (testo) => {
    const f = join(dir, 'voci.reg');
    writeFileSync(f, Buffer.from(`\uFEFF${testo}`, 'utf16le'));
    const r = spawnSync('reg', ['import', f], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  };
  const nomi = (ext) => lancia(APRI_CON, { FILO_TIPI: ext }).split(/\r?\n/).map((r) => r.split('\t')).filter((r) => String(r[1]).toLowerCase() === exe.toLowerCase()).map((r) => `${r[0]} ${r[2]}`);
  const s = (t) => `"${t.replace(/\\/g, '\\\\')}"`;
  const LUNGO = 'Filo — browser AI-native cross-device. Layer di interazione, non solo finestra.';
  const CLASSI = 'HKEY_CURRENT_USER\\Software\\Classes';
  // Com'era: una classe per tutto, senza nome, e il nome vecchio già letto. `.filoprova` ha Filo già scelto.
  importa(['Windows Registry Editor Version 5.00', '',
    `[${CLASSI}\\Filo.Pagina\\shell\\open\\command]`, `@="\\"${exe.replace(/\\/g, '\\\\')}\\" \\"%1\\""`, '',
    `[${CLASSI}\\.png\\OpenWithProgids]`, '"Filo.Pagina"=hex(0):', '', `[${CLASSI}\\.filoprova]`, '@="Filo.Pagina"', ''].join('\r\n'));
  // La prima lettura è di Windows, che si segna il nome trovato nel programma: lì sotto quello di una volta.
  nomi('png');
  const ricordati = `${CLASSI}\\Local Settings\\Software\\Microsoft\\Windows\\Shell\\MuiCache`;
  importa(['Windows Registry Editor Version 5.00', '', `[${ricordati}]`, `${s(`${exe}.FriendlyAppName`)}=${s(LUNGO)}`, ''].join('\r\n'));
  assert.deepEqual(nomi('png'), [`.png ${LUNGO}`], `il guasto si riproduce: ${spawnSync('reg', ['query', ricordati], { encoding: 'utf8' }).stdout}`);
  importa(Apertura.regWindows({ eseguibile: exe, impacchettato: true, icone: dir }));
  await Programmi.avvisa();
  assert.deepEqual(nomi('png pdf txt md'), ['.png Filo', '.pdf Filo', '.txt Filo', '.md Filo']);
  const tipo = (classe) => spawnSync('reg', ['query', `HKCU\\Software\\Classes\\${classe}`, '/ve'], { encoding: 'utf8' }).stdout;
  assert.match(tipo('Filo.Foto'), /REG_SZ\s+Foto\b/);
  const chi = await Programmi.programmi(['filoprova', 'txt', 'nessunoloapre']);
  assert.deepEqual(chi.filoprova, { progid: 'Filo.Pagina', nome: 'Filo' });
  assert.ok(chi.txt && chi.txt.nome && chi.txt.nome !== 'Filo', `i .txt restano al loro programma: ${JSON.stringify(chi.txt)}`);
  assert.equal(chi.nessunoloapre, null);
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
