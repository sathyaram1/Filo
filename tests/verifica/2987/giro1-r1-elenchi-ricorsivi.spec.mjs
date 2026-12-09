// #2987 giro 1 — un elenco che scende in tutte le sottocartelle porta i nomi della cartella Download e delle cartelle
// nascoste: scritto in una forma comune (opzioni attaccate, `ls -1R`, `du` senza cartella, `dir -s`) non è «nessuna fonte».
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
const fonte = (comando, ctx) => AL.fonteDi({ type: 'ESEGUI_COMANDO', comando, _perimetro: ctx, _output: { stdout: 'Downloads/x', stderr: '' } });

test('r1 un elenco ricorsivo della cartella personale prende la classe della cartella Download', () => {
  const casi = [
    ['dir /b/s', { ...WIN, shell: 'cmd' }],
    ['dir /a/s', { ...WIN, shell: 'cmd' }],
    ['dir -s', { ...WIN, shell: 'powershell' }],
    ['gci -s -Filter *.pdf', { ...WIN, shell: 'powershell' }],
    ['ls -1R', SH],
    ['du', SH],
    ['du -ah', SH],
  ];
  for (const [cmd, ctx] of casi) {
    const f = fonte(cmd, ctx);
    expect(f && f.classe, `${ctx.shell}: ${cmd}`).toBe(5);
  }
});

test('r1 un elenco ricorsivo con un valore d\'opzione resta della classe della cartella Download', () => {
  expect(fonte('Get-ChildItem -Depth 2', { ...WIN, shell: 'powershell' }).classe).toBe(5);
  expect(fonte('find -name x', SH).classe).toBe(5);
});
