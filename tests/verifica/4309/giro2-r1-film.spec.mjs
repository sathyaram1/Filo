// Giro 2 (#4309), r1: un video che si ferma perché la rete non va non deve far credere a Filo che non c'è più nessuno.
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { BUONA, LENTA, MORTA, casa } from './giro2-banco.mjs';

const HZ = 48_000;
const AL_SECONDO = HZ * 4;
// Un WAV lungo mezz'ora, di cui il server manda i primi `secondi` e poi più niente: come una rete che smette di rispondere.
const DATI = AL_SECONDO * 1800;
function intestazione() {
  const b = Buffer.alloc(44);
  b.write('RIFF', 0); b.writeUInt32LE(36 + DATI, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(HZ, 24); b.writeUInt32LE(AL_SECONDO, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(DATI, 40);
  return b;
}
function suono(secondi) {
  const b = Buffer.alloc(AL_SECONDO * secondi);
  for (let i = 0; i < HZ * secondi; i += 1) { const v = Math.round(12_000 * Math.sin((i * 2 * Math.PI * 440) / HZ)); b.writeInt16LE(v, i * 4); b.writeInt16LE(v, i * 4 + 2); }
  return b;
}

test('r1 il video che si ferma perché la rete tace non fa risultare via chi lo guarda', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const server = createServer((q, r) => {
    if (q.url.startsWith('/a.wav')) { r.writeHead(200, { 'content-type': 'audio/wav', 'content-length': 44 + DATI }); r.write(intestazione()); r.write(suono(12)); return; }
    r.writeHead(200, { 'content-type': 'text/html' });
    r.end('<title>film</title><audio id=a src=/a.wav controls></audio>');
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  try {
    const url = `http://127.0.0.1:${server.address().port}/`;
    const page = await openTab(url);
    await page.evaluate(() => { document.getElementById('a').play().catch(() => {}); });
    const presente = () => app.evaluate((_e, modulo) => {
      globalThis.SN_SISTEMA_MAIN._perProve.inattivita('idle');
      try { return process.mainModule.require(modulo).computerVero().presente(); } finally { globalThis.SN_SISTEMA_MAIN._perProve.inattivita(); }
    }, resolve('src', 'main', 'services', 'reteMiglioreComputer.js'));
    await expect.poll(presente, { timeout: 15_000 }).toBe(true);
    // Finito ciò che era già arrivato, il video è fermo ad aspettare: non in pausa.
    await expect.poll(() => page.evaluate(() => { const a = document.getElementById('a'); return a.readyState < 3 && !a.paused; }), { timeout: 40_000 }).toBe(true);
    await page.waitForTimeout(5000);
    expect(await page.evaluate(() => document.getElementById('a').paused)).toBe(false);
    expect(await presente()).toBe(true);
  } finally { server.closeAllConnections(); server.close(); }
});

test('r1 con un video fermo dopo otto secondi, o che si ferma e riparte, Filo passa alla rete buona', async () => {
  const c = casa();
  await c.passa(600);
  const da = c.ora;
  c.reti.Casa = MORTA;
  // Chi guarda non tocca niente: lo dice solo il suono, che tace quando finisce ciò che era già arrivato.
  c.presente = () => c.ora - da < 8000 || c.ora - da > 120_000 || c.attuale !== 'Casa';
  await c.passa(90);
  expect.soft(c.cambi, 'rete muta').toEqual(['Ufficio']);
  const s = casa({ reti: { Casa: BUONA, Ufficio: BUONA } });
  await s.passa(60);
  s.reti.Casa = LENTA;
  s.presente = () => s.attuale !== 'Casa' || s.ora % 30_000 < 15_000;
  await s.passa(600);
  expect.soft(s.cambi, 'rete lenta, video a scatti').toEqual(['Ufficio']);
});
