// Giro 9 di #2825: a sola lettura accesa questi gesti dicono ancora una causa falsa (rete, o account non autorizzato).
import { test, expect } from '../../fixtures/electron.mjs';

async function serverFinto(app, acceso) {
  await app.evaluate((_e, acceso) => {
    const s = globalThis.__server = { acceso };
    const vera = globalThis.fetch;
    const j = (status, corpo) => new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });
    globalThis.fetch = async (input, init = {}) => {
      const u = String((input && input.url) || input);
      if (u.includes('firestore.googleapis.com')) {
        if (u.includes('config/manutenzione')) return j(200, { fields: { attivo: { booleanValue: s.acceso } } });
        if (u.includes(':commit')) return j(403, { error: { status: 'PERMISSION_DENIED', message: 'Missing or insufficient permissions.' } });
        if (u.includes('/config/models')) return j(200, { fields: {} });
        if (u.includes('/config/versioniRitirate')) return j(200, { fields: { versioni: { arrayValue: { values: [{ stringValue: '0.3.9' }] } } } });
        if (u.includes('/ancoreRilascio')) return j(200, { documents: ['0.3.9', '0.3.10', '0.3.11'].map((v) => ({ name: `x/ancoreRilascio/v${v}` })) });
        return j(404, { error: { status: 'NOT_FOUND', message: 'Document not found.' } });
      }
      if (/\/accounts:signUp\b/.test(u)) return j(200, { idToken: 'tok-anon', refreshToken: 'r', expiresIn: '3600', localId: 'uid-installazione' });
      if (!/\/(feedbackSubmit|feedbackRitira)$/.test(u)) return vera(input, init);
      if (s.acceso) return j(503, { error: { status: 'UNAVAILABLE', message: globalThis.SN_MANUTENZIONE.FRASE, details: { reason: 'manutenzione' } } });
      return j(200, { result: { ok: true, stato: 'in_coda', id: JSON.parse(init.body).data.id, num: 2901 } });
    };
  }, acceso);
}

test('r1 ritirare una segnalazione già arrivata dice che è la manutenzione, non la connessione', async ({ app, openTab }) => {
  await serverFinto(app, false);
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

// I due salvataggi dell'owner in Gestione che scrivono nel database senza passare dalla frase comune.
const salva = (app, cosa) => app.evaluate(async (_e, cosa) => {
  const M = process.getBuiltinModule('module');
  const req = M.createRequire(`${process.cwd()}/src/main/main.js`);
  Object.assign(req('./auth/google-auth'), { isAdmin: () => true, isSignedIn: () => true, getIdToken: async () => 'tok' });
  // Le letture passano da una sessione di rete sua, che il finto qui sopra non vede.
  Object.assign(req('./ancoraRilascio'), { leggiRitirate: async () => ['0.3.9'], leggiPubblicate: async () => ['0.3.11', '0.3.10', '0.3.9'] });
  try {
    if (cosa === 'versione') return JSON.stringify(await req('./services/versioniRitirate').imposta('0.3.10', true));
    const E = globalThis.SN_ELENCO_IMPOSTAZIONI || {};
    const P = req('./services/partenze');
    const voce = P.perGestione().gruppi.flatMap((g) => g.voci).find((v) => v.tipo === 'interruttore' || typeof v.codice === 'boolean');
    void E;
    return JSON.stringify(await P.cambia({ voce: voce.percorso, valore: !voce.codice }, 'tok'));
  } catch (e) { return e.message; }
}, cosa);

for (const cosa of ['versione', 'partenza']) {
  test(`r1 ${cosa === 'versione' ? 'ritirare una versione' : 'cambiare una partenza'} in Gestione dice che è la manutenzione, non l'account`, async ({ app }) => {
    await serverFinto(app, true);
    const detto = await salva(app, cosa);
    console.log(cosa, '→', detto);
    expect(detto).toContain('manutenzione');
  });
}
