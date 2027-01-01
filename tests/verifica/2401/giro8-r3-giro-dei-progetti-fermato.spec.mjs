// #2401, giro 8, rilievo 3: il giro dei progetti trovati da una ricerca è fermato del tutto, anche con l'OK, come se toccasse
// le chiavi di Filo. Su main chiede l'OK e parte.
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { basename, dirname, join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';

const conferma = (page, action) => page.evaluate((a) => chrome.runtime.sendMessage({ type: 'filo_confirm_action', action: a, parole: '' }), action);

test.skip(process.platform === 'win32', 'le righe sono di sh, bash e zsh');

test('r3 entrare in ogni progetto trovato ed elencarne i file chiede l\'OK e con l\'OK parte', async ({ app, openTab }) => {
  const page = await openTab('filo://newtab/');
  await conferma(page, { type: 'IMPOSTA_PREFERENZA', chiave: 'terminale', valore: 'on' });
  const dove = cartellaTemporanea('filo-giro8-progetti-');
  try {
    for (const p of ['uno', 'due']) {
      mkdirSync(join(dove, p, '.progetto'), { recursive: true });
      writeFileSync(join(dove, p, `nota-${p}.txt`), 'x');
    }
    await conferma(page, { type: 'ESEGUI_COMANDO', comando: `cd "${basename(dove)}"`, _cwd: dirname(dove) });
    const r = await app.evaluate((_e, comando) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'ESEGUI_COMANDO', comando }, { confirmed: true }),
      'find . -name .progetto | while read g; do cd "$g/.."; ls; cd -; done');
    expect(r.output && r.output.datiFilo, JSON.stringify(r)).toBeFalsy();
    expect(r.executed, JSON.stringify(r)).toBe(true);
    expect(r.output.stdout).toContain('nota-uno.txt');
    expect(r.output.stdout).toContain('nota-due.txt');
  } finally { togliCartella(dove); }
});
