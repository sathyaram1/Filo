import { test, expect } from '../../fixtures/electron.mjs';
import { MANAGE, PRATICHE, RIFERIMENTI, mainFinto, aspettaAvvio, domanda } from '../../helpers/gestioneMainFinto.mjs';

test('esplora', async ({ app, openTab }) => {
  const RIP = { tipo: 'riprendi', feedbackId: 'fb-813' };
  const a = domanda(40, {
    titolo: 'Il bordo freddo dei menu', assorbite: ['D-41', 'D-42'], contesto: 'Il menu ha un bordo grigio.', problema: 'Lo scaldo?',
    opzioni: [{ testo: 'Scaldalo', pro: 'Coerente.', contro: 'Un giro in più.', azione: RIP }, { testo: 'Lascialo', pro: 'Niente lavoro.', contro: 'Resta freddo.', azione: { tipo: 'nessuna' } }],
    consiglio: { opzione: 0, perche: 'È più caldo.' },
  });
  const via = (n, t) => domanda(n, { titolo: t, stato: 'superata', esito: { ok: true, superata: 'assorbita in D-40', superataDa: 'D-40', assorbita: true } });
  const cfg = { feedbacks: PRATICHE, riferimenti: RIFERIMENTI, domande: [a, via(41, 'Il bordo delle schede'), via(42, 'Il bordo dei riquadri'), domanda(43)] };
  await mainFinto(app, cfg);
  const page = await openTab(MANAGE);
  await aspettaAvvio(page);
  await page.locator('.mg-sezione[data-sezione="domande"]').click();
  await page.locator('#mgDomandeLista .mg-domanda[data-id="D-40"]').click();
  const s = page.locator('#mgDomandaDettaglio .mg-dq[data-id="D-40"]');
  await s.locator('.mg-dq-testo').fill('sto scrivendo');
  // La proposta arriva a pagina aperta.
  await page.evaluate((d) => window.__mgTest.setDomande(d.domande, { riferimenti: d.riferimenti }), {
    riferimenti: RIFERIMENTI,
    domande: cfg.domande.map((d) => (d.id === 'D-40' ? Object.assign({}, d, { proposta: 'Un bordo caldo solo per tutto Filo: copre menu, schede e riquadri.', modificataIl: Date.now() }) : d)),
  });
  await expect(s.locator('.mg-dq-proposta')).toBeVisible();
  await expect(s.locator('.mg-dq-testo')).toHaveValue('sto scrivendo');
  await page.screenshot({ path: 'tests/.shots/v2542-pagina.png' });
  await s.locator('.mg-dq-testo').scrollIntoViewIfNeeded();
  await s.locator('.mg-dq-testo').evaluate((n) => { const b = document.getElementById('mgDomandaDettaglio'); b.scrollTop = b.scrollHeight; });
  await page.screenshot({ path: 'tests/.shots/v2542-pagina-giu.png' });
  console.log(await s.innerText());
  await page.locator('#mgDomandeTutte').check();
  await page.locator('#mgDomandeConsiglioSel').click();
  await page.screenshot({ path: 'tests/.shots/v2542-blocco.png' });
  console.log('CONFERMA', await page.locator('#mgDomandeConferma').innerText());
});
