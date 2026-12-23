import { test, expect } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST, clickConfirm } from '../../helpers/confirm.mjs';
import { home, modelloFinto, ripristina, chiedi, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { cartellaInCasa, togliCartella } from '../../helpers/percorsi.mjs';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';

test.skip(process.platform !== 'linux', 'cestino vero solo qui');
const cestino = join(process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share'), 'Trash');
const chiama = (id, name, args) => ({ toolCalls: [{ id, name, arguments: JSON.stringify(args) }] });
const tasto = (page, testo) => page.locator('.dash-bubble-filo .dash-action-btn', { hasText: testo });
const albero = (d) => { try { return readdirSync(d, { recursive: true }).sort(); } catch (_) { return null; } };
async function cancella(page, frase) {
  await chiedi(page, frase);
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 15_000 });
  await clickConfirm(page, 'ok');
  await expect(tasto(page, 'Rimetti').last()).toBeVisible({ timeout: 10_000 });
}

test('sonda A: file e la sua cartella insieme', async ({ app }) => {
  test.setTimeout(90_000);
  const dir = cartellaInCasa('filo-v-');
  mkdirSync(join(dir, 'foto'));
  writeFileSync(join(dir, 'foto', 'a.txt'), 'a'); writeFileSync(join(dir, 'foto', 'b.txt'), 'b');
  const page = await home(app);
  await modelloFinto(app, [chiama('e1', 'ELIMINA_FILE', { percorsi: [join(dir, 'foto', 'a.txt'), join(dir, 'foto')] }), { text: '' }]);
  await cancella(page, 'cancella a e la cartella foto');
  console.log('A dopo cestino', albero(dir));
  await tasto(page, /^↺ Rimetti$/).click();
  await page.waitForTimeout(1500);
  console.log('A dopo rimetti', albero(dir), await tasto(page, '↺').allTextContents(), await tasto(page, '↺').last().getAttribute('title'));
  await ripristina(app); togliCartella(dir);
});

test('sonda B: pezzo di nome senza memoria di Filo', async ({ app }) => {
  test.setTimeout(90_000);
  const dir = cartellaInCasa('filo-v-');
  const f = join(dir, 'bolletta enel marzo.pdf');
  writeFileSync(f, 'x'); execFileSync('gio', ['trash', f]);
  const page = await home(app);
  for (const p of [['bolletta'], ['la bolletta enel'], ['bolletta-enel-marzo.pdf'], [], [f]]) {
    const r = await app.evaluate((_e, x) => globalThis.SN_EXECUTE_FILO_ACTION(x, {}), { type: 'RIMETTI_FILE', percorsi: p });
    console.log('B', JSON.stringify(p), JSON.stringify(r.output), r.executed, r.needsConfirm);
  }
  await modelloFinto(app, [chiama('r1', 'RIMETTI_FILE', {}), { text: 'boh' }]);
  await chiedi(page, 'rimettilo dov\'era');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'boh' })).toBeVisible({ timeout: 15_000 });
  console.log('B esito', JSON.stringify((await chiamateAlModello(app)).at(-1).slice(-1)));
  await page.screenshot({ path: 'tests/.shots/v-rimetti-boh.png' });
  await ripristina(app); togliCartella(dir);
});

test('sonda C: nomi strani, cartella, doppio clic, cartella madre sparita', async ({ app }) => {
  test.setTimeout(90_000);
  const dir = cartellaInCasa('filo-v-');
  mkdirSync(join(dir, 'sub'));
  const nomi = ['100% <b>sicuro</b> #1 è 😀.txt', "l'altro \"file\".txt", 'x'.repeat(200) + '.txt', 'senza-estensione'];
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

test('sonda D: chat riaperta, cosa vede il modello; rimettilo a parole poi il tasto', async ({ app }) => {
  test.setTimeout(90_000);
  const dir = cartellaInCasa('filo-v-');
  const f = join(dir, 'contratto casa 2026.pdf');
  writeFileSync(f, 'x');
  const page = await home(app);
  await modelloFinto(app, [chiama('e1', 'ELIMINA_FILE', { percorsi: [f] }), { text: 'Fatto.' }]);
  await cancella(page, 'cancella il contratto');
  await page.waitForTimeout(1000);
  const id = await app.evaluate(async () => (await globalThis.SN_FILO_CHATS.list())[0].id);
  await app.evaluate((_e, c) => globalThis.SN_CLOSE_FILO_CHAT(c), id);
  await page.goto(`filo://dashboard/dashboard.html?chat=${encodeURIComponent(id)}`);
  await expect(page.locator('.dash-bubble-user').first()).toBeVisible();
  await modelloFinto(app, [chiama('r1', 'RIMETTI_FILE', { percorsi: ['contratto'] }), { text: 'Rimesso.' }]);
  await chiedi(page, 'rimettilo dov\'era');
  await expect.poll(() => existsSync(f), { timeout: 15_000 }).toBe(true);
  const c = await chiamateAlModello(app);
  console.log('D storia', JSON.stringify(c[0].slice(-5)).slice(0, 4000));
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'tests/.shots/v-rimetti-parole.png' });
  await tasto(page, /^↺ Rimetti$/).click();
  await page.waitForTimeout(1500);
  console.log('D tasto dopo le parole', await tasto(page, '↺').allTextContents(), albero(dir));
  await ripristina(app); togliCartella(dir);
});
