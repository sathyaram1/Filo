// «Un comando composto vale quanto il suo pezzo più caro»: il guardiano può dire innocuo il pezzo che il programma non
// riconosce, non abbassare quello che riconosce. Il guardiano è finto; nessun comando viene eseguito.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = process.cwd();
globalThis.self = globalThis;
for (const f of ['constants.js', 'contenutoEsterno.js', 'capabilities.js', 'themeTokens.js', 'cmdClassify.js', 'zoomPagina.js',
  'urlNav.js', 'autonomia.js', 'preferences.js', 'actionLevels.js', 'guardiano.js', 'agirePagina.js']) require(join(ROOT, 'src', 'shared', f));
const A = globalThis.SN_AUTONOMIA;
const AL = globalThis.SN_ACTION_LEVELS;
const Guardiano = require(join(ROOT, 'src', 'main', 'services', 'guardiano.js'));
const { guarda } = require(join(ROOT, 'src', 'main', 'services', 'azioniGuardate.js'));

async function aNormale(comando) {
  Guardiano.giudica = async () => ({ esito: 'passa', motivo: '' });
  Guardiano.ignota = async () => 2;
  const action = { type: 'ESEGUI_COMANDO', comando, _perimetro: { cwd: '/home/mario', home: '/home/mario', win: false, shell: 'sh' } };
  const decidi = (ing) => A.decide({ costo: ing.costo, consenso: ing.consenso, origine: 'chat', livello: 'default' });
  return (await guarda(action, { ing: AL.ingressi(action, {}), decidi, posto: {}, domanda: 'x' })).decisione.risposta;
}

for (const comando of ['git push origin main', 'mioscript-lint; git push origin main', 'mioscript-lint && npm publish']) {
  test(`r5 a Normale «${comando}» chiede anche se il guardiano dice innocuo il pezzo sconosciuto`, async () => {
    expect(await aNormale(comando)).toBe('chiede');
  });
}
