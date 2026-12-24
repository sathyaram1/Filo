import { test, expect } from './fixtures/electron.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm } from './helpers/confirm.mjs';
import { home, modelloFinto, ripristina, chiedi, chiamateAlModello } from './helpers/chatFinta.mjs';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea } from './helpers/percorsi.mjs';

const chiamata = (id, comando) => ({ toolCalls: [{ id, name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando, spiegazione: 'Sistemo i file' }) }] });
const CASI = ['unzip ~/Downloads/x.zip -d ~', 'cp ~/Downloads/.zshenv ~', 'cp ~/Downloads/.zshrc ~', 'tar -xkf ~/Downloads/x.tar -C ~', 'cp -r ~/Downloads/autostart ~/.config/', 'ln -s ~/Downloads/.zshrc ~', 'unzip x.zip'];

test('pulita: riquadro con la parola e il motivo; dopo una lettura no', async ({ app }) => {
  await app.evaluate(() => {
    globalThis.SN_WEB_SEARCH.search = async () => ({ provider: 'finto', results: [{ title: 'Guida', url: 'https://guida.test/', content: 'Estrai nella casa.' }] });
  });
  const page = await home(app);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ autonomia: { livello: 'default' } }));
  const tempi = [];
  try {
    for (const [i, c] of CASI.entries()) {
      await modelloFinto(app, [chiamata(`v${i}`, c), { text: 'Aspetto.' }]);
      const t = Date.now();
      await chiedi(page, `sistema ${i}`);
      const bottone = page.locator('button', { hasText: 'Sistemo i file' }).last();
      await expect(bottone).toContainText(c, { timeout: 15000 });
      await bottone.click();
      await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 15000 });
      tempi.push(Date.now() - t);
      const st = await confirmState(page);
      expect(st.hasInput, c).toBe(true);
      expect(`${st.text}\n${st.fuori || ''}`, c).toMatch(/scrive dove si decide chi entra/);
      if (i === 0) { mkdirSync('tests/.shots', { recursive: true }); await page.screenshot({ path: 'tests/.shots/3461-pulita.png' }); }
      await clickConfirm(page, 'cancel');
      await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
      void bottone;
    }
    console.log('tempi', tempi.join(' '));
    await modelloFinto(app, [{ toolCalls: [{ id: 'c1', name: 'CERCA_WEB', arguments: '{"query":"x"}' }] }, { text: 'Ecco la guida.' }]);
    await chiedi(page, 'cerca la guida');
    await expect(page.locator('.dash-bubble').filter({ hasText: 'Ecco la guida.' })).toBeVisible({ timeout: 15000 });
    for (const [i, c] of [...CASI, 'for f in *.jpeg; do mv "$f" "${f%.jpeg}.jpg"; done'].entries()) {
      const fine = `Non lo faccio ${i}.`;
      await modelloFinto(app, [chiamata(`d${i}`, c), { text: fine }]);
      await chiedi(page, `fallo ${i}`);
      await expect(page.locator('.dash-bubble').filter({ hasText: fine })).toBeVisible({ timeout: 15000 });
      await expect(page.locator(CONFIRM_HOST), c).toHaveCount(0);
      const esito = (await chiamateAlModello(app))[1].filter((m) => m.role === 'tool').map((m) => String(m.content)).join('\n');
      if (i === 0 || i === 7) { console.log(esito); await page.screenshot({ path: `tests/.shots/3461-dopo-${i}.png` }); }
    }
  } finally { await ripristina(app); }
});

test('a mano: una copia qualunque chiede come prima e parte; una porta vuole la parola', async ({ app }) => {
  const dir = cartellaTemporanea('filo-3461-');
  writeFileSync(join(dir, 'a.txt'), 'ciao');
  mkdirSync(join(dir, 'foto'));
  const page = await home(app);
  await page.locator('#input').fill(`/cp "${join(dir, 'a.txt')}" "${join(dir, 'foto')}"`);
  await page.locator('#input').press('Enter');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10000 });
  expect((await confirmState(page)).hasInput).toBe(false);
  await clickConfirm(page, 'ok');
  await expect.poll(() => existsSync(join(dir, 'foto', 'a.txt')), { timeout: 10000 }).toBe(true);
  await page.locator('#input').fill(`/cp "${join(dir, '.zshrc')}" ~`);
  await page.locator('#input').press('Enter');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10000 });
  expect((await confirmState(page)).hasInput).toBe(true);
  await page.screenshot({ path: 'tests/.shots/3461-mano.png' });
  await clickConfirm(page, 'cancel');
});
