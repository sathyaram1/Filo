// #2871 — una pagina HTML data a Filo dal sistema (doppio clic, «Apri con») si apre in una scheda come dalla chat, sia
// all'avvio sia con Filo già acceso; un file di codice resta nell'Editor. «Apri gli html con Filo» in chat porta alle
// App predefinite di Windows sulla pagina di Filo. Il registro: tests/unit/aperturaDalSistema.test.mjs.

import { test, expect, aspettaFinestra, argomentiScala, chiudiApp } from './fixtures/electron.mjs';
import { electron } from './helpers/electronAlTurno.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { home, modelloFinto, ripristina, chiedi, chiamateAlModello } from './helpers/chatFinta.mjs';
import { writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const scatta = (page, nome) => page.screenshot({ path: `tests/.shots/${nome}.png` }).catch(() => {});

function pagina(dir, nome, titolo) {
  const p = join(dir, nome);
  writeFileSync(p, `<!doctype html><title>${titolo}</title><h1 id="t">${titolo}</h1>`);
  return p;
}

const schede = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => !x.isDestroyed() && x._filoTabs && !x._filoIncognito);
  if (!w) return { tutte: [], davanti: null };
  const url = (t) => { try { return t.view.webContents.getURL() || t.url || ''; } catch (_) { return t.url || ''; } };
  const d = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId);
  return { tutte: w._filoTabs.tabs.map(url), davanti: d ? url(d) : null };
});

// Il file arriva fra gli argomenti dell'avvio, come dal doppio clic in Esplora file. In sviluppo dopo il `.` di Filo:
// prima, Electron lo prenderebbe per l'app da lanciare. Per questo l'avvio è suo e non della fixture.
test('all\'avvio: il file .html del doppio clic si apre in una scheda di Filo, davanti, come pagina', async () => {
  const dir = cartellaTemporanea('filo-apri-con-');
  const file = pagina(dir, 'Relazione finale.html', 'Relazione finale');
  const t0 = Date.now();
  const app = await electron.launch({
    args: [...argomentiScala, '.', file],
    cwd: APP_ROOT,
    env: { ...process.env, FILO_USER_DATA: join(dir, 'dati'), FILO_TEST_ACCOLTO: '1', NODE_ENV: 'test' },
  });
  try {
    const href = pathToFileURL(file).href;
    const page = await aspettaFinestra(app, (w) => w.url() === href, 'la pagina data all\'avvio non si è aperta');
    await expect(page.locator('#t')).toHaveText('Relazione finale');
    console.log(`[misura] pagina dell'avvio a schermo in ${Date.now() - t0} ms dal lancio di Filo`);
    await expect.poll(async () => (await schede(app)).davanti).toBe(href);
    expect((await schede(app)).tutte.some((u) => u.startsWith('filo://editor/codice.html')), 'non nella vista codice').toBe(false);
    await scatta(page, 'apri-con-filo-avvio');
  } finally {
    await chiudiApp(app);
  }
});

test('con Filo acceso: la pagina va in una scheda nuova, il codice nell\'Editor, nell\'ordine dato', async ({ app }) => {
  const dir = cartellaTemporanea('filo-apri-con-');
  const html = pagina(dir, 'indice.htm', 'Indice del sito');
  const js = join(dir, 'script.js');
  writeFileSync(js, 'const a = 1;\n');
  await home(app);
  const prima = (await schede(app)).tutte.length;
  const t0 = Date.now();
  // Come Windows e Linux danno il file a un Filo già acceso: fra gli argomenti della seconda copia (in sviluppo dopo `.`).
  await app.evaluate(({ app: a }, pp) => { a.emit('second-instance', {}, ['electron', '.', ...pp], process.cwd()); }, [html, js]);
  const href = pathToFileURL(html).href;
  const page = await aspettaFinestra(app, (w) => w.url() === href, 'la pagina data a Filo acceso non si è aperta');
  await expect(page.locator('#t')).toHaveText('Indice del sito');
  console.log(`[misura] pagina dalla seconda apertura a schermo in ${Date.now() - t0} ms`);
  await aspettaFinestra(app, (w) => /^filo:\/\/editor\/codice\.html\?f=/.test(w.url()), 'il file di codice non è andato nell\'Editor');
  const dopo = await schede(app);
  expect(dopo.tutte.length).toBe(prima + 2);
  expect(dopo.tutte.filter((u) => u === href)).toHaveLength(1);
  // Il file è aperto con le regole della chat: la scheda vive nella sessione dei file del computer.
  const sessione = await app.evaluate(({ BrowserWindow }, u) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const t = w._filoTabs.tabs.find((x) => { try { return x.view.webContents.getURL() === u; } catch (_) { return false; } });
    const rq = process.mainModule.require;
    return rq(rq('node:path').join(process.cwd(), 'src/main/services/fileDelComputer.js')).inSessioneDiFile(t.view.webContents);
  }, href);
  expect(sessione).toBe(true);
});

test.describe('dalla chat', () => {
  test.afterEach(async ({ app }) => {
    await app.evaluate(() => {
      const rq = process.mainModule.require;
      rq(rq('node:path').join(process.cwd(), 'src/main/aperturaDalSistema.js'))._perProve.usaPiattaforma(null);
    }).catch(() => {});
    await ripristina(app).catch(() => {});
  });

  test('«apri gli html con Filo» su Windows: Filo si registra e apre le App predefinite sulla sua pagina', async ({ app }) => {
    await app.evaluate(({ shell }) => {
      const rq = process.mainModule.require;
      rq(rq('node:path').join(process.cwd(), 'src/main/aperturaDalSistema.js'))._perProve.usaPiattaforma('win32');
      globalThis.__aperti2871 = [];
      shell.openExternal = async (u) => { globalThis.__aperti2871.push(u); };
    });
    const page = await home(app);
    await modelloFinto(app, [
      { toolCalls: [{ id: 'p1', name: 'PROGRAMMA_PREDEFINITO', arguments: '{}' }] },
      { text: 'Ti ho aperto la pagina: accanto a .html scegli Filo.' },
    ]);
    const t0 = Date.now();
    await chiedi(page, 'apri gli html con filo');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'accanto a .html scegli Filo' })).toBeVisible({ timeout: 10_000 });
    console.log(`[misura] risposta della chat (modello finto) in ${Date.now() - t0} ms`);
    await expect(page.getByText('Ha aperto le App predefinite', { exact: false })).toBeVisible();
    expect(await app.evaluate(() => globalThis.__aperti2871)).toEqual(['ms-settings:defaultapps?registeredAppUser=Filo']);
    const scritto = await app.evaluate(() => {
      const rq = process.mainModule.require;
      return rq(rq('node:path').join(process.cwd(), 'src/main/aperturaDalSistema.js')).registro.map((r) => r.contenuto);
    });
    expect(scritto).toHaveLength(1);
    expect(scritto[0]).toContain('".html"="Filo.Pagina"');
    expect(scritto[0]).toContain('".htm"="Filo.Pagina"');
    // Il modello riceve la frase da dire all'utente: cosa scegliere, e perché non lo fa Filo.
    const giri = await chiamateAlModello(app);
    expect(JSON.stringify(giri[1])).toContain('Windows non lascia che sia un programma a sceglierlo da solo');
    await page.locator('.dash-activity-head').first().click();
    await expect(page.locator('.dash-activity-row', { hasText: 'Aperte le App predefinite di Windows' })).toHaveCount(1);
    await scatta(page, 'apri-con-filo-chat');
  });

  test('fuori da Windows la chat non apre niente e dice dove si sceglie', async ({ app }) => {
    await app.evaluate(({ shell }) => {
      const rq = process.mainModule.require;
      rq(rq('node:path').join(process.cwd(), 'src/main/aperturaDalSistema.js'))._perProve.usaPiattaforma('darwin');
      globalThis.__aperti2871 = [];
      shell.openExternal = async (u) => { globalThis.__aperti2871.push(u); };
    });
    const page = await home(app);
    await modelloFinto(app, [
      { toolCalls: [{ id: 'p1', name: 'PROGRAMMA_PREDEFINITO', arguments: '{}' }] },
      { text: 'Su Mac si sceglie dal Finder.' },
    ]);
    await chiedi(page, 'apri gli html con filo');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Su Mac si sceglie dal Finder' })).toBeVisible({ timeout: 10_000 });
    expect(await app.evaluate(() => globalThis.__aperti2871)).toEqual([]);
    const giri = await chiamateAlModello(app);
    expect(JSON.stringify(giri[1])).toContain('Tutte le applicazioni');
  });
});
