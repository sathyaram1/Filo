// Verifica #1509 giro 2: nei riquadri rimasti nel documento del sito la correzione automatica deve lavorare come prima.
// Il ponte manda al campo una copia degli inserimenti: chi ascolta sul campo deve accettarla come gesto dell'utente.

import { test, expect } from '../../fixtures/electron.mjs';
import { nelMondoDiFilo, statoDi, clicca } from '../../helpers/riquadri.mjs';

const pagina = `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;padding:40px;font:16px sans-serif">
<p id="testo">Una pagina qualsiasi.</p></body></html>`;

const nelDocumento = async (app, page, sel) => {
  const s = await statoDi(app, page, sel);
  return s && !s.nelloStrato ? s : null;
};

test('r1 feedback nel documento del sito: la correzione automatica corregge la parola battuta', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  await app.evaluate(async () => { await globalThis.chrome.storage.local.set({ sn_autocorrect: { perchè: 'perché' } }); });
  const page = await testServer.openReady(openTab, pagina);
  await nelMondoDiFilo(app, page, () => {
    globalThis.SN_RIQUADRI_SOPRA.apri = () => false;
    globalThis.SN_FEEDBACK_UI.open();
  });
  await expect.poll(() => nelDocumento(app, page, '.sn-fb-text')).not.toBeNull();
  const dove = await clicca(app, page, '.sn-fb-text');
  await dove.keyboard.type('perchè ', { delay: 40 });
  await expect.poll(async () => (await statoDi(app, page, '.sn-fb-text'))?.valore, { timeout: 5_000 }).toBe('perché ');
});

test('r1 Modifica nel documento del sito: la correzione automatica corregge l\'istruzione', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  await app.evaluate(async () => { await globalThis.chrome.storage.local.set({ sn_autocorrect: { perchè: 'perché' } }); });
  const page = await testServer.openReady(openTab, pagina);
  await nelMondoDiFilo(app, page, () => {
    globalThis.SN_RIQUADRI_SOPRA.apri = () => false;
    globalThis.SN_EDITBOX.openEditBox('Un testo.', { sostituisci: () => {} });
  });
  await expect.poll(() => nelDocumento(app, page, '.sn-editbox-instruction')).not.toBeNull();
  const dove = await clicca(app, page, '.sn-editbox-instruction');
  await dove.keyboard.type('perchè ', { delay: 40 });
  await expect.poll(async () => (await statoDi(app, page, '.sn-editbox-instruction'))?.valore, { timeout: 5_000 }).toBe('perché ');
});
