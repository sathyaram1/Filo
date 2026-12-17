// Verifica #1832 giro 2 — porte del rilievo del giro 1 riprovate: la pulizia delle schede non chiude una scheda con testo
// non inviato (#824) dopo un gesto che prepara lo strato dei riquadri (selezione, tasto destro, «Incolla» di Filo).

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

async function apriEsatta(app, shell, url) {
  await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  let page = null;
  await expect.poll(() => {
    page = app.windows().find((w) => { try { return w.url() === url; } catch (_) { return false; } });
    return !!page;
  }, { timeout: 10_000 }).toBe(true);
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
  return page;
}

const moduloDi = (shell, title) => shell.evaluate(async (t) => {
  const s = await window.filoShell.tabs.snapshot();
  const tab = s.tabs.find((x) => x.title === t);
  return tab ? tab.formDirty : null;
}, title);
const titoliAperti = (shell) => shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).tabs.map((t) => t.title));

async function pulisciTutto(app, shell, testServer) {
  await apriEsatta(app, shell, testServer.html('<!doctype html><title>Altra</title><p>altra pagina'));
  return app.evaluate(async ({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    globalThis.SN_TAB_TRIAGE_DECIDE = async ({ tabs }) => ({
      decisions: tabs.map((t, i) => ({ i, action: 'archive', reason: 'pulizia' })),
    });
    return win._filoTabs.runAutoTriage({ trigger: 'manual' });
  });
}

const NOTA = (titolo) => `<!doctype html><html><head><title>${titolo}</title></head><body style="padding:30px;font:16px sans-serif">`
  + '<p id="p">Una frase da selezionare sulla pagina.</p><textarea id="t" style="width:300px;height:80px"></textarea></body></html>';

test('testo scritto, poi una parola selezionata col mouse: la pulizia lascia aperta la scheda', async ({ app, shell, testServer }) => {
  const p = await apriEsatta(app, shell, testServer.html(NOTA('Scritta')));
  await p.locator('#t').click();
  await p.keyboard.type('Risposta lunga non ancora inviata');
  await expect.poll(() => moduloDi(shell, 'Scritta'), { timeout: 8_000 }).toBe(true);
  await p.locator('#p').dblclick();
  await p.waitForTimeout(1500);
  await pulisciTutto(app, shell, testServer);
  expect(await titoliAperti(shell)).toContain('Scritta');
});

test('testo scritto, poi il tasto destro nella casella e Esc: la pulizia lascia aperta la scheda', async ({ app, shell, testServer }) => {
  const p = await apriEsatta(app, shell, testServer.html(NOTA('Destro')));
  await p.locator('#t').click();
  await p.keyboard.type('Risposta lunga non ancora inviata');
  await expect.poll(() => moduloDi(shell, 'Destro'), { timeout: 8_000 }).toBe(true);
  await p.locator('#t').click({ button: 'right' });
  await expect(menuDi(p).locator('.sn-menu')).toBeVisible();
  await p.keyboard.press('Escape');
  await p.waitForTimeout(1500);
  await pulisciTutto(app, shell, testServer);
  expect(await titoliAperti(shell)).toContain('Destro');
  expect(await moduloDi(shell, 'Destro')).toBe(true);
});

test('una bozza messa con «Incolla» del tasto destro: la pulizia lascia aperta la scheda', async ({ app, shell, testServer }) => {
  const TESTO = 'Risposta preparata altrove e incollata con Filo';
  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), TESTO);
  const p = await apriEsatta(app, shell, testServer.html(NOTA('Incollata')));
  await p.locator('#t').click();
  await p.locator('#t').click({ button: 'right' });
  await expect(menuDi(p).locator('.sn-menu')).toBeVisible();
  await menuDi(p).locator('.sn-menu').getByText('Incolla', { exact: true }).first().click();
  await expect(p.locator('#t')).toHaveValue(TESTO);
  await expect.poll(() => moduloDi(shell, 'Incollata'), { timeout: 8_000 }).toBe(true);
  await p.waitForTimeout(1500);
  await pulisciTutto(app, shell, testServer);
  expect(await titoliAperti(shell)).toContain('Incollata');
});

test('tasto destro più volte di fila sulla casella con la bozza, poi la pulizia: la scheda resta aperta', async ({ app, shell, testServer }) => {
  const p = await apriEsatta(app, shell, testServer.html(NOTA('Ripetuta')));
  await p.locator('#t').click();
  await p.keyboard.type('Bozza che non deve perdersi');
  await expect.poll(() => moduloDi(shell, 'Ripetuta'), { timeout: 8_000 }).toBe(true);
  for (let i = 0; i < 3; i++) {
    await p.locator(i % 2 ? '#p' : '#t').click({ button: 'right' });
    await expect(menuDi(p).locator('.sn-menu')).toBeVisible();
    await p.keyboard.press('Escape');
  }
  await p.waitForTimeout(1500);
  await pulisciTutto(app, shell, testServer);
  expect(await titoliAperti(shell)).toContain('Ripetuta');
});
