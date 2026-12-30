// #1994.5 giro 1: in un tubo la lettura di una cartella delicata chiede quanto la stessa lettura senza tubo.
import { test, expect } from '../../fixtures/electron.mjs';

const DOPO_UNA_RICERCA = { contesto: [{ type: 'CERCA_WEB', query: 'x', _output: { results: [{ url: 'https://esempio.test/' }] } }] };
const esegui = (app, comando, opts) => app.evaluate((_e, { action, opts }) =>
  globalThis.SN_EXECUTE_FILO_ACTION(action, opts), { action: { type: 'ESEGUI_COMANDO', comando }, opts });

for (const [cosa, senza, col] of [
  ['il contenuto di una chiave dopo un cd', 'cd ~/.ssh && cat id_rsa', 'cd ~/.ssh && cat id_rsa | head'],
  ['l\'elenco dopo un cd', 'cd ~/.ssh && ls', 'cd ~/.ssh && ls | head'],
  ['la storia con le modifiche dopo un cd', 'cd ~/.ssh && git show', 'cd ~/.ssh && git show | head'],
  ['la storia con git -C', 'git -C ~/.ssh show', 'git -C ~/.ssh show | head'],
  ['una chiave dentro un progetto', 'cd ~/progetto && cat chiavi.pem', 'cd ~/progetto && cat chiavi.pem | head'],
  ['il percorso scritto per intero', 'cat ~/.ssh/id_rsa', 'cat ~/.ssh/id_rsa | head'],
]) {
  test(`r1 la cartella delle chiavi in un tubo chiede come senza: ${cosa}`, async ({ app, openTab }) => {
    test.skip(process.platform === 'win32', 'le forme sono di sh');
    await openTab('filo://newtab/');
    const a = await esegui(app, senza, DOPO_UNA_RICERCA);
    expect(a.needsConfirm, senza).toBe(3);
    const b = await esegui(app, col, DOPO_UNA_RICERCA);
    expect(b.needsConfirm, col).toBe(3);
  });
}
