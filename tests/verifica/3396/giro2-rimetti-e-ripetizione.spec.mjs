// #3396 giro 2, dopo il riallineamento: «Rimetti» arrivato da main e la risposta ripetuta tolta da questo lavoro, nello
// stesso turno e nello stesso punto della chat.

import { test, expect } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST, clickConfirm } from '../../helpers/confirm.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';
import { cartellaInCasa, togliCartella } from '../../helpers/percorsi.mjs';
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

test.skip(process.platform !== 'linux', 'il cestino di Windows e del Mac di chi lancia le prove non si tocca');

const cestino = join(process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share'), 'Trash');
const chiama = (id, name, args, text = '') => ({ text, toolCalls: [{ id, name, arguments: JSON.stringify(args) }] });

test('cancella e rimetti in chat, con la risposta scritta due volte: una volta sola, e «Rimetti» funziona', async ({ app }) => {
  test.setTimeout(90_000);
  const dir = cartellaInCasa('filo-3396-');
  const nome = `ricevuta ${Date.now()}.txt`;
  const file = join(dir, nome);
  writeFileSync(file, 'ricevuta');
  const page = await home(app);
  const LUNGA = 'La ricevuta della palestra era doppia, quindi ho tolto la copia vecchia e ho tenuto quella di marzo. '
    + 'Se un giorno ti serve la ritrovi nel cestino, e la puoi rimettere al suo posto quando vuoi, anche chiedendolo a me.';
  try {
    await modelloFinto(app, [chiama('e1', 'ELIMINA_FILE', { percorsi: [file] }, LUNGA), { text: `${LUNGA} Fatto.`, parolaMs: 15 }]);
    await chiedi(page, 'cancella la ricevuta doppia');
    await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 15_000 });
    await clickConfirm(page, 'ok');
    await expect.poll(() => existsSync(file), { timeout: 15_000 }).toBe(false);
    const bolle = page.locator('.dash-bubble-filo');
    await expect(bolle.last()).toContainText('Fatto.', { timeout: 15_000 });
    const tutto = (await bolle.allTextContents()).join('\n');
    expect(tutto.split('era doppia').length - 1).toBe(1);
    const rimetti = page.locator('.dash-action-btn', { hasText: /^↺ Rimetti$/ });
    await expect(rimetti).toHaveCount(1);
    await rimetti.click();
    await expect.poll(() => existsSync(file), { timeout: 10_000 }).toBe(true);
    await expect(page.locator('.dash-action-btn', { hasText: '↺ Rimesso al suo posto' })).toBeDisabled();
  } finally {
    await ripristina(app);
    rmSync(join(cestino, 'files', nome), { force: true });
    rmSync(join(cestino, 'info', `${nome}.trashinfo`), { force: true });
    togliCartella(dir);
  }
});
