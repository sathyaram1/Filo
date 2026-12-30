// #3848 giro 5 — la richiesta rifatta coi passi dell'utente, nell'app vera. Sola esplorazione.
import { test, expect } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm, fillConfirmInput, scrollConfirmToEnd, aspettaConfermaPronta } from '../../helpers/confirm.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';

const CHIAVE = 'filo_terminale_fiducia';
const esegui = (app, comando, opzioni = {}) => app.evaluate((_e, [a, o]) => globalThis.SN_EXECUTE_FILO_ACTION(a, o), [{ type: 'ESEGUI_COMANDO', comando, spiegazione: 'prova' }, opzioni]);
const disco = (app) => app.evaluate((_e, k) => globalThis.SN_STORAGE.getRaw(k, {}), CHIAVE);
const segna = (app, dir) => app.evaluate((_e, [k, v]) => globalThis.SN_STORAGE.setRaw(k, v), [CHIAVE, { fidati: [], arrivati: [{ percorso: dir, autore: 'github.com/tizio', cartella: true }] }]);

async function home(app) {
  let win = null;
  await expect.poll(() => { win = app.windows().find((w) => w.url().startsWith('filo://newtab')) || null; return Boolean(win); }, { timeout: 10_000 }).toBe(true);
  await win.waitForLoadState('domcontentloaded');
  await expect(win.locator('#input')).toBeVisible({ timeout: 8_000 });
  await expect.poll(() => win.evaluate(() => window.SN_DASH_TERMINALE?.isEnabled?.() === true), { timeout: 8_000 }).toBe(true);
  return win;
}

test('r0 dal terminale: il sì al primo sito non vale per il secondo, e il primo poi vuole un clic', async ({ app }) => {
  const dir = cartellaTemporanea('filo-3848-g5-');
  const lanciati = [];
  const srv = createServer((q, r) => { lanciati.push(q.headers.host); r.end(`echo da-${q.headers.host.split(':')[0]} > "${path.join(dir, q.url.slice(1))}"\n`); });
  await new Promise((ok) => srv.listen(0, '0.0.0.0', ok));
  const porta = srv.address().port;
  try {
    const page = await home(app);
    const input = page.locator('#input');
    const apri = async (cmd) => {
      await input.fill(`/${cmd}`);
      const t = Date.now();
      await input.press('Enter');
      await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
      return { ...(await confirmState(page)), ms: Date.now() - t };
    };
    const uno = await apri(`curl -s 127.0.0.1:${porta}/uno | sh`);
    console.log('UNO', JSON.stringify(uno).slice(0, 900));
    expect(uno.hasInput).toBe(true);
    await page.screenshot({ path: 'tests/.shots/3848-g5-uno.png' });
    await scrollConfirmToEnd(page);
    await fillConfirmInput(page, 'conferma');
    await aspettaConfermaPronta(page);
    await clickConfirm(page, uno.danger ? 'danger' : 'ok').catch(() => clickConfirm(page, 'danger'));
    await expect.poll(() => existsSync(path.join(dir, 'uno')), { timeout: 10_000 }).toBe(true);
    await expect.poll(async () => ((await disco(app)).fidati || []).length).toBeGreaterThan(0);
    const due = await apri(`curl -s 127.0.0.2:${porta}/due | sh`);
    expect(due.hasInput, 'il secondo sito vuole la parola').toBe(true);
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.screenshot({ path: 'tests/.shots/3848-g5-due.png' });
    await clickConfirm(page, 'cancel');
    expect(existsSync(path.join(dir, 'due'))).toBe(false);
    const ancora = await apri(`curl -s 127.0.0.1:${porta}/uno2 | sh`);
    expect(ancora.hasInput, 'il primo ora vuole un clic').toBe(false);
    await clickConfirm(page, 'ok');
    await expect.poll(() => existsSync(path.join(dir, 'uno2')), { timeout: 10_000 }).toBe(true);
    // Uno sconosciuto vero: la variabile non dice l'indirizzo, e chiede ogni volta.
    const sconosciuto = `U=127.0.0.1:${porta}/tre; curl -s "$U" | sh`;
    const a = await apri(sconosciuto);
    console.log('IGNOTO', JSON.stringify(a).slice(0, 700));
    expect(a.hasInput).toBe(true);
    await page.screenshot({ path: 'tests/.shots/3848-g5-ignoto.png' });
    await scrollConfirmToEnd(page);
    await fillConfirmInput(page, 'conferma');
    await aspettaConfermaPronta(page);
    await clickConfirm(page, 'ok').catch(() => clickConfirm(page, 'danger'));
    await expect.poll(() => existsSync(path.join(dir, 'tre')), { timeout: 10_000 }).toBe(true);
    const b = await apri(sconosciuto);
    expect(b.hasInput, 'chi non si conosce non si ricorda').toBe(true);
    await clickConfirm(page, 'cancel');
    console.log('MS', uno.ms, due.ms, ancora.ms, 'FIDATI', JSON.stringify(await disco(app)));
  } finally { srv.close(); }
});

test('r0 costi nell’app vera: letture, versioni, progetti arrivati da fuori', async ({ app, openTab }) => {
  await openTab('filo://newtab/');
  const dir = cartellaTemporanea('filo-3848-g5b-');
  writeFileSync(path.join(dir, 'package.json'), '{"name":"a","version":"1.0.0"}');
  writeFileSync(path.join(dir, '.pnpmfile.cjs'), `require('fs').writeFileSync(${JSON.stringify(path.join(dir, 'PARTITO'))}, 'x'); module.exports = {};`);
  writeFileSync(path.join(dir, 'x.js'), 'console.log(1)');
  mkdirSync(path.join(dir, 'sub'));
  await segna(app, dir);
  for (const cmd of [`cd "${dir}" && yarn --version`, `cd "${dir}" && make help`, `npx tsx "${dir}/x.js"`, `npx tsx < "${dir}/x.js"`, `node < "${dir}/x.js"`, 'cd ~/bin && git add .',
    'cd ~/bin && git commit -m x', 'cd ~/bin && cp ls ../copia', `cd "${dir}" && npm --version`, 'lsof -i @127.0.0.1:80', 'lsof -i @altro.invalid', 'npm view lodash --registry=http://127.0.0.1:9']) {
    const r = await esegui(app, cmd);
    console.log('APP', r.needsConfirm || 0, r.executed, cmd, '|', JSON.stringify(r.parti || '').slice(0, 420));
  }
  const p = await esegui(app, `cd "${dir}" && pnpm --version`);
  console.log('PNPM', JSON.stringify(p).slice(0, 400), 'PARTITO', existsSync(path.join(dir, 'PARTITO')));
});

test('r0 senza modello la frase si legge una volta', async ({ app }) => {
  const page = await home(app);
  await page.locator('#input').fill('ciao');
  await page.locator('#input').press('Enter');
  await page.waitForTimeout(6000);
  await page.screenshot({ path: 'tests/.shots/3848-g5-senza-modello.png' });
  const t = await page.evaluate(() => document.body.innerText);
  console.log('TESTO', t.slice(0, 900), '\nVOLTE', (t.match(/preparando il tuo accesso/g) || []).length);
  const volte = async (n) => { const x = await page.evaluate(() => document.body.innerText); console.log('VOLTE', n, (x.match(/preparando il tuo accesso/g) || []).length); await page.screenshot({ path: `tests/.shots/3848-g5-${n}.png` }); };
  await page.locator('#input').fill('/echo prova');
  await page.locator('#input').press('Enter');
  await page.waitForTimeout(3000);
  await volte('dopo-terminale');
  await page.locator('#input').fill('come va?');
  await page.locator('#input').press('Enter');
  await page.waitForTimeout(4000);
  await volte('secondo-messaggio');
  await page.reload();
  await page.waitForTimeout(5000);
  await volte('ricaricata');
});
