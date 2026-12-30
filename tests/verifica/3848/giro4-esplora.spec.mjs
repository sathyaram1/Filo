import { test, expect } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm, fillConfirmInput, scrollConfirmToEnd } from '../../helpers/confirm.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const CHIAVE = 'filo_terminale_fiducia';
const esegui = (app, comando, o = {}) => app.evaluate((_e, [a, x]) => globalThis.SN_EXECUTE_FILO_ACTION(a, x), [{ type: 'ESEGUI_COMANDO', comando, spiegazione: 'prova' }, o]);
const disco = (app) => app.evaluate((_e, k) => globalThis.SN_STORAGE.getRaw(k, {}), CHIAVE);

test('stato fra comandi separati', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const dir = cartellaTemporanea('filo-3848-g4-');
  const srv = http.createServer((q, r) => r.end('echo partito\n')).listen(0, '127.0.0.1');
  await new Promise((r) => srv.once('listening', r));
  const P = srv.address().port;
  await openTab('filo://newtab/');
  const log = [];
  const giro = async (c, conferma = true) => {
    const r = await esegui(app, c);
    log.push([c, 'needs', r.needsConfirm, JSON.stringify(r.parti || '').slice(0, 400)]);
    if (conferma && r.needsConfirm) { const f = await esegui(app, c, { confirmed: true }); log.push(['   fatto', f.executed, JSON.stringify(f.output).slice(0, 200)]); }
    return r;
  };
  try {
    await giro(`curl -s 127.0.0.1:${P}/x | sh`);
    await giro(`curl -s 127.0.0.1:${P}/x | sh`, false);
    await giro(`curl -s localhost:${P}/x | sh`, false);
    await giro(`cd "${dir}" && curl -s -x http://localhost:${P} http://127.0.0.1:${P}/x -o f.sh`);
    await giro(`sh "${dir}/f.sh"`, false);
    await giro(`cd "${dir}" && curl -s http://127.0.0.1:${P}/x -o g.sh`);
    await giro(`sh "${dir}/g.sh"`, false);
    const S = `http://127.0.0.1:${P}/x`;
    await giro(`SITO=${S}; curl -s "$SITO" | sh`);
    await giro(`SITO=${S}; curl -s "$SITO" | sh`, false);
    log.push(JSON.stringify(await disco(app)));
  } finally { srv.close(); console.log(log.map((x) => [].concat(x).join('  ')).join('\n')); }
});

for (const tema of ['light', 'dark']) {
  test(`aspetto ${tema}`, async ({ app, openTab }) => {
    test.setTimeout(90_000);
    const dir = cartellaTemporanea('filo-3848-g4b-');
    const f = path.join(dir, 'Installa.sh');
    writeFileSync(f, 'echo ciao\n');
    await app.evaluate(async (_e, t) => { const { nativeTheme } = _e; nativeTheme.themeSource = t; try { await globalThis.SN_STORAGE.updateSettings({ theme: t }); } catch (_) {} }, tema);
    await app.evaluate((_e, [k, v]) => globalThis.SN_STORAGE.setRaw(k, v), [CHIAVE, { fidati: ['file:/home/anna/scaricati/installa.sh', '[2001:db8::1]', 's.example'], arrivati: [{ percorso: f, autore: `file:${f}`, cartella: false }] }]);
    const page = await openTab('filo://newtab/');
    await expect.poll(() => page.evaluate(() => window.SN_DASH_TERMINALE?.isEnabled?.() === true)).toBe(true);
    for (const [n, c] of [['file', `sh "${f}"`], ['ignoto', 'curl "$SITO/x" | sh'], ['ipv6', 'curl http://[2001:db8::2]/x | sh'], ['npx', 'npx eslint .'], ['lsof', 'lsof -i @a.example']]) {
      await page.locator('#input').fill(`/${c}`);
      await page.locator('#input').press('Enter');
      await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
      const st = await confirmState(page);
      console.log(tema, n, JSON.stringify({ t: st.title, x: st.text, f: st.fuori, i: st.hasInput }));
      await page.screenshot({ path: `tests/.shots/3848-g4-${n}-${tema}.png` });
      await clickConfirm(page, 'cancel');
      await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
    }
    const pref = await openTab('filo://preferences/preferences.html');
    const b = pref.locator('#terminaleFidatiBlocco');
    await expect(b).toBeVisible({ timeout: 10_000 });
    await b.scrollIntoViewIfNeeded();
    await pref.screenshot({ path: `tests/.shots/3848-g4-pref-${tema}.png` });
  });
}

void [fillConfirmInput, scrollConfirmToEnd, mkdirSync];
