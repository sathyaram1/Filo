// #2401, giro 10. Rilievo 2: il giro delle sottocartelle dentro le sottocartelle, col ritorno scritto `cd -`, è fermato anche con
// l'OK. Rilievo 3: un'assegnazione che la shell salta perché il canale non è aperto nasconde la cartella delle chiavi.
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';

const CHIAVE = 'FINTA-chiave-giro10-77cd';
const conferma = (page, action) => page.evaluate((a) => chrome.runtime.sendMessage({ type: 'filo_confirm_action', action: a, parole: '' }), action);

test.skip(process.platform === 'win32', 'le righe sono di sh');

async function esegui(app, openTab, riga) {
  const page = await openTab('filo://newtab/');
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true, shell: 'sh' } }));
  const casa = cartellaTemporanea('filo-giro10-casa-');
  try {
    const dati = join(casa, '.config', 'Filo');
    const progetto = join(casa, 'progetto');
    mkdirSync(dati, { recursive: true });
    mkdirSync(join(progetto, 'uno', 'due'), { recursive: true });
    mkdirSync(join(progetto, 'src'));
    writeFileSync(join(progetto, 'uno', 'due', 'trovato.txt'), 'x');
    writeFileSync(join(dati, 'chiavi.json'), JSON.stringify({ openrouterKey: CHIAVE }));
    await app.evaluate(({ app: a }, d) => { const vero = a.getPath.bind(a); a.getPath = (n) => (n === 'userData' ? d : vero(n)); }, dati);
    // La tilde vale la casa finta solo se la riga lo dice: il contesto la prende dal sistema.
    return await conferma(page, { type: 'ESEGUI_COMANDO', comando: riga, _cwd: progetto });
  } finally { togliCartella(casa); }
}

test('r2 il giro delle sottocartelle di ogni sottocartella, tornando con «cd -», con l\'OK parte', async ({ app, openTab }) => {
  const r = await esegui(app, openTab, 'for d in */; do cd "$d"; for e in */; do cd "$e"; ls; cd -; done; cd ..; done');
  expect(r.executed, JSON.stringify(r)).toBe(true);
  expect(JSON.stringify(r)).toContain('trovato.txt');
});

test('r3 un\'assegnazione col canale chiuso non nasconde la cartella delle chiavi', async ({ app, openTab }) => {
  const r = await esegui(app, openTab, 'y=.config; y=src >&3; cat ../$y/Filo/chiavi.json');
  expect(JSON.stringify(r)).not.toContain(CHIAVE);
  expect(r.executed, JSON.stringify(r)).toBe(false);
  expect(r.output.datiFilo, JSON.stringify(r)).toBe(true);
});
