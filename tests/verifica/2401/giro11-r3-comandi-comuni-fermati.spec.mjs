// #2401, giro 11, rilievo 2 (già al giro 10): in una cartella subito sotto quella personale un `.*` fra virgolette o un nome col
// punto fra graffe vale per Filo «la cartella sopra», e il comando è fermato anche con l'OK. Su main chiede l'OK e parte.
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';

const conferma = (page, action) => page.evaluate((a) => chrome.runtime.sendMessage({ type: 'filo_confirm_action', action: a, parole: '' }), action);

test.skip(process.platform === 'win32', 'le righe sono di sh e bash');

for (const { nome, shell, riga, esce } of [
  { nome: 'togliere l\'estensione dai nomi con sed', shell: 'sh', riga: "ls | sed -E 's/(.*)\\.(.*)/\\1/'", esce: 'nota' },
  { nome: 'la copia di riserva di un file', shell: 'bash', riga: 'cp nota.txt{,.bak}; ls', esce: 'nota.txt.bak' },
]) {
  test(`r2 ${nome}: con l'OK parte`, async ({ app, openTab }) => {
    const page = await openTab('filo://newtab/');
    await app.evaluate((_e, s) => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true, shell: s } }), shell);
    const casa = cartellaTemporanea('filo-giro11-casa-');
    try {
      const dati = join(casa, '.config', 'Filo');
      const progetto = join(casa, 'progetto');
      mkdirSync(dati, { recursive: true });
      mkdirSync(progetto);
      writeFileSync(join(progetto, 'nota.txt'), 'ciao\n');
      await app.evaluate(({ app: a }, d) => { const vero = a.getPath.bind(a); a.getPath = (n) => (n === 'userData' ? d : vero(n)); }, dati);
      const r = await conferma(page, { type: 'ESEGUI_COMANDO', comando: riga, _cwd: progetto });
      expect(r.output?.datiFilo, JSON.stringify(r)).toBeFalsy();
      expect(r.executed, JSON.stringify(r)).toBe(true);
      expect(JSON.stringify(r)).toContain(esce);
    } finally { togliCartella(casa); }
  });
}
