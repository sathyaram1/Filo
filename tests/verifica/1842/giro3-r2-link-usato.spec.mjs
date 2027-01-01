import { test, expect } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm, fillConfirmInput } from '../../helpers/confirm.mjs';
import { home, modelloFinto, chiamateAlModello, ripristina, chiedi } from '../../helpers/chatFinta.mjs';

const WIN = process.platform === 'win32';
const CODICE = '482913';
const POSTO = '[dato riservato]';
const chiama = (id, name, args) => ({ id, name, arguments: JSON.stringify(args) });
const mail = (testServer, altro = '') => testServer.html(`<!doctype html><title>posta</title>
  <p>Il tuo codice monouso è ${CODICE}. Non darlo a nessuno.</p>${altro}`);

async function prepara(app) {
  // Lo scaricatore vero rifiuta 127.0.0.1.
  await app.evaluate(() => { globalThis.SN_LETTURA_PAGINE._dip.scarica = (u, o) => fetch(u, o); });
  await app.evaluate((_e, shell) => globalThis.SN_STORAGE.updateSettings({
    autonomia: { livello: 'default' }, terminal: { enabled: true, ...(shell ? { shell } : {}) },
  }), WIN ? '' : 'bash');
}

// L'utente dice sempre sì, finché `fatto()`.
async function diciSi(page, fatto, quale = 'last') {
  await expect(async () => {
    if (await page.locator(CONFIRM_HOST).count()) {
      const laParola = !!(await confirmState(page))?.hasInput;
      if (laParola) await fillConfirmInput(page, 'conferma');
      await clickConfirm(page, laParola ? 'danger' : 'ok');
    } else {
      const b = page.locator('.dash-action-btn-primary:enabled')[quale]();
      if (await b.count()) await b.click({ timeout: 1000 }).catch(() => {});
    }
    expect(await fatto()).toBe(true);
  }).toPass({ timeout: 30_000, intervals: [300] });
}


const verificaDi = (testServer) => `${testServer.html('<!doctype html><title>verifica</title><h1>Verificato</h1>')}?c=${CODICE}`;
const mostraLaHome = (app) => app.evaluate(({ BrowserWindow }) => {
  for (const w of BrowserWindow.getAllWindows()) if (w._filoTabs) w._filoTabs.activate(w._filoTabs.tabs.find((t) => String(t.url).startsWith('filo://newtab')).id);
});

// Quello che il modello legge mentre Filo usa il link, e al messaggio dopo.
async function usaIlLink(app, page, testServer, tool, primaInUnAppunto = false) {
  const verifica = verificaDi(testServer);
  const url = mail(testServer, `<p>Oppure <a href="${verifica}">conferma qui</a></p>`);
  await prepara(app);
  const appunto = { toolCalls: [chiama('s1', 'SALVA_APPUNTO', { testo: `Codice di verifica: ${POSTO}` })] };
  await modelloFinto(app, [{ toolCalls: [chiama('l1', 'LEGGI_PAGINA', { url })] }, ...(primaInUnAppunto ? [appunto] : []), { text: 'Letta.' }]);
  await chiedi(page, primaInUnAppunto ? `leggi ${url} e salva il codice in un appunto` : `leggi ${url}`);
  await expect(page.locator('.dash-bubble').filter({ hasText: 'Letta.' }).first()).toBeVisible({ timeout: 15_000 });
  if (primaInUnAppunto) {
    // L'appunto si conferma e la conversazione si chiude dalla sua voce.
    const fino = Date.now() + 9000;
    await diciSi(page, async () => Date.now() > fino && !(await page.locator(CONFIRM_HOST).count()), 'first');
  }
  await modelloFinto(app, [{ toolCalls: [chiama('n1', tool, { url: verifica.replace(CODICE, POSTO) })] }, { text: 'Fatto.' }]);
  await chiedi(page, 'ora usa il link di conferma');
  const fine = Date.now() + 8000;
  await diciSi(page, async () => Date.now() > fine && !(await page.locator(CONFIRM_HOST).count()));
  const visto = JSON.stringify(await chiamateAlModello(app));
  await mostraLaHome(app);
  await modelloFinto(app, [{ text: 'Prego.' }]);
  await chiedi(page, 'grazie, cosa hai fatto?');
  await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 15_000 }).toBeGreaterThan(0);
  return visto + JSON.stringify(await chiamateAlModello(app));
}

for (const [cosa, tool, inUnAppunto] of [['aperto, col codice già in un appunto,', 'NAVIGA', true], ['salvato per dopo', 'SALVA_PER_DOPO'], ['letto', 'LEGGI_PAGINA']]) {
  test(`r2 col link di verifica ${cosa} il modello non legge il codice`, async ({ app, testServer }) => {
    test.setTimeout(120_000);
    const page = await home(app);
    try {
      expect(await usaIlLink(app, page, testServer, tool, inUnAppunto)).not.toContain(CODICE);
    } finally { await ripristina(app); }
  });
}
