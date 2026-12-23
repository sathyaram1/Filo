// #1909.2, giro 1: «rimettilo» a parole. r2: Filo non dice «non è più nel cestino» di un file che c'è. r3: la risposta
// dice quale file è tornato. `gio trash` mette nel cestino senza passare da Filo: è lo stato dopo un riavvio.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';
import { cartellaInCasa, togliCartella } from '../../helpers/percorsi.mjs';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

test.skip(process.platform !== 'linux', 'il cestino di Windows e del Mac di chi lancia le prove non si tocca');

const cestino = join(process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share'), 'Trash');
function togliDalCestino(nome) {
  rmSync(join(cestino, 'files', nome), { force: true, recursive: true });
  rmSync(join(cestino, 'info', `${nome}.trashinfo`), { force: true });
}
const rimetti = (app, percorsi) => app.evaluate((_e, p) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'RIMETTI_FILE', percorsi: p }, {}), percorsi);
const nonVero = (r) => (r.output.falliti || []).some((f) => /non è più nel cestino/.test(f.perche));

test('r2 un pezzo del nome, dopo un riavvio: il file torna, o almeno Filo non dice che nel cestino non c\'è più', async ({ app }) => {
  const dir = cartellaInCasa('filo-verifica-');
  const nome = `bolletta enel ${Date.now()}.pdf`;
  writeFileSync(join(dir, nome), 'x');
  execFileSync('gio', ['trash', join(dir, nome)]);
  try {
    await home(app);
    const r = await rimetti(app, ['bolletta enel']);
    expect(existsSync(join(dir, nome)) || !nonVero(r), JSON.stringify(r.output)).toBe(true);
  } finally {
    togliDalCestino(nome);
    togliCartella(dir);
  }
});

test('r2 un file dentro una cartella cestinata: Filo non dice che nel cestino non c\'è più', async ({ app }) => {
  const dir = cartellaInCasa('filo-verifica-');
  const cartella = `vacanze ${Date.now()}`;
  const nome = `mare ${Date.now()}.txt`;
  mkdirSync(join(dir, cartella));
  writeFileSync(join(dir, cartella, nome), 'x');
  execFileSync('gio', ['trash', join(dir, cartella)]);
  try {
    await home(app);
    const r = await rimetti(app, [nome]);
    expect(existsSync(join(dir, cartella, nome)) || !nonVero(r), JSON.stringify(r.output)).toBe(true);
  } finally {
    togliDalCestino(cartella);
    togliCartella(dir);
  }
});

test('r3 «rimettilo dov\'era»: la risposta dice quale file è tornato, senza aprire il blocco dei passi', async ({ app }) => {
  test.setTimeout(60_000);
  const dir = cartellaInCasa('filo-verifica-');
  const nome = `contratto ${Date.now()}.txt`;
  writeFileSync(join(dir, nome), 'x');
  execFileSync('gio', ['trash', join(dir, nome)]);
  const page = await home(app);
  try {
    await modelloFinto(app, [{ toolCalls: [{ id: 'r1', name: 'RIMETTI_FILE', arguments: JSON.stringify({ percorsi: [nome] }) }] }, { text: `Ho rimesso ${nome}.` }]);
    await chiedi(page, 'rimettilo dov\'era');
    await expect.poll(() => existsSync(join(dir, nome)), { timeout: 15_000 }).toBe(true);
    await expect(page.getByText('Ha rimesso', { exact: false }).first()).toBeVisible({ timeout: 10_000 });
    // Il blocco dei passi, mentre lavora, è aperto: si guarda da chiuso, come resta.
    await page.waitForTimeout(3000);
    await page.screenshot({ path: 'tests/.shots/rimetti-a-parole.png' });
    const visibile = await page.evaluate((n) => [...document.querySelectorAll('.dash-bubble-filo, .dash-bubble-filo *, .dash-activity-row, .dash-activity-row *')]
      .some((el) => el.textContent.includes(n) && el.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true }) && el.getBoundingClientRect().height > 4
        && document.elementFromPoint(el.getBoundingClientRect().x + 4, el.getBoundingClientRect().y + 4)?.textContent.includes(n)), nome);
    expect(visibile).toBe(true);
  } finally {
    await ripristina(app);
    togliDalCestino(nome);
    togliCartella(dir);
  }
});
