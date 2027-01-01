// #2401, giro 8, rilievo 2: un comando che entra ed esce da molte cartelle tiene ferma tutta la finestra mentre Filo lo
// giudica, prima ancora di lanciarlo. Su main il giudizio dura pochi millesimi.
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { basename, dirname, join } from 'node:path';
import { mkdirSync } from 'node:fs';

const conferma = (page, action) => page.evaluate((a) => chrome.runtime.sendMessage({ type: 'filo_confirm_action', action: a, parole: '' }), action);
const numeri = (n) => Array.from({ length: n }, (_, i) => String(i + 1).padStart(2, '0'));

test.skip(process.platform === 'win32', 'le righe sono di sh, bash e zsh');

for (const [nome, riga] of [
  ['quaranta cartelle, con una condizione', `for d in ${numeri(40).join(' ')}; do if [ -d $d ]; then cd $d; ls; cd ..; fi; done`],
  ['tre anni per dodici mesi, contando i file', `for a in 01 02 03; do cd $a; for m in {01..12}; do cd $m; ls | wc -l; cd ..; done; cd ..; done`],
]) {
  test(`r2 ${nome}: la finestra non si ferma`, async ({ app, openTab }) => {
    test.setTimeout(120_000);
    const page = await openTab('filo://newtab/');
    await conferma(page, { type: 'IMPOSTA_PREFERENZA', chiave: 'terminale', valore: 'on' });
    const dove = cartellaTemporanea('filo-giro8-cicli-');
    try {
      for (const d of numeri(40)) mkdirSync(join(dove, d));
      for (const a of ['01', '02', '03']) for (const m of numeri(12)) mkdirSync(join(dove, a, m));
      await conferma(page, { type: 'ESEGUI_COMANDO', comando: `cd "${basename(dove)}"`, _cwd: dirname(dove) });
      // Il vuoto più lungo fra due battiti del processo che disegna e ascolta la finestra.
      const fermo = await app.evaluate(async (_e, comando) => {
        let ultimo = Date.now();
        let peggio = 0;
        const t = setInterval(() => { const ora = Date.now(); peggio = Math.max(peggio, ora - ultimo); ultimo = ora; }, 20);
        try { await globalThis.SN_EXECUTE_FILO_ACTION({ type: 'ESEGUI_COMANDO', comando }, {}); } finally {
          await new Promise((r) => setTimeout(r, 60));
          clearInterval(t);
        }
        return peggio;
      }, riga);
      console.log(`[2401] ${nome}: finestra ferma ${fermo} ms`);
      expect(fermo, 'la finestra risponde mentre Filo giudica il comando').toBeLessThan(1500);
    } finally { togliCartella(dove); }
  });
}
