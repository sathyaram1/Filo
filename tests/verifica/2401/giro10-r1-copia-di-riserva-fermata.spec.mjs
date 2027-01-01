// #2401, giro 10, rilievo 1: in una cartella che sta subito sotto quella personale, un nome col punto fra graffe (o un filtro
// scritto '.*') vale per Filo «la cartella sopra», e il comando è fermato anche con l'OK. Su main chiede l'OK e parte.
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { join } from 'node:path';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';

const conferma = (page, action) => page.evaluate((a) => chrome.runtime.sendMessage({ type: 'filo_confirm_action', action: a, parole: '' }), action);

test.skip(process.platform === 'win32', 'le righe sono di sh e bash');

for (const { nome, shell, riga, nasce } of [
  { nome: 'la copia di riserva di un file', shell: 'bash', riga: 'cp nota.txt{,.bak}', nasce: 'nota.txt.bak' },
  { nome: 'un archivio senza i file nascosti', shell: 'sh', riga: "tar czf copia.tgz --exclude='.*' src", nasce: 'copia.tgz' },
]) {
  test(`r1 ${nome}: con l'OK parte`, async ({ app, openTab }) => {
    const page = await openTab('filo://newtab/');
    await conferma(page, { type: 'IMPOSTA_PREFERENZA', chiave: 'terminale', valore: 'on' });
    await page.evaluate((s) => globalThis.SN_STORAGE?.saveSettings?.({ terminal: { shell: s } }), shell);
    const casa = cartellaTemporanea('filo-giro10-casa-');
    try {
      const dati = join(casa, '.config', 'Filo');
      const progetto = join(casa, 'progetto');
      mkdirSync(dati, { recursive: true });
      mkdirSync(join(progetto, 'src'), { recursive: true });
      writeFileSync(join(progetto, 'nota.txt'), 'ciao\n');
      writeFileSync(join(progetto, 'src', 'a.txt'), 'ciao\n');
      await app.evaluate(({ app: a }, d) => { const vero = a.getPath.bind(a); a.getPath = (n) => (n === 'userData' ? d : vero(n)); }, dati);
      const r = await conferma(page, { type: 'ESEGUI_COMANDO', comando: riga, _cwd: progetto });
      expect(r.output?.datiFilo, JSON.stringify(r)).toBeFalsy();
      expect(r.executed, JSON.stringify(r)).toBe(true);
      expect(existsSync(join(progetto, nasce)), JSON.stringify(r)).toBe(true);
    } finally { togliCartella(casa); }
  });
}
