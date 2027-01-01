// #4023 — col puntatore sul «+» o nello spazio vuoto alla sua destra si scrive lì, e Invio apre una scheda nuova col
// sito inteso (anche scritto male) o con la domanda in chat; chi sta scrivendo in un campo della pagina tiene le lettere.

import { test, expect } from './fixtures/electron.mjs';
import { batti, tastieraAllaPagina } from './helpers/barraIndirizzo.mjs';
import { impostazioni } from './helpers/cassaforte.mjs';
import { home, modelloFinto, chiamateAlModello, ripristina } from './helpers/chatFinta.mjs';

test.use({ riservaNuovaScheda: true });

const pagina = (corpo = '') => `<!doctype html><title>Un articolo</title><body style="height:900px">${corpo}
  <script>window.tasti = ''; addEventListener('keydown', (e) => { window.tasti += e.key; });</script></body>`;

const stato = (app) => app.evaluate(({ BrowserWindow, webContents }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const tm = w._filoTabs;
  const t = tm.tabs.find((x) => x.id === tm.activeId);
  const col = webContents.getFocusedWebContents();
  return {
    schede: tm.tabs.length, attiva: tm.activeId, url: t.url || '',
    tastiera: col === t.view.webContents ? 'pagina' : col === w.webContents ? 'fila' : 'altro',
    attivo: tm.scrivi.attivo,
  };
});
const campo = (shell) => shell.locator('.scrivi-campo');
const dove = (shell) => shell.locator('.scrivi-dove');

async function sopra(shell, sel) {
  const b = await shell.locator(sel).boundingBox();
  await shell.mouse.move(b.x + b.width / 2 - 3, b.y + b.height / 2);
  await shell.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
}

// Il clic di Playwright non porta la tastiera nella vista cliccata, come fa quello vero: la si porta prima.
async function clicNellaFila(app, shell, sel, opzioni) {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs).webContents.focus());
  await shell.locator(sel).click(opzioni);
}
const battiNellaPagina = (app, parola) => app.evaluate(({ BrowserWindow }, p) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  const wc = tm.tabs.find((t) => t.id === tm.activeId).view.webContents;
  for (const keyCode of p) for (const type of ['keyDown', 'char', 'keyUp']) wc.sendInputEvent({ type, keyCode });
}, parola);
const NELLO_SPAZIO = { position: { x: 40, y: 20 } };

test.beforeEach(async ({ app }) => {
  // Nessuna pagina vera dalla rete: i siti intesi si riconoscono dall'indirizzo della scheda.
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs).focus());
});

for (const [nome, sel] of [['sullo spazio', '.scrivi'], ['sul «+»', '#tab-new']]) {
  test(`col puntatore ${nome}, «cla» e Invio aprono Claude in una scheda nuova`, async ({ app, shell, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, pagina());
    await tastieraAllaPagina(app);
    await sopra(shell, sel);
    const prima = await stato(app);
    await batti(app, ['c', 'l', 'a']);
    await expect(campo(shell)).toHaveValue('cla');
    await expect(dove(shell)).toContainText('Claude');
    expect(await page.evaluate(() => window.tasti), 'la pagina non riceve le lettere').toBe('');
    await batti(app, ['Enter']);
    await expect.poll(async () => (await stato(app)).url).toMatch(/claude\.ai/);
    const dopo = await stato(app);
    expect(dopo.schede).toBe(prima.schede + 1);
    await expect(campo(shell)).toHaveValue('');
  });
}

test('un nome scritto male apre il sito giusto, e la pagina di partenza resta', async ({ app, shell, openTab, testServer }) => {
  await testServer.openReady(openTab, pagina());
  await clicNellaFila(app, shell, '.scrivi', NELLO_SPAZIO);
  await batti(app, [...'youtueb']);
  await expect(dove(shell)).toContainText('YouTube');
  await batti(app, ['Enter', 'Enter', 'Enter']);
  await expect.poll(async () => (await stato(app)).url).toMatch(/youtube\.com/);
  expect((await stato(app)).schede).toBe(3);
});

test('una domanda va a Filo nella chat di una scheda nuova', async ({ app, shell, openTab, testServer }) => {
  await testServer.openReady(openTab, pagina());
  await modelloFinto(app, [{ text: 'Due anni.' }]);
  try {
    await tastieraAllaPagina(app);
    await sopra(shell, '.scrivi');
    await batti(app, [...'quanto dura la garanzia'].map((c) => (c === ' ' ? 'Space' : c)));
    await expect(campo(shell)).toHaveValue('quanto dura la garanzia');
    await expect(dove(shell)).toContainText('Chiedi a Filo');
    await batti(app, ['Enter']);
    // Prima la scheda nuova: chiesta subito, `home` darebbe quella dell'avvio.
    await expect.poll(async () => (await stato(app)).schede).toBe(3);
    const casa = await home(app);
    await expect(casa.getByText('Due anni.')).toBeVisible();
    expect(JSON.stringify(await chiamateAlModello(app))).toContain('quanto dura la garanzia');
  } finally { await ripristina(app); }
});

test('chi sta scrivendo in un campo o ha il cursore in una password tiene le lettere, e un clic nello spazio le porta lì', async ({ app, shell, openTab, testServer }) => {
  // Fidato, come dopo «Continua»: l'avviso su una password in http coprirebbe la pagina.
  await impostazioni(app, { security: { safeBrowse: { trustedSites: ['127.0.0.1', 'localhost'] } } });
  const page = await testServer.openReady(openTab, pagina('<input id="t"><input id="p" type="password">'));
  await tastieraAllaPagina(app);
  await page.locator('#t').click();
  await sopra(shell, '.scrivi');
  await battiNellaPagina(app, 'ciao');
  await expect(page.locator('#t')).toHaveValue('ciao');
  await expect(campo(shell)).toHaveValue('');

  await sopra(shell, '.tab.active');
  await page.evaluate(() => document.getElementById('p').focus());
  await sopra(shell, '#tab-new');
  await battiNellaPagina(app, 'seg');
  await expect(page.locator('#p')).toHaveValue('seg');
  await expect(campo(shell)).toHaveValue('');

  // Un'ombra chiusa nasconde il campo a Filo: la password resta alla pagina lo stesso.
  await sopra(shell, '.tab.active');
  await page.evaluate(() => {
    const ombra = document.body.appendChild(document.createElement('div')).attachShadow({ mode: 'closed' });
    ombra.innerHTML = '<input type="password">';
    window.chiusa = ombra.firstChild;
    window.chiusa.focus();
  });
  await sopra(shell, '#tab-new');
  await battiNellaPagina(app, 'seg');
  await expect.poll(() => page.evaluate(() => window.chiusa.value)).toBe('seg');
  await expect(campo(shell)).toHaveValue('');

  // Senza un campo in uso le stesse lettere salgono: è la controprova.
  await page.evaluate(() => window.chiusa.blur());
  await sopra(shell, '.tab.active');
  await sopra(shell, '#tab-new');
  await battiNellaPagina(app, 'x');
  await expect(campo(shell)).toHaveValue('x');

  await clicNellaFila(app, shell, '.scrivi', NELLO_SPAZIO);
  await batti(app, ['g', 'i', 't']);
  await expect(campo(shell)).toHaveValue(/git/);
});

test('dopo un clic sul «+» le lettere battute subito stanno tutte nello spazio, e Invio usa quella scheda', async ({ app, shell, openTab, testServer }) => {
  await testServer.openReady(openTab, pagina());
  await clicNellaFila(app, shell, '#tab-new');
  await batti(app, [...'claude']);
  await expect(campo(shell)).toHaveValue('claude');
  await expect.poll(async () => (await stato(app)).schede).toBe(3);
  await expect(campo(shell)).toHaveValue('claude');
  await batti(app, ['Enter']);
  await expect.poll(async () => (await stato(app)).url).toMatch(/claude\.ai/);
  expect((await stato(app)).schede, 'la home nata dal «+» diventa il sito').toBe(3);
});

test('Esc svuota e ridà la tastiera alla pagina, Ctrl/Cmd+Z riporta il testo', async ({ app, shell, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina());
  await tastieraAllaPagina(app);
  await sopra(shell, '.scrivi');
  await batti(app, [...'mare', 'Escape']);
  await expect(campo(shell)).toHaveValue('');
  await expect.poll(async () => (await stato(app)).tastiera).toBe('pagina');
  await batti(app, [{ k: 'Z', m: [process.platform === 'darwin' ? 'meta' : 'control'] }]);
  await expect(campo(shell)).toHaveValue('mare');
  await batti(app, ['Escape']);
  await expect.poll(async () => (await stato(app)).tastiera).toBe('pagina');
  await batti(app, ['x']);
  await expect.poll(() => page.evaluate(() => window.tasti)).toContain('x');
});
