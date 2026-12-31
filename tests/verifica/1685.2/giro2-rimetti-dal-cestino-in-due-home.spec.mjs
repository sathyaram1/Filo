// #1685.2, dopo il riallineamento: la conferma data in un'altra home incontra «Rimetti» dal cestino, arrivato da main.
import { test, expect } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST, clickConfirm } from '../../helpers/confirm.mjs';
import { home, modelloFinto, ripristina, chiedi, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { cartellaInCasa, togliCartella } from '../../helpers/percorsi.mjs';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

test.skip(process.platform !== 'linux', 'il cestino di Windows e del Mac di chi lancia le prove non si tocca');

const cestino = join(process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share'), 'Trash');
const tasto = (page, testo) => page.locator('.dash-bubble-filo .dash-action-btn', { hasText: testo });

for (const primaUnNo of [false, true]) {
  test(`file nel cestino confermato in una home${primaUnNo ? ' dopo un no nell\'altra' : ''}: l'altra ha la ricevuta e «Rimetti», che lo riporta`, async ({ app, shell, openTab }) => {
    test.setTimeout(90_000);
    const dir = cartellaInCasa('filo-due-home-');
    const nome = `bolletta ${Date.now()}.txt`;
    const file = join(dir, nome);
    writeFileSync(file, 'bolletta');
    try {
      await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
      const a = await home(app);
      await modelloFinto(app, [
        { text: 'Lo preparo.', toolCalls: [{ id: 'e1', name: 'ELIMINA_FILE', arguments: JSON.stringify({ percorsi: [file] }) }] },
        { text: 'Aspetto il tuo OK.' }, { text: 'Tolto.' }, { text: 'Doppia.' },
      ]);
      await chiedi(a, 'cancella la bolletta');
      await expect(a.locator(CONFIRM_HOST)).toBeVisible({ timeout: 15_000 });
      await clickConfirm(a, 'cancel');
      await expect(a.locator(CONFIRM_HOST)).toHaveCount(0);
      const b = await openTab('filo://newtab/');
      const inB = b.locator('.dash-bubble-filo .dash-action-btn-primary');
      await expect(inB).toHaveCount(1, { timeout: 10_000 });
      if (primaUnNo) {
        await inB.click();
        await expect(b.locator(CONFIRM_HOST)).toBeVisible({ timeout: 5_000 });
        await clickConfirm(b, 'cancel');
        await expect(b.locator(CONFIRM_HOST)).toHaveCount(0);
      }
      await shell.locator('.tab').first().click();
      const inA = a.locator('.dash-action-btn-primary').last();
      await expect(inA).toBeEnabled();
      await inA.click();
      await expect(a.locator(CONFIRM_HOST)).toBeVisible({ timeout: 5_000 });
      await clickConfirm(a, 'ok');
      await expect.poll(() => existsSync(file), { timeout: 15_000 }).toBe(false);
      await expect(tasto(a, /^↺ Rimetti$/)).toHaveCount(1, { timeout: 10_000 });

      await shell.locator('.tab').nth(1).click();
      await expect(tasto(b, 'Nel cestino')).toBeDisabled({ timeout: 10_000 });
      await expect(tasto(b, /^↺ Rimetti$/)).toHaveCount(1);
      await tasto(b, /^↺ Rimetti$/).click();
      await expect(tasto(b, '↺ Rimesso al suo posto')).toBeDisabled({ timeout: 10_000 });
      expect(readFileSync(file, 'utf8')).toBe('bolletta');
      expect((await chiamateAlModello(app)).length, 'una ripresa sola').toBeLessThanOrEqual(3);
    } finally {
      await ripristina(app);
      rmSync(join(cestino, 'files', nome), { force: true });
      rmSync(join(cestino, 'info', `${nome}.trashinfo`), { force: true });
      togliCartella(dir);
    }
  });
}
