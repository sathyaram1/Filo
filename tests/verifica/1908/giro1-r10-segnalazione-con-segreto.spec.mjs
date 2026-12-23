// Verifica #1908 giro 1, r10: una segnalazione chiesta in chat che contiene una password. Il riquadro con le parole non
// mostra né il testo che parte né le immagini allegate, e le immagini si perdono senza dirlo.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm, fillConfirmWords, scrollConfirmToEnd } from '../../helpers/confirm.mjs';

const TESTO = 'Entro nel sito della banca con la password: Tr0mbone!42 e la pagina resta bianca.';

async function apri(app) {
  const page = await home(app);
  await app.evaluate(() => {
    const FB = globalThis.SN_FEEDBACK;
    globalThis.__submitVero = FB.submit;
    globalThis.__depositati = [];
    FB.submit = async (p) => { globalThis.__depositati.push(JSON.parse(JSON.stringify(p))); return { id: `fb-${globalThis.__depositati.length}` }; };
  });
  await modelloFinto(app, [
    { text: '', toolCalls: [{ id: 'f1', name: 'INVIA_FEEDBACK', arguments: JSON.stringify({ titolo: 'Banca bianca', testo: TESTO, allegati: ['1'] }) }] },
    { text: 'Fatto.' },
  ]);
  await page.evaluate(async () => {
    const dt = new DataTransfer();
    const cv = new OffscreenCanvas(48, 32);
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#c45a3b';
    ctx.fillRect(0, 0, 48, 32);
    dt.items.add(new File([await cv.convertToBlob({ type: 'image/png' })], 'foto.png', { type: 'image/png' }));
    document.getElementById('inputForm').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await expect(page.locator('#imgPreviews .dash-img-preview img')).toHaveCount(1, { timeout: 5000 });
  await chiedi(page, `manda questo come feedback con l'immagine: ${TESTO}`);
  const b = page.locator('.dash-action-btn-primary').last();
  await expect(page.locator(CONFIRM_HOST).or(b).first()).toBeVisible({ timeout: 30_000 });
  if (!(await page.locator(CONFIRM_HOST).isVisible())) await b.click();
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'tests/.shots/v1908/segnalazione-segreto.png' });
  return { page, st: await confirmState(page) };
}
const chiudi = async (app) => {
  await app.evaluate(() => { if (globalThis.__submitVero) globalThis.SN_FEEDBACK.submit = globalThis.__submitVero; });
  await ripristina(app);
};

test('r10 una segnalazione con una password: il riquadro mostra il testo che parte', async ({ app }) => {
  test.setTimeout(90_000);
  const { page, st } = await apri(app);
  const visto = [st.title, ...(st.fatti || []), st.text].join('\n');
  await clickConfirm(page, 'cancel');
  await chiudi(app);
  expect(st.forte ?? st.hasInput).toBe(true);
  expect(visto, 'chi conferma legge cosa manda').toContain('la pagina resta bianca');
});

test('r10 una segnalazione con una password: l\'immagine allegata si vede e parte', async ({ app }) => {
  test.setTimeout(90_000);
  const { page, st } = await apri(app);
  await fillConfirmWords(page);
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'danger');
  await expect.poll(async () => {
    const n = await app.evaluate(() => globalThis.__depositati.length);
    if (!n && (await page.locator(CONFIRM_HOST).isVisible())) await clickConfirm(page, 'ok').catch(() => {});
    return n;
  }, { timeout: 25_000 }).toBe(1);
  const [p] = await app.evaluate(() => globalThis.__depositati);
  await chiudi(app);
  expect((st.allegati || []).length, 'la miniatura di ciò che parte').toBe(1);
  expect(p.images || [], 'l\'immagine che l\'utente ha chiesto di mandare').toHaveLength(1);
});
