// «Seleziona tutto» nella pagina Markdown e nelle voci JSON prende il file, non i pezzi di Filo attorno.
import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { davanti } from '../../helpers/menuContestuale.mjs';

const appunti = (app) => app.evaluate(async ({ clipboard }) => String(await clipboard.readText()));

for (const [nome, testo, dentro] of [['L.md', '# Titolo\n\nprimo\n\nultima riga\n', 'ultima riga'], ['a.json', '{\n  "nome": "Irene",\n  "eta": 24\n}\n', 'Irene']]) {
  test(`r3 ${nome}: Ctrl+A e Ctrl+C copiano il file e non la casella di Filo`, async ({ app }) => {
    const f = join(cartellaInCasa('filo-3493-'), nome);
    writeFileSync(f, testo);
    await home(app);
    await app.evaluate(({ app: a, clipboard }, p) => { clipboard.writeText('VUOTO'); a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, f);
    const p = await aspettaFinestra(app, (w) => /codice\.html\?f=/.test(w.url()), 'il lettore non si è aperto');
    await p.locator('.sn-sidebar-casella .sn-sidebar-input textarea').waitFor();
    await davanti(app, p);
    await p.getByText(dentro).first().click();
    await p.keyboard.press('ControlOrMeta+a');
    await p.keyboard.press('ControlOrMeta+c');
    await expect.poll(() => appunti(app)).toContain(dentro);
    expect(await appunti(app)).not.toMatch(/Chiedi al file|↵|Copiato/);
  });
}
