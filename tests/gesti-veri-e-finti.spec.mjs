// #1727 — un solo segnale di «gesto vero dell'utente, in questo riquadro»: scorciatoie sulla selezione ed Esc vanno dove
// l'utente ha scelto (#592.20, #775.3), il lavoro dentro un riquadro tiene sveglia la pulizia (#1618.1), la scheda nata
// da un clic porta il gesto ai suoi rinvii verso la posta (#737.10). Il «Salta» sta in ad-skip, l'invito in link-invito.
import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const PAGINA = (src) => `<!doctype html><meta charset="utf-8"><body style="margin:0;padding:16px;font:18px sans-serif">
  <p id="parola" style="margin:0 0 16px"><span id="sp">Serendipity</span> is a happy accident</p>
  <iframe id="riq" src="${src}" width="520" height="220" style="border:1px solid #333"></iframe></body>`;

const RIQUADRO = `<!doctype html><meta charset="utf-8"><body style="margin:0;padding:12px;font:18px sans-serif">
  <p id="suo">Il testo del riquadro che nessuno ha scelto</p><p><span id="sr">Supercalifragilistico</span></p></body>`;

// Una pubblicità che finge l'utente: tocchi, tasti, rotella, il fuoco e una selezione sua, ogni mezzo secondo.
const RIQUADRO_CHE_FINGE = RIQUADRO.replace('</body>', `<input id="campo"><script>
  setInterval(function () {
    var b = document.body;
    b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    b.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    b.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    b.dispatchEvent(new WheelEvent('wheel', { deltaY: 40, bubbles: true }));
    document.getElementById('campo').focus();
    var r = document.createRange(); r.selectNodeContents(document.getElementById('suo'));
    var s = getSelection(); s.removeAllRanges(); s.addRange(r);
  }, 500);
</script></body>`);

const scheda = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
  return tm.activeId;
});

// Il modello registra il testo che riceve: la risposta è finta, nessuna rete. Senza la spiegazione preparata alla
// selezione, che manderebbe da sé ogni testo scelto: qui conta solo quello che manda la scorciatoia.
async function modelloCheRegistra(app) {
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.updateSettings({
      apiKeys: { openrouter: 'k-test' }, modelRegistry: globalThis.SN_TEST_MODELS.registry, spiegaAnticipata: { enabled: false },
    });
    globalThis.__testiAlModello = [];
    const P = globalThis.SN_PROVIDERS;
    const risposta = (attempts) => ({
      model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: 'risposta finta', toolCalls: [], reasoningDetails: [], finishReason: 'stop',
    });
    P.completeWithFallback = async ({ attempts, messages }) => { globalThis.__testiAlModello.push(JSON.stringify(messages)); return risposta(attempts); };
    P.streamCompleteWithFallback = async ({ attempts, messages, onDelta }) => {
      globalThis.__testiAlModello.push(JSON.stringify(messages));
      try { if (onDelta) onDelta('risposta finta'); } catch (_) {}
      return risposta(attempts);
    };
  });
}
// Le altre chiamate che partono intanto (la home che si prepara) raccontano le schede aperte: non contano.
const testiAlModello = (app) => app.evaluate(() => (globalThis.__testiAlModello || []).filter((t) => !t.includes('FILO STATE')).join('\n'));

// La scorciatoia com'è impostata, premuta sulla scheda come la tastiera.
async function premiScorciatoia(app, comando) {
  const tasto = await app.evaluate((_e, c) => globalThis.SN_TASTI.scorciatoiaFilo(c), comando);
  const pezzi = tasto.split('+');
  const lettera = pezzi.pop();
  await app.evaluate(({ BrowserWindow }, [kc, mod]) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const wc = w._filoTabs.tabs.find((x) => x.id === w._filoTabs.activeId).view.webContents;
    for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode: kc, modifiers: mod });
  }, [lettera, pezzi.map((m) => m.toLowerCase())]);
}

// Quello che fa il main dopo aver riconosciuto il tasto: lo consegna al frame dove l'utente lavora. Il tasto vero premuto
// col fuoco già nel frame giusto lo prende anche la pagina da sé, e non direbbe niente della scelta del main.
const comandoDalMain = (app, comando) => app.evaluate(({ BrowserWindow }, c) => {
  globalThis.__filoShortcuts.dispatch(c, BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito));
}, comando);

async function apriConRiquadro(openTab, testServer, riquadro) {
  const src = testServer.html(riquadro, { pubblico: true });
  const page = await testServer.openReady(openTab, PAGINA(src));
  const frame = await expect.poll(() => page.frames().find((f) => f.url() === src) || null, { timeout: 8000 }).not.toBeNull()
    .then(() => page.frames().find((f) => f.url() === src));
  await frame.waitForLoadState('domcontentloaded');
  return { page, frame };
}

const centro = async (loc) => { const b = await loc.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };

for (const [comando, nome] of [['explain-selection', 'Spiega'], ['translate-selection', 'Traduci']]) {
  test(`#592.20 — un riquadro che finge tocchi e tasti non ruba ${nome}: va sulla parola scelta nella pagina`, async ({ app, openTab, testServer }) => {
    await modelloCheRegistra(app);
    const { page, frame } = await apriConRiquadro(openTab, testServer, RIQUADRO_CHE_FINGE);
    await page.locator('#parola').click({ clickCount: 3 });
    expect(await page.evaluate(() => String(getSelection()))).toContain('Serendipity');
    // Il riquadro intanto finge due volte, e si sceglie il suo testo.
    await page.waitForTimeout(1300);
    expect(await frame.evaluate(() => String(getSelection()))).toContain('nessuno ha scelto');
    await premiScorciatoia(app, comando);
    await expect.poll(() => testiAlModello(app), { timeout: 10_000 }).toContain('Serendipity');
    expect(await testiAlModello(app)).not.toContain('nessuno ha scelto');
  });
}

// Nello strato (#1055) l'Esc vero lo chiude il main prima di ogni altro uso del tasto: il riquadro non lo vede.
test('#592.20 — un riquadro che finge tocchi e tasti non ruba l\'Esc: il menu nello strato si chiude', async ({ app, openTab, testServer }) => {
  const { page } = await apriConRiquadro(openTab, testServer, RIQUADRO_CHE_FINGE);
  await page.locator('#parola').click({ button: 'right' });
  const menu = menuDi(page).locator('.sn-menu');
  await expect(menu).toBeVisible();
  await page.waitForTimeout(1300);
  await expect(menu).toBeVisible();
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const wc = w._filoTabs.tabs.find((x) => x.id === w._filoTabs.activeId).view.webContents;
    for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode: 'Escape' });
  });
  await expect(menu).toBeHidden({ timeout: 5000 });
});

// Il menu dentro la pagina (la riserva, l'interruttore): l'Esc che Filo rimanda va al frame del menu.
test.describe('col menu dentro la pagina', () => {
test.use({ stratoDelMenu: false });
test('#592.20 — un riquadro che finge tocchi e tasti non ruba l\'Esc che Filo rimanda: il menu della pagina si chiude', async ({ app, openTab, testServer }) => {
  const { page } = await apriConRiquadro(openTab, testServer, RIQUADRO_CHE_FINGE);
  await page.locator('#parola').click({ button: 'right' });
  const menu = menuDi(page).locator('.sn-menu');
  await expect(menu).toBeVisible();
  await page.waitForTimeout(1300);
  await expect(menu).toBeVisible();
  const id = await scheda(app);
  expect(await app.evaluate(({ BrowserWindow }, x) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs._inoltraEscAllaPagina(x), id)).toBe(true);
  await expect(menu).toBeHidden({ timeout: 5000 });
});
});

// #775.3 — i passaggi a meno di mezzo secondo: l'ultimo gesto vero vince sempre. I clic partono dal protocollo del
// browser senza le attese di Playwright, e pagina e riquadro segnano quando li ricevono; la parola si sceglie da script
// dopo l'ultimo clic, perché un clic in più per sceglierla allungherebbe la fila oltre il mezzo secondo.
const scegli = (dove, sel) => dove.evaluate((s) => {
  const r = document.createRange(); r.selectNodeContents(document.querySelector(s));
  const x = getSelection(); x.removeAllRanges(); x.addRange(r);
}, sel);
const SEGNA = '<script>window.__tocchi=[];addEventListener("pointerdown",function(e){if(e.isTrusted)window.__tocchi.push(Date.now())},true)</script>';

// Fra un punto e l'altro una pausa breve, come la mano più svelta: pagina e riquadro sono processi diversi, e senza
// pausa i loro avvisi al main potrebbero arrivare in un ordine che nessun utente produce.
async function clicInFila(page, clic) {
  const cdp = await page.context().newCDPSession(page);
  const invii = [];
  for (const { x, y } of clic) {
    for (const type of ['mousePressed', 'mouseReleased']) invii.push(cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }));
    await new Promise((r) => setTimeout(r, 60));
  }
  await Promise.all(invii);
  await cdp.detach();
}

// Quanti clic ha ricevuto ognuno, e quanto è passato fra il primo e l'ultimo.
async function tocchi(page, frame) {
  const p = await page.evaluate(() => window.__tocchi);
  const r = await frame.evaluate(() => window.__tocchi);
  const t = [...p, ...r].sort((a, b) => a - b);
  return { pagina: p.length, riquadro: r.length, durata: t[t.length - 1] - t[0] };
}

async function pronti(app, openTab, testServer) {
  await modelloCheRegistra(app);
  const src = testServer.html(RIQUADRO.replace('</body>', `${SEGNA}</body>`), { pubblico: true });
  const page = await testServer.openReady(openTab, PAGINA(src).replace('</body>', `${SEGNA}</body>`));
  const frame = await expect.poll(() => page.frames().find((f) => f.url() === src) || null, { timeout: 8000 }).not.toBeNull()
    .then(() => page.frames().find((f) => f.url() === src));
  // Il primo tocco monta Filo nel riquadro; poi si aspetta che il limite vecchio di mezzo secondo non c'entri.
  await page.frameLocator('#riq').locator('#suo').click();
  await expect.poll(() => frame.evaluate(() => document.documentElement.dataset.filoReady || ''), { timeout: 8000 }).toBe('1');
  const parola = await centro(page.locator('#sp'));
  // Il vuoto della riga accanto alla parola: un punto della pagina, lontano dal riquadro che le sta sotto.
  const posti = { nelRiquadro: await centro(page.frameLocator('#riq').locator('#sr')), nellaPagina: { x: parola.x + 450, y: parola.y } };
  // Finito l'avvio, che rallenta i primi clic.
  await page.waitForTimeout(2000);
  await page.evaluate(() => { window.__tocchi = []; });
  await frame.evaluate(() => { window.__tocchi = []; });
  return { page, frame, ...posti };
}

for (const comando of ['explain-selection', 'translate-selection']) {
  test(`#775.3 — riquadro, pagina e subito di nuovo il riquadro: ${comando} agisce sul testo appena scelto nel riquadro`, async ({ app, openTab, testServer }) => {
    const { page, frame, nelRiquadro, nellaPagina } = await pronti(app, openTab, testServer);
    await clicInFila(page, [nelRiquadro, nellaPagina, nelRiquadro]);
    expect(await tocchi(page, frame)).toMatchObject({ pagina: 1, riquadro: 2 });
    expect((await tocchi(page, frame)).durata, 'i clic stanno nel mezzo secondo').toBeLessThan(500);
    await scegli(frame, '#sr');
    await comandoDalMain(app, comando);
    await expect.poll(() => testiAlModello(app), { timeout: 10_000 }).toContain('Supercalifragilistico');
    expect(await testiAlModello(app)).not.toContain('Serendipity');
  });

  test(`#775.3 — pagina, riquadro con selezione e subito di nuovo la pagina: ${comando} agisce sul testo della pagina`, async ({ app, openTab, testServer }) => {
    const { page, frame, nelRiquadro, nellaPagina } = await pronti(app, openTab, testServer);
    await clicInFila(page, [nellaPagina, nelRiquadro, nellaPagina]);
    expect(await tocchi(page, frame)).toMatchObject({ pagina: 2, riquadro: 1 });
    expect((await tocchi(page, frame)).durata, 'i clic stanno nel mezzo secondo').toBeLessThan(500);
    await scegli(frame, '#sr');
    await scegli(page, '#sp');
    await comandoDalMain(app, comando);
    await expect.poll(() => testiAlModello(app), { timeout: 10_000 }).toContain('Serendipity');
    expect(await testiAlModello(app)).not.toContain('Supercalifragilistico');
  });
}

// #1618.1 — gli orologi dell'attività: quello dell'app e quello della scheda.
const orologi = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
  const t = tm.tabs.find((x) => x.id === tm.activeId);
  return { app: tm._lastAppInteractionAt, scheda: t.lastInteractionAt };
});
const azzeraOrologi = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
  tm._lastAppInteractionAt = 1;
  tm.tabs.find((x) => x.id === tm.activeId).lastInteractionAt = 1;
});

test('#1618.1 — clic e rotella solo dentro un riquadro di un altro sito contano come attività', async ({ app, openTab, testServer }) => {
  const { page } = await apriConRiquadro(openTab, testServer, RIQUADRO);
  const dentro = await centro(page.frameLocator('#riq').locator('#suo'));
  await page.mouse.move(dentro.x, dentro.y);
  await page.waitForTimeout(800);
  await azzeraOrologi(app);
  await page.mouse.click(dentro.x, dentro.y);
  await expect.poll(async () => (await orologi(app)).app, { timeout: 5000 }).toBeGreaterThan(1000);
  expect((await orologi(app)).scheda).toBeGreaterThan(1000);

  await page.waitForTimeout(2200);
  await azzeraOrologi(app);
  await page.mouse.wheel(0, 120);
  await expect.poll(async () => (await orologi(app)).app, { timeout: 5000 }).toBeGreaterThan(1000);
  expect((await orologi(app)).scheda).toBeGreaterThan(1000);
});

// #1727.1 — il gesto vero è l'unico segnale dell'attività anche sulle pagine di Filo, dove i content script non contano più.
test('#1727.1 — un clic e la rotella su una pagina di Filo contano come attività', async ({ app, openTab }) => {
  const page = await openTab('filo://credits/credits.html');
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(2200);
  await azzeraOrologi(app);
  await page.mouse.click(5, 300);
  await expect.poll(async () => (await orologi(app)).app, { timeout: 5000 }).toBeGreaterThan(1000);
  expect((await orologi(app)).scheda).toBeGreaterThan(1000);

  await page.waitForTimeout(2200);
  await azzeraOrologi(app);
  await page.mouse.move(200, 300);
  await page.mouse.wheel(0, 120);
  await expect.poll(async () => (await orologi(app)).app, { timeout: 5000 }).toBeGreaterThan(1000);
});

test('#1618.1 — un riquadro che finge tocchi, tasti e rotella non tiene sveglio l\'orologio', async ({ app, openTab, testServer }) => {
  await apriConRiquadro(openTab, testServer, RIQUADRO_CHE_FINGE);
  await azzeraOrologi(app);
  await new Promise((r) => setTimeout(r, 2500));
  expect(await orologi(app)).toEqual({ app: 1, scheda: 1 });
});

// #737.10 — la scheda nuova nata da un clic eredita il gesto per i suoi rinvii, anche verso la posta.
test('#737.10 — un «scrivici» che apre una scheda nuova e passa da un indirizzo intermedio apre la posta', async ({ app, openTab, testServer }) => {
  await app.evaluate(({ shell }) => { globalThis.__esterni = []; shell.openExternal = async (u) => { globalThis.__esterni.push(u); }; });
  const ponte = (chi) => testServer.html(`<title>ponte</title><script>setTimeout(function(){location.href="mailto:${chi}@esempio.it"},200)</script>`);
  // La finestra che la pagina tiene (target senza noopener) e la scheda che carica da sé (noopener): due strade.
  const page = await testServer.openReady(openTab, `<a id="s" href="${ponte('tenuta')}" target="_blank" style="font-size:40px">scrivici</a><br>
    <a id="n" href="${ponte('staccata')}" target="_blank" rel="noopener" style="font-size:40px">scrivici di nuovo</a>`);
  await page.locator('#s').click();
  await expect.poll(() => app.evaluate(() => globalThis.__esterni), { timeout: 8000 }).toEqual(['mailto:tenuta@esempio.it']);
  const id = await app.evaluate(({ BrowserWindow }, u) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs
    .find((t) => t.view.webContents.getURL() === u).id, page.url());
  await app.evaluate(({ BrowserWindow }, x) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.activate(x), id);
  await page.waitForTimeout(500);
  await page.locator('#n').click();
  await expect.poll(() => app.evaluate(() => globalThis.__esterni), { timeout: 8000 }).toEqual(['mailto:tenuta@esempio.it', 'mailto:staccata@esempio.it']);
});

// #1727.1 — le altre strade da cui il gesto passa alla scheda nuova: il clic in un riquadro di un altro sito, e i
// collegamenti che Filo apre per conto di una pagina (l'assistente sopra un sito, una pagina di Filo; il menu di
// riserva passa dalla stessa porta).
const registraPosta = (app) => app.evaluate(({ shell }) => { globalThis.__esterni = []; shell.openExternal = async (u) => { globalThis.__esterni.push(u); }; });
const versoLaPosta = (testServer, chi) => testServer.html(`<title>ponte</title><script>setTimeout(function(){location.href="mailto:${chi}@esempio.it"},200)</script>`);
const posta = (app) => app.evaluate(() => globalThis.__esterni);

test('#1727.1 — un «scrivici» dentro un riquadro di un altro sito apre una scheda che arriva alla posta', async ({ app, openTab, testServer }) => {
  await registraPosta(app);
  const ponte = versoLaPosta(testServer, 'riquadro');
  // Un pulsante, non un collegamento: il gesto lo porta solo il clic nel riquadro.
  const { page } = await apriConRiquadro(openTab, testServer, RIQUADRO.replace('</body>',
    `<button id="scrivi" onclick="window.open('${ponte}')" style="font-size:30px">scrivici</button></body>`));
  await page.frameLocator('#riq').locator('#scrivi').click();
  await expect.poll(() => posta(app), { timeout: 8000 }).toEqual(['mailto:riquadro@esempio.it']);
});

test('#1727.1 — il collegamento che l\'assistente apre sopra una pagina, dopo il clic, arriva alla posta', async ({ app, openTab, testServer }) => {
  await registraPosta(app);
  const page = await testServer.openReady(openTab, '<p id="t" style="font-size:30px">articolo</p>');
  await page.locator('#t').click();
  const r = await app.evaluate(({ BrowserWindow }, u) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    return tm.tabs.find((t) => t.id === tm.activeId).view.webContents.executeJavaScriptInIsolatedWorld(999, [{
      code: `new Promise((ok) => chrome.runtime.sendMessage(${JSON.stringify({ type: 'apri_collegamento_filo', url: u })}, ok))`,
    }]);
  }, versoLaPosta(testServer, 'assistente'));
  expect(r && r.aperto).toBe(true);
  await expect.poll(() => posta(app), { timeout: 8000 }).toEqual(['mailto:assistente@esempio.it']);
});

test('#1727.1 — un collegamento a una scheda nuova da una pagina di Filo arriva alla posta', async ({ app, openTab, testServer }) => {
  await registraPosta(app);
  const page = await openTab('filo://credits/credits.html');
  await page.waitForLoadState('domcontentloaded');
  await page.evaluate((u) => {
    const a = document.createElement('a');
    Object.assign(a, { id: 'scrivi', href: u, target: '_blank', textContent: 'scrivici' });
    a.style.cssText = 'position:fixed;left:20px;top:20px;z-index:99999;font-size:30px;background:#fff';
    document.body.appendChild(a);
  }, versoLaPosta(testServer, 'filo'));
  await page.locator('#scrivi').click();
  await expect.poll(() => posta(app), { timeout: 8000 }).toEqual(['mailto:filo@esempio.it']);
});
