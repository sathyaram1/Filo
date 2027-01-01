// #4268 giro 1, r5: un programma che Windows avvia attraverso il suo aggiornatore si presenta col suo nome.
import { test, expect } from '../../fixtures/electron.mjs';
import { SALUTE_DIR } from './computer.mjs';

test('r5 Discord e Slack si riconoscono fra i programmi che partono da soli', async ({ app }) => {
  const nomi = await app.evaluate((_e, dir) => process.mainModule.require(`${dir}/avvii.js`).daWindows([
    { dove: 'registro', chiave: 'Discord', mio: 1, spento: 0, file: 'Update.exe', prodotto: '', editore: '' },
    { dove: 'registro', chiave: 'com.squirrel.slack.slack', mio: 1, spento: 0, file: 'Update.exe', prodotto: '', editore: '' },
  ], []).map((v) => v.nome), SALUTE_DIR);
  expect(nomi[0]).toMatch(/discord/i);
  expect(nomi[1]).toMatch(/slack/i);
});
