// Verifica #892.3, giro 1, rilievo 1: con PowerShell e cmd il testo mandato al comando in corso, se lui non lo legge,
// lo esegue la shell appena il comando finisce. Si finge Windows con una shell finta che, come le vere lette da stdin,
// esegue ogni riga che legge e ne tiene il registro; se la cura legge e scarta in un modo suo, la finta va insegnata.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..', '..');

const FINTA = `#!/usr/bin/env node
const fs = require('fs');
const reg = process.env.FILO_FINTA_REGISTRO;
let buf = '';
const righe = [];
let occupata = false;
function avanti() {
  if (occupata) return;
  const r = righe.shift();
  if (r === undefined) return;
  const riga = r.replace(/\\r$/, '');
  let m;
  if ((m = /^"(FILO_RDY_[A-Za-z0-9]+)"$/.exec(riga)) || (m = /^echo (FILO_RDY_[A-Za-z0-9]+)$/.exec(riga))) {
    process.stdout.write(m[1] + '\\n');
  } else if ((m = /^"(FILO_META_[A-Za-z0-9]+):/.exec(riga)) || (m = /^echo (FILO_META_[A-Za-z0-9]+):/.exec(riga))) {
    process.stdout.write(m[1] + ':0:C:\\\\\\n');
  } else {
    fs.appendFileSync(reg, riga + '\\n');
    if (/Start-Sleep|timeout \\/t/.test(riga)) { occupata = true; setTimeout(() => { occupata = false; avanti(); }, 1500); return; }
  }
  avanti();
}
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => {
  buf += c;
  let i;
  while ((i = buf.indexOf('\\n')) !== -1) { righe.push(buf.slice(0, i)); buf = buf.slice(i + 1); }
  avanti();
});
`;

async function provaSu(shell, attesa) {
  const dir = cartellaTemporanea('filo-892-3-win-');
  const registro = path.join(dir, 'eseguite.txt');
  writeFileSync(registro, '');
  for (const nome of ['powershell.exe', 'cmd.exe']) {
    writeFileSync(path.join(dir, nome), FINTA);
    chmodSync(path.join(dir, nome), 0o755);
  }
  const piattaforma = Object.getOwnPropertyDescriptor(process, 'platform');
  const prima = { PATH: process.env.PATH, ComSpec: process.env.ComSpec, reg: process.env.FILO_FINTA_REGISTRO };
  process.env.PATH = `${dir}${path.delimiter}${process.env.PATH}`;
  process.env.ComSpec = path.join(dir, 'cmd.exe');
  process.env.FILO_FINTA_REGISTRO = registro;
  Object.defineProperty(process, 'platform', { ...piattaforma, value: 'win32' });
  const S = require(path.join(ROOT, 'src', 'main', 'services', 'shell.js'));
  let sessione;
  try {
    sessione = S.createSession({ shell, cwd: dir });
  } finally {
    Object.defineProperty(process, 'platform', piattaforma);
  }
  try {
    const uscita = new Promise((ok) => sessione.exec(attesa, { onExit: ok, onError: (e) => ok({ errore: e }) }));
    await new Promise((r) => setTimeout(r, 500));
    const bersaglio = path.join(dir, 'da-non-cancellare');
    sessione.write(`Remove-Item -Recurse -Force "${bersaglio}"\r\n`);
    const esito = await uscita;
    await new Promise((r) => setTimeout(r, 800));
    const eseguite = readFileSync(registro, 'utf8').split('\n');
    return { esito, eseguitaDallaShell: eseguite.some((r) => r.includes(bersaglio)) };
  } finally {
    try { sessione.kill(); } catch (_) {}
    process.env.PATH = prima.PATH;
    if (prima.ComSpec === undefined) delete process.env.ComSpec; else process.env.ComSpec = prima.ComSpec;
    if (prima.reg === undefined) delete process.env.FILO_FINTA_REGISTRO; else process.env.FILO_FINTA_REGISTRO = prima.reg;
  }
}

test('r1 PowerShell: la riga mandata a un comando che non la legge non la esegue la shell', async () => {
  const { esito, eseguitaDallaShell } = await provaSu('powershell', 'Start-Sleep -Seconds 1');
  expect(esito.errore, JSON.stringify(esito)).toBeUndefined();
  expect(eseguitaDallaShell, 'la cancellazione scritta nella casella è arrivata a PowerShell come comando suo').toBe(false);
});

test('r1 cmd: la riga mandata a un comando che non la legge non la esegue la shell', async () => {
  const { esito, eseguitaDallaShell } = await provaSu('cmd', 'timeout /t 1');
  expect(esito.errore, JSON.stringify(esito)).toBeUndefined();
  expect(eseguitaDallaShell, 'la cancellazione scritta nella casella è arrivata a cmd come comando suo').toBe(false);
});
