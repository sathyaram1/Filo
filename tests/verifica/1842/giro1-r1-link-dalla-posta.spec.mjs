// #1842 giro 1, r1: il link di verifica della mail letta dalla posta di Gmail si apre, come quello di una pagina letta.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi, modelloFinto, chiamateAlModello, ripristina } from '../../helpers/chatFinta.mjs';
import { paginaGmail } from '../../helpers/fintoGmail.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm, fillConfirmInput } from '../../helpers/confirm.mjs';

const CODICE = '482913';
const POSTO = '[dato riservato]';
const chiama = (id, name, args) => ({ id, name, arguments: JSON.stringify(args) });
const schede = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
  .filter((w) => w._filoTabs).flatMap((w) => w._filoTabs.tabs.map((t) => String(t.url || ''))));

test('r1 il link di verifica della mail letta da Gmail si apre', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  const verifica = `${testServer.html('<!doctype html><title>verifica</title><h1>Verificato</h1>')}?codice=${CODICE}`;
  const mail = {
    id: 'm1', da: 'Example', indirizzo: 'no-reply@example.com', oggetto: 'Conferma il tuo indirizzo', nuovo: true, data: 'ven 3 ott 2026, 10:12', breve: '3 ott',
    testo: `Il tuo codice di verifica è ${CODICE}. Non condividerlo con nessuno. Oppure apri ${verifica} per confermare.`,
  };
  await app.evaluate((_e, o) => { process.env.FILO_GMAIL_ORIGIN = o; }, testServer.origin);
  const gmail = await openTab(testServer.html(paginaGmail({ posta: [mail] })));
  await expect(gmail).toHaveTitle(/Gmail/);
  await shell.evaluate(async () => {
    const s = await window.filoShell.tabs.snapshot();
    await window.filoShell.tabs.activate(s.tabs.find((t) => t.url.startsWith('filo://newtab')).id);
  });
  const page = await home(app);
  try {
    await modelloFinto(app, [
      { toolCalls: [chiama('p1', 'posta', { azione: 'leggi', parole: 'Conferma' })] },
      { toolCalls: [chiama('p2', 'scheda', { azione: 'apri', url: verifica.replace(CODICE, POSTO) })] },
      { text: 'Fatto.' },
    ]);
    await chiedi(page, 'apri il link di verifica nella mail di Example');
    await expect(async () => {
      if (await page.locator(CONFIRM_HOST).count()) {
        const parola = !!(await confirmState(page))?.hasInput;
        if (parola) await fillConfirmInput(page, 'conferma');
        await clickConfirm(page, parola ? 'danger' : 'ok');
      } else {
        const b = page.locator('.dash-action-btn-primary:enabled').first();
        if (await b.count()) await b.click({ timeout: 1000 }).catch(() => {});
      }
      // La terza chiamata parte prima che il riquadro compaia: il sì si preme finché la scheda si apre.
      expect((await schede(app)).includes(verifica)).toBe(true);
    }).toPass({ timeout: 45_000, intervals: [300] });
    const visto = JSON.stringify((await chiamateAlModello(app))[2]);
    expect(visto, 'la mail è arrivata col segnaposto').toContain(POSTO);
    await expect.poll(async () => (await schede(app)).includes(verifica), { timeout: 10_000, message: visto.slice(-1500) }).toBe(true);
  } finally {
    await ripristina(app);
  }
});
