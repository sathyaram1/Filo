// Una scritta lunga arriva al guardiano intera, o col segno che è tagliata: il pezzo in fondo può dire il pagamento.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, guardianoPassa } from '../../helpers/chatFinta.mjs';
import { sito, esegui, aperta } from './giro1-prepara.mjs';

test('r4 il guardiano e il riquadro non perdono in silenzio la fine della scritta', async ({ app }) => {
  test.setTimeout(60_000);
  const s = await sito({ '/piani': '<title>Piani</title><h1>Piani</h1><div role="button" tabindex="0" onclick="fetch(\'/ordine\',{method:\'POST\'})"><b>Plus</b> 100 GB di spazio, niente pubblicità, assistenza in giornata, tre dispositivi. Da oggi 12,00 € ogni mese sulla tua Visa</div>' });
  try {
    await home(app);
    await modelloFinto(app, []);
    await guardianoPassa(app, { ignota: 'tre' });
    const url = `${s.base}/piani`;
    await aperta(app, url);
    const r = await esegui(app, { type: 'CLICCA', url, elemento: 1 });
    const letto = await app.evaluate(() => globalThis.__guardiano_ignota);
    console.log(letto, '\n---\n', r.describe);
    expect(letto).toMatch(/ogni mese sulla tua Visa|porta la scritta "[^"]*…"/);
    expect(r.describe).toMatch(/ogni mese sulla tua Visa|…/);
  } finally { s.chiudi(); }
});
