// Giro 3 di #3254: esplorazione degli scaricamenti (esce prima della critica).
import { createServer } from 'node:http';
import { existsSync, statSync } from 'node:fs';
import { basename } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { RETE, NEGOZIO, su, modello, schede, BOTTONE } from './aiuti.mjs';

test.use({ hostInPiu: [RETE, NEGOZIO] });

const lista = async (shell) => ((await shell.evaluate(() => window.filoShell.downloads.list())).items || []);
async function sito(nome, { pezzi = 1, ogni = 0, pezzo = 1000, tipo = 'application/octet-stream' } = {}) {
  let n = 0;
  const s = createServer(async (req, res) => {
    n++;
    res.writeHead(200, { 'Content-Type': tipo, 'Content-Length': String(pezzi * pezzo), 'Content-Disposition': `attachment; filename="${nome}"` });
    for (let i = 0; i < pezzi; i++) { res.write(Buffer.alloc(pezzo, 65)); if (ogni) await new Promise((ok) => setTimeout(ok, ogni)); }
    res.end();
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  return { url: `http://${NEGOZIO}:${s.address().port}/x`, chiesto: () => n, chiudi: () => { s.closeAllConnections?.(); s.close(); } };
}

test('programma da una scheda voluta: si chiede, e con sì arriva col suo nome', async ({ app, shell, openTab, testServer }) => {
  await modello(app, 'voluta', 800);
  const s = await sito('installa.exe');
  const page = await openTab(testServer.html(BOTTONE(`window.open('${s.url}')`, 'Programma'), { pubblico: true }));
  await page.click('#b');
  await expect.poll(async () => (await lista(shell)).map((i) => i.state), { timeout: 8000 }).toEqual(['pending']);
  await page.waitForTimeout(600);
  await shell.screenshot({ path: 'tests/.shots/g3-exe.png' });
  const [r] = await lista(shell);
  await shell.evaluate((id) => window.filoShell.downloads.confirm(id, true), r.id).catch((e) => console.log('confirm', e.message));
  await expect.poll(async () => (await lista(shell)).map((i) => i.state), { timeout: 8000 }).toEqual(['completed']);
  const [f] = await lista(shell);
  console.log('ESITO', JSON.stringify({ f: f.filename, p: basename(f.savePath), q: f.savePath.includes('quarantena'), n: s.chiesto(), s: await schede(app) }));
  expect(basename(f.savePath)).toBe('installa.exe');
  expect(f.savePath).not.toContain('quarantena');
  expect(s.chiesto()).toBe(1);
  s.chiudi();
});

test('un file grosso di una scheda voluta scende intero e l’avanzamento si vede', async ({ app, shell, openTab, testServer }) => {
  await modello(app, 'voluta', 700);
  const s = await sito('film.dat', { pezzi: 30, ogni: 100, pezzo: 200_000 });
  const page = await openTab(testServer.html(BOTTONE(`window.open('${s.url}')`, 'Film'), { pubblico: true }));
  await page.click('#b');
  await expect.poll(async () => (await lista(shell)).length, { timeout: 8000 }).toBe(1);
  await page.waitForTimeout(700);
  const [m] = await lista(shell);
  console.log('ESITO in corso', JSON.stringify({ st: m.state, r: m.receivedBytes, t: m.totalBytes, p: m.savePath, s: await schede(app) }));
  await expect.poll(async () => (await lista(shell)).map((i) => i.state), { timeout: 20000 }).toEqual(['completed']);
  const [f] = await lista(shell);
  console.log('ESITO', JSON.stringify({ f: f.filename, p: f.savePath, b: statSync(f.savePath).size, n: s.chiesto(), s: await schede(app) }));
  expect(existsSync(f.savePath)).toBe(true);
  expect(f.savePath).not.toContain('quarantena');
  expect(statSync(f.savePath).size).toBe(6_000_000);
  s.chiudi();
});

test('annullato mentre scende, e lo stesso file due volte', async ({ app, shell, openTab, testServer }) => {
  await modello(app, 'voluta', 400);
  const s = await sito('film.dat', { pezzi: 20, ogni: 100, pezzo: 200_000 });
  const page = await openTab(testServer.html(BOTTONE(`window.open('${s.url}')`, 'Film'), { pubblico: true }));
  await page.click('#b');
  await expect.poll(async () => (await lista(shell)).length, { timeout: 8000 }).toBe(1);
  const [m] = await lista(shell);
  await shell.evaluate((id) => window.filoShell.downloads.cancel(id), m.id);
  await page.waitForTimeout(500);
  console.log('ESITO annullato', JSON.stringify((await lista(shell)).map((i) => [i.state, i.savePath])));
  await page.waitForTimeout(800);
  await page.click('#b');
  await expect.poll(async () => (await lista(shell)).map((i) => i.state).sort(), { timeout: 20000 }).toEqual(['cancelled', 'completed']);
  console.log('ESITO', JSON.stringify((await lista(shell)).map((i) => [i.state, i.filename, i.savePath])), JSON.stringify(await schede(app)));
  s.chiudi();
});

test('riprova un file di una scheda voluta che si è interrotto', async ({ app, shell, openTab, testServer }) => {
  await modello(app, 'voluta', 400);
  let n = 0;
  const srv = createServer((req, res) => {
    n++;
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': '10000', 'Content-Disposition': 'attachment; filename="nota.dat"' });
    if (n === 1) { res.write(Buffer.alloc(3000)); setTimeout(() => res.destroy(), 900); } else res.end(Buffer.alloc(10000, 66));
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const page = await openTab(testServer.html(BOTTONE(`window.open('http://${NEGOZIO}:${srv.address().port}/x')`, 'Film'), { pubblico: true }));
  await page.click('#b');
  await expect.poll(async () => (await lista(shell)).length, { timeout: 8000 }).toBe(1);
  await page.waitForTimeout(1500);
  const [m] = await lista(shell);
  console.log('ESITO interrotto', JSON.stringify([m.state, m.savePath, n]));
  await expect.poll(async () => { const [x] = await lista(shell); return x.state; }, { timeout: 40000 }).not.toBe('progressing');
  const [x] = await lista(shell);
  console.log('ESITO', JSON.stringify([x.state, x.savePath, n]));
  srv.closeAllConnections?.(); srv.close();
});

test('due schede da una pagina: la voluta e la pubblicità insieme', async ({ app, openTab, testServer, avvisi }) => {
  await app.evaluate(() => {
    globalThis.__domande = [];
    globalThis.SN_SCHEDE_GIUDIZIO._perProve.usaModelloFinto(async (m) => { globalThis.__domande.push(1); await new Promise((ok) => setTimeout(ok, 900)); return m[1].content.includes('rete-pubblicitaria') ? 'pubblicita' : 'voluta'; });
  });
  const ad = su(testServer.html('<title>AD</title>'), RETE);
  const ok = su(testServer.html('<title>OK</title>'), NEGOZIO);
  const page = await openTab(testServer.html(`<title>Film</title><button id="a" style="width:200px;height:60px" onclick="window.open('${ad}')">Play</button><button id="c" style="width:200px;height:60px" onclick="window.open('${ok}')">Paga</button>`, { pubblico: true }));
  await page.click('#a');
  await page.waitForTimeout(150);
  await page.click('#c');
  await page.waitForTimeout(3500);
  const s = await schede(app);
  expect(s).toContain(ok);
  expect(s).not.toContain(ad);
  await expect((await avvisi()).locator('.shell-notif.show', { hasText: RETE })).toBeVisible();
});
