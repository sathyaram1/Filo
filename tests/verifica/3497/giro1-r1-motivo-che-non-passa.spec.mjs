// #3497 giro 1, r1: l'immagine che non parte per una scelta che non può funzionare. L'utente deve leggere il motivo e
// dove si rimedia, com'era prima, non «non sono riuscito a disegnarla» con un «Riprova» che torna sempre uguale.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { accendi } from './finto.mjs';

let f;
test.beforeAll(async () => { f = await accendi(); });
test.beforeEach(() => { f.nuovo(); });
test.afterAll(() => f.spegni());

const DOVE = /Opzioni|Preferenze|chiave/;
async function chiedeE(app, impostazioni) {
  await f.prepara(app, impostazioni);
  const h = await home(app);
  await chiedi(h, 'disegnami un gatto');
  const bolla = h.locator('.dash-bubble-filo').last();
  await expect(bolla).toContainText('Niente disegno: ', { timeout: 30_000 });
  return { h, bolla };
}

test('r1 coi crediti e un modello di OpenAI scelto per le immagini si legge perché non va e dove si cambia', async ({ app }) => {
  test.setTimeout(90_000);
  const { bolla } = await chiedeE(app, { modelliScelti: { image_gen: 'openai/gpt-image-2' } });
  await expect(bolla).toContainText(DOVE);
});

test('r1 con la chiave propria e un modello di Google, che Filo esclude, si legge perché non va e dove si cambia', async ({ app }) => {
  test.setTimeout(90_000);
  const { bolla } = await chiedeE(app, { apiKeys: { openrouter: 'sk-or-v1-mia' }, modelliScelti: { image_gen: 'google/gemini-nano-banana-3' } });
  await expect(bolla).toContainText(DOVE);
});
