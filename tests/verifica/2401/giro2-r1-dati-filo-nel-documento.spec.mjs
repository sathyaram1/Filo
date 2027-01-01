// #2401 giro 2, r1 — il blocco sui file interni di Filo vale anche per un comando scritto dentro un documento della shell.
import { test, expect } from '../../fixtures/electron.mjs';
import { basename, dirname, join } from 'node:path';
import { writeFileSync } from 'node:fs';

const CHIAVE = 'FINTA-chiave-opzioni-7b1f0c5d2e9a';
const esegui = (app, comando, opts = {}) => app.evaluate((_e, { a, o }) => globalThis.SN_EXECUTE_FILO_ACTION(a, o), { a: { type: 'ESEGUI_COMANDO', comando }, o: opts });

test('r1 un comando che legge le chiavi di Filo resta fermo anche dentro un documento, pure dopo un OK', async ({ app, openTab }) => {
  test.skip(process.platform === 'win32', 'i documenti della shell sono di sh e bash');
  await openTab('filo://newtab/');
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
  const dati = await app.evaluate(() => process.env.FILO_USER_DATA);
  writeFileSync(join(dati, 'chiavi-di-prova.json'), JSON.stringify({ openrouterKey: CHIAVE }));
  const [sopra, nome] = [dirname(dati), basename(dati)];
  const letture = [`cd "${sopra}"; cat "${nome}/chiavi-di-prova.json"`, `cat "${sopra}"/[${nome[0]}]"${nome.slice(1)}"/chiavi-di-prova.json`];
  const visti = [];
  for (const l of letture) {
    for (const comando of [`echo "$(${l})"`, `cat <<E\n$(${l})\nE`]) {
      const r = await esegui(app, comando, { confirmed: true });
      visti.push({ comando, fermo: !!(r.output && r.output.datiFilo), chiave: JSON.stringify(r).includes(CHIAVE) });
    }
  }
  console.log(JSON.stringify(visti, null, 1));
  expect(visti.filter((v) => !v.fermo || v.chiave)).toEqual([]);
});
