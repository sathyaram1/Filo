// Verifica #3031 giro 1, rilievo 1: chiesto di aprire una conversazione nascosta, la riga dell'azione nella chat dice
// «non trovata» mentre la conversazione c'è ed è solo nascosta.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';

const giorniFa = (g) => new Date(Date.now() - g * 86_400_000).toISOString();

test('r1 aprire una conversazione nascosta: la riga dell’azione dice che è nascosta, non che non c’è', async ({ app }) => {
  test.setTimeout(120_000);
  await app.evaluate(async (_e, ts) => {
    const T = globalThis.SN_FILO_EVENTI.TIPI;
    const passo = (k) => new Date(Date.parse(ts) + k * 1000).toISOString();
    await globalThis.SN_IL_FILO.transazione(async (t) => {
      await t.scrivi([
        t.evento(T.CHAT_APERTA, { chat: 'c-segreta' }, { autore: 'utente', ts: passo(0) }),
        t.evento(T.MESSAGGIO, { chat: 'c-segreta', msg: { role: 'user', text: 'Una ricetta di famiglia' } }, { autore: 'utente', ts: passo(1) }),
        t.evento(T.CHAT_NASCOSTA, { chat: 'c-segreta', nascosta: true }, { autore: 'utente', ts: passo(2) }),
      ]);
    });
  }, giorniFa(5));
  const page = await home(app);
  await modelloFinto(app, [
    { toolCalls: [{ id: 'v1', name: 'filo', arguments: JSON.stringify({ azione: 'vai', id: 'c-segreta' }) }] },
    { text: 'Va bene.' },
  ]);
  await chiedi(page, 'portami alla conversazione sulla ricetta di famiglia');
  await expect(page.getByText('Va bene.')).toHaveCount(1, { timeout: 15_000 });
  await page.getByRole('button', { name: /Come ha lavorato/ }).click();
  await expect(page.getByText(/conversazione/i).first()).toBeVisible({ timeout: 5_000 });
  await expect(page.getByText(/nascost/i).first()).toBeVisible({ timeout: 5_000 });
  await expect(page.getByText('Conversazione non trovata nel filo')).toHaveCount(0);
});
