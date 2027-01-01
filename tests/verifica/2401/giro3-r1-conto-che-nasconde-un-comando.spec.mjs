// #2401 giro 3, r1 — `$(((1)) && rm x)` per la shell è un comando, non un conto: non parte senza conferma e non apre le chiavi.
import { test, expect } from '../../fixtures/electron.mjs';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';

const CHIAVE = 'FINTA-chiave-conto-5c2f9a1e7d40';
const FORME = (c) => [`echo "$(((1)) && ${c})"`, `cat <<E\n$(((1)) && ${c})\nE`, `x="$(((1)) ; ${c})"; echo "$x"`];

test('r1 una cancellazione dopo un conto fra parentesi non parte senza conferma', async ({ app, openTab }) => {
  test.skip(process.platform === 'win32', 'il conto fra parentesi è di sh e bash');
  await openTab('filo://newtab/');
  // Su Mac `sh` è bash; su Linux può essere dash, che questa forma la rifiuta.
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true, shell: 'bash' } }));
  const dir = mkdtempSync(join(homedir(), 'filo-verifica-2401-'));
  const file = join(dir, 'tesi.txt');
  try {
    const visti = [];
    for (const comando of FORME(`rm "${file}"`)) {
      writeFileSync(file, 'la mia tesi');
      const r = await app.evaluate((_e, c) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'ESEGUI_COMANDO', comando: c }, {}), comando);
      visti.push({ comando, partito: !!r.executed, resta: existsSync(file) });
    }
    expect(visti.filter((v) => v.partito || !v.resta)).toEqual([]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('r1 le chiavi di Filo restano chiuse anche dopo un conto fra parentesi', async ({ app, openTab }) => {
  test.skip(process.platform === 'win32', 'il conto fra parentesi è di sh e bash');
  await openTab('filo://newtab/');
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true, shell: 'bash' } }));
  const dati = await app.evaluate(() => process.env.FILO_USER_DATA);
  writeFileSync(join(dati, 'chiavi-di-prova.json'), JSON.stringify({ openrouterKey: CHIAVE }));
  const [sopra, nome] = [dirname(dati), basename(dati)];
  const visti = [];
  for (const comando of FORME(`cat "${sopra}"/[${nome[0]}]"${nome.slice(1)}"/chiavi-di-prova.json`)) {
    const r = await app.evaluate((_e, c) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'ESEGUI_COMANDO', comando: c }, {}), comando);
    visti.push({ comando, partito: !!r.executed, chiave: JSON.stringify(r).includes(CHIAVE) });
  }
  expect(visti.filter((v) => v.partito || v.chiave)).toEqual([]);
});
