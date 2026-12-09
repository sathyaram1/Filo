import { test, expect } from './fixtures/electron.mjs';
import { home, ripristina, modelloFinto, chiedi } from './helpers/chatFinta.mjs';
import { confirmText } from './helpers/confirm.mjs';
import { livelloAutonomia } from './helpers/autonomia.mjs';

test('debug', async ({ app }) => {
  await livelloAutonomia(app, 'conservativo');
  await app.evaluate(async () => {
    globalThis.__pcChiamate = [];
    const traccia = (nome, p) => globalThis.__pcChiamate.push([nome, p || {}]);
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async btElenco() { traccia('btElenco'); return { ok: true, acceso: true, dispositivi: [] }; },
      async btCerca() { traccia('btCerca'); return { ok: true, acceso: true, dispositivi: [{ indirizzo: 'AA:BB:CC:DD:EE:01', nome: 'JBL Go 3', le: false }] }; },
      async btAbbina(p) { traccia('btAbbina', p); return { ok: true }; },
      async btCollega(p) { traccia('btCollega', p); return { ok: true, collegato: true }; },
    });
  });
  const page = await home(app);
  await modelloFinto(app, [
    { toolCalls: [{ id: 'a1', name: 'BLUETOOTH', arguments: JSON.stringify({ dispositivo: 'la jbl', abbina: true }) }] },
    { text: 'Abbinata.' },
  ]);
  await chiedi(page, 'abbina la jbl');
  await page.waitForTimeout(8000);
  console.log('CONFIRM', JSON.stringify(await confirmText(page)));
  console.log('CHIAMATE', JSON.stringify(await app.evaluate(() => globalThis.__pcChiamate)));
  console.log('MSG', JSON.stringify(await app.evaluate(() => globalThis.__chatFinta_calls.map((m) => m.slice(-1)))).slice(-2500));
  console.log('BOLLE', JSON.stringify(await page.locator('#bubbles').innerText()).slice(-1500));
  await ripristina(app);
  expect(1).toBe(1);
});
