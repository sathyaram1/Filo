import { test } from './fixtures/electron.mjs';

test('debug', async ({ openTab }) => {
  const altro = await openTab('filo://options/altro.html');
  const errori = [];
  altro.on('pageerror', (e) => errori.push(String(e)));
  altro.on('console', (m) => { if (m.type() === 'error') errori.push(m.text()); });
  await altro.reload();
  await new Promise((r) => setTimeout(r, 2000));
  console.log('ERRORI', JSON.stringify(errori));
  console.log('RIGHE', await altro.locator('#shortcutsList li').count());
});
