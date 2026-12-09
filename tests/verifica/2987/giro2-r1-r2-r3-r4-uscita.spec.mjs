// #2987 giro 2 — la classe dell'uscita di un comando: contenuto contato come nomi (r1), file scaricato letto in altre
// forme (r2), nomi della sola cartella Download contati come suo contenuto (r3), motivo sbagliato per i nascosti (r4).
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
for (const m of ['preferences.js', 'themeTokens.js', 'cmdClassify.js', 'zoomPagina.js', 'actionLevels.js', 'urlExfil.js']) {
  require(`../../../src/shared/${m}`);
}
const AL = globalThis.SN_ACTION_LEVELS;

const CASA_WIN = 'C:\\Users\\Mario';
const PS = { cwd: CASA_WIN, home: CASA_WIN, win: true, maiuscole: true, scaricati: `${CASA_WIN}\\Downloads`, shell: 'powershell' };
const CMD = { ...PS, shell: 'cmd' };
const fonte = (comando, ctx) => AL.fonteDi({ type: 'ESEGUI_COMANDO', comando, _perimetro: ctx, _output: { stdout: 'qualcosa', stderr: '' } });

let base = '';
let SH = null;
test.beforeAll(() => {
  base = cartellaTemporanea('verifica-2987-');
  const casa = join(base, 'mario');
  mkdirSync(join(casa, 'Downloads'), { recursive: true });
  mkdirSync(join(casa, 'progetto'), { recursive: true });
  writeFileSync(join(casa, 'SHA256SUMS'), 'x');
  writeFileSync(join(casa, 'Downloads', 'fattura.txt'), 'x');
  SH = { cwd: casa, home: casa, win: false, maiuscole: false, shell: 'bash', scaricati: join(casa, 'Downloads') };
  Object.defineProperty(SH, 'esiste', { value: (p) => { try { return statSync(p).isDirectory() ? 'cartella' : 'file'; } catch (_) { return null; } } });
});
test.afterAll(() => { if (base) togliCartella(base); });

test('r1 il controllo di una lista di somme stampa il testo scritto nella lista: conta come contenuto di un file', () => {
  for (const c of ['sha256sum -c SHA256SUMS', 'md5sum --check SHA256SUMS', 'sha256sum --check=SHA256SUMS']) {
    const f = fonte(c, SH);
    expect(f, c).not.toBeNull();
    expect(f.classe, c).toBeGreaterThanOrEqual(4);
  }
});

test('r2 il contenuto di un file scaricato vale 5 e il riquadro lo dice, in ogni forma di lettura', () => {
  const casi = [
    ['sed -n 1,40p Downloads/fattura.txt', SH],
    ['awk 1 Downloads/fattura.txt', SH],
    ['sort Downloads/fattura.txt', SH],
    ['cat < Downloads/fattura.txt', SH],
    ['more < Downloads\\fattura.txt', CMD],
    ['Get-ChildItem Downloads | Get-Content', PS],
  ];
  for (const [c, ctx] of casi) {
    const f = fonte(c, ctx);
    expect([f.classe, f.motivo], c).toEqual([5, expect.stringMatching(/scaricat/)]);
  }
});

test('r3 i nomi in cima alla tua cartella non sono i nomi dei file scaricati', () => {
  for (const [c, ctx] of [['du -sh *', SH], ['ls -d */', SH], ['dir *', CMD], ['dir D*', CMD]]) {
    const f = fonte(c, ctx);
    expect(f && f.motivo, c).not.toBe('ho letto i nomi dei file scaricati');
  }
});

test('r4 un file nascosto della tua cartella non è «fuori dalla tua cartella personale»', () => {
  for (const [c, ctx] of [['cat .bashrc', SH], ['Get-Content AppData\\Roaming\\x.txt', PS]]) {
    const f = fonte(c, ctx);
    expect(f.classe, c).toBe(4);
    expect(f.motivo, c).not.toMatch(/fuori dalla tua cartella personale/);
  }
});
