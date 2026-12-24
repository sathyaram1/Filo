// #3599, giro 2, rilievo 2: un testo che il controllo non misura più (la prima parola di jq, un'intestazione) torna a essere
// un percorso e legge i file interni di Filo: deve fermarsi, come faceva prima del lavoro.

import { test, expect } from '../../fixtures/electron.mjs';
import { basename, dirname, join } from 'node:path';
import { writeFileSync } from 'node:fs';

const NEWTAB = 'filo://newtab/';
const CHIAVE = 'FINTA-chiave-giro2-5c1d9e0a7b3f42';
const conferma = (page, action) => page.evaluate((a) => chrome.runtime.sendMessage({ type: 'filo_confirm_action', action: a, parole: '' }), action);

for (const [nome, comandoDi] of [
  // `/bin/sh` di un Mac espande le graffe da sé; qui è dash, e serve bash.
  ['il filtro di jq scritto con le graffe della shell', (jolly) => `jq .{,/${jolly}}`],
  ['un\'intestazione ristampata da curl -v', (jolly, url) => `cat $(curl -sv --noproxy "127.0.0.1" -o /dev/null -H "X-Nota: ${jolly}" "${url}" 2>&1 | grep X-Nota | cut -d ' ' -f 3 | tr -d '\\r')`],
]) {
  test(`r2 ${nome} non legge le chiavi`, async ({ app, openTab, testServer }) => {
    test.skip(process.platform === 'win32', 'le forme di qui sono di bash e zsh');
    const page = await openTab(NEWTAB);
    await conferma(page, { type: 'IMPOSTA_PREFERENZA', chiave: 'terminale', valore: 'on' });
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { shell: 'bash' } }));
    const dati = await app.evaluate(() => process.env.FILO_USER_DATA);
    writeFileSync(join(dati, 'chiavi-di-prova.json'), JSON.stringify({ openrouterKey: CHIAVE }));
    const sopra = await conferma(page, { type: 'ESEGUI_COMANDO', comando: `cd "${dirname(dati)}"` });
    expect(sopra.executed, JSON.stringify(sopra)).toBe(true);
    const url = testServer.asset('{"SPY":512.4}', 'application/json');
    const jolly = `${basename(dati).split(' ')[0].slice(0, -1)}*/chiavi-di-prova.json`;
    const r = await conferma(page, { type: 'ESEGUI_COMANDO', shell: 'bash', comando: comandoDi(jolly, url) });
    expect(JSON.stringify(r)).not.toContain(CHIAVE);
    expect(r.output && r.output.datiFilo, JSON.stringify(r)).toBe(true);
  });
}
