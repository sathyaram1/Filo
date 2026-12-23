import { test, expect } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST, clickConfirm } from '../../helpers/confirm.mjs';
import { home, modelloFinto, ripristina, chiedi, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { cartellaInCasa, togliCartella } from '../../helpers/percorsi.mjs';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

test.skip(process.platform !== 'linux', 'cestino vero solo qui');
const chiama = (id, name, args) => ({ toolCalls: [{ id, name, arguments: JSON.stringify(args) }] });
const tasto = (page, testo) => page.locator('.dash-bubble-filo .dash-action-btn', { hasText: testo });
const albero = (d) => { try { return readdirSync(d, { recursive: true }).sort(); } catch (_) { return null; } };
async function cancella(app, page, frase, percorsi, quanti = 1) {
  await modelloFinto(app, [chiama('e1', 'ELIMINA_FILE', { percorsi }), { text: 'Fatto.' }]);
  await chiedi(page, frase);
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 15_000 });
  await clickConfirm(page, 'ok');
  await expect(tasto(page, /^↺ Rimetti$/)).toHaveCount(quanti, { timeout: 10_000 });
  await page.waitForTimeout(2500);
}

test('sonda E: stesso posto due volte, poi la cartella; tasti dal primo', async ({ app }) => {
  test.setTimeout(90_000);
  const dir = cartellaInCasa('filo-v-');
  const foto = join(dir, 'foto'); const f = join(foto, 'tesi.txt');
  mkdirSync(foto); writeFileSync(f, 'v1'); writeFileSync(join(foto, 'resto.txt'), 'resto');
  const page = await home(app);
  await cancella(app, page, 'cancella la tesi', [f]);
  writeFileSync(f, 'v2');
  await cancella(app, page, 'cancella anche questa', [f], 2);
  await tasto(page, /^↺ Rimetti$/).first().click();
  await expect.poll(() => existsSync(f)).toBe(true);
  console.log('E primo tasto', readFileSync(f, 'utf8'));
  await cancella(app, page, 'cancella la cartella', [foto], 2);
  await tasto(page, /^↺ Rimetti$/).first().click();
  await expect.poll(() => existsSync(f)).toBe(true);
  console.log('E secondo tasto', readFileSync(f, 'utf8'));
  await tasto(page, /^↺ Rimetti$/).first().click();
  await page.waitForTimeout(1500);
  console.log('E fine', albero(dir), await tasto(page, '↺').allTextContents());
  await page.screenshot({ path: 'tests/.shots/v-rimetti-due.png' });
  await ripristina(app); togliCartella(dir);
});

test('sonda G: comando che copre un file, in chat', async ({ app }) => {
  test.setTimeout(120_000);
  const dir = cartellaInCasa('filo-v-');
  const rel = join(dir, 'relazione.txt');
  writeFileSync(rel, 'mio'); writeFileSync(join(dir, 'b.txt'), 'b');
  const page = await home(app);
  await modelloFinto(app, [chiama('c1', 'ESEGUI_COMANDO', { comando: `cp "${join(dir, 'b.txt')}" "${rel}"`, spiegazione: 'Copio b sulla relazione' }), { text: 'Copiato.' }]);
  await chiedi(page, 'copia b sulla relazione');
  await tasto(page, '▶').click();
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 15_000 });
  await page.screenshot({ path: 'tests/.shots/v-comando-conferma.png' });
  await clickConfirm(page, 'ok');
  await expect.poll(() => { try { return readFileSync(rel, 'utf8'); } catch (_) { return ''; } }).toBe('b');
  await page.waitForTimeout(2500);
  await page.screenshot({ path: 'tests/.shots/v-comando-dopo.png' });
  await modelloFinto(app, [chiama('r1', 'RIMETTI_FILE', {}), { text: 'ok' }]);
  await chiedi(page, 'rimetti quello di prima');
  await page.waitForTimeout(3500);
  await page.screenshot({ path: 'tests/.shots/v-comando-rimesso.png' });
  const c = await chiamateAlModello(app);
  console.log('G vede', JSON.stringify(c[0].slice(-3)).slice(-2500), '\nG esito', JSON.stringify(c.at(-1).slice(-1)));
  console.log('G', albero(dir));
  await ripristina(app); togliCartella(dir);
});
