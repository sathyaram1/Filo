import { expect, test } from '@playwright/test';
import { dopo } from './aiuto.mjs';

const CASI = [
  ['un ordinamento', '<select name=ordina><option>Rilevanza<option>Prezzo</select>', async (p) => { await p.click('select'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); }],
  ['un filtro del negozio', '<label><input type=checkbox name=colore>Bianco</label>', (p) => p.click('input')],
  ['un accesso', '<form><input name=utente><input name=pwd type=password></form>', async (p) => { await p.click('[name=utente]'); await p.keyboard.type('emma'); }],
];

for (const [cosa, html, fai] of CASI) {
  test(`r9 non conta come modulo a metà: ${cosa}`, async () => {
    expect((await dopo(html, fai)).campi).toEqual([]);
  });
}
