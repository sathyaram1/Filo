// #4505, giro 1, rilievo 1: le proposte nate da una mail si decidono anche dall'elenco delle Preferenze.
import { test, expect } from '../../fixtures/electron.mjs';
import { modello, gmailDietro } from '../../helpers/postaInChat.mjs';
import { PREF, righe, chiama, giro, faiIlGiro, mailDiOggi } from './aiuti.mjs';

const sveglie = (app) => app.evaluate(async () => (await globalThis.SN_FILO_MEMORY.listTimers()).length);

test('r1 dall\'elenco una proposta della posta si approva, si annulla e si scarta', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  await modello(app, [{ text: 'ok' }]);
  await giro(app, [
    chiama('posta_letta', { riassunto: 'La visita è fissata.', fatti: [] }),
    chiama('promemoria', { azione: 'sveglia', orario: '07:00', etichetta: 'Visita' }),
    chiama('file', { azione: 'appunto', testo: 'Portare la ricevuta', contesto: 'visita' }),
  ]);
  await gmailDietro(app, shell, openTab, testServer, { posta: [mailDiOggi()] });
  await faiIlGiro(app);
  const pref = await openTab(PREF);
  await expect(righe(pref)).toHaveCount(2, { timeout: 15_000 });
  const sveglia = righe(pref).filter({ hasText: 'sveglia' });
  await sveglia.getByRole('button', { name: 'Approva' }).click();
  await expect(sveglia).toContainText('Fatto');
  expect(await sveglie(app)).toBe(1);
  await sveglia.getByRole('button', { name: 'Annulla' }).click();
  await expect(sveglia.getByRole('button', { name: 'Approva' })).toBeVisible();
  expect(await sveglie(app)).toBe(0);
  const appunto = righe(pref).filter({ hasText: 'ricevuta' });
  await appunto.getByRole('button', { name: 'Scarta' }).click();
  await expect(appunto).toContainText('Scartata');
});
