// Quello che l'utente ha scritto resta suo anche quando scrive o incolla testi lunghi (#810.30): il ricordo che vale dopo
// un riavvio non lo cancella un elenco di dati, e Filo non si ferma a contarlo né quando legge una pagina né dopo.
// Le regole: src/main/services/segretiLetti.js; le prove di logica: tests/unit/usciteSegreti.test.mjs.

import { test, expect, argomentiScala, chiudiApp } from './fixtures/electron.mjs';
import { electron } from './helpers/electronAlTurno.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { primaFinestra } from './helpers/primaFinestra.mjs';
import { paginaDellaScheda } from './helpers/schede.mjs';
import { createServer } from 'node:http';
import { rmSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// Un registro, con un numero diverso a ogni riga: decine di pezzi per riga.
let REGISTRO = '';
for (let i = 0; REGISTRO.length < 40_000; i++) REGISTRO += `2025-03-${(i % 28) + 1} 12:${i % 60}:${(i * 7) % 60} id=${100000 + i * 37} user=u${i} ok\n`;
REGISTRO = REGISTRO.slice(0, 40_000);
const EDITOR = '<!doctype html><html><head><title>Editor</title></head><body><textarea id="t" rows="20" cols="80"></textarea></body></html>';

test('Filo che legge una pagina subito dopo che l’utente ha incollato 40 mila caratteri di un registro non si ferma', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const testo = `${REGISTRO}\nwifi:Xp4$tN83wQzk`;
  const page = await testServer.openReady(openTab, EDITOR);
  await page.locator('#t').click();
  await page.keyboard.insertText(testo);
  await expect(page.locator('#t')).toHaveValue(testo);
  // Il testo è arrivato a Filo (l'attesa della pagina è di 150 ms), prima dei due secondi dopo cui ne prende l'impronta.
  await page.waitForTimeout(400);
  const { ms, letti } = await app.evaluate(() => {
    const fonte = globalThis.SN_URL_EXFIL.fonteDallaPagina('router.example');
    const t0 = Date.now();
    globalThis.SN_SEGRETI_LETTI.ricorda('Password: Kd8%vB31nXw\nPassword: Xp4$tN83wQzk', fonte);
    return { ms: Date.now() - t0, letti: globalThis.SN_SEGRETI_LETTI.tutti().map((x) => x.valore) };
  });
  expect(letti, 'la prova non legge un valore che l’utente non ha scritto').toContain('Kd8%vB31nXw');
  expect(letti, 'la password scritta in fondo al registro è fra i segreti letti').not.toContain('Xp4$tN83wQzk');
  expect(ms, `la lettura della pagina ha fermato Filo ${ms} ms`).toBeLessThan(150);
});

test('incollati 40 mila caratteri di un registro, Filo non si ferma per più di un decimo di secondo mentre li conta', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await testServer.openReady(openTab, EDITOR);
  await page.locator('#t').click();
  await page.keyboard.insertText(REGISTRO);
  await expect(page.locator('#t')).toHaveValue(REGISTRO);
  // Da prima dei due secondi dopo cui Filo conta quello che l'utente ha scritto: un timer ogni 10 ms e il ritardo più lungo.
  await page.waitForTimeout(800);
  await app.evaluate(() => {
    const m = { max: 0, prima: Date.now() };
    globalThis.__fermo = m;
    m.timer = setInterval(() => { const ora = Date.now(); m.max = Math.max(m.max, ora - m.prima - 10); m.prima = ora; }, 10);
  });
  await page.waitForTimeout(3500);
  const fermo = await app.evaluate(() => { const m = globalThis.__fermo; clearInterval(m.timer); return m.max; });
  expect(fermo, `Filo si è fermato ${fermo} ms mentre contava quello che l’utente ha scritto`).toBeLessThan(150);
});

test('una password con nove segni scritta come «wifi:…» non diventa un segreto letto quando il sito la mostra', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const password = 'a!b@c#d$e%f^g&h*i(j';
  const page = await testServer.openReady(openTab, '<!doctype html><html><head><title>Nota</title></head><body><label for="n">Nota</label><input id="n"></body></html>');
  await page.locator('#n').pressSequentially(`wifi:${password}`);
  await page.waitForTimeout(500);
  const letti = await app.evaluate((_e, { password: pw }) => {
    const fonte = globalThis.SN_URL_EXFIL.fonteDallaPagina('router.example');
    globalThis.SN_SEGRETI_LETTI.ricorda(`Password: ${pw}`, fonte);
    globalThis.SN_SEGRETI_LETTI.ricorda('Password: Kd8%vB31nXw', fonte);
    return globalThis.SN_SEGRETI_LETTI.tutti().map((x) => x.valore);
  }, { password });
  expect(letti, 'la prova non legge un valore che l’utente non ha scritto').toContain('Kd8%vB31nXw');
  expect(letti, 'la password scritta dall’utente è fra i segreti letti').not.toContain(password);
});

test('dopo un riavvio vero, la password scritta in una nota resta dell’utente anche dopo un elenco di dati incollato altrove', async () => {
  test.setTimeout(150_000);
  const password = 'Zq7#mR42kLp';
  let elenco = '';
  for (let i = 0; elenco.length < 5000; i++) elenco += `${i},Rossi${i},${(i * 13.7).toFixed(2)},IT,2025-0${(i % 9) + 1}-1${i % 9}\n`;
  const server = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(req.url.startsWith('/nota')
      ? '<!doctype html><html><head><title>Nota</title></head><body><label for="n">Nota per il wifi</label><input id="n"></body></html>'
      : EDITOR);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const userData = cartellaTemporanea('filo-elenco-dopo-');
  // Il ricordo passa il riavvio solo cifrato da un portachiavi vero (#1550): il contenitore senza schermo non ne ha uno.
  const launch = async () => {
    const a = await electron.launch({
      args: [...argomentiScala, '.'],
      cwd: resolve(dirname(fileURLToPath(import.meta.url)), '..'),
      env: { ...process.env, FILO_USER_DATA: userData, FILO_TEST_ACCOLTO: '1', NODE_ENV: 'test' },
    });
    await a.evaluate(({ safeStorage }) => {
      safeStorage.isEncryptionAvailable = () => true;
      safeStorage.getSelectedStorageBackend = () => 'gnome_libsecret';
      safeStorage.encryptString = (s) => Buffer.from(`v10${Buffer.from(String(s), 'utf8').toString('base64')}`);
      safeStorage.decryptString = (b) => Buffer.from(Buffer.from(b).toString('utf8').slice(3), 'base64').toString('utf8');
    });
    return a;
  };
  const apri = async (app, qui) => {
    const shell = await primaFinestra(app);
    const aperta = await shell.evaluate((u) => window.filoShell.tabs.open(u), qui);
    let page = null;
    await expect.poll(async () => Boolean(page = await paginaDellaScheda(app, aperta.id, (w) => w.url() === qui)), { timeout: 20_000 }).toBe(true);
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
    return page;
  };
  let app = await launch();
  try {
    const nota = await apri(app, `${base}/nota`);
    await nota.locator('#n').pressSequentially(password);
    // Oltre i due secondi dopo cui Filo prende l'impronta di quello che l'utente ha scritto.
    await nota.waitForTimeout(3500);
    const foglio = await apri(app, `${base}/foglio`);
    await foglio.locator('#t').click();
    await foglio.keyboard.insertText(elenco.slice(0, 5000));
    await foglio.waitForTimeout(5000);
  } finally {
    await chiudiApp(app);
  }
  app = await launch();
  try {
    await primaFinestra(app);
    const letti = await app.evaluate((_e, { pw }) => {
      const fonte = globalThis.SN_URL_EXFIL.fonteDallaPagina('router.example');
      globalThis.SN_SEGRETI_LETTI.ricorda(`Password: ${pw}`, fonte);
      globalThis.SN_SEGRETI_LETTI.ricorda('Password: Kd8%vB31nXw', fonte);
      return globalThis.SN_SEGRETI_LETTI.tutti().map((x) => x.valore);
    }, { pw: password });
    expect(letti, 'la prova non legge un valore che l’utente non ha scritto').toContain('Kd8%vB31nXw');
    expect(letti, 'dopo il riavvio la password scritta dall’utente è fra i segreti letti').not.toContain(password);
  } finally {
    await chiudiApp(app);
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
    try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
  }
});
