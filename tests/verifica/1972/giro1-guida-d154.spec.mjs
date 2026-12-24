// Verifica #1972, giro 1: D-154 rifatta coi passi. La domanda nasce dalla validazione vera, arriva in Gestione dalla
// lettura vera dell'elenco, e l'owner segue la guida: numeri, link nel browser del computer, risposta che resta possibile.
import { test, expect } from '../../fixtures/electron.mjs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { MANAGE, PRATICHE, RIFERIMENTI, domanda, mainFinto, aspettaAvvio } from '../../helpers/gestioneMainFinto.mjs';
import { formattaDomanda } from '../../../scripts/domanda.mjs';

const require = createRequire(import.meta.url);
require(join(resolve(process.cwd()), 'src', 'shared', 'feedbackAttese.js'));
require(join(resolve(process.cwd()), 'src', 'shared', 'domande.js'));
const D = globalThis.SN_DOMANDE;

const LINK = [
  'https://github.com/sathyaram1/Filo/tree/worker/abc-20261020T101010Z/docs/automazioni',
  'https://github.com/sathyaram1/Filo/edit/worker/abc-20261020T101010Z/docs/automazioni/suite-nuova.yml',
  'https://github.com/sathyaram1/Filo/actions?query=branch%3Aworker%2Fabc&page=1#corse',
  'https://github.com/sathyaram1/Filo/settings/environments/123/edit',
];
const SCRITTA = {
  titolo: 'Accendere la nuova automazione delle prove', priorita: 'importante',
  contesto: 'La nuova automazione prova ogni fusione.', problema: 'Deve scegliere se metterla al posto di quella attiva.',
  opzioni: [
    { testo: 'Lasciare quella di adesso', pro: 'Niente da fare.', contro: 'Le prove restano lente.', azione: { tipo: 'archivia', feedbackId: 'fb-813' } },
    { testo: 'Metterla al posto di quella attiva', pro: 'Prove più veloci.', contro: 'Serve un passo suo.', azione: { tipo: 'riprendi', feedbackId: 'fb-813' } },
  ],
  consiglio: { opzione: 1, perche: 'Sono pochi clic.' }, blocca: true,
  passi: [
    { testo: 'Apra la cartella sul ramo di questo lavoro.', link: LINK[0], opzione: 1 },
    { testo: 'Apra suite-nuova.yml in modifica e cambi il percorso in .github/workflows/suite.yml.', link: LINK[1], opzione: 1 },
    { testo: 'Prema «Commit changes», poi di nuovo «Commit changes».', opzione: 1 },
    { testo: 'Controlli che la corsa sia partita.', link: LINK[2], opzione: 1 },
    { testo: 'Se chiede un permesso, lo dia dalla pagina dell’ambiente.', link: LINK[3], opzione: 1 },
  ],
};

test('D-154 rifatta: la guida arriva in Gestione, i link si aprono nel browser e la domanda si risponde', async ({ app, openTab }) => {
  const v = D.validaDomanda(SCRITTA);
  expect(v.ok, v.dettaglio).toBe(true);
  const d = domanda(154, v.domanda);
  const stampata = formattaDomanda(d, RIFERIMENTI, { quando: () => 'ora' });
  for (const l of LINK) expect(stampata).toContain(l);

  await mainFinto(app, { feedbacks: PRATICHE, riferimenti: RIFERIMENTI, domande: [d] });
  await app.evaluate(({ shell }) => { globalThis.__esterni = []; shell.openExternal = async (u) => { globalThis.__esterni.push(String(u)); }; });
  const page = await openTab(MANAGE);
  await aspettaAvvio(page);
  await page.locator('.mg-sezione[data-sezione="domande"]').click();
  await page.locator('#mgDomandeLista .mg-domanda[data-id="D-154"]').click();
  const dq = page.locator('#mgDomandaDettaglio .mg-dq[data-id="D-154"]');
  await expect(dq.locator('.mg-dq-passi-sez')).toContainText('Cosa deve fare lei');
  await expect(dq.locator('.mg-dq-passi-opzione')).toHaveText(['Se sceglie l\'opzione 2: Metterla al posto di quella attiva']);
  await expect(dq.locator('.mg-dq-passo')).toHaveCount(5);
  await dq.screenshot({ path: 'tests/.shots/verifica-1972.png' });

  const link = dq.locator('.mg-dq-passo-link');
  await expect(link).toHaveCount(4);
  for (let i = 0; i < 4; i++) {
    await link.nth(i).click();
    await expect.poll(() => app.evaluate(() => globalThis.__esterni.length)).toBe(i + 1);
  }
  await link.nth(0).click({ modifiers: ['Control'] });
  await link.nth(0).click({ modifiers: ['Shift'] });
  await expect.poll(() => app.evaluate(() => globalThis.__esterni)).toEqual([...LINK, LINK[0], LINK[0]]);
  expect(await app.evaluate(({ webContents, BrowserWindow }) => [webContents.getAllWebContents().filter((w) => /github/.test(w.getURL())).length, BrowserWindow.getAllWindows().filter((w) => /github/.test(w.webContents.getURL())).length])).toEqual([0, 0]);

  await dq.locator('.mg-dq-azione[data-scelta="1"]').click();
  await expect.poll(() => app.evaluate(() => globalThis.__mgFinto.domande[0].stato)).toBe('in_lavorazione');
});
