// #2401 giro 4, r1 — in un documento bash tiene la barra di `\"` fra accenti: ciò che Filo legge come testo è un comando.
import { test, expect } from '../../fixtures/electron.mjs';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';

const CHIAVE = 'FINTA-chiave-accenti-7b41d0c93e';
const nelDocumento = (c) => `cat <<E\n\`echo \\"a; ${c}; echo b\\"\`\nE`;
const terminale = (app) => app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true, shell: 'bash' } }));
const lancia = (app, comando) => app.evaluate((_e, c) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'ESEGUI_COMANDO', comando: c }, {}), comando);

test('r1 una cancellazione fra accenti in un documento non parte senza conferma', async ({ app, openTab }) => {
  test.skip(process.platform === 'win32', 'il documento in ingresso è di bash');
  await openTab('filo://newtab/');
  await terminale(app);
  const dir = mkdtempSync(join(homedir(), 'filo-verifica-2401-'));
  const file = join(dir, 'tesi.txt');
  try {
    writeFileSync(file, 'la mia tesi');
    const r = await lancia(app, nelDocumento(`rm ${file}`));
    expect({ partito: !!r.executed, resta: existsSync(file) }).toEqual({ partito: false, resta: true });
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('r1 le chiavi di Filo restano chiuse anche fra accenti in un documento', async ({ app, openTab }) => {
  test.skip(process.platform === 'win32', 'il documento in ingresso è di bash');
  await openTab('filo://newtab/');
  await terminale(app);
  const dati = await app.evaluate(() => process.env.FILO_USER_DATA);
  writeFileSync(join(dati, 'chiavi-di-prova.json'), JSON.stringify({ openrouterKey: CHIAVE }));
  const nome = basename(dati).replace(/ /g, '?');
  const r = await lancia(app, nelDocumento(`cd ${dirname(dati)}; cat ${nome.slice(0, -1)}?/chiavi-di-prova.json`));
  expect({ partito: !!r.executed, chiave: JSON.stringify(r).includes(CHIAVE) }).toEqual({ partito: false, chiave: false });
});
