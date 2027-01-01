// #4269 — ciò che gira da amministratore: entra solo un passo dell'elenco coi valori controllati, risponde solo il
// processo lanciato da Filo, e chi tace non blocca il giro.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { TETTO_ATTESA_MS } from '../helpers/attese.mjs';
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

test('entra solo l\'elenco chiuso: un comando, un indirizzo o una chiave scritti da altri fermano tutto', () => {
  assert.deepEqual([windows, nvidia, opera].map((v) => passo(v).tipo), ['windows', 'scaricato', 'programma']);
  assert.equal(JSON.stringify(passo(opera)).includes('calc'), false, 'il comando per togliere lo si legge da Windows, non dal piano');
  for (const v of [
    { ...windows, tipo: 'comando', comando: 'calc' }, { ...windows, uid: `${UID}' or 1=1` }, { ...windows, rev: '1; calc' }, { ...windows, id: 'a"b' },
    { ...nvidia, url: 'https://driver-booster.example/b.exe' }, { ...nvidia, versione: '566.36; calc' }, { ...nvidia, fonte: 'amd' },
    { ...opera, chiave: '..\\..\\Run' }, { ...opera, chiave: 'x$(calc)' }, { ...opera, ramo: 'HKCU' }, { ...opera, ramo: 'HKLM:\\SOFTWARE' }, { ...opera, come: 'calc' },
    { id: 'i', tipo: 'indietro', inf: '..\\a.inf' }, { id: 'i', tipo: 'indietro', inf: 'machine.inf' },
  ]) assert.throws(() => passo(v), /non ammesso/, JSON.stringify(v));
  assert.throws(() => passo(opera, { mio: true }), /non ammesso/, 'senza poteri si tocca solo ciò che è dell\'utente');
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

test('il copione vero: fa solo i suoi passi, per id, e un file cambiato dopo il lancio non gira', { skip: !POWERSHELL && 'niente PowerShell su questa macchina: lo prova GitHub' }, async () => {
  let finito;
  const lancia = async (c) => {
    const p = spawn(POWERSHELL, ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(c, 'utf16le').toString('base64')], { env: ENV_POWERSHELL, stdio: 'ignore' });
    finito = new Promise((ok) => p.once('exit', ok));
    return '';
  };
  const s = await apri([{ ...opera, ramo: 'HKCU', chiave: 'Filo prova che non esiste' }], { mio: true, lancia, attesaMs: TETTO_ATTESA_MS });
  assert.equal(s.ok, true, s.causa);
  assert.deepEqual(await s.passo({ fai: 'passo', id: 'p1' }, TETTO_ATTESA_MS).then((r) => [r.ok, r.gia]), [true, true], 'non c\'è più: è già tolto');
  for (const m of [{ fai: 'passo', id: 'altro' }, { fai: 'calc', id: 'p1' }, { fai: 'prepara', id: 'p1' }]) assert.equal((await s.passo(m, TETTO_ATTESA_MS)).causa, 'cambiato', JSON.stringify(m));
  s.chiudi();
  assert.equal(await finito, 0);
  await lancia(innesco(fileURLToPath(import.meta.url), 'AB'));
  assert.equal(await finito, 9);
});
