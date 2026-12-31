// Il feedback delle prove importanti con più rossi di quanti ne stanno nella coda dell'elenco: quanti sono si deve leggere.
// Il passo di importanti.yml gira davvero, con l'invio finto; niente Electron.

import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALLARME_FINTO, eseguiPasso, passi, scriptDelPasso, senzaCommenti } from '../../helpers/azioniGithub.mjs';
import { testoEntroIlTetto } from '../../../scripts/build-alarm.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const leggi = (p) => readFileSync(resolve(ROOT, p), 'utf8');

test.skip(process.platform === 'win32', 'il passo gira su Linux');

test('r1 con quindici prove rosse il feedback dice che sono quindici', () => {
  const passo = passi(senzaCommenti(leggi('.github/workflows/importanti.yml')))
    .find((p) => p.nome === 'Prove importanti rosse su main - apri un feedback');
  const n = 15;
  const titolo = (i) => `tests/aggiornamento.spec.mjs:${100 + i}:1 › caso ${i} ${'con un titolo lungo come quelli veri '.repeat(3)}`;
  const registro = `${Array.from({ length: n }, (_, i) => `  ${i + 1}) ${titolo(i)}\n\n${`    Error: aiuto condiviso rotto\n\n${'    > 219 |   await expect(chat.locator(".dash-bubble-filo")).toBeVisible();\n'.repeat(12)}\n`.repeat(3)}`).join('\n')}\n`
    + `  ${n} failed\n${Array.from({ length: n }, (_, i) => `    ${titolo(i)}`).join('\n')}\n  12 passed (2.4m)\nCatena degli aggiornamenti: ROSSE in 147.9 s.\n`;
  const r = eseguiPasso(`cd "$CARTELLA_PASSO"\n${scriptDelPasso(passo.corpo)}`, {
    env: { CARTELLA_PASSO: '{{dir}}', COMMIT_PROVATO: 'ab'.padEnd(40, '0'), ESITO_IMPORTANTI: 'success', ESITO_CATENA: 'failure' },
    file: {
      'scripts/build-alarm.mjs': ALLARME_FINTO, 'scripts/build-alarm-vero.mjs': leggi('scripts/build-alarm.mjs'),
      'scripts/ultima-suite-verde.mjs': '', 'esiti-catena/catena.log': registro,
    },
    leggi: ['allarme.json'],
  });
  expect(r.stato, r.registro).toBe(0);
  const spedito = testoEntroIlTetto(JSON.parse(r.letti['allarme.json'])[1]);
  expect(spedito).toContain('Error: aiuto condiviso rotto');
  expect(spedito).toMatch(/\b15\b/);
});
