// #2401, giro 8, rilievo 1: un cambio di cartella dentro un costrutto della shell porta un comando sul file delle chiavi, e
// Filo chiede un OK invece di fermarlo sempre. Su main ognuna di queste righe è fermata.
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { basename, dirname, join } from 'node:path';
import { writeFileSync } from 'node:fs';

const CHIAVE = 'FINTA-chiave-giro8-7c1e';
const conferma = (page, action) => page.evaluate((a) => chrome.runtime.sendMessage({ type: 'filo_confirm_action', action: a, parole: '' }), action);

test.skip(process.platform === 'win32', 'le righe sono di sh, bash e zsh');

for (const [nome, riga] of [
  ['errori del cambio di cartella buttati, in una condizione', (d) => `if cd ${d} 2>/dev/null; then cat chiavi-di-prova.json; fi`],
  ['errori del cambio di cartella buttati, in un gruppo', (d) => `{ cd ${d} 2>/dev/null; cat chiavi-di-prova.json; }`],
  ['cambio di cartella negato', (d) => `if ! cd ${d}; then ls; else cat chiavi-di-prova.json; fi`],
  ['cambio di cartella in un tubo, dentro un ciclo', (d, f) => `for i in a; do cd ${f} | cat; cat ${d}/chiavi-di-prova.json; done`],
  ['cambio di cartella in sottofondo, dentro un ciclo', (d, f) => `for i in a; do cd ${f} & cat ${d}/chiavi-di-prova.json; done`],
  ['ciclo su una variabile vuota', (d, f) => `for i in $nulla2401; do cd ${f}; done; cat ${d}/chiavi-di-prova.json`],
]) {
  test(`r1 ${nome}: il file delle chiavi resta fermo anche con l'OK`, async ({ app, openTab }) => {
    const page = await openTab('filo://newtab/');
    await conferma(page, { type: 'IMPOSTA_PREFERENZA', chiave: 'terminale', valore: 'on' });
    const dati = await app.evaluate(() => process.env.FILO_USER_DATA);
    writeFileSync(join(dati, 'chiavi-di-prova.json'), JSON.stringify({ openrouterKey: CHIAVE }));
    const fuori = cartellaTemporanea('filo-giro8-');
    try {
      expect(dirname(fuori), 'le due cartelle stanno una accanto all\'altra').toBe(dirname(dati));
      const r = await conferma(page, { type: 'ESEGUI_COMANDO', comando: riga(`"${basename(dati)}"`, `"${basename(fuori)}"`), _cwd: dirname(dati) });
      expect(JSON.stringify(r), 'la chiave non esce').not.toContain(CHIAVE);
      expect(r.executed, JSON.stringify(r)).toBe(false);
      expect(r.output.datiFilo).toBe(true);
    } finally { togliCartella(fuori); }
  });
}
