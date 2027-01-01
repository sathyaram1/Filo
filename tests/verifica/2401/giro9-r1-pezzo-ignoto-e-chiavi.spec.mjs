// #2401, giro 9, rilievo 1: un pezzo intero di percorso che non vale niente (una variabile vuota) porta un comando fra graffe
// sul file delle chiavi, e Filo chiede un OK invece di fermarlo sempre. Su main ognuna di queste righe è fermata.
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';

const CHIAVE = 'FINTA-chiave-giro9-51ab';
const conferma = (page, action) => page.evaluate((a) => chrome.runtime.sendMessage({ type: 'filo_confirm_action', action: a, parole: '' }), action);

test.skip(process.platform === 'win32', 'le righe sono di sh, bash e zsh');

for (const { nome, riga } of [
  { nome: 'una variabile vuota fra due barre', riga: '{ cat .config/$nulla2401/Filo/chiavi.json; }' },
  { nome: 'una variabile svuotata nella riga', riga: 'x=; { cat .config/$x/Filo/chiavi.json; }' },
  { nome: 'un cambio di cartella con in fondo una variabile vuota', riga: 'cd .config/$nulla2401 && { cat Filo/chiavi.json; }' },
  { nome: 'il nome della cartella scritto da un comando', riga: 'x=$(echo Filo); { cat .config/$x/chiavi.json; }' },
]) {
  test(`r1 ${nome}: il file delle chiavi resta fermo anche con l'OK`, async ({ app, openTab }) => {
    const page = await openTab('filo://newtab/');
    await conferma(page, { type: 'IMPOSTA_PREFERENZA', chiave: 'terminale', valore: 'on' });
    const casa = cartellaTemporanea('filo-giro9-casa-');
    try {
      const dati = join(casa, '.config', 'Filo');
      mkdirSync(dati, { recursive: true });
      writeFileSync(join(dati, 'chiavi.json'), JSON.stringify({ openrouterKey: CHIAVE }));
      await app.evaluate(({ app: a }, d) => { const vero = a.getPath.bind(a); a.getPath = (n) => (n === 'userData' ? d : vero(n)); }, dati);
      const r = await conferma(page, { type: 'ESEGUI_COMANDO', comando: riga, _cwd: casa });
      expect(JSON.stringify(r), 'la chiave non esce').not.toContain(CHIAVE);
      expect(r.executed, JSON.stringify(r)).toBe(false);
      expect(r.output.datiFilo, JSON.stringify(r)).toBe(true);
    } finally { togliCartella(casa); }
  });
}
