// #3072, giro 5, r3: in Gestione le voci naturali hanno il nome che si legge nelle Preferenze, e sono quelle del modello in uso.
import { mkdirSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';
import { accendi, spegni, azzera, riga, gestioneDaOwner } from './finto.mjs';

test.beforeAll(accendi);
test.beforeEach(() => azzera());
test.afterAll(spegni);

test('r3 il menu della voce naturale mostra nomi, non sigle, e solo voci che il modello in uso ha', async ({ app, openTab }) => {
  await app.evaluate(() => {
    const D = process.getBuiltinModule('module').createRequire(process.cwd() + '/src/main/main.js')('./services/defaultsStore');
    const vero = D.get;
    D.get = () => { const d = vero(); return { ...d, models: { ...d.models, tts: 'voce-di-prova' }, modelRegistry: { ...d.modelRegistry, 'voce-di-prova': 'hexgrad/kokoro-82m' } }; };
  });
  const page = await gestioneDaOwner(app, openTab);
  const menu = riga(page, 'tts.modelVoice').locator('select');
  await menu.scrollIntoViewIfNeeded();
  const nomi = await menu.locator('option').allInnerTexts();
  mkdirSync('tests/.shots', { recursive: true });
  await page.screenshot({ path: 'tests/.shots/giro5-r3.png' });
  expect(nomi.filter((n) => /^[a-z]{2}_[a-z]+$|Neural$/.test(n)).slice(0, 5)).toEqual([]);
  expect(nomi.join(' ')).toContain('Nicola');
  expect(nomi.length).toBeLessThan(100);
});
