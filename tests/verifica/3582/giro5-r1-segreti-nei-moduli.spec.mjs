import { expect, test } from '@playwright/test';
import { dopo } from './aiuto.mjs';

const scrivi = (sel, testo) => async (p) => { await p.click(sel); await p.keyboard.type(testo); };
const ALTRO = 'input:not([name=nome])';
const CASI = [
  ['il numero di carta in un campo col nome italiano', '<form><label>Numero carta <input name=numero_carta></label></form>', scrivi('input', '4111 1111 1111 1111'), '4111'],
  ['il numero di carta in un campo che lo dice solo nell\'etichetta', '<form><label for=a>Numero della carta di credito</label><input id=a name=campo1></form>', scrivi('input', '4111111111111111'), '4111'],
  ['il codice di verifica', '<form><label>Codice di verifica <input name=codice></label></form>', scrivi('input', '482913'), '482913'],
  ['la password che l\'utente si fa mostrare', '<form><input name=email><input name=pwd type=password><button type=button onclick="this.previousElementSibling.type=\'text\'">Mostra</button></form>',
    async (p) => { await scrivi('[name=pwd]', 'Segreta99')(p); await p.click('button'); }, 'Segreta99'],
];

for (const [cosa, html, fai, segreto] of CASI) {
  test(`r1 non resta scritto nel telefono: ${cosa}`, async () => {
    // Un campo normale accanto resta: la cura non è smettere di salvare i moduli.
    const s = await dopo(html.replace('<form>', '<form><input name=nome>'), async (p) => { await scrivi('[name=nome]', 'emma')(p); await fai(p); });
    expect(s.campi.map((c) => c.v)).toContain('emma');
    expect(JSON.stringify(s.campi)).not.toContain(segreto);
  });
}
