// #2987 giro 1 — forme comuni che stampano solo nomi della cartella personale e sporcano ancora il compito.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
for (const m of ['preferences.js', 'themeTokens.js', 'cmdClassify.js', 'zoomPagina.js', 'actionLevels.js', 'urlExfil.js']) {
  require(`../../../src/shared/${m}`);
}
const AL = globalThis.SN_ACTION_LEVELS;

const CASA_WIN = 'C:\\Users\\Mario';
const WIN = { cwd: CASA_WIN, home: CASA_WIN, win: true, maiuscole: true, scaricati: `${CASA_WIN}\\Downloads` };
const SH = { cwd: '/home/mario', home: '/home/mario', win: false, maiuscole: false, shell: 'bash', scaricati: '/home/mario/Downloads' };
const fonte = (comando, ctx) => AL.fonteDi({ type: 'ESEGUI_COMANDO', comando, _perimetro: ctx, _output: { stdout: 'nota.txt', stderr: '' } });

test('r3 la cartella corrente in cmd e un elenco passato a un filtro non sono fonti', () => {
  expect(fonte('cd', { ...WIN, shell: 'cmd' })).toBeNull();
  expect(fonte('Get-ChildItem | Select-Object Name', { ...WIN, shell: 'powershell' })).toBeNull();
  expect(fonte('ls -la | head', SH)).toBeNull();
});
