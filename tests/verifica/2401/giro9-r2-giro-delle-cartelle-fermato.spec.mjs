// #2401, giro 9, rilievo 2: entrare in ogni sottocartella, guardarci dentro e tornare su è fermato del tutto, anche con l'OK, come
// se toccasse le chiavi di Filo. Su main chiede l'OK e parte.
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';

const conferma = (page, action) => page.evaluate((a) => chrome.runtime.sendMessage({ type: 'filo_confirm_action', action: a, parole: '' }), action);

test.skip(process.platform === 'win32', 'le righe sono di sh, bash e zsh');

for (const { nome, riga } of [
  { nome: 'guardare se c\'è una cartella', riga: 'for d in */; do cd "$d"; [ -d .git ] && ls; cd ..; done' },
  { nome: 'scrivere il nome della cartella', riga: 'for d in */; do cd "$d"; echo "== $d"; ls; cd ..; done' },
  { nome: 'contare i file', riga: 'for d in */; do cd "$d"; echo "$d: $(ls | wc -l)"; ls; cd ..; done' },
]) {
  test(`r2 ${nome} in ogni sottocartella chiede l'OK e con l'OK parte`, async ({ app, openTab }) => {
    const page = await openTab('filo://newtab/');
    await conferma(page, { type: 'IMPOSTA_PREFERENZA', chiave: 'terminale', valore: 'on' });
    const casa = cartellaTemporanea('filo-giro9-casa-');
    try {
      const dati = join(casa, '.config', 'Filo');
      mkdirSync(dati, { recursive: true });
      for (const p of ['uno', 'due']) {
        mkdirSync(join(casa, 'lavori', p, '.git'), { recursive: true });
        writeFileSync(join(casa, 'lavori', p, `nota-${p}.txt`), 'x');
      }
      await app.evaluate(({ app: a }, d) => { const vero = a.getPath.bind(a); a.getPath = (n) => (n === 'userData' ? d : vero(n)); }, dati);
      const r = await conferma(page, { type: 'ESEGUI_COMANDO', comando: riga, _cwd: join(casa, 'lavori') });
      expect(r.output && r.output.datiFilo, JSON.stringify(r)).toBeFalsy();
      expect(r.executed, JSON.stringify(r)).toBe(true);
      expect(r.output.stdout).toContain('nota-uno.txt');
      expect(r.output.stdout).toContain('nota-due.txt');
    } finally { togliCartella(casa); }
  });
}
