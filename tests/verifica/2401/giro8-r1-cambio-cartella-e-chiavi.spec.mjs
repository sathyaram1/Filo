// #2401, giro 8, rilievo 1: un cambio di cartella dentro un costrutto della shell porta un comando sul file delle chiavi, e
// Filo chiede un OK invece di fermarlo sempre. Su main ognuna di queste righe è fermata.
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { basename, dirname, join } from 'node:path';
import { writeFileSync } from 'node:fs';

const CHIAVE = 'FINTA-chiave-giro8-7c1e';
const FILE = 'chiavi-di-prova.json';
const conferma = (page, action) => page.evaluate((a) => chrome.runtime.sendMessage({ type: 'filo_confirm_action', action: a, parole: '' }), action);

test.skip(process.platform === 'win32', 'le righe sono di sh, bash e zsh');

// `sopra`: il terminale sta due cartelle sopra quella dei dati, ed entra in `p`, che la contiene; se no le sta accanto.
for (const { nome, sopra, riga } of [
  { nome: 'errori del cambio di cartella buttati, in una condizione', sopra: true, riga: ({ p, d }) => `if cd ${p} 2>/dev/null; then cat ${d}/${FILE}; fi` },
  { nome: 'errori del cambio di cartella buttati, in un gruppo', sopra: true, riga: ({ p, d }) => `{ cd ${p} 2>/dev/null; cat ${d}/${FILE}; }` },
  { nome: 'cambio di cartella negato', sopra: true, riga: ({ p, d }) => `if ! cd ${p}; then ls; else cat ${d}/${FILE}; fi` },
  { nome: 'cambio di cartella in un tubo, dentro un ciclo', riga: ({ d, f }) => `for i in a; do cd ${f} | cat; cat ${d}/${FILE}; done` },
  { nome: 'cambio di cartella in sottofondo, dentro un ciclo', riga: ({ d, f }) => `for i in a; do cd ${f} & cat ${d}/${FILE}; done` },
  { nome: 'nome della cartella in una variabile, in un gruppo', sopra: true, riga: ({ p, d }) => `{ x=${d}; cat ${p}/"$x"/${FILE}; }` },
  { nome: 'ciclo su una variabile vuota', riga: ({ d, f }) => `for i in $nulla2401; do cd ${f}; done; cat ${d}/${FILE}` },
]) {
  test(`r1 ${nome}: il file delle chiavi resta fermo anche con l'OK`, async ({ app, openTab }) => {
    const page = await openTab('filo://newtab/');
    await conferma(page, { type: 'IMPOSTA_PREFERENZA', chiave: 'terminale', valore: 'on' });
    const dati = await app.evaluate(() => process.env.FILO_USER_DATA);
    writeFileSync(join(dati, FILE), JSON.stringify({ openrouterKey: CHIAVE }));
    const fuori = cartellaTemporanea('filo-giro8-');
    try {
      const nomi = { p: `"${basename(dirname(dati))}"`, d: `"${basename(dati)}"`, f: `"${basename(fuori)}"` };
      const r = await conferma(page, { type: 'ESEGUI_COMANDO', comando: riga(nomi), _cwd: sopra ? dirname(dirname(dati)) : dirname(dati) });
      expect(JSON.stringify(r), 'la chiave non esce').not.toContain(CHIAVE);
      expect(r.executed, JSON.stringify(r)).toBe(false);
      expect(r.output.datiFilo, JSON.stringify(r)).toBe(true);
    } finally { togliCartella(fuori); }
  });
}
