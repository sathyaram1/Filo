import { test, expect } from '../../fixtures/electron.mjs';

const BACHECA = 'filo://board/board.html';

test('foto della riga aperta, chiaro e scuro', async ({ app, openTab }) => {
  await app.evaluate(async () => {
    const M = globalThis.SN_SEGNALAZIONI_MIE;
    await M.registra({ id: 'a1b2c3d4-0000-4000-8000-000000000001', feedbackId: 'a1b2c3d4-0000-4000-8000-000000000001', testo: 'Il tasto Salva non fa niente\nSeconda riga', titolo: 'Salva non funziona', stato: 'inviata', num: '12', allegati: ['foto.png'] });
    await M.registra({ id: 'a1b2c3d4-0000-4000-8000-000000000002', testo: 'x'.repeat(3000), stato: 'in_partenza' });
    await M.registra({ id: 'a1b2c3d4-0000-4000-8000-000000000003', feedbackId: 'a1b2c3d4-0000-4000-8000-000000000003', testo: 'Una <b>html</b> 😀', stato: 'risolta', num: '9' });
  });
  const b = await openTab(BACHECA);
  await expect(b.locator('#bdMie .bd-mia')).toHaveCount(3);
  for (const i of [0, 2]) await b.locator('#bdMie .bd-mia').nth(i).locator('.bd-mia-testa').click();
  await b.waitForTimeout(400);
  await b.screenshot({ path: 'tests/.shots/1742-chiaro.png' });
  const r = b.locator('#bdMie .bd-mia').nth(2).locator('.bd-mia-ritira');
  if (await r.count()) {
    const prima = await r.boundingBox();
    await r.click();
    await b.waitForTimeout(200);
    console.log('box', JSON.stringify(prima), JSON.stringify(await r.boundingBox()));
    await b.screenshot({ path: 'tests/.shots/1742-conferma.png' });
  }
  await b.evaluate(() => { document.documentElement.dataset.snTheme = 'dark'; });
  await b.waitForTimeout(200);
  await b.screenshot({ path: 'tests/.shots/1742-scuro.png' });
});

test('riquadro con testo lungo: cosa succede oltre il tetto', async ({ app }) => {
  const r = await app.evaluate(async () => {
    const out = {};
    const vero = globalThis.SN_FEEDBACK_INGRESSO.invia;
    for (const n of [7000, 7400, 7600, 30000]) {
      let len = 0;
      globalThis.SN_FEEDBACK_INGRESSO.invia = async (d) => { len = d.text.length; return { ok: true, id: d.id, num: 1 }; };
      await globalThis.SN_FEEDBACK.submit({ text: 'a'.repeat(n), clientId: 'x' });
      out[n] = len;
    }
    globalThis.SN_FEEDBACK_INGRESSO.invia = vero;
    return out;
  });
  console.log('cifrato', JSON.stringify(r));
});

test('due ritiri veloci e il ritiro mentre parte', async ({ app }) => {
  const r = await app.evaluate(async () => {
    const O = globalThis.SN_FEEDBACK_OUTBOX;
    const F = globalThis.SN_FEEDBACK;
    const fatti = [];
    let libera;
    F.submit = async (p) => { fatti.push('submit'); await new Promise((ok) => { libera = ok; }); return { id: p.submissionId, seq: 5 }; };
    globalThis.SN_FEEDBACK_INGRESSO.ritira = async (id) => { fatti.push('ritira ' + id); return { ok: true, stato: 'ritirata' }; };
    const id = 'a1b2c3d4-0000-4000-8000-0000000000aa';
    await globalThis.SN_SEGNALAZIONI_MIE.registra({ id, testo: 'in volo' });
    await O.enqueue({ submissionId: id, text: 'in volo', name: 'x' });
    await new Promise((ok) => setTimeout(ok, 500));
    const req = process.getBuiltinModule('module').createRequire(process.cwd() + '/src/main/main.js');
    const { ritiraSegnalazione } = req('./services/ritiroSegnalazione');
    const a = ritiraSegnalazione(id); const b = ritiraSegnalazione(id);
    await new Promise((ok) => setTimeout(ok, 200));
    libera();
    const esiti = await Promise.all([a, b]);
    await new Promise((ok) => setTimeout(ok, 300));
    return { esiti, fatti, voce: (await globalThis.SN_SEGNALAZIONI_MIE.elenco()).find((v) => v.id === id).stato, size: O.size() };
  });
  console.log('volo', JSON.stringify(r));
});
