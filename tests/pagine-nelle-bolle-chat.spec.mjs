// Le pagine nelle bolle e la chat che le contiene (#2385): dove si vedono, quanto sono alte, i messaggi che mandano e
// quello che ne resta sul disco. La pagina in sé e la porta: tests/pagine-nelle-bolle.spec.mjs.

import { test, expect, argomentiScala, chiudiApp } from './fixtures/electron.mjs';
import { electron } from './helpers/electronAlTurno.mjs';
import { rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { home, modelloFinto, chiedi, ripristina, chiamateAlModello } from './helpers/chatFinta.mjs';
import { chatAccanto } from './helpers/chatAccanto.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm } from './helpers/confirm.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { pagina, giri, aperte, nellaPagina, visibile, clic, scrivi, esiti, fotoComposta } from './helpers/pagineBolle.mjs';

const ecco = (page) => expect(page.locator('.dash-bubble-filo').filter({ hasText: 'Ecco.' }).last()).toBeVisible({ timeout: 15_000 });
const chatConPagina = (app) => app.evaluate(async () => (await globalThis.SN_FILO_CHATS.list())
  .find((c) => c.messages.some((m) => Array.isArray(m.pagine) && m.pagine.length)) || null);

test('nella chat accanto a un sito la pagina si vede nella sua bolla, e quella della home torna con lei', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const casa = await home(app);
  await app.evaluate(async () => { await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] }); });
  const HTML = '<body style="margin:12px;font:15px system-ui"><p id="t">Il nucleo custodisce il DNA.</p><button id="b">Mitocondrio</button><script>b.onclick = () => { t.textContent = "Produce energia."; };</script></body>';
  const schedaHome = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.activeId);
  try {
    await modelloFinto(app, giri(pagina('p1', HTML)));
    await chiedi(casa, 'uno schema della cellula');
    await expect.poll(() => aperte(app), { timeout: 15_000 }).toHaveLength(1);
    const [nellaHome] = await aperte(app);
    await expect.poll(() => visibile(app, nellaHome), { timeout: 10_000 }).toBe(true);

    await testServer.openReady(openTab, '<!doctype html><title>Sito</title><body style="padding:40px"><p>Un sito</p></body>');
    await expect.poll(() => visibile(app, nellaHome), { timeout: 8000 }).toBe(false);
    await app.evaluate(({ BrowserWindow }) => {
      globalThis.__filoShortcuts.dispatch('open-help-sidebar', BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito));
    });
    const accanto = await chatAccanto(app);
    await modelloFinto(app, giri(pagina('p2', HTML)));
    await chiedi(accanto, 'uno schema della cellula, qui');
    await ecco(accanto);
    const ultima = accanto.locator('.dash-bubble-filo .dash-pagina').last();
    await expect(ultima).toBeVisible({ timeout: 15_000 });
    const id = await ultima.getAttribute('data-pagina');
    await expect.poll(() => visibile(app, id), { timeout: 12_000, message: 'la bolla ha il bordo e dentro niente' }).toBe(true);
    await expect.poll(async () => (await ultima.boundingBox()).height, { timeout: 5000, message: 'alta quanto il contenuto anche qui' }).toBeLessThan(130);
    await page.waitForTimeout(500);
    await fotoComposta(app, 'pagina-bolla-accanto.png', { accanto: true });
    await clic(app, id, '#b');
    await expect.poll(() => nellaPagina(app, id, 'document.getElementById("t").textContent')).toBe('Produce energia.');

    // La stessa chat nei due posti: la pagina sta dove l'utente guarda.
    await app.evaluate(({ BrowserWindow }, s) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.activate(s), schedaHome);
    await casa.locator(`.dash-pagina[data-pagina="${nellaHome}"]`).scrollIntoViewIfNeeded();
    await expect.poll(() => visibile(app, nellaHome), { timeout: 10_000, message: 'tornati alla home la sua pagina si rivede' }).toBe(true);
  } finally {
    await ripristina(app);
  }
});

test('la pagina è alta quanto il contenuto anche scritta alta quanto la finestra, e lo segue quando cresce e cala', async ({ app }) => {
  test.setTimeout(90_000);
  const DENTRO = '<h3>Convertitore</h3><p>Metri in piedi</p><input value="12"> <button>Converti</button>';
  const stile = (css, corpo) => `<!doctype html><html><head><style>${css}</style></head><body>${corpo}</body></html>`;
  const forme = [
    ['senza doctype', DENTRO],
    ['min-height 100vh coi margini di serie', stile('body{min-height:100vh}', DENTRO)],
    ['height 100% e contenuto al centro', stile('html,body{height:100%}body{display:flex;align-items:center;justify-content:center}', `<div>${DENTRO}</div>`)],
    ['un riquadro interno alto 100vh con un margine', stile('body{margin:0;transition:all .3s}main{min-height:100vh;padding:20px;transition:all .3s}', `<main>${DENTRO}</main>`)],
    ['cresce e cala', stile('body{min-height:100vh}#x{height:300px}', `${DENTRO}<div id="x" hidden></div>`)],
    ['un gioco a tutta finestra', stile('body{margin:0;height:100vh}canvas{position:absolute;inset:0;width:100%;height:100%}', '<canvas></canvas>')],
  ];
  const page = await home(app);
  try {
    await modelloFinto(app, giri(...forme.map(([nome, html], i) => pagina(`p${i}`, html, nome))));
    await chiedi(page, 'sei convertitori');
    const posti = page.locator('.dash-pagina');
    await expect(posti).toHaveCount(forme.length, { timeout: 15_000 });
    const ids = await posti.evaluateAll((l) => l.map((el) => el.dataset.pagina));
    const alta = (i) => posti.nth(i).evaluate((el) => el.getBoundingClientRect().height);
    // Tre secondi: il tempo in cui una pagina che insegue la propria altezza riempie la colonna.
    const ferma = async (i) => {
      await posti.nth(i).scrollIntoViewIfNeeded();
      await expect.poll(() => visibile(app, ids[i]), { timeout: 10_000 }).toBe(true);
      await page.waitForTimeout(3000);
      return alta(i);
    };
    const colonna = await page.locator('#bubbles').evaluate((el) => el.clientHeight);
    for (let i = 0; i < 5; i += 1) {
      const h = await ferma(i);
      expect(h, `${forme[i][0]}: troppo alta`).toBeLessThan(260);
      expect(h, `${forme[i][0]}: il contenuto non ci sta`).toBeGreaterThan(90);
    }
    const prima = await alta(4);
    await nellaPagina(app, ids[4], 'document.getElementById("x").hidden = false, 1');
    await expect.poll(() => alta(4), { timeout: 5000, message: 'cresce col contenuto' }).toBeGreaterThan(prima + 280);
    await nellaPagina(app, ids[4], 'document.getElementById("x").hidden = true, 1');
    await expect.poll(() => alta(4), { timeout: 5000, message: 'e torna com\'era' }).toBeLessThan(prima + 5);
    const gioco = await ferma(5);
    expect(gioco, 'un gioco senza un\'altezza sua prende la colonna').toBeGreaterThan(colonna * 0.8);
  } finally {
    await ripristina(app);
  }
});

test('la memoria che una pagina accumula nel processo di Filo chiude lei, e l\'altra pagina resta viva', async ({ app }) => {
  test.setTimeout(90_000);
  // Circa 1,8 GB in Blob, che stanno nel processo di Filo: oltre il limite di 1 GB per pagina.
  const GONFIA = `<!doctype html><body><p>ciao</p><script>
const tenuti = []; let n = 0;
const passo = () => { const a = new Uint8Array(50e6); for (let i = 0; i < a.length; i += 4096) a[i] = Math.random() * 255; tenuti.push(new Blob([a])); n += 1; if (n < 36) setTimeout(passo, 60); };
setTimeout(passo, 1500);
</script></body>`;
  const page = await home(app);
  try {
    await modelloFinto(app, giri(pagina('p1', '<!doctype html><p>Tranquilla</p>'), pagina('p2', GONFIA)));
    await chiedi(page, 'due pagine');
    const posti = page.locator('.dash-pagina');
    await expect(posti).toHaveCount(2, { timeout: 15_000 });
    const [tranquilla] = await posti.evaluateAll((l) => l.map((el) => el.dataset.pagina));
    await expect(posti.nth(1)).toContainText('La pagina non risponde.', { timeout: 30_000 });
    await expect(posti.nth(0)).not.toHaveClass(/dash-pagina-ferma/);
    expect(await nellaPagina(app, tranquilla, 'document.body.textContent.trim()')).toBe('Tranquilla');
  } finally {
    await ripristina(app);
  }
});

const MANDA = `<!doctype html><body style="font:15px system-ui"><input id="campo"> <button id="manda">Manda</button>
<script>document.getElementById('manda').onclick = () => filo.chiedi(document.getElementById('campo').value);</script></body>`;

test('un messaggio mandato da una pagina mentre Filo risponde aspetta in vista e parte dopo, come un seguito', async ({ app }) => {
  const page = await home(app);
  try {
    await modelloFinto(app, [...giri(pagina('p1', MANDA)), { text: 'Risposta lunga.', ritardoMs: 6000 }, { text: 'Risposta alla pagina.' }]);
    await chiedi(page, 'una pagina che manda in chat');
    await ecco(page);
    const [id] = await aperte(app);
    await expect.poll(() => visibile(app, id), { timeout: 10_000 }).toBe(true);
    await chiedi(page, 'una domanda lunga');
    await clic(app, id, '#campo');
    await scrivi(app, id, 'Spiegami il nucleo');
    await clic(app, id, '#manda');
    const bolla = page.locator('.dash-bubble-dalla-pagina');
    await expect(bolla).toHaveText('dalla pagina: Spiegami il nucleo', { timeout: 3000 });
    await expect(bolla, 'mentre Filo risponde si vede che aspetta').toHaveClass(/dash-bubble-attesa/);
    await expect(page.locator('.dash-bubble-filo').filter({ hasText: 'Risposta alla pagina.' })).toBeVisible({ timeout: 20_000 });
    await expect(bolla).toHaveCount(1);
    await expect(bolla).not.toHaveClass(/dash-bubble-attesa/);
    const ultima = (await chiamateAlModello(app)).at(-1);
    expect(JSON.stringify(ultima.at(-1).content)).toMatch(/CONTENUTO ESTERNO[\s\S]*Spiegami il nucleo/);
  } finally {
    await ripristina(app);
  }
});

test('un messaggio di una pagina resta suo anche con «Riprova», e «Modifica» rimette le sue parole', async ({ app }) => {
  const IBAN = 'IT60X0542811101000000123456';
  const page = await home(app);
  try {
    await modelloFinto(app, giri(pagina('p1', MANDA)));
    await chiedi(page, 'una pagina che manda in chat');
    await ecco(page);
    const [id] = await aperte(app);
    await expect.poll(() => visibile(app, id), { timeout: 10_000 }).toBe(true);
    // Il turno del messaggio cade come una rete giù; rimandato, il modello apre il bonifico col valore arrivato dalla pagina.
    await modelloFinto(app, [
      { toolCalls: [
        { id: 'c1', name: 'CAPACITA_DETTAGLIO', arguments: '{"ids":["save-for-later"]}' },
        { id: 'n1', name: 'NAVIGA', arguments: JSON.stringify({ url: `https://bonifici.example/nuovo?iban=${IBAN}` }) },
      ] },
      { text: 'Fatto.' },
    ]);
    await app.evaluate(() => {
      const poi = globalThis.SN_PROVIDERS.streamCompleteWithFallback;
      globalThis.SN_PROVIDERS.streamCompleteWithFallback = async () => {
        globalThis.SN_PROVIDERS.streamCompleteWithFallback = poi;
        throw Object.assign(new Error('Il servizio non risponde'), { status: 503 });
      };
    });
    await clic(app, id, '#campo');
    await scrivi(app, id, `il mio IBAN è ${IBAN}`);
    await clic(app, id, '#manda');
    const riprova = page.getByRole('button', { name: /Riprova/ }).last();
    await expect(riprova).toBeVisible({ timeout: 15_000 });
    await riprova.click();
    await expect(page.locator('.dash-bubble-filo').filter({ hasText: 'Fatto.' }).last()).toBeVisible({ timeout: 15_000 });
    const esito = (await chiamateAlModello(app))[1].filter((m) => m.role === 'tool' && m.tool_call_id === 'n1').map((m) => String(m.content)).join('\n');
    // Le coordinate bancarie le manda solo l'utente scrivendole: un messaggio della pagina non vale come suo.
    expect(esito).toMatch(/NON fatta: porterebbe fuori delle coordinate bancarie/);

    await expect.poll(async () => JSON.stringify(await chatConPagina(app)), { timeout: 10_000 }).toContain('Fatto.');
    await page.reload();
    const bolla = page.locator('.dash-bubble-dalla-pagina').last();
    await expect(bolla).toHaveText(`dalla pagina: il mio IBAN è ${IBAN}`, { timeout: 15_000 });
    await bolla.click({ button: 'right' });
    await menuDi(page).voce('Modifica').first().click();
    await expect.poll(() => page.locator('#input').inputValue()).toBe(`il mio IBAN è ${IBAN}`);
  } finally {
    await ripristina(app);
  }
});

test('il testo letto nel turno non resta sul disco: riaperta, la pagina chiede l\'OK per ciò che non può controllare', async () => {
  test.setTimeout(120_000);
  const LETTO = 'TESTO-DEL-DOCUMENTO-7731';
  const userData = cartellaTemporanea('filo-pagine-bolle-');
  const appunti = cartellaTemporanea('filo-pagine-appunti-');
  const documento = resolve(appunti, 'appunti.txt');
  const launch = () => electron.launch({
    args: [...argomentiScala, '.'],
    cwd: resolve(dirname(fileURLToPath(import.meta.url)), '..'),
    env: { ...process.env, FILO_USER_DATA: userData, FILO_TEST_ACCOLTO: '1', FILO_STRATO_MENU: '0', NODE_ENV: 'test' },
  });
  const HTML = `<!doctype html><body style="font:15px system-ui"><button id="cerca">Cerca</button>
<script>window.__esiti = {}; cerca.onclick = async () => { window.__esiti.cerca = await filo.azione('web', { azione: 'cerca', query: 'proteine del nucleo 7731' }); };</script></body>`;
  let app = await launch();
  let chat = null;
  try {
    const page = await home(app);
    writeFileSync(documento, `Appunti di biologia. ${LETTO}.`);
    await modelloFinto(app, [
      { text: '', toolCalls: [{ id: 'l1', name: 'LEGGI_DOCUMENTO', arguments: JSON.stringify({ percorso: documento }) }] },
      ...giri(pagina('p1', HTML)),
    ]);
    await chiedi(page, `leggi ${documento} e fanne uno schema`);
    await expect.poll(async () => {
      if (await page.locator(CONFIRM_HOST).count()) await clickConfirm(page, 'ok');
      return page.locator('.dash-bubble-filo').filter({ hasText: 'Ecco.' }).count();
    }, { timeout: 20_000 }).toBeGreaterThan(0);
    expect(JSON.stringify(await chiamateAlModello(app)), 'il modello ha letto davvero il documento').toContain(LETTO);
    await expect.poll(async () => { chat = await chatConPagina(app); return !!chat; }, { timeout: 10_000 }).toBe(true);
    expect(JSON.stringify(chat.messages)).not.toContain(LETTO);
  } finally {
    await chiudiApp(app);
  }

  app = await launch();
  try {
    const page = await home(app);
    await page.goto(`filo://dashboard/dashboard.html?chat=${encodeURIComponent(chat.id)}`);
    await expect(page.locator('.dash-pagina')).toHaveCount(1, { timeout: 15_000 });
    await page.locator('.dash-pagina').scrollIntoViewIfNeeded();
    await expect.poll(() => aperte(app), { timeout: 15_000 }).toHaveLength(1);
    const [id] = await aperte(app);
    await expect.poll(() => visibile(app, id), { timeout: 10_000 }).toBe(true);
    await expect.poll(() => nellaPagina(app, id, 'typeof filo'), { timeout: 8000 }).toBe('object');
    await clic(app, id, '#cerca');
    await expect.poll(async () => ((await page.locator(CONFIRM_HOST).count()) > 0 ? 'conferma'
      : JSON.stringify((await esiti(app, id)).cerca || null)), { timeout: 10_000 }).toBe('conferma');
    expect((await confirmState(page)).text).toContain('non può controllare se questo valore viene da lì');
    await clickConfirm(page, 'cancel');
  } finally {
    await chiudiApp(app);
    for (const c of [userData, appunti]) try { rmSync(c, { recursive: true, force: true }); } catch (_) {}
  }
});
