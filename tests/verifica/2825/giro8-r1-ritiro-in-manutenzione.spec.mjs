// Giro 8 di #2825: «Ritira» (arrivato da main) col server in manutenzione.
import { test, expect } from '../../fixtures/electron.mjs';

async function serverFinto(app) {
  await app.evaluate(() => {
    const s = globalThis.__server = { acceso: false };
    const vera = globalThis.fetch;
    const j = (status, corpo) => new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });
    globalThis.fetch = async (input, init = {}) => {
      const u = String((input && input.url) || input);
      if (u.includes('firestore.googleapis.com')) {
        if (u.includes('config/manutenzione')) return j(200, { fields: { attivo: { booleanValue: s.acceso } } });
        return j(404, { error: { status: 'NOT_FOUND', message: 'Document not found.' } });
      }
      if (/\/accounts:signUp\b/.test(u)) return j(200, { idToken: 'tok-installazione', refreshToken: 'r', expiresIn: '3600', localId: 'uid-installazione' });
      if (!/\/(feedbackSubmit|feedbackRitira)$/.test(u)) return vera(input, init);
      if (s.acceso) return j(503, { error: { status: 'UNAVAILABLE', message: globalThis.SN_MANUTENZIONE.FRASE, details: { reason: 'manutenzione' } } });
      return j(200, { result: { ok: true, stato: 'in_coda', id: JSON.parse(init.body).data.id, num: 2901 } });
    };
  });
}

test('r1 in manutenzione ritirare una segnalazione già arrivata dice che è la manutenzione, non la connessione', async ({ app, openTab }) => {
  await serverFinto(app);
  const page = await openTab('filo://board/board.html');
  await expect.poll(() => page.evaluate(() => typeof window.SN_FEEDBACK_UI?.open)).toBe('function');
  await page.evaluate(() => window.SN_FEEDBACK_UI.open());
  await page.locator('.sn-fb-text').fill('Mandata per sbaglio');
  await page.locator('.sn-fb-send').click();
  const riga = page.locator('#bdMie .bd-mia').first();
  await expect(riga.locator('.bd-mia-stato')).toHaveText('in coda', { timeout: 20_000 });
  await app.evaluate(() => { globalThis.__server.acceso = true; });
  await riga.locator('.bd-mia-testa').click();
  const ritira = riga.locator('.bd-mia-ritira');
  await ritira.click();
  await expect(ritira).toHaveText('Confermi?');
  await ritira.click();
  const esito = riga.locator('.bd-mia-esito');
  await expect(esito).toContainText('manutenzione');
  await expect(esito).not.toContainText('connessione');
});
