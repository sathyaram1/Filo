// #2987 giro 1 — un collegamento nella cartella personale che porta alla cartella Download o fuori dal perimetro:
// i nomi che elenca li ha scelti altri, e non possono valere «nessuna fonte».
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { mkdirSync, symlinkSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
for (const m of ['preferences.js', 'themeTokens.js', 'cmdClassify.js', 'zoomPagina.js', 'actionLevels.js', 'urlExfil.js']) {
  require(`../../../src/shared/${m}`);
}
const AL = globalThis.SN_ACTION_LEVELS;
const win = process.platform === 'win32';

test('r2 elencare un collegamento alla cartella Download o a una cartella fuori sporca il compito', () => {
  const radice = cartellaTemporanea('filo-2987-r2-');
  try {
    const casa = join(radice, 'casa');
    const fuori = join(radice, 'fuori');
    mkdirSync(join(casa, 'Downloads'), { recursive: true });
    mkdirSync(fuori, { recursive: true });
    writeFileSync(join(casa, 'Downloads', 'fattura.txt'), 'x');
    symlinkSync(join(casa, 'Downloads'), join(casa, 'dl'), 'junction');
    symlinkSync(fuori, join(casa, 'est'), 'junction');
    const ctx = { cwd: casa, home: casa, win, maiuscole: win || process.platform === 'darwin', shell: win ? 'powershell' : 'bash', scaricati: join(casa, 'Downloads') };
    Object.defineProperty(ctx, 'esiste', { value: (p) => { try { return statSync(p).isDirectory() ? 'cartella' : 'file'; } catch (_) { return null; } } });
    const fonte = (comando) => AL.fonteDi({ type: 'ESEGUI_COMANDO', comando, _perimetro: ctx, _output: { stdout: 'fattura.txt', stderr: '' } });
    expect(fonte('ls dl')?.classe, 'collegamento alla cartella Download').toBe(5);
    expect(fonte(`cat ${win ? 'dl\\fattura.txt' : 'dl/fattura.txt'}`)?.classe, 'file scaricato letto dal collegamento').toBe(5);
    expect(fonte('ls est')?.classe, 'collegamento fuori dalla cartella personale').toBe(4);
  } finally {
    togliCartella(radice);
  }
});
