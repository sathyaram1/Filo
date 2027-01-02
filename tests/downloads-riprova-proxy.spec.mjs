// #2301.1 — un file scaricato da una scheda aperta da un altro paese si rifà dal paese scritto sulla sua riga: a scheda
// aperta, passata a un altro paese, chiusa, e dopo un riavvio di Filo. Mai dalla connessione vera.
// Il fornitore di prova pretende la password, come quelli veri: senza una scheda, chi scarica deve averla già.
import { test, expect, argomentiScala, chiudiApp } from './fixtures/electron.mjs';
import { electron } from './helpers/electronAlTurno.mjs';
import { primaFinestra } from './helpers/primaFinestra.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { readFileSync, rmSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { menuDi } from './helpers/menuContestuale.mjs';
import {
  FRANCIA, ascolta, fornitoreConPassword, sitoDelFile, impostaFornitore, conLaScheda, apriDallaFrancia, elenco, riga, chiedi, scarica, rifai,
} from './helpers/fileDaUnPaese.mjs';
import { ripresaSpenta } from './helpers/ripresaSpenta.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DA_FR = 'utente-fr:segreto';

async function conSito(app, nome, modo, corpo) {
  const proxy = await fornitoreConPassword();
  const sito = await sitoDelFile(nome, modo);
  try {
    await ripresaSpenta(app);
    await impostaFornitore(app, proxy.port);
    await corpo({ proxy, sito });
    // Niente è arrivato al sito senza passare dal fornitore.
    expect(sito.stato.viste.length).toBe(proxy.dalPaese(nome).length);
  } finally { await sito.close(); await proxy.close(); }
}

test('scheda aperta da un altro paese: «Riprova» e, a scheda chiusa, «Ri-scarica» passano dal suo proxy con l’accesso fatto lì, e il file arriva', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  await conSito(app, 'fattura-fr.pdf', 'occupato', async ({ proxy, sito }) => {
    const { tabId, page } = await apriDallaFrancia(app, openTab, sito.pagina);
    const { id } = await scarica(shell, page, 'fattura-fr.pdf', 'interrupted');

    sito.stato.modo = 'subito';
    const prima = sito.stato.viste.length;
    expect((await rifai(shell, 'riprova', id)).state).toBe('completed');
    expect(sito.stato.viste.length).toBe(prima + 1);

    await conLaScheda(app, tabId, 'closeTab');
    const dl = await openTab('filo://downloads/downloads.html');
    await dl.locator('.dl-item', { has: dl.locator('.dl-name', { hasText: 'fattura-fr' }) }).first().click({ button: 'right' });
    await menuDi(dl).voce('Ri-scarica').click();
    await expect.poll(async () => (await elenco(shell)).filter((x) => /^fattura-fr/.test(x.filename) && x.state === 'completed').length, { timeout: 20000 }).toBe(2);
    expect((await elenco(shell)).find((x) => x.id !== id).paese).toEqual(FRANCIA);
    // Una richiesta sola: lo scaricamento normale, non il ripiego che presenta la pagina.
    expect(sito.stato.viste.length).toBe(prima + 2);
    expect(new Set(proxy.dalPaese('fattura-fr.pdf'))).toEqual(new Set([DA_FR]));
  });
});

test('scheda chiusa: «Riprova» di un file grosso è ancora uno scaricamento normale, con «Pausa»', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await conSito(app, 'grosso.pdf', 'lento', async ({ sito }) => {
    const { tabId, page } = await apriDallaFrancia(app, openTab, sito.pagina);
    const { id } = await scarica(shell, page, 'grosso.pdf', 'cancelled');
    await conLaScheda(app, tabId, 'closeTab');
    expect(await chiedi(shell, 'riprova', id)).toMatchObject({ ok: true });
    await expect.poll(async () => (await riga(shell, id))?.receivedBytes || 0, { timeout: 20000 }).toBeGreaterThan(0);
    expect(await riga(shell, id)).toMatchObject({ state: 'progressing', canPause: true, paese: FRANCIA });
    expect(sito.stato.viste.length).toBe(2);
  });
});

test('scheda passata a un altro paese: il file si rifà da quello della sua riga, con l’accesso fatto nella scheda', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await conSito(app, 'paese.pdf', 'subito', async ({ proxy, sito }) => {
    const { tabId, page } = await apriDallaFrancia(app, openTab, sito.pagina);
    const { id } = await scarica(shell, page, 'paese.pdf');
    expect(await conLaScheda(app, tabId, 'setTabProxy', 'DE')).toMatchObject({ ok: true });
    expect(await rifai(shell, 'riscarica', id)).toMatchObject({ state: 'completed', paese: FRANCIA });
    await conLaScheda(app, tabId, 'closeTab');
    expect(await rifai(shell, 'riscarica', id)).toMatchObject({ state: 'completed', paese: FRANCIA });
    expect(proxy.dalPaese('paese.pdf')).toEqual([DA_FR, DA_FR, DA_FR]);
  });
});

test('«Salva video come…» su un file da una scheda aperta da un altro paese: a scheda chiusa «Riprova» esce ancora da lì', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await ripresaSpenta(app);
  const video =Buffer.from('AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAAIZnJlZQ==', 'base64');
  const viste = [];
  let cade = true;
  const srv = await ascolta((req, res) => {
    if (req.url === '/pagina') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><html><body style="padding:24px"><video id="v" src="/filmato.mp4" width="320" height="180" style="background:#333"></video></body></html>');
      return;
    }
    if (req.url !== '/filmato.mp4') { res.writeHead(404); res.end(); return; }
    // Il lettore della pagina, che non è il salvataggio.
    if (req.headers['sec-fetch-dest'] === 'video') { res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': video.length }); res.end(video); return; }
    viste.push(String(req.headers.referer || ''));
    res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': cade ? video.length * 10 : video.length });
    if (cade) { res.write(video); setTimeout(() => res.destroy(), 100); return; }
    res.end(video);
  });
  const proxy = await fornitoreConPassword();
  try {
    await impostaFornitore(app, proxy.port);
    const { tabId, page } = await apriDallaFrancia(app, openTab, `${srv.base}/pagina`, '#v');
    await page.locator('#v').click({ button: 'right', position: { x: 20, y: 20 } });
    await menuDi(page).locator('button', { hasText: 'Salva video come' }).click();
    let r = null;
    await expect.poll(async () => { r = (await elenco(shell)).find((x) => x.url.endsWith('/filmato.mp4')); return r && r.state; }, { timeout: 30000 }).toBe('interrupted');
    expect(r.paese).toEqual(FRANCIA);
    const [primo] = viste;
    cade = false;
    await conLaScheda(app, tabId, 'closeTab');
    const dalFornitore = proxy.viste.length;
    expect(await rifai(shell, 'riprova', r.id)).toMatchObject({ state: 'completed', paese: FRANCIA });
    expect(viste).toEqual([primo, primo]);
    expect(proxy.viste.slice(dalFornitore)).toContainEqual({ url: `${srv.base}/filmato.mp4`, chi: DA_FR });
  } finally { await srv.close(); await proxy.close(); }
});

test('in incognito, a scheda chiusa, «Ri-scarica» esce dal paese della riga da una sessione che resta dell’incognito', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await conSito(app, 'privata.pdf', 'subito', async ({ proxy, sito }) => {
    await shell.evaluate(() => window.filoShell.openIncognito());
    let incog = null;
    await expect.poll(() => { incog = app.windows().find((w) => w.url().includes('incognito=1')); return !!incog; }, { timeout: 15000 }).toBe(true);
    await incog.waitForFunction(() => document.documentElement.dataset.incognito === '1', null, { timeout: 10000 });
    const apri = (u) => app.evaluate(({ BrowserWindow }, url) => { BrowserWindow.getAllWindows().find((w) => w._filoIncognito)._filoTabs.openTab(url); }, u);
    const { tabId, page } = await apriDallaFrancia(app, apri, sito.pagina);
    const { id } = await scarica(incog, page, 'privata.pdf');
    // Dalla sessione della scheda, e, se la scheda è passata a un altro paese, da una nuova: le due strade.
    const fatte = [];
    await conLaScheda(app, tabId, 'setTabProxy', 'DE');
    fatte.push(await rifai(incog, 'riscarica', id));
    await conLaScheda(app, tabId, 'setTabProxy', 'FR');
    await conLaScheda(app, tabId, 'closeTab');
    fatte.push(await rifai(incog, 'riscarica', id));
    for (const r of fatte) expect(r).toMatchObject({ state: 'completed', paese: FRANCIA });
    expect(proxy.dalPaese('privata.pdf')).toEqual([DA_FR, DA_FR, DA_FR]);

    const sessioni = await app.evaluate((_e, ids) => {
      const M = process.getBuiltinModule('module');
      const modulo = (nome) => M._cache[Object.keys(M._cache).find((x) => x.replace(/\\/g, '/').endsWith(`/src/main/services/${nome}.js`))].exports;
      const S = modulo('sessioni');
      const D = modulo('downloads');
      const recs = ids.map((i) => D._records.get(i));
      return { diverse: new Set(recs.map((r) => r._sessione)).size, incognito: recs.map((r) => S.eDiIncognito(r._sessione)), finestre: recs.map((r) => S.finestraIncognito(r._sessione) === r._scope && !!r._scope) };
    }, [id, ...fatte.map((r) => r.id)]);
    expect(sessioni).toEqual({ diverse: 2, incognito: [true, true, true], finestre: [true, true, true] });
    // La finestra normale non ne sa niente.
    expect((await elenco(shell)).filter((x) => /privata/.test(x.filename))).toEqual([]);
  });
});

test('il paese di prima non è più disponibile: «Riprova» e «Ri-scarica» non portano niente al sito, la riga resta com’era e si legge perché', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await conSito(app, 'finito.pdf', 'subito', async ({ sito }) => {
    const altro = await sitoDelFile('fermato.pdf', 'occupato');
    try {
      const schede = [];
      for (const [s, nome, stato] of [[sito, 'finito.pdf', 'completed'], [altro, 'fermato.pdf', 'interrupted']]) {
        const { tabId, page } = await apriDallaFrancia(app, openTab, s.pagina);
        await scarica(shell, page, nome, stato);
        schede.push(tabId);
      }
      for (const t of schede) await conLaScheda(app, t, 'closeTab');
      await impostaFornitore(app, 0);
      const prima = await elenco(shell);
      const richieste = [sito.stato.viste.length, altro.stato.viste.length];

      const dl = await openTab('filo://downloads/downloads.html');
      const rigaDi = (nome) => dl.locator('.dl-item', { has: dl.locator('.dl-name', { hasText: nome }) });
      const perche = dl.getByText('Questo file arrivava da un altro paese, ma adesso quella connessione non è disponibile');
      await rigaDi('fermato.pdf').locator('.dl-btn', { hasText: 'Riprova' }).click();
      await expect(rigaDi('fermato.pdf')).toContainText('La connessione da quel paese adesso non è disponibile', { timeout: 10000 });
      await rigaDi('finito.pdf').click({ button: 'right' });
      await menuDi(dl).voce('Ri-scarica').click();
      await expect(perche).toBeVisible({ timeout: 10000 });

      const diOgni = (l) => l.map((x) => [x.id, x.filename, x.state, x.paese]);
      expect(diOgni(await elenco(shell))).toEqual(diOgni(prima));
      expect([sito.stato.viste.length, altro.stato.viste.length]).toEqual(richieste);
    } finally { await altro.close(); }
  });
});

// Fuori dalla fixture: Filo si chiude e si riapre sulla stessa cartella dei dati.
function lancia(userData) {
  return electron.launch({
    args: [...argomentiScala, '.'],
    cwd: APP_ROOT,
    env: {
      ...process.env, FILO_USER_DATA: userData, FILO_TEST_ACCOLTO: '1', FILO_TEST_IN_PAUSA_APERTE: '1',
      FILO_DOWNLOAD_DIR: join(userData, 'downloads'), NODE_ENV: 'test',
    },
  });
}

test('chiusa e riaperta Filo, «Riprova» e «Ri-scarica» di un file partito da un altro paese escono ancora da quel paese: lo dice solo la riga salvata', async () => {
  test.setTimeout(150_000);
  const userData = cartellaTemporanea('filo-riavvio-paese-');
  let app = await lancia(userData);
  try {
    await conSito(app, 'riavvio.pdf', 'lento', async ({ proxy, sito }) => {
      let shell = await primaFinestra(app);
      const { page } = await apriDallaFrancia(app, (u) => shell.evaluate((x) => window.filoShell.tabs.open(x), u), sito.pagina);
      const { id } = await scarica(shell, page, 'riavvio.pdf', 'cancelled');
      // Il paese è sul disco, non solo in memoria.
      await expect.poll(() => { try { return readFileSync(join(userData, 'storage.json'), 'utf8').includes('"country":"fr"'); } catch (_) { return false; } }, { timeout: 15000 }).toBe(true);
      await chiudiApp(app, { tetto: 15000 });

      app = await lancia(userData);
      shell = await primaFinestra(app);
      await expect.poll(async () => (await riga(shell, id))?.state, { timeout: 20000 }).toBe('cancelled');
      expect((await riga(shell, id)).paese).toEqual(FRANCIA);
      sito.stato.modo = 'subito';
      // L'accesso della scheda non sopravvive al riavvio: qui si guarda solo da dove esce.
      sito.stato.senzaAccesso = true;
      expect((await rifai(shell, 'riprova', id)).state).toBe('completed');
      expect(await rifai(shell, 'riscarica', id)).toMatchObject({ state: 'completed', paese: FRANCIA });
      expect(proxy.dalPaese('riavvio.pdf')).toEqual([DA_FR, DA_FR, DA_FR]);
    });
  } finally {
    await chiudiApp(app);
    rmSync(userData, { recursive: true, force: true });
  }
});
