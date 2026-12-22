// #1705.1, giro 1: il secondo suggerimento cambia la richiesta messa dal primo, non le parole uguali scritte dall'utente.
import { test, expect } from '../../fixtures/electron.mjs';
import { homeConSuggerimenti, ripristinaModelli } from '../../helpers/suggerimentiHome.mjs';

const VOCI = [
  { text: 'Che tempo fa', action: { type: 'CHAT', prompt: 'meteo di oggi' } },
  { text: 'Leggi le notizie', action: { type: 'CHAT', prompt: 'riassumimi le notizie' } },
];

test.afterEach(async ({ app }) => { await ripristinaModelli(app); });

test('r2 le parole aggiunte dall\'utente dopo la richiesta restano, anche se la ripetono', async ({ app }) => {
  const { campo, suggerimento } = await homeConSuggerimenti(app, VOCI);
  await suggerimento(VOCI[0].text).click();
  await campo.press('ControlOrMeta+End');
  await campo.pressSequentially(' e confrontalo: ieri era peggio del meteo di oggi?');
  await suggerimento(VOCI[1].text).click();
  await expect(campo).toHaveValue('riassumimi le notizie e confrontalo: ieri era peggio del meteo di oggi?');
});
