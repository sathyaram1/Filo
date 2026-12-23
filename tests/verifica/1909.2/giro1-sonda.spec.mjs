import { test, expect } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST, clickConfirm } from '../../helpers/confirm.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';
import { cartellaInCasa, togliCartella } from '../../helpers/percorsi.mjs';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

test.skip(process.platform !== 'linux', 'cestino vero solo qui');
const cestino = join(process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share'), 'Trash');
const chiama = (id, name, args) => ({ toolCalls: [{ id, name, arguments: JSON.stringify(args) }] });
const tasto = (page, testo) => page.locator('.dash-bubble-filo .dash-action-btn', { hasText: testo });
const albero = (d) => { try { return readdirSync(d, { recursive: true }).sort(); } catch (_) { return null; } };
async function cancella(page, frase, quanti = 1) {
  await chiedi(page, frase);
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 15_000 });
  await clickConfirm(page, 'ok');
  await expect(tasto(page, /^↺ Rimetti$/)).toHaveCount(quanti, { timeout: 10_000 });
}

test('sonda C: nomi strani, cartella, doppio clic, cartella madre sparita', async ({ app }) => {
  test.setTimeout(90_000);
  const dir = cartellaInCasa('filo-v-');
  mkdirSync(join(dir, 'sub'));
  const nomi = ['100% <b>sicuro<b> #1 è 😀.txt', "l'altro \"file\".txt", 'x'.repeat(200) + '.txt', 'senza-estensione'];
  const file = nomi.map((n) => join(dir, 'sub', n));
  file.forEach((f) => writeFileSync(f, f));
  mkdirSync(join(dir, 'cart.v2')); writeFileSync(join(dir, 'cart.v2', 'z'), 'z');
  const page = await home(app);
  await modelloFinto(app, [chiama('e1', 'ELIMINA_FILE', { percorsi: [...file, join(dir, 'cart.v2')] }), { text: '' }]);
  await cancella(page, 'cancella tutto');
  rmSync(join(dir, 'sub'), { recursive: true }); mkdirSync(join(dir, 'cart.v2'));
  await page.screenshot({ path: 'tests/.shots/v-rimetti-molti.png' });
  await tasto(page, /^↺ Rimetti$/).dblclick();
  await page.waitForTimeout(2000);
  console.log('C', albero(dir), await tasto(page, '↺').allTextContents(), await tasto(page, '↺').last().getAttribute('title'));
  await ripristina(app); togliCartella(dir);
});

test('sonda E: stesso posto due volte, poi la cartella; tasti dal primo', async ({ app }) => {
  test.setTimeout(90_000);
  const dir = cartellaInCasa('filo-v-');
  const foto = join(dir, 'foto'); const f = join(foto, 'tesi.txt');
  mkdirSync(foto); writeFileSync(f, 'v1'); writeFileSync(join(foto, 'resto.txt'), 'resto');
  const page = await home(app);
  await modelloFinto(app, [chiama('e1', 'ELIMINA_FILE', { percorsi: [f] }), { text: '' }]);
  await cancella(page, 'cancella la tesi');
  writeFileSync(f, 'v2');
  await modelloFinto(app, [chiama('e2', 'ELIMINA_FILE', { percorsi: [f] }), { text: '' }]);
  await cancella(page, 'cancella anche questa', 2);
  await tasto(page, /^↺ Rimetti$/).first().click();
  await expect.poll(() => existsSync(f)).toBe(true);
  console.log('E primo tasto', readFileSync(f, 'utf8'));
  await modelloFinto(app, [chiama('e3', 'ELIMINA_FILE', { percorsi: [foto] }), { text: '' }]);
  await cancella(page, 'cancella la cartella', 2);
  await tasto(page, /^↺ Rimetti$/).first().click();
  await expect.poll(() => existsSync(f)).toBe(true);
  await tasto(page, /^↺ Rimetti$/).first().click();
  await page.waitForTimeout(1500);
  console.log('E fine', albero(dir), await tasto(page, '↺').allTextContents());
  await page.screenshot({ path: 'tests/.shots/v-rimetti-due.png' });
  await ripristina(app); togliCartella(dir);
});

test('sonda F: comando su un file nascosto, cestino pieno', async ({ app }) => {
  test.setTimeout(120_000);
  const dir = cartellaInCasa('filo-v-');
  writeFileSync(join(dir, '.env'), 'mio'); writeFileSync(join(dir, 'b'), 'b'); writeFileSync(join(dir, 'c.txt'), 'c');
  await home(app);
  const esegui = (a, o = {}) => app.evaluate((_e, [x, y]) => globalThis.SN_EXECUTE_FILO_ACTION(x, y), [a, o]);
  const copia = { type: 'ESEGUI_COMANDO', comando: `cp "${join(dir, 'b')}" "${join(dir, '.env')}"` };
  await esegui(copia);
  const c = await esegui(copia, { confirmed: true });
  console.log('F comando', JSON.stringify(c.output.cestinati), c.executed);
  console.log('F rimetti', JSON.stringify((await esegui({ type: 'RIMETTI_FILE' })).output));
  mkdirSync(join(cestino, 'info'), { recursive: true });
  for (let i = 0; i < 10000; i++) writeFileSync(join(cestino, 'info', `zz1909-${i}.trashinfo`), `[Trash Info]\nPath=/root/zz/${i}.txt\nDeletionDate=2026-12-20T10:00:00\n`);
  const f = join(dir, 'c.txt');
  const v = await app.evaluate((_e, x) => { const C = process.mainModule.require('./services/cestino'); return C.cestina(x); }, f).catch((e) => String(e));
  console.log('F cestina', JSON.stringify(v));
  const t = Date.now();
  const r = await esegui({ type: 'RIMETTI_FILE', percorsi: ['c.txt'] });
  console.log('F con 10000 voci', Date.now() - t, 'ms', JSON.stringify(r.output));
  for (let i = 0; i < 10000; i++) rmSync(join(cestino, 'info', `zz1909-${i}.trashinfo`), { force: true });
  togliCartella(dir);
});
