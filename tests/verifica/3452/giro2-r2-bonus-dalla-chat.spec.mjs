// r2: dalla chat, una modifica del cerca bonus che non cambia niente non chiede un sì e non dice «Cambiato».
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';
import { prepara } from './aiuto.mjs';

test('r2 «solo i bonus per i figli» dalla chat: niente conferma per un cambio che non succede, e il modello lo sa', async ({ app }) => {
  test.setTimeout(60_000);
  await prepara(app);
  const casa = await home(app);
  await modelloFinto(app, [
    { text: '', toolCalls: [{ id: 'c1', name: 'promemoria', arguments: JSON.stringify({ azione: 'ricorrente', operazione: 'modifica', etichetta: 'bonus', testo: 'Cerca solo quelli per i figli.' }) }] },
    { text: 'Ho guardato.' },
  ]);
  await chiedi(casa, 'cambia il cerca bonus: solo quelli per i figli');
  await expect(casa.locator('.dash-bubble', { hasText: 'Ho guardato.' }).first()).toBeVisible({ timeout: 20_000 });
  const esito = await app.evaluate(() => globalThis.__chatFinta_calls.at(-1).filter((m) => m.role === 'tool').map((m) => m.content).join('\n'));
  expect(esito).not.toContain('In attesa della conferma');
  await expect(casa.locator('.dash-bubble-filo .dash-action-btn', { hasText: 'Cambiare il compito' })).toHaveCount(0);
});
