// #1815 giro 3, rilievo 2: una trascrizione interrotta tiene i pezzi scritti, e la domanda sul riquadro riceve risposta.

import { test, expect } from '../../fixtures/electron.mjs';
import { statoDi, paginaDelloStrato, conta, scrivi } from '../../helpers/riquadri.mjs';
import { wav, trascrittoreFinto, apriMenu } from './aiuti-giro3.mjs';

const testoDelRiquadro = async (app, page) => (await statoDi(app, page, '.sn-popup-body'))?.testo || '';

test('r2 dopo un pezzo fallito la domanda nella casella del riquadro riceve risposta sul testo già scritto', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await trascrittoreFinto(app, { guasto: 'terzo' });
  const src = testServer.asset(wav(70), 'audio/wav');
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:24px">
    <audio id="a" src="${src}" controls style="display:block;width:320px"></audio></body></html>`);
  const menu = await apriMenu(page, '#a');
  await menu.scegli('Trascrivi');
  await expect.poll(() => conta(app, page, '.sn-popup .sn-msg-error'), { timeout: 60_000 }).toBe(1);
  expect(await testoDelRiquadro(app, page)).toMatch(/PEZZO-1[\s\S]*PEZZO-2/);
  await scrivi(app, page, '.sn-popup-input', 'di cosa parla?');
  await (await paginaDelloStrato(app, page)).keyboard.press('Enter');
  await expect.poll(() => testoDelRiquadro(app, page), { timeout: 30_000 }).toContain('RISPOSTA-DOMANDA');
  expect(await testoDelRiquadro(app, page)).not.toContain('non è più disponibile');
});
