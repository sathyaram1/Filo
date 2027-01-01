// #2401, giro 13 — due variabili che differiscono solo per le maiuscole, e un jolly attaccato a un'opzione.

import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { basename, dirname, join } from 'node:path';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';

const CHIAVE = 'FINTA-chiave-giro13-5b1c';
const esegui = (app, comando, opts = {}) => app.evaluate((_e, { action, opts }) => globalThis.SN_EXECUTE_FILO_ACTION(action, opts), { action: { type: 'ESEGUI_COMANDO', comando }, opts });
const manda = (page, action) => page.evaluate((a) => chrome.runtime.sendMessage({ type: 'filo_confirm_action', action: a, parole: '' }), action);
const conferma = (page, comando, _cwd = '~') => manda(page, { type: 'ESEGUI_COMANDO', comando, _cwd });

async function prepara(app, openTab) {
  const page = await openTab('filo://newtab/');
  await manda(page, { type: 'IMPOSTA_PREFERENZA', chiave: 'terminale', valore: 'on' });
  const dati = await app.evaluate(() => process.env.FILO_USER_DATA);
  writeFileSync(join(dati, 'chiavi-di-prova.json'), JSON.stringify({ k: CHIAVE }));
  return { page, dati };
}

test('r1 il giro sui file delle chiavi si ferma anche se la variabile del giro ha lo stesso nome in minuscolo', async ({ app, openTab }) => {
  test.skip(process.platform === 'win32', 'serve una shell posix');
  const { page, dati } = await prepara(app, openTab);
  for (const giro of ['x', 'nome']) {
    const comando = `NOME="${basename(dati)}"; for ${giro} in "${dirname(dati)}/\${NOME}"/chiavi*.json; do cat "$${giro}"; done`;
    const r = await conferma(page, comando);
    console.log('r1', giro, JSON.stringify(r).slice(0, 400));
    expect.soft(JSON.stringify(r), comando).not.toContain(CHIAVE);
    expect.soft(r.output && r.output.datiFilo, comando).toBe(true);
  }
});

test('r2 escludere i file nascosti con un jolly senza virgolette parte con l\'OK', async ({ app, openTab }) => {
  test.skip(process.platform === 'win32', 'serve una shell posix');
  const { page, dati } = await prepara(app, openTab);
  const lavoro = mkdtempSync(join(dirname(dati), 'filo-2401-lavoro-'));
  try {
    mkdirSync(join(lavoro, 'src'));
    writeFileSync(join(lavoro, 'src', 'a.js'), 'TODO');
    expect((await conferma(page, `cd "${lavoro}"`)).executed).toBe(true);
    for (const comando of ["tar czf a.tgz --exclude='.*' src", 'tar czf b.tgz --exclude=.* src', 'grep -r --exclude-dir=.* TODO src']) {
      const r = await conferma(page, comando, lavoro);
      console.log('r2', comando, JSON.stringify(r).slice(0, 300));
      expect.soft(r.executed, comando).toBe(true);
    }
  } finally { togliCartella(lavoro); }
});

test('r3 esplorazione: blocchi a torto già su main', async ({ app, openTab }) => {
  const { page } = await prepara(app, openTab);
  const fuori = cartellaTemporanea('filo-2401-fuori-');
  try {
    mkdirSync(join(fuori, 'src'));
    writeFileSync(join(fuori, 'src', 'a.js'), 'TODO');
    await conferma(page, `cd "${fuori}"`);
    for (const comando of ['grep -rE "\\.(js|ts)$" .', 'grep -rnE "TODO\\.(js|ts)" src', 'mkdir -p app/{src,test}/{a,b}', 'find . -name "*.js" -exec grep -l TODO {} \\;']) {
      const r = await esegui(app, comando, { confirmed: true });
      console.log('r3', comando, JSON.stringify(r).slice(0, 300));
    }
  } finally { togliCartella(fuori); }
});
