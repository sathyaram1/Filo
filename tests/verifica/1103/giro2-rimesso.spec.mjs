import { test, expect } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST, clickConfirm } from '../../helpers/confirm.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';
import { cartellaInCasa, togliCartella } from '../../helpers/percorsi.mjs';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const chiama = (id, name, args) => ({ id, name, arguments: JSON.stringify(args) });

test('la riga «Rimesso al suo posto» ha il disegno, dal vivo e nella chat riaperta', async ({ app }) => {
  test.setTimeout(90_000);
  const dir = cartellaInCasa('filo-rimetti-');
  const file = join(dir, `contratto ${Date.now()}.txt`);
  writeFileSync(file, 'contratto');
  const page = await home(app);
  try {
    await modelloFinto(app, [{ toolCalls: [chiama('e1', 'ELIMINA_FILE', { percorsi: [file] })] }, { text: 'Fatto.' }]);
    await chiedi(page, 'cancella il contratto');
    await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 15_000 });
    await clickConfirm(page, 'ok');
    await expect.poll(() => existsSync(file), { timeout: 15_000 }).toBe(false);
    await modelloFinto(app, [
      { toolCalls: [chiama('r1', 'RIMETTI_FILE', {}), chiama('t1', 'LEGGI_DOCUMENTO', { id: 'non-esiste' })] },
      { text: 'Rimesso tutto.' },
    ]);
    await chiedi(page, 'rimettilo dov\'era');
    await expect.poll(() => existsSync(file), { timeout: 15_000 }).toBe(true);
    await expect(page.locator('.dash-bubble').last()).toContainText('Rimesso tutto.', { timeout: 15_000 });
    const guarda = async (nome) => {
      const blocco = page.locator('.dash-activity').last();
      await blocco.locator('.dash-activity-head').click();
      const seg = blocco.locator('.dash-activity-seg-head', { hasText: '2 azioni' });
      if (await seg.count()) await seg.click();
      const righe = blocco.locator('.dash-activity-row');
      await expect(righe.first()).toBeVisible();
      await page.waitForTimeout(1000);
      await page.screenshot({ path: `tests/.shots/1103-g2-${nome}.png` });
      const viste = await righe.evaluateAll((els) => els.map((e) => {
        const i = e.querySelector('.dash-activity-row-icon');
        return { testo: e.innerText, icona: i && i.dataset.icona, segno: i && i.textContent.trim(), svg: !!(i && i.querySelector('svg')) };
      }));
      console.log(nome, JSON.stringify(viste));
      const r = viste.find((v) => /imesso al suo posto/.test(v.testo));
      expect(r).toMatchObject({ icona: 'restore', segno: '', svg: true });
    };
    await guarda('vivo');
    const id = await app.evaluate(async () => (await globalThis.SN_FILO_CHATS.list())[0].id);
    await app.evaluate((_e, c) => globalThis.SN_CLOSE_FILO_CHAT(c), id);
    await page.goto(`filo://dashboard/dashboard.html?chat=${encodeURIComponent(id)}`);
    await expect(page.locator('.dash-bubble').last()).toContainText('Rimesso tutto.', { timeout: 15_000 });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: 'tests/.shots/1103-g2-riaperta.png' });
    const viste = await page.locator('.dash-activity-row').evaluateAll((els) => els.map((e) => [e.innerText, e.querySelector('.dash-activity-row-icon')?.dataset.icona, !!e.querySelector('svg')]));
    console.log('riaperta', JSON.stringify(viste));
    expect(viste.length).toBeGreaterThan(0);
    expect(viste.every((v) => v[2])).toBe(true);
    expect(JSON.stringify(viste)).toContain('Rimesso al suo posto');
  } finally {
    await ripristina(app);
    togliCartella(dir);
  }
});
