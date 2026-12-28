// Un Markdown pieno di parentesi mai chiuse si apre come gli altri: la pagina non resta ferma.
import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';

for (const [nome, pezzo] of [['immagini', '![a]('], ['link', '[a](']]) {
  test(`r6 20 KB di ${nome} lasciati a metà: il file si vede entro pochi secondi`, async ({ app }) => {
    test.setTimeout(60_000);
    const f = join(cartellaInCasa('filo-3493-'), 'storto.md');
    writeFileSync(f, `# Titolo leggibile\n\n${pezzo.repeat(4000)}\n`);
    await home(app);
    await app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, f);
    const p = await aspettaFinestra(app, (w) => /codice\.html\?f=/.test(w.url()), 'il lettore non si è aperto');
    await expect(p.getByText('Titolo leggibile').first()).toBeVisible({ timeout: 10_000 });
  });
}
