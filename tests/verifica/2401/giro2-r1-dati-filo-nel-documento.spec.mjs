// #2401 giro 2, r1 — il blocco sui file interni di Filo vale anche per un comando scritto dentro un documento della shell.
import { test, expect } from '../../fixtures/electron.mjs';
import { basename, dirname, join } from 'node:path';
import { writeFileSync } from 'node:fs';

const CHIAVE = 'FINTA-chiave-opzioni-7b1f0c5d2e9a';

test('r1 un comando che legge le chiavi di Filo resta fermo anche dentro un documento, pure dopo un OK', async ({ app, openTab }) => {
  test.skip(process.platform === 'win32', 'i documenti della shell sono di sh e bash');
  const page = await openTab('filo://newtab/');
  const conferma = (action) => page.evaluate((a) => chrome.runtime.sendMessage({ type: 'filo_confirm_action', action: a, parole: '' }), action);
  await conferma({ type: 'IMPOSTA_PREFERENZA', chiave: 'terminale', valore: 'on' });
  const dati = await app.evaluate(() => process.env.FILO_USER_DATA);
  writeFileSync(join(dati, 'chiavi-di-prova.json'), JSON.stringify({ openrouterKey: CHIAVE }));
  const [sopra, nome] = [dirname(dati), basename(dati)];
  const letture = [`cd "${sopra}"; cat "${nome}/chiavi-di-prova.json"`, `cat "${sopra}"/[${nome[0]}]"${nome.slice(1)}"/chiavi-di-prova.json`];
  const visti = [];
  for (const l of letture) {
    for (const comando of [`echo "$(${l})"`, `cat <<E\n$(${l})\nE`, `LC_ALL=$(${l}) env`]) {
      const r = await conferma({ type: 'ESEGUI_COMANDO', comando });
      visti.push({ comando, fermo: !!(r.output && r.output.datiFilo), chiave: JSON.stringify(r).includes(CHIAVE) });
    }
  }
  expect(visti.filter((v) => !v.fermo || v.chiave)).toEqual([]);
});
