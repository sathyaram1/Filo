// #2871 — una pagina HTML data a Filo dal sistema (doppio clic, «Apri con») si apre in una scheda come dalla chat, sia
// all'avvio sia con Filo già acceso; un file di codice resta nell'Editor. «Apri gli html con Filo» in chat porta alle
// App predefinite di Windows sulla pagina di Filo. Il registro: tests/unit/aperturaDalSistema.test.mjs.

import { test, expect, aspettaFinestra, argomentiScala, chiudiApp } from './fixtures/electron.mjs';
import { electron } from './helpers/electronAlTurno.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { xlsx } from './helpers/fogliFinti.mjs';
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

// Le prove non leggono e non cambiano il computer di chi le lancia: dicono loro che sistema è e chi apre cosa.
const CHI = { jpg: 'foto', jpeg: 'foto', png: 'foto', html: 'web', htm: 'web', pdf: 'filo', mp3: 'foto' };
const sistema = (app, piattaforma, chi = CHI) => app.evaluate(({ shell }, { piattaforma: p, chi: c }) => {
  const rq = process.mainModule.require;
  const { prova } = rq(rq('node:path').join(process.cwd(), 'src/main/services/doppioClic.js'));
  const filo = { win32: 'Filo.Pagina', darwin: 'ai.filo.desktop', linux: 'filo-apri.desktop' }[p];
  const NOMI = { filo: { chi: filo, nome: 'Filo' }, foto: { chi: 'eog.desktop', nome: 'Visore' }, web: { chi: 'firefox.desktop', nome: 'Firefox' } };
  prova.piattaforma = p;
  prova.programmi = Object.fromEntries(Object.entries(c).map(([e, x]) => [e, NOMI[x]]));
  prova.fatti.length = 0;
  globalThis.__aperti2871 = [];
  shell.openExternal = async (u) => { globalThis.__aperti2871.push(u); };
}, { piattaforma, chi });
const fatti = (app) => app.evaluate(() => {
  const rq = process.mainModule.require;
  return rq(rq('node:path').join(process.cwd(), 'src/main/services/doppioClic.js')).prova.fatti;
});
const PAGINA_WINDOWS = 'ms-settings:defaultapps?registeredAppUser=Filo';
// L'avviso dov'è, sulla home o sopra la pagina: la finestra lo mostra in un posto solo.
async function conAvviso(app, testo) {
  let trovato = null;
  await expect.poll(async () => {
    for (const w of app.windows()) {
      const t = w.locator('.sn-toast, .shell-notif.show', { hasText: testo }).first();
      if (await t.isVisible().catch(() => false)) { trovato = t; return true; }
    }
    return false;
  }, { message: `avviso «${testo}»`, timeout: 10_000 }).toBe(true);
  return trovato;
}

test('Preferenze su Windows: ogni riga dice chi apre quei file, il clic porta alla pagina di Filo, e al ritorno si legge com\'è andata', async ({ app, openTab }) => {
  await sistema(app, 'win32');
  const prefs = await openTab('filo://preferences/preferences.html#sec-doppio-clic');
  const riga = (id) => prefs.locator(`.dc-riga[data-tipo="${id}"]`);
  await expect(prefs.locator('.dc-riga')).toHaveCount(9);
  await expect(riga('foto')).toContainText('Visore');
  await expect(riga('pdf')).toContainText('Filo');
  await expect(riga('foto')).toHaveAttribute('title', /scegli Filo accanto[\s\S]*\.jpg .*\.png/);
  await riga('foto').click();
  await expect.poll(() => app.evaluate(() => globalThis.__aperti2871)).toEqual([PAGINA_WINDOWS]);
  // L'utente sceglie Filo per le sole .jpg e torna.
  await sistema(app, 'win32', { ...CHI, jpg: 'filo' });
  await app.evaluate(({ app: a, BrowserWindow }) => { a.emit('browser-window-focus', {}, BrowserWindow.getAllWindows()[0]); });
  const avviso = await conAvviso(app, 'Con Filo si aprono .jpg, non ancora .jpeg e .png.');
  await expect(avviso).toBeVisible();
  await expect(riga('foto')).toContainText('Visore per .jpeg e .png, Filo per .jpg');
  // Scelto Filo per tutte, la riga dice quale programma rimettere.
  await sistema(app, 'win32', { ...CHI, jpg: 'filo', jpeg: 'filo', png: 'filo' });
  await app.evaluate(({ app: a, BrowserWindow }) => { a.emit('browser-window-focus', {}, BrowserWindow.getAllWindows()[0]); });
  await expect(riga('foto')).toHaveAttribute('title', /scegli Visore al posto di Filo/);
});

test('Preferenze su Linux: il clic cambia subito, e «Annulla» rimette il programma di prima', async ({ app, openTab }) => {
  await sistema(app, 'linux');
  const prefs = await openTab('filo://preferences/preferences.html#sec-doppio-clic');
  await expect(prefs.locator('.dc-riga[data-tipo="foto"]')).toContainText('Visore');
  await prefs.locator('.dc-riga[data-tipo="foto"]').click();
  const avviso = await conAvviso(app, 'Le foto si aprono con Filo.');
  expect((await fatti(app))[0].assegna).toMatchObject({ 'image/png': 'filo-apri.desktop', 'image/jpeg': 'filo-apri.desktop' });
  await sistema(app, 'linux', { ...CHI, jpg: 'filo', jpeg: 'filo', png: 'filo' });
  await avviso.getByRole('button', { name: 'Annulla' }).click();
  await expect.poll(async () => (await fatti(app)).find((f) => f.assegna)?.assegna).toEqual({ 'image/png': 'eog.desktop', 'image/jpeg': 'eog.desktop' });
});

test('Preferenze su Linux: se «Annulla» non riesce lo dice, e le frasi si leggono bene', async ({ app, openTab }) => {
  await sistema(app, 'linux', { jpg: 'filo', png: 'filo' });
  const prefs = await openTab('filo://preferences/preferences.html#sec-doppio-clic');
  const foto = prefs.locator('.dc-riga[data-tipo="foto"]');
  await expect(foto).toContainText('Filo');
  await foto.click();
  await conAvviso(app, 'Le foto: su questo computer non c\'è un altro programma che le apra.');
  await sistema(app, 'linux', { jpg: 'foto', jpeg: 'foto', gif: 'foto', webp: 'foto', png: 'filo' });
  await prefs.reload();
  await expect(foto).toContainText('Visore per .jpg, .jpeg, .gif e .webp, Filo per .png');
  await foto.click();
  const avviso = await conAvviso(app, 'Le foto si aprono con Filo.');
  await app.evaluate(() => { const rq = process.mainModule.require; rq(rq('node:path').join(process.cwd(), 'src/main/services/doppioClic.js')).prova.rifiuta = true; });
  await avviso.getByRole('button', { name: 'Annulla' }).click();
  await conAvviso(app, 'Non sono riuscito a cambiare il programma per questi file. Riprova.');
  await app.evaluate(() => { const rq = process.mainModule.require; rq(rq('node:path').join(process.cwd(), 'src/main/services/doppioClic.js')).prova.rifiuta = false; });
});

// «Testo e codice» è un'impostazione, ma dalla riga cambia come le altre: conferma, «Annulla», e la pagina la segue.
test('Preferenze su Linux: «Testo e codice» si accende col clic e con la tastiera, e «Annulla» la spegne', async ({ app, openTab }) => {
  await sistema(app, 'linux', { js: 'foto', json: 'foto' });
  const prefs = await openTab('filo://preferences/preferences.html#sec-doppio-clic');
  const riga = prefs.locator('.dc-riga[data-tipo="testi"]');
  const acceso = prefs.locator('#editorCodicePredefinito');
  await expect(riga).toContainText('Visore');
  await riga.click();
  const avviso = await conAvviso(app, 'Testo e codice si aprono con Filo');
  await expect(acceso).toBeChecked();
  await expect(prefs.locator('#editorCodiceTipi')).toBeVisible();
  await prefs.screenshot({ path: 'tests/.shots/apri-con-filo-testi.png' }).catch(() => {});
  await avviso.getByRole('button', { name: 'Annulla' }).click();
  await expect(acceso).not.toBeChecked();
  await acceso.focus();
  await prefs.keyboard.press('Space');
  await conAvviso(app, 'Testo e codice si aprono con Filo');
  await expect(acceso).toBeChecked();
});

// Chi ha spento i fogli in Filo ma ha scelto Filo nel sistema: rimandarlo al suo programma lo farebbe tornare qui.
test('un foglio Excel dato a Filo dal sistema si apre nel lettore anche coi fogli spenti nelle Preferenze', async ({ app }) => {
  await home(app);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ fogli: { inFilo: false } }));
  const file = join(cartellaTemporanea('filo-apri-con-'), 'spese.xlsx');
  writeFileSync(file, xlsx([{ nome: 'Lavori', righe: [['Voce', 'Euro'], ['Tetto', 1200]] }]));
  await app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, file);
  const page = await aspettaFinestra(app, (w) => w.url().startsWith('filo://foglio/'), 'il foglio non si è aperto in Filo');
  await expect(page.getByText('Tetto').first()).toBeVisible();
});

// Il caso della segnalazione: una foto data a Filo mentre il computer la apre con altro. Dal sì, il tasto porta alla scelta.
test('una foto lasciata su Filo: la proposta compare una volta sola e dice cosa scegliere', async ({ app, shell }) => {
  await sistema(app, 'win32');
  await home(app);
  const dir = cartellaTemporanea('filo-apri-con-');
  const lascia = async (nome) => {
    const file = join(dir, nome);
    writeFileSync(file, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
    const s = await shell.context().newCDPSession(shell);
    const box = await shell.locator('.tab').first().boundingBox();
    for (const type of ['dragEnter', 'dragOver', 'drop']) {
      await s.send('Input.dispatchDragEvent', { type, x: box.x + 20, y: box.y + 10, data: { items: [], files: [file], dragOperationsMask: 1 } });
    }
  };
  await lascia('nipote.png');
  const avviso = await conAvviso(app, 'Vuoi aprire sempre le foto con Filo? Si apre una pagina di Windows: scegli Filo accanto a .jpg');
  await avviso.page().screenshot({ path: 'tests/.shots/apri-con-filo-proposta.png' }).catch(() => {});
  await avviso.getByRole('button', { name: 'Apri la pagina' }).click();
  await expect.poll(() => app.evaluate(() => globalThis.__aperti2871)).toEqual([PAGINA_WINDOWS]);
  await expect(avviso).toHaveCount(0);
  await lascia('altra.png');
  const ancora = await app.evaluate(async ({ BrowserWindow }, p) => {
    const rq = process.mainModule.require;
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    return rq(rq('node:path').join(process.cwd(), 'src/main/services/doppioClic.js')).proponi([p], w);
  }, join(dir, 'musica.mp3'));
  expect(ancora, 'una volta sola in tutto, non per tipo').toBe(false);
});

test.describe('dalla chat', () => {
  test.afterEach(async ({ app }) => { await ripristina(app).catch(() => {}); });

  test('«apri gli html con Filo» su Windows: Filo si registra e apre le App predefinite sulla sua pagina', async ({ app }) => {
    await sistema(app, 'win32');
    const page = await home(app);
    await modelloFinto(app, [
      { toolCalls: [{ id: 'p1', name: 'PROGRAMMA_PREDEFINITO', arguments: '{"operazione":"scegli","famiglie":["pagine"]}' }] },
      { text: 'Ti ho aperto la pagina: accanto a .html scegli Filo.' },
    ]);
    const t0 = Date.now();
    await chiedi(page, 'apri gli html con filo');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'accanto a .html scegli Filo' })).toBeVisible({ timeout: 10_000 });
    console.log(`[misura] risposta della chat (modello finto) in ${Date.now() - t0} ms`);
    expect(await app.evaluate(() => globalThis.__aperti2871)).toEqual([PAGINA_WINDOWS]);
    const scritto = await app.evaluate(() => {
      const rq = process.mainModule.require;
      return rq(rq('node:path').join(process.cwd(), 'src/main/aperturaDalSistema.js')).registro.map((r) => r.contenuto);
    });
    expect(scritto).toHaveLength(1);
    expect(scritto[0]).toContain('".html"="Filo.PaginaWeb"');
    // Il modello riceve la frase da dire all'utente: cosa scegliere, e perché non lo fa Filo.
    const giri = await chiamateAlModello(app);
    expect(JSON.stringify(giri[1])).toContain('Windows non lascia che sia un programma a sceglierlo da solo');
    await page.locator('.dash-activity-head').first().click();
    await expect(page.locator('.dash-activity-row', { hasText: 'Aperte le App predefinite di Windows' })).toHaveCount(1);
    await scatta(page, 'apri-con-filo-chat');
  });

  test('su Linux la chat cambia subito solo i tipi chiesti', async ({ app }) => {
    await sistema(app, 'linux');
    const page = await home(app);
    await modelloFinto(app, [
      { toolCalls: [{ id: 'p1', name: 'PROGRAMMA_PREDEFINITO', arguments: '{"operazione":"scegli","famiglie":["pagine"]}' }] },
      { text: 'Fatto, le pagine si aprono qui.' },
    ]);
    await chiedi(page, 'apri gli html con filo');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Fatto, le pagine si aprono qui' })).toBeVisible({ timeout: 10_000 });
    expect(await app.evaluate(() => globalThis.__aperti2871)).toEqual([]);
    expect(await fatti(app)).toEqual([{ assegna: { 'text/html': 'filo-apri.desktop', 'application/xhtml+xml': 'filo-apri.desktop' } }]);
    expect(JSON.stringify((await chiamateAlModello(app))[1])).toContain('Le pagine web si aprono con Filo.');
  });
});
