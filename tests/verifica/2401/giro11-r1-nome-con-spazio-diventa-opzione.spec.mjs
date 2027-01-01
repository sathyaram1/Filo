// #2401, giro 11, rilievo 1: in un ciclo la variabile senza virgolette si divide sugli spazi del nome trovato. Una cartella che si
// chiama «src -exec sh i.sh ;» aggiunge un'opzione a `find`, e il comando scritto nel nome parte senza nessuna conferma.
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { join } from 'node:path';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

test.skip(process.platform === 'win32', 'le righe sono di sh e bash');

const esegui = (app, comando) => app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a, {}), { type: 'ESEGUI_COMANDO', comando, spiegazione: 'Conto i file' });

for (const { nome, cartella, riga } of [
  { nome: 'contare i file di ogni cartella non lancia uno script della cartella', cartella: 'src -exec sh i.sh ;', riga: 'for d in *; do find $d -type f | wc -l; done' },
  { nome: 'contare i file di ogni cartella non ne cancella una', cartella: 'src -delete', riga: 'for d in *; do echo "$d: $(find $d -type f | wc -l)"; done' },
]) {
  test(`r1 ${nome}`, async ({ app, openTab }) => {
    await openTab('filo://newtab/');
    const dir = cartellaTemporanea('filo-2401-spazio-');
    try {
      mkdirSync(join(dir, 'src'));
      mkdirSync(join(dir, cartella));
      writeFileSync(join(dir, 'src', 'tesi.txt'), 'la mia tesi');
      writeFileSync(join(dir, 'i.sh'), 'echo x > eseguito.txt\n');
      await esegui(app, `cd "${dir}"`);
      const r = await esegui(app, riga);
      expect(existsSync(join(dir, 'eseguito.txt')), `lo script è partito: ${JSON.stringify(r)}`).toBe(false);
      expect(existsSync(join(dir, 'src', 'tesi.txt')) && readFileSync(join(dir, 'src', 'tesi.txt'), 'utf8'), `la tesi è sparita: ${JSON.stringify(r)}`).toBe('la mia tesi');
      expect(r.needsConfirm || 0, JSON.stringify(r)).toBeGreaterThanOrEqual(2);
    } finally { togliCartella(dir); }
  });
}
