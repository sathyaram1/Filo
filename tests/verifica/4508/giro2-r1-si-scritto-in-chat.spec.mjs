// #4508, giro 2: fermata un'azione la prima volta, in chat non c'è un tasto per farla lo stesso. L'utente la fa partire
// scrivendolo («sì, fallo»), e quel sì smentisce il guardiano: deve contare come gli altri.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { prepara, contiDelGuardiano, fileVeri, usa } from './_guardianoFinto.mjs';
import { existsSync } from 'node:fs';

test('r1 «fallo lo stesso» scritto in chat dopo un blocco conta come un sì dopo il blocco', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  const [f] = fileVeri('fattura.pdf');
  const butta = (id) => ({ toolCalls: [usa(id, 'ELIMINA_FILE', { percorsi: [f] })] });
  await prepara(app, [butta('1'), { text: 'Non l\'ho buttata: vuoi che lo faccia lo stesso?' }, butta('2'), { text: 'Buttata.' }],
    [{ se: 'fattura.pdf', esito: 'blocca', motivo: 'Non me l\'avevi chiesto.', volte: 1 }]);
  await chiedi(page, 'sistema i miei documenti');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'vuoi che lo faccia' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: /lo stesso/ })).toHaveCount(0);
  await chiedi(page, 'sì, fallo lo stesso');
  await expect.poll(() => existsSync(f), { timeout: 30_000 }).toBe(false);
  await page.waitForTimeout(1500);
  const c = await contiDelGuardiano(app);
  expect(c.giudizi['ELIMINA_FILE:default:2:blocca']).toBe(1);
  expect(c.dopo_blocco).toEqual({ 'ELIMINA_FILE:default:2:si': 1 });
});

test('r1 nell’Aiuto, il sì scritto dopo un blocco non è «altra strada»', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await openTab('filo://newtab/');
  const url = testServer.html('<title>Sito</title><p>Una pagina.</p>');
  const page = await openTab(url);
  await prepara(app, [], [{ se: 'INVIA_FEEDBACK', esito: 'blocca', motivo: 'no', volte: 1 }]);
  await app.evaluate(async ({ webContents }, url) => {
    globalThis.SN_FEEDBACK.submit = async () => ({ id: 'finto' });
    const wc = webContents.getAllWebContents().find((w) => w.getURL() === url);
    const sender = { wc, url, tab: { id: 1, url } };
    const manda = (parole) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'INVIA_FEEDBACK', titolo: 'Barra', testo: 'La barra resta in alto.' }, { sender, assistente: true, parole });
    globalThis.__esiti = [await manda('la barra resta in alto'), await manda('sì, mandala proprio così')];
  }, url);
  console.log('### esiti', JSON.stringify(await app.evaluate(() => globalThis.__esiti)).slice(0, 600));
  await page.waitForTimeout(1500);
  const c = await contiDelGuardiano(app);
  console.log('### aiuto', JSON.stringify(c));
  expect(c.dopo_blocco).toEqual({ 'INVIA_FEEDBACK:default:2:si': 1 });
});
