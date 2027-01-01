// #4269 — ciò che gira da amministratore: entra solo un passo dell'elenco coi valori controllati, risponde solo il
// processo lanciato da Filo, e chi tace non blocca il giro.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawn, spawnSync } from 'node:child_process';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { TETTO_ATTESA_MS } from '../helpers/attese.mjs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { ENV_POWERSHELL, POWERSHELL } from '../helpers/powershell.mjs';

const require = createRequire(import.meta.url);
require('../../src/shared/saluteComputer.js');
require('../../src/shared/saluteSistema.js');
const { passo, innesco, scripts } = require('../../src/main/services/salute/poteriScript.js');
const { apri } = require('../../src/main/services/salute/poteri.js');

const UID = '0a1b2c3d-0000-4000-8000-0123456789ab';
const windows = { id: 'w1', tipo: 'windows', uid: UID, rev: 200 };
const nvidia = { id: 'n1', tipo: 'driver', fonte: 'nvidia', url: 'https://us.download.nvidia.com/a/b.exe', versione: '566.36', hw: 'PCI\\VEN_10DE' };
const opera = { id: 'p1', tipo: 'programma', ramo: 'HKLM', chiave: 'Opera 115', nome: 'Opera', come: 'opera', togli: '"C:\\x.exe" & calc' };
const negozio = { id: 's1', tipo: 'programma', ramo: 'NEGOZIO', chiave: 'king.com.CandyCrushSaga_kgqvnymyfvs32', nome: 'Candy Crush Saga', come: 'negozio' };

test('entra solo l\'elenco chiuso: un comando, un indirizzo o una chiave scritti da altri fermano tutto', () => {
  assert.deepEqual([windows, nvidia, opera].map((v) => passo(v).tipo), ['windows', 'scaricato', 'programma']);
  assert.equal(JSON.stringify(passo(opera)).includes('calc'), false, 'il comando per togliere lo si legge da Windows, non dal piano');
  for (const v of [
    { ...windows, tipo: 'comando', comando: 'calc' }, { ...windows, uid: `${UID}' or 1=1` }, { ...windows, rev: '1; calc' }, { ...windows, id: 'a"b' },
    { ...nvidia, url: 'https://driver-booster.example/b.exe' }, { ...nvidia, versione: '566.36; calc' }, { ...nvidia, fonte: 'amd' },
    { ...opera, chiave: '..\\..\\Run' }, { ...opera, chiave: 'x$(calc)' }, { ...opera, ramo: 'HKCU' }, { ...opera, ramo: 'HKLM:\\SOFTWARE' }, { ...opera, come: 'calc' },
    { id: 'i', tipo: 'indietro', inf: '..\\a.inf' }, { id: 'i', tipo: 'indietro', inf: 'machine.inf' },
    { ...windows, tipo: 'bios' }, { ...negozio }, // un BIOS senza dire quale c'era; lo Store coi poteri
  ]) assert.throws(() => passo(v), /non ammesso/, JSON.stringify(v));
  assert.equal(passo(negozio, { mio: true }).tipo, 'negozio');
  for (const v of [opera, { ...negozio, chiave: 'king.com.CandyCrushSaga; calc' }]) assert.throws(() => passo(v, { mio: true }), /non ammesso/, 'senza poteri si tocca solo ciò che è dell\'utente');
  for (const chiave of ['Mirror\'s Edge', 'TCP/IP Booster']) assert.equal(passo({ ...opera, chiave }).chiave, chiave, 'un nome vero non ferma il giro');
  // Di un driver completato dal riavvio il pacchetto nuovo lo legge il copione: qui deve sapere da cosa si torna.
  assert.equal(passo({ id: 'i', tipo: 'indietro', inf: '', hw: 'PCI\\A', prima: 'oem1.inf' }).prima, 'oem1.inf');
  assert.throws(() => passo({ id: 'i', tipo: 'indietro', inf: '', hw: 'PCI\\A' }), /non ammesso/);
});

test('di un programma tolto, la cartella rimasta coi file dentro non si cancella', () => {
  const { copione } = scripts();
  assert.match(copione, /function Resti[\s\S]{0,200}\[IO\.Directory\]::Delete\(\$d\)/, 'così cancella solo una cartella vuota');
  assert.doesNotMatch(copione, /Delete\(\$d, *\$true\)|Remove-Item -LiteralPath \$d\b/);
});

// Il processo finto: legge nel file lanciato la pipe e il segno, come quello vero.
function finto(rispondi, { segno } = {}) {
  return async (comando) => {
    const copione = readFileSync(/ReadAllBytes\('([^']+)'\)/.exec(comando)[1], 'utf8');
    const lavoro = JSON.parse(Buffer.from(/FromBase64String\('([^']+)'\)/.exec(copione)[1], 'base64').toString());
    const s = net.connect(process.platform === 'win32' ? `\\\\.\\pipe\\${lavoro.pipe}` : `${tmpdir()}/CoreFxPipe_${lavoro.pipe}`);
    s.on('error', () => {});
    s.write(`${JSON.stringify({ pronto: segno || lavoro.segno })}\n`);
    s.on('data', (d) => { for (const r of String(d).split('\n').filter(Boolean)) { const x = rispondi(JSON.parse(r)); if (x) s.write(`${JSON.stringify(x)}\n`); } });
    return '';
  };
}

test('chi si collega senza conoscere il segno non passa per il processo di Filo; un passo muto scade e si va avanti', async () => {
  assert.deepEqual(await apri([windows], { lancia: finto(() => null, { segno: 'indovinato' }), attesaMs: 300 }), { ok: false, causa: 'poteri' });
  assert.deepEqual(await apri([windows], { lancia: async () => 'rifiutato' }), { ok: false, causa: 'rifiutato' });
  const s = await apri([windows], { lancia: finto((m) => (m.fai === 'passo' ? { n: m.n, ok: true, letto: true } : null)), attesaMs: TETTO_ATTESA_MS });
  assert.equal(s.ok, true);
  assert.equal((await s.passo({ fai: 'ripristino' }, 50)).causa, 'occupato');
  assert.equal((await s.passo({ fai: 'passo', id: 'w1' }, TETTO_ATTESA_MS)).letto, true);
  s.chiudi();
});

let finito;
const lanciaCon = (env) => async (c) => {
  const p = spawn(POWERSHELL, ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(c, 'utf16le').toString('base64')], { env, stdio: 'ignore' });
  finito = new Promise((ok) => p.once('exit', ok));
  return '';
};
const lancia = lanciaCon(ENV_POWERSHELL);
/** La risposta del copione vero a un passo solo. */
async function fai(voce, o) {
  const s = await apri([voce], { lancia, ...o, attesaMs: TETTO_ATTESA_MS });
  assert.equal(s.ok, true, s.causa);
  const r = await s.passo({ fai: 'passo', id: voce.id }, TETTO_ATTESA_MS);
  s.chiudi();
  await finito;
  return r;
}

const soloWindows = { skip: process.platform !== 'win32' && 'serve Windows: lo prova GitHub' };
test('Windows: un disinstallatore che sta dove scrive chiunque non gira coi poteri', soloWindows, async (t) => {
  const dir = cartellaTemporanea('filo-poteri-');
  const esca = join(dir, 'via.exe');
  const segno = join(dir, 'girato.txt');
  copyFileSync(join(process.env.SystemRoot, 'System32', 'cmd.exe'), esca);
  const chiave = `Filo prova ${process.pid}`;
  const reg = (...a) => spawnSync('reg.exe', a, { encoding: 'utf8' });
  const ramo = (r) => `${r}\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${chiave}`;
  const scrivi = (r) => [['DisplayName', chiave], ['UninstallString', `"${esca}" /c echo x>"${segno}"`]].every(([n, v]) => reg('add', ramo(r), '/v', n, '/t', 'REG_SZ', '/d', v, '/f').status === 0);
  const voce = (r) => ({ id: 'p1', tipo: 'programma', ramo: r, chiave, nome: chiave, come: 'mano' });
  t.after(() => { for (const r of ['HKLM', 'HKCU']) reg('delete', ramo(r), '/f'); togliCartella(dir); });
  // La controprova: lo stesso disinstallatore, lanciato come l'utente, gira.
  assert.ok(scrivi('HKCU'));
  await fai(voce('HKCU'), { mio: true });
  assert.ok(existsSync(segno), 'la prova non lancia niente: non direbbe nulla');
  rmSync(segno);
  if (!scrivi('HKLM')) {
    assert.ok(!process.env.CI, 'in GitHub si è amministratori: la prova deve girare');
    t.skip('per scrivere la voce serve un amministratore');
    return;
  }
  assert.equal((await fai(voce('HKLM'))).causa, 'mano');
  assert.equal(existsSync(segno), false);
});

test('Windows: un BIOS diverso da quello scritto nella proposta ferma tutto prima di toccarlo', soloWindows, async () => {
  assert.equal((await fai({ id: 'b1', tipo: 'bios', uid: UID, rev: 1, prima: 'Filo prova 0.0' })).causa, 'cambiato');
});

// Coi poteri, un comando col nome di uno di PowerShell messo dove scrive chiunque girerebbe da amministratore. Aprire un
// filo rimette fra le cartelle dei moduli quella dell'utente: lì sta la seconda esca.
test('un comando finto lasciato nelle cartelle dell\'utente non gira nel copione, nemmeno nei fili che apre', { skip: !POWERSHELL && 'niente PowerShell su questa macchina: lo prova GitHub' }, async (t) => {
  const windows = process.platform === 'win32';
  const dir = cartellaTemporanea('filo-esche-');
  const segno = join(dir, 'girato.txt');
  const ps = (c, env = ENV_POWERSHELL) => spawnSync(POWERSHELL, ['-NoProfile', '-NonInteractive', '-Command', c], { env, encoding: 'utf8', timeout: TETTO_ATTESA_MS });
  // Fra i moduli veri dell'utente solo in GitHub: su un computer vero un'altra PowerShell aperta adesso la troverebbe.
  const suoi = !windows ? join(dir, 'powershell', 'Modules') : process.env.CI ? join(ps('[Environment]::GetFolderPath(\'MyDocuments\')').stdout.trim(), 'WindowsPowerShell', 'Modules') : join(dir, 'Moduli');
  const esca = (dove, comando) => {
    const nome = `FiloEsca${comando.replace('-', '')}`;
    mkdirSync(join(dove, nome), { recursive: true });
    writeFileSync(join(dove, nome, `${nome}.psm1`), `[IO.File]::AppendAllText($env:FILO_SEGNO, '${comando} ')\nfunction ${comando} { }\nExport-ModuleMember -Function ${comando}\n`);
    t.after(() => rmSync(join(dove, nome), { recursive: true, force: true }));
  };
  t.after(() => togliCartella(dir));
  esca(windows ? join(dir, 'Moduli') : suoi, 'ConvertFrom-Json'); // la PowerShell di Linux mette comunque i propri davanti
  esca(suoi, 'Get-AppxPackage');
  const programmi = join(dir, 'programmi');
  mkdirSync(programmi);
  for (const c of ['ConvertFrom-Json', 'Get-AppxPackage']) writeFileSync(join(programmi, windows ? `${c}.cmd` : c), windows ? `@echo ${c} >>"%FILO_SEGNO%"\r\n` : `#!/bin/sh\nprintf '${c} ' >> "$FILO_SEGNO"\n`, { mode: 0o755 });
  const PATH = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH');
  const env = { ...ENV_POWERSHELL, FILO_SEGNO: segno };
  const girati = () => (existsSync(segno) ? readFileSync(segno, 'utf8').trim().split(/\s+/) : []);
  for (const [dove, suo] of [
    ['moduli', { ...env, XDG_DATA_HOME: dir, PSModulePath: [join(dir, 'Moduli'), process.env.PSModulePath].filter(Boolean).join(delimiter) }],
    ['programmi', { ...env, [PATH]: `${programmi}${delimiter}${process.env[PATH]}` }],
  ]) {
    ps('$null = ConvertFrom-Json \'1\'; $p = [PowerShell]::Create(); $null = $p.AddScript(\'Get-AppxPackage\').Invoke()', suo);
    assert.deepEqual(girati(), ['ConvertFrom-Json', 'Get-AppxPackage'], `${dove}: le esche non scattano, la prova non direbbe nulla`);
    rmSync(segno);
    const r = await fai(negozio, { mio: true, lancia: lanciaCon(suo) });
    assert.deepEqual(girati(), [], dove);
    if (windows) assert.deepEqual([r.ok, r.gia], [true, true], `${dove}: il comando vero c'è`);
  }
});

test('il copione vero: fa solo i suoi passi, per id, e un file cambiato dopo il lancio non gira', { skip: !POWERSHELL && 'niente PowerShell su questa macchina: lo prova GitHub' }, async () => {
  const s = await apri([{ ...opera, ramo: 'HKCU', chiave: 'Filo prova che non esiste' }], { mio: true, lancia, attesaMs: TETTO_ATTESA_MS });
  assert.equal(s.ok, true, s.causa);
  assert.deepEqual(await s.passo({ fai: 'passo', id: 'p1' }, TETTO_ATTESA_MS).then((r) => [r.ok, r.gia]), [true, true], 'non c\'è più: è già tolto');
  for (const m of [{ fai: 'passo', id: 'altro' }, { fai: 'calc', id: 'p1' }, { fai: 'prepara', id: 'p1' }]) assert.equal((await s.passo(m, TETTO_ATTESA_MS)).causa, 'cambiato', JSON.stringify(m));
  s.chiudi();
  assert.equal(await finito, 0);
  await lancia(innesco(fileURLToPath(import.meta.url), 'AB'));
  assert.equal(await finito, 9);
});
