// #1909.2, giro 1: un file e la cartella che lo conteneva, tutti e due nel cestino, tornano com'erano: una cartella sola.
import { test, expect } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST, clickConfirm } from '../../helpers/confirm.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';
import { cartellaInCasa, togliCartella } from '../../helpers/percorsi.mjs';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

test.skip(process.platform !== 'linux', 'il cestino di Windows e del Mac di chi lancia le prove non si tocca');

const tasto = (page, testo) => page.locator('.dash-bubble-filo .dash-action-btn', { hasText: testo });
const albero = (d) => readdirSync(d, { recursive: true }).map(String).sort();
const COME_PRIMA = ['foto', join('foto', 'a.txt'), join('foto', 'b.txt')];

function prepara() {
  const dir = cartellaInCasa('filo-verifica-');
  const foto = join(dir, 'foto');
  mkdirSync(foto);
  writeFileSync(join(foto, 'a.txt'), 'a');
  writeFileSync(join(foto, 'b.txt'), 'b');
  return { dir, foto };
}
async function cancella(app, page, frase, percorsi, tasti) {
  await modelloFinto(app, [{ toolCalls: [{ id: 'e1', name: 'ELIMINA_FILE', arguments: JSON.stringify({ percorsi }) }] }, { text: `Fatto: ${frase}.` }]);
  await chiedi(page, frase);
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 15_000 });
  await clickConfirm(page, 'ok');
  await expect(tasto(page, /^↺ Rimetti$/)).toHaveCount(tasti, { timeout: 10_000 });
  await expect(page.locator('.dash-bubble-filo', { hasText: `Fatto: ${frase}.` })).toBeVisible({ timeout: 15_000 });
}

test('r1 file e cartella cancellati insieme: «Rimetti» ridà la cartella intera', async ({ app }) => {
  test.setTimeout(90_000);
  const { dir, foto } = prepara();
  const page = await home(app);
  try {
    await cancella(app, page, 'cancella a e la cartella foto', [join(foto, 'a.txt'), foto], 1);
    await tasto(page, /^↺ Rimetti$/).click();
    await expect(tasto(page, '↺ Rimess')).toBeDisabled({ timeout: 10_000 });
    expect(albero(dir)).toEqual(COME_PRIMA);
  } finally {
    await ripristina(app);
    togliCartella(dir);
  }
});

test('r1 prima il file, poi la cartella: premuti nell\'ordine in cui stanno in chat, ridanno la cartella intera', async ({ app }) => {
  test.setTimeout(90_000);
  const { dir, foto } = prepara();
  const page = await home(app);
  try {
    await cancella(app, page, 'cancella a', [join(foto, 'a.txt')], 1);
    await cancella(app, page, 'cancella la cartella foto', [foto], 2);
    await tasto(page, /^↺ Rimetti$/).first().click();
    await expect(tasto(page, '↺ Rimess')).toHaveCount(1, { timeout: 10_000 });
    await tasto(page, /^↺ Rimetti$/).first().click();
    await expect(tasto(page, '↺ Rimess')).toHaveCount(2, { timeout: 10_000 });
    expect(albero(dir)).toEqual(COME_PRIMA);
  } finally {
    await ripristina(app);
    togliCartella(dir);
  }
});
