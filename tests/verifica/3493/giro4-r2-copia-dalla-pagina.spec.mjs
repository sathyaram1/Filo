// Dalla pagina Markdown e dalle voci JSON la copia porta via il testo del file: password vera, e niente pezzi di Filo.
import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { davanti, menuDi } from '../../helpers/menuContestuale.mjs';

const appunti = (app) => app.evaluate(async ({ clipboard }) => String(await clipboard.readText()));
async function apri(app, nome, testo) {
  const f = join(cartellaInCasa('filo-3493-'), nome);
  writeFileSync(f, testo);
  await home(app);
  await app.evaluate(({ app: a, clipboard }, p) => { clipboard.writeText('VUOTO'); a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, f);
  const p = await aspettaFinestra(app, (w) => /codice\.html\?f=/.test(w.url()), 'il lettore non si è aperto');
  await p.waitForFunction(() => window.__filoCodice && window.__filoCodice.vista());
  await p.locator('.sn-sidebar-casella .sn-sidebar-input textarea').waitFor();
  await davanti(app, p);
  return p;
}
const MD = '# Accesso\n\nPassword: Tramonto!42x\n\nultima riga\n';
const scegli = (p) => p.locator('.lf-md p').first().evaluate((el) => { const s = getSelection(); s.removeAllRanges(); const r = document.createRange(); r.selectNodeContents(el); s.addRange(r); });

test('r2 pagina Markdown: Ctrl+C su una password coperta copia quella vera', async ({ app }) => {
  const p = await apri(app, 'L.md', MD);
  await scegli(p);
  await p.keyboard.press('ControlOrMeta+c');
  await expect.poll(() => appunti(app)).toContain('Tramonto!42x');
});

test('r2 pagina Markdown: «Copia» del tasto destro su una password coperta copia quella vera', async ({ app }) => {
  const p = await apri(app, 'L.md', MD);
  await scegli(p);
  await p.locator('.lf-md p').first().click({ button: 'right', position: { x: 20, y: 8 } });
  await menuDi(p).scegli('Copia');
  await expect.poll(() => appunti(app)).toContain('Tramonto!42x');
});

for (const [nome, testo, dentro] of [['L.md', '# Titolo\n\nprimo\n\nultima riga\n', 'ultima riga'], ['a.json', '{\n  "nome": "Irene",\n  "eta": 24\n}\n', 'Irene']]) {
  test(`r3 ${nome}: Ctrl+A e Ctrl+C copiano il file e non la casella di Filo`, async ({ app }) => {
    const p = await apri(app, nome, testo);
    await p.getByText(dentro).first().click();
    await p.keyboard.press('ControlOrMeta+a');
    await p.keyboard.press('ControlOrMeta+c');
    await expect.poll(() => appunti(app)).toContain(dentro);
    const t = await appunti(app);
    expect(t).not.toMatch(/Chiedi al file|↵|Copiato/);
  });
}
