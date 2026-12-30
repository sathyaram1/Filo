// #3790, giro 1, r2: chi ha segnalato un problema di sicurezza, alla chiusura, perde il titolo della sua segnalazione:
// «Le tue segnalazioni» e l'avviso «risolta» mostrano quello fisso della bacheca.

import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';

const CLIENT_ID = 'test-client-3790';
const TITOLO = 'Il riquadro di Filo si apre da solo su un sito';

test('r2 alla chiusura chi ha segnalato ritrova il suo titolo, nell’avviso e in «Le tue segnalazioni»', async ({ app, openTab }) => {
  const home = await aspettaFinestra(app, (w) => w.url().startsWith('filo://newtab'), 'la home dell\'avvio non è nata');
  await home.waitForFunction(() => window.__filoDashActions && window.__filoDashActions.ricompenseAvvio, null, { timeout: 0 });
  await home.evaluate(() => window.__filoDashActions.ricompenseAvvio());
  await app.evaluate(async (_e, { clientId, titolo }) => {
    await globalThis.chrome.storage.local.set({ sn_feedback_client_id: clientId });
    const H = globalThis.SN_FEEDBACK_CLIENT_ID_HASH;
    const clientIdHash = await H.hashClientId(clientId);
    // La segnalazione scritta da Filo in chat, col titolo che l'utente ha confermato.
    await globalThis.SN_SEGNALAZIONI_MIE.registra({ id: 'fbSic', testo: 'Una pagina apre il riquadro da sola.', titolo, daFilo: true });
    await globalThis.SN_SEGNALAZIONI_MIE.inviata('fbSic', { feedbackId: 'fbSic' });
    // La scheda che la bacheca riceve, fatta dalla regola vera.
    const card = {
      _id: 'fbSic',
      ...globalThis.SN_FEEDBACK_PUBLIC_VIEW.cardFor({
        _id: 'fbSic', name: titolo, status: 'done', seq: 12, subSeq: 0, sicurezza: true, clientId: 'filo:chat', clientIdHash,
        createdAt: '2026-12-01T10:00:00Z', userNote: 'Adesso il riquadro si apre solo se lo chiedi tu.',
      }),
    };
    globalThis.SN_FEEDBACK.listPublic = async () => [card];
    globalThis.SN_FEEDBACK.listAllPublic = async () => [card];
    globalThis.SN_FEEDBACK.getManyPublic = async (ids) => ((ids || []).map(String).includes('fbSic') ? [card] : []);
    await globalThis.SN_FEEDBACK_MINE.scrivi({ ids: ['fbSic'], checkedAt: 0 });
  }, { clientId: CLIENT_ID, titolo: TITOLO });

  await home.reload();
  await home.waitForFunction(() => window.__filoDashActions && window.__filoDashActions.ricompenseAvvio, null, { timeout: 0 });
  await home.evaluate(() => window.__filoDashActions.ricompenseAvvio());
  const overlay = home.locator('#thanksOverlay');
  await expect(overlay).toBeVisible();
  await home.screenshot({ path: 'tests/.shots/3790-r2-avviso.png' });

  const page = await openTab('filo://board/board.html#segnalazioni');
  const riga = page.locator('#bdMie .bd-mia-titolo').first();
  await expect(riga).toBeVisible();
  await page.screenshot({ path: 'tests/.shots/3790-r2-mie.png' });
  await expect.soft(overlay.locator('.dash-recap-title')).toHaveText(`Avevi chiesto «${TITOLO}»: adesso si può`);
  await expect.soft(riga).toHaveText(`#12 ${TITOLO}`);
});
