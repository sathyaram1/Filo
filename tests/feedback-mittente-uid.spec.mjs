// #1075 — nell'app vera il feedback porta l'uid dell'identità anonima dell'installazione, col token di quella: il
// server conta il tetto per mittente su quello. Prova il collegamento fatto all'avvio fra l'invio e l'identità; finta è
// solo la rete del processo principale. La logica dell'invio sta in tests/unit/feedbackMittenteUid.test.mjs.

import { test, expect } from './fixtures/electron.mjs';

test('un feedback spedito dall’app porta l’uid dell’installazione e il token che lo prova', async ({ app }) => {
  const esito = await app.evaluate(async () => {
    const corpo = Buffer.from(JSON.stringify({ user_id: 'uid-installazione', sub: 'uid-installazione' })).toString('base64url');
    const jwt = `intestazione.${corpo}.firma`;
    const json = (dati) => new Response(JSON.stringify(dati), { status: 200, headers: { 'Content-Type': 'application/json' } });
    const vero = globalThis.fetch;
    const scritture = [];
    globalThis.fetch = async (url, opts = {}) => {
      const u = String(url);
      if (u.includes('accounts:signUp')) return json({ idToken: jwt, refreshToken: 'r', expiresIn: '3600', localId: 'uid-installazione' });
      if (u.includes('securetoken')) return json({ id_token: jwt, refresh_token: 'r', expires_in: '3600', user_id: 'uid-installazione' });
      if (u.includes('/counters/')) {
        if (opts.method === 'PATCH') return json({});
        return json({ fields: { value: { integerValue: '5' } }, updateTime: '2026-12-01T00:00:00Z' });
      }
      if (u.includes(':commit')) {
        scritture.push({ campi: JSON.parse(opts.body).writes[0].update.fields, auth: (opts.headers || {}).Authorization || '' });
        return json({ writeResults: [{}] });
      }
      return vero(url, opts);
    };
    const t0 = Date.now();
    try {
      await globalThis.SN_FEEDBACK.submit({ text: 'il tasto non risponde', clientId: 'cli-spec', submissionId: 'uid-spec-aaaa-0001' });
    } finally {
      globalThis.fetch = vero;
    }
    return { ms: Date.now() - t0, scritture };
  });
  console.log(`[1075] invio con l'identità dell'installazione in ${esito.ms} ms`);
  expect(esito.scritture).toHaveLength(1);
  const { campi, auth } = esito.scritture[0];
  const uid = campi.authUid && campi.authUid.stringValue;
  expect(uid, 'il feedback parte senza mittente: finisce nel secchio di chi non dice chi è').toBeTruthy();
  expect(auth).toMatch(/^Bearer /);
  const nelToken = JSON.parse(Buffer.from(auth.slice(7).split('.')[1], 'base64url').toString('utf8'));
  expect(nelToken.user_id || nelToken.sub).toBe(uid);
});
