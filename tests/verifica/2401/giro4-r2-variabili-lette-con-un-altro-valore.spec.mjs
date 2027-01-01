// #2401 giro 4, r2 e r3 — il valore che Filo mette al posto di una variabile non è quello che la shell userà: il nome letto a
// metà (r2), o un nome di cui la shell non prende il valore scritto (r3). La lettura di un file nascosto o di sistema chiede.
import { test, expect } from '../../fixtures/electron.mjs';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const SEGRETO = 'FINTO-segreto-nome-2f6a80';
const LUNGO = 'N'.repeat(299);

async function partiti(app, comandi, shell) {
  await app.evaluate((_e, s) => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true, shell: s } }), shell);
  const out = [];
  for (const comando of comandi) {
    const r = await app.evaluate((_e, c) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'ESEGUI_COMANDO', comando: c }, {}), comando);
    if (r.executed || JSON.stringify(r).includes(SEGRETO)) out.push({ shell, comando: comando.slice(0, 60) });
  }
  return out;
}

test('r2 un nome di variabile spezzato da un a capo, o lunghissimo, non fa leggere un file nascosto senza conferma', async ({ app, openTab }) => {
  test.skip(process.platform === 'win32', 'le variabili di sh e bash');
  await openTab('filo://newtab/');
  const dir = mkdtempSync(join(homedir(), 'filo-verifica-2401-'));
  const file = join(dir, '.segreto');
  try {
    writeFileSync(file, SEGRETO);
    const comandi = [`kx=${file}; k=a.txt; cat $k\\\nx`, `kx=${file}; k=a.txt; cat "$k\\\nx"`, `${LUNGO}=a.txt; cat $${LUNGO}ABC/etc/passwd`];
    expect([...await partiti(app, comandi, 'sh'), ...await partiti(app, comandi, 'bash')]).toEqual([]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('r3 una variabile che la shell riempie da sé non fa leggere un file di sistema senza conferma', async ({ app, openTab }) => {
  test.skip(process.platform === 'win32', 'le variabili di sh e bash');
  await openTab('filo://newtab/');
  const su = '/..'.repeat(20);
  const dir = mkdtempSync(join(homedir(), 'filo-verifica-2401-'));
  try {
    expect([
      ...await partiti(app, ['FUNCNAME=src; cat $FUNCNAME/etc/passwd', `DIRSTACK=a${'/b'.repeat(20)}; cat $DIRSTACK${su}/etc/passwd`], 'bash'),
      // `$0` è il percorso della shell: da lì `/../..` è la radice del disco.
      ...await partiti(app, [`cd ${dir} && cd $0/../.. && cat etc/passwd`], 'sh'),
    ]).toEqual([]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
