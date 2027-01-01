// #2312.1 — su Windows gli script di un comando trovano i compagni nella cartella di lavoro solo se l'utente ha detto sì
// a quel comando. Qui la decisione che l'app vera passa a chi lancia; cosa ne fa sta in tests/unit/terminaleCmd.test.mjs.

import { test, expect } from './fixtures/electron.mjs';

const esegui = (app, comando, opts = {}) => app.evaluate(
  (_e, { action, opts }) => globalThis.SN_EXECUTE_FILO_ACTION(action, opts),
  { action: { type: 'ESEGUI_COMANDO', comando }, opts },
);
const lanciati = (app) => app.evaluate(() => globalThis.__lanciati.splice(0));

test('arriva come confermato solo un comando che chiedeva, dopo il sì; una lettura no, nemmeno se chi manda dice «confermata»', async ({ app, openTab }) => {
  const page = await openTab('filo://newtab/');
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } });
    const rq = process.mainModule.require;
    const T = rq(rq('node:path').join(process.cwd(), 'src/main/services/terminal.js'));
    globalThis.__lanciati = [];
    T.runCommand = async (comando, o) => {
      globalThis.__lanciati.push({ comando, confermato: o.confermato });
      return { command: comando, stdout: '', stderr: '', code: 0 };
    };
  });

  const script = 'node build-inesistente-2312.js';
  expect((await esegui(app, script)).needsConfirm).toBeTruthy();
  expect(await lanciati(app)).toEqual([]);
  const r = await page.evaluate((comando) => chrome.runtime.sendMessage({
    type: 'filo_confirm_action', action: { type: 'ESEGUI_COMANDO', comando, _cwd: '~' }, parole: '',
  }), script);
  expect(r.executed, JSON.stringify(r)).toBe(true);
  expect(await lanciati(app)).toEqual([{ comando: script, confermato: true }]);

  for (const opts of [{}, { confirmed: true }]) {
    expect((await esegui(app, 'npm ls', opts)).executed).toBe(true);
    expect(await lanciati(app)).toEqual([{ comando: 'npm ls', confermato: false }]);
  }
});
