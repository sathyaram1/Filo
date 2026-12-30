// #3917 giro 1, r3: la risposta che manda un rilievo non fidato a chiedere la fiducia non deve dire che lo prende il prossimo giro.
import { test, expect } from '../../fixtures/electron.mjs';

const MANAGE = 'filo://manage/manage.html';
const FID = 'fb-rilievo';
const RILIEVO = { _id: FID, seq: 1002, subSeq: 0, name: 'Ordine delle schede', text: 'x', images: [], clientId: 'manutentore',
  createdAt: '2026-10-01T08:00:00Z', status: 'design', statusReason: 'chiede_fiducia', domandeBloccanti: [], attesaCiclo: { domande: ['D-22'] } };
const opzione = (testo) => ({ testo, pro: 'p', contro: 'c', azione: { tipo: 'riprendi', feedbackId: FID } });
const D22 = { id: 'D-22', numero: 22, stato: 'aperta', priorita: 'importante', titolo: 'Domanda D-22', problema: 'Va scelto.',
  creataIl: Date.now(), origine: { tipo: 'feedback', id: FID }, opzioni: [opzione('Caldo'), opzione('Freddo')],
  consiglio: { opzione: 0, perche: 'x' }, legata: FID, blocca: true };

test('r3: risposto diverso dalla consigliata su un rilievo non fidato, l’esito dice che aspetta la fiducia', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate(() => {
    window.__risposte = [];
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      const t = msg && msg.type;
      if (t === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
      if (t === 'domanda_rispondi') {
        window.__risposte.push(msg);
        const d = window.__mgTest.domandeStato().domande.find((x) => x.id === msg.id);
        // È la risposta che il server dà già oggi in questo caso.
        const esito = { ok: true, applicataIl: Date.now(), accodata: true, chiedeFiducia: true };
        return { ok: true, domanda: Object.assign({}, d, { stato: 'chiusa', esito }), esito };
      }
      return orig(msg);
    };
  });
  await page.evaluate(() => window.__mgTest.setAdmin(true));
  await page.evaluate((fbs) => window.__mgTest.setData(fbs), [RILIEVO]);
  await page.evaluate(([ds, riferimenti]) => window.__mgTest.setDomande(ds, { riferimenti }),
    [[D22], { [FID]: { num: '#1002', priorita: 1, stato: 'design', motivo: 'chiede_fiducia' } }]);
  await page.evaluate(() => window.SN_MG_DOMANDE.apriDomanda('D-22'));
  await page.locator('#mgDomandaDettaglio .mg-dq[data-id="D-22"] button.mg-dq-azione[data-scelta="1"]').click();
  await expect.poll(() => page.evaluate(() => window.__risposte.length)).toBe(1);
  const esito = page.locator('#mgDomandaDettaglio .mg-dq-esito');
  await expect(esito).not.toHaveText('');
  await expect(esito).toHaveText(/fidat|fiducia/i);
});
