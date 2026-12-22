// Verifica #2394.2, giro 1, rilievo 1 — schermo bloccato mentre un comando gira: finito il comando il PowerShell della
// home si spegne, anche se intanto ha scritto una riga nuova (la radio che cambia proprio per quel comando).
import { test, expect } from '@playwright/test';
import { simula } from '../../helpers/statoSistemaFinto.mjs';

// Un lettore finto: «parte» subito, la riga con la radio spenta dopo un secondo e mezzo, la fine del comando dopo 5.
const esito = (rigaNuova) => simula(`
Object.defineProperty(process, 'platform', { value: 'win32' });
delete process.env.NODE_ENV;
const { PassThrough } = require('node:stream');
const processi = [];
require('node:child_process').spawn = () => {
  const f = new EventEmitter();
  f.stdout = new PassThrough(); f.stdin = new PassThrough();
  f.kill = () => { if (!f.morto) { f.morto = true; setImmediate(() => f.emit('exit', null, 'SIGTERM')); } return true; };
  const riga = (o) => { if (!f.morto) f.stdout.write(JSON.stringify(o) + '\\n'); };
  f.stato = (bt) => riga({ volume: { livello: 40, muto: false }, bluetooth: { acceso: bt, dispositivi: [] }, wifi: { acceso: true } });
  f.stdin.setEncoding('utf8');
  f.stdin.on('data', (d) => {
    if (!d.startsWith('comando ')) return;
    const { id } = JSON.parse(d.slice(8));
    riga({ elenco: { cosa: 'comando', id, fase: 'parte' } });
    if (${rigaNuova}) setTimeout(() => f.stato(false), 1500);
    setTimeout(() => riga({ elenco: { cosa: 'comando', id, fase: 'fine', uscita: 'FILO:acceso=0' } }), 5000);
  });
  setTimeout(() => f.stato(true), 50);
  processi.push(f);
  return f;
};
const S = require(MODULO);
const C = require(MODULO.replace('statoSistema.js', 'comandiSistema.js'));
(async () => {
  S.sorveglia();
  S.richiedi();
  await attesa(200);
  setTimeout(() => pm.emit('lock-screen'), 500);
  let r = null;
  C.comanda({ cosa: 'bluetooth', acceso: false }).then((x) => { r = x; });
  await attesa(6000);
  let minuti = 0;
  while (minuti < 30 && processi.some((f) => !f.morto)) { await attesa(60000); minuti += 1; }
  console.log(JSON.stringify({ ok: !!r && r.ok, minuti }));
  process.exit(0);
})();`);

test('r1 bloccato lo schermo a metà comando, il PowerShell della home si spegne appena il comando ha finito', () => {
  test.setTimeout(300_000);
  expect(esito(false), 'senza una riga nuova').toEqual({ ok: true, minuti: 0 });
  expect(esito(true), 'con la radio cambiata mentre il comando gira').toEqual({ ok: true, minuti: 0 });
});
