// Verifica #2117, giro 3, rilievo 2: gli errori che Filo aggiunge da sé al feedback si vedono nella riga ripiegata, ma
// chi ci trova l'indirizzo di una pagina privata deve poterli togliere e mandare il feedback lo stesso, con la versione.
// Il gesto non è fissato: un comando nella riga aperta o nel suo tasto destro. Finta è solo la rete.

import { test, expect } from '../../fixtures/electron.mjs';
import { nelMondoDiFilo, paginaDelloStrato } from '../../helpers/riquadri.mjs';

const PAGINA = `<!doctype html><html><head><meta charset="utf-8"><title>Pagina rotta</title></head><body>
  <h1>Pagina</h1><script>console.error('errore con dentro https://banca.example/conto?iban=IT60X0542811101000000123456');</script></body></html>`;
const TOGLI = /(non (mandare|allegare|inviare)|togli|escludi|rimuovi|senza)[^\n]{0,30}errori/i;

async function cerca(app, strato) {
  const nelRiquadro = strato.getByText(TOGLI).filter({ visible: true });
  if (await nelRiquadro.count()) return nelRiquadro.first();
  for (const w of app.windows()) {
    const l = w.getByText(TOGLI).filter({ visible: true });
    try { if (await l.count()) return l.first(); } catch (_) {}
  }
  return null;
}

test('r2 dal riquadro si tolgono gli errori allegati da sé e il feedback parte con la sola versione', async ({ app, openTab, testServer }) => {
  await app.evaluate(() => {
    globalThis.__rete = [];
    globalThis.SN_FEEDBACK.submit = async (p) => { globalThis.__rete.push(p); return { id: 'fb-1', seq: 1, failed: [] }; };
  });
  const page = await testServer.openReady(openTab, PAGINA);
  await nelMondoDiFilo(app, page, () => globalThis.SN_FEEDBACK_UI.open());
  const strato = await paginaDelloStrato(app, page);
  const riga = strato.locator('.sn-fb-diagnosi');
  await expect(riga.locator('summary')).toHaveText(/errori? recent/, { timeout: 10_000 });
  await riga.locator('summary').click();
  await expect(riga.locator('pre')).toContainText('banca.example');

  let comando = await cerca(app, strato);
  if (!comando) {
    await riga.locator('summary').click({ button: 'right' });
    await expect.poll(async () => !!(await cerca(app, strato)), { timeout: 3_000 }).toBe(true).catch(() => {});
    comando = await cerca(app, strato);
  }
  expect(comando, 'nessun modo di togliere gli errori dal feedback: né nella riga aperta né nel suo tasto destro').not.toBeNull();
  await comando.click();

  await strato.locator('.sn-fb-text').fill('Il pulsante non risponde');
  await strato.locator('.sn-fb-send').click();
  await expect.poll(() => app.evaluate(() => globalThis.__rete.length), { timeout: 15_000 }).toBe(1);
  const partito = await app.evaluate(() => globalThis.__rete[0]);
  expect(partito.text).toBe('Il pulsante non risponde');
  expect(partito.diagnosi, 'la versione deve partire comunque').toMatch(/^Filo /);
  expect(partito.diagnosi, 'gli errori tolti sono partiti lo stesso').not.toContain('banca.example');
});
