// #4268 giro 1, r2: l'installatore di una versione vecchia, con quella nuova installata, non si elimina per sempre col sì.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { computer, controlla, messaggio } from './computer.mjs';

const CATASTO = { installatori: [{ file: 'jre-8u202.exe', prodotto: 'Java 8 Update 202', versione: '8.0.2020', peso: 5 }], cache: 0, avvii: [], programmi: [{ nome: 'Java 8 Update 391', versione: '8.0.3910' }] };

for (const livello of ['sempre', 'anticipo']) {
  test(`r2 il Java vecchio resta o si può rimettere, privacy «${livello}»`, async ({ app }) => {
    const pc = await computer(app, { ...CATASTO, livello });
    const casa = await home(app);
    if (await controlla(app) !== 'detto') return; // nessuna proposta: l'installatore resta dov'è
    await messaggio(casa, 'proposta').getByRole('button', { name: 'Sistema tutto' }).click();
    await expect(messaggio(casa, 'resoconto')).toBeVisible({ timeout: 20_000 });
    const daRimettere = await app.evaluate(async () => (await globalThis.SN_SALUTE_MAIN.tolti()).map((t) => t.nome));
    expect(pc.c('jre-8u202.exe') || daRimettere.includes('jre-8u202.exe')).toBe(true);
  });
}

test('r2 il modello legge la versione del file, non il nome di quella installata', async ({ app }) => {
  await computer(app, CATASTO);
  await controlla(app);
  const riga = (await app.evaluate(() => globalThis.__salute.chiamate)).map((c) => JSON.parse(c)[1].content).join('\n').split('\n').find((r) => /^i[0-9a-f]+ \|/.test(r));
  expect(riga).not.toContain('Update 391');
});
