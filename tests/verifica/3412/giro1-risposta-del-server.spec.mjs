// #3412, giro 1: la domanda come la rende il server vero dopo `smista consiglio` e dopo «Riapri» (forma presa da una
// corsa del server, non a mano): l'owner la trova fra le automatiche, la riapre e risponde altro.
import { test, expect } from '../../fixtures/electron.mjs';
import { MANAGE, PRATICHE, RIFERIMENTI, mainFinto, aspettaAvvio } from '../../helpers/gestioneMainFinto.mjs';

const F = 'fb-813';
const COMUNE = {
  id: 'D-1', numero: 1, priorita: 'importante', fiducia: 'fidato', fiduciaLavoro: 'fidato', perIlLavoro: null, radici: [],
  creataIl: 1797760861000, modificataIl: 1797761105000, origine: { tipo: 'feedback', id: F }, collegamenti: [], assorbite: [], nonAssorbireIn: [],
  titolo: 'Preparare prima il riquadro o al clic?', contesto: 'Un riquadro.', problema: 'Prepararlo prima costa memoria, al clic fa aspettare.', notePerAgenti: 'Misurato.',
  opzioni: [
    { testo: 'Al clic', pro: 'Meno memoria.', contro: 'Si aspetta.', azione: { tipo: 'riprendi', feedbackId: F } },
    { testo: 'Prima', pro: 'Subito pronto.', contro: '45 MB in più.', azione: { tipo: 'riprendi', feedbackId: F } },
  ],
  consiglio: { opzione: 1, perche: 'L’attesa si sente.' }, conNote: true, radiciIntere: true, fidabile: false, gruppo: '', gruppoSporco: false, principio: '',
  attesa: null, legata: F, blocca: true, provvisoria: null, nataSuChiuso: false, smistamento: '', compitoSmistamento: 'C-1', principioContestato: false,
  soloOwner: false, riservato: false, rispostaDaChiave: null, registrataDa: '', rispostaDaSessione: null, annullabile: false, confermaDi: '',
};
const SMISTAMENTO = { tipo: 'biglietto', fiducia: 'fidato', ruolo: 'smistamento' };
const TURNO = { autore: SMISTAMENTO, ora: 1797761105000, tipo: 'esito', testo: 'Risposta automatica fuori dall’elenco chiuso: opzione 2.\nSolo un tempo di <b>risposta</b>: si cambia dopo.' };
const CHIUSA = { ...COMUNE, stato: 'chiusa', conversazione: [TURNO],
  esito: { azione: { tipo: 'riprendi', feedbackId: F }, ok: true, applicataIl: 1797761105000, automatica: true, fuoriElenco: true, scelta: 1 } };
const RIAPERTA = { ...COMUNE, stato: 'aperta', esito: null,
  conversazione: [TURNO, { autore: { tipo: 'owner' }, ora: 1797761300000, tipo: 'esito', testo: 'Riaperta: questa la decidi tu. Quello che la risposta automatica ha già applicato resta finché non rispondi.' }] };

test('l’owner trova la risposta fuori elenco fra le automatiche, la riapre e sceglie l’altra opzione', async ({ app, openTab }) => {
  await mainFinto(app, { feedbacks: PRATICHE, riferimenti: RIFERIMENTI, domande: [CHIUSA] });
  await app.evaluate(({ ipcMain }, riaperta) => {
    const sotto = ipcMain._invokeHandlers.get('filo:message');
    globalThis.__mandati = [];
    ipcMain.removeHandler('filo:message');
    ipcMain.handle('filo:message', async (event, msg) => {
      if (/^domanda_(riapri|rispondi)$/.test(String(msg && msg.type))) globalThis.__mandati.push(msg);
      if (msg && msg.type === 'domanda_riapri') {
        globalThis.__mgFinto.domande = [riaperta];
        return { ok: true, domanda: riaperta };
      }
      return sotto(event, msg);
    });
  }, RIAPERTA);
  const page = await openTab(MANAGE);
  await aspettaAvvio(page);
  await page.locator('.mg-sezione[data-sezione="domande"]').click();
  await expect(page.locator('.mg-tab[data-tab="domande"]')).not.toContainText('(1)');
  await page.locator('.mg-tab[data-tab="domande-automatiche"]').click();
  const dq = page.locator('#mgDomandaDettaglio .mg-dq[data-id="D-1"]');
  await expect(page.locator('#mgDomandeLista .mg-domanda[data-id="D-1"] .mg-domanda-sotto')).toHaveText('scelta: Prima · fuori dall’elenco');
  await expect(dq.locator('.mg-dq-esito').first()).toContainText('fuori dall’elenco di quelle che decidi tu');
  // Il perché di un agente si legge, e resta testo.
  await expect(dq).toContainText('Solo un tempo di <b>risposta</b>: si cambia dopo.');
  await page.screenshot({ path: 'tests/.shots/verifica-3412-chiusa.png' });
  await dq.locator('button[data-fai="riapri"]').click();
  await expect(page.locator('.mg-tab[data-tab="domande"]')).toHaveText('Da rispondere (1)');
  await page.locator('.mg-tab[data-tab="domande"]').click();
  await expect(dq).toBeVisible();
  await expect(dq.locator('.mg-dq-esito')).toHaveCount(0);
  await page.screenshot({ path: 'tests/.shots/verifica-3412-riaperta.png' });
  await dq.locator('.mg-dq-opzione[data-indice="0"]').getByRole('button').first().click();
  await expect.poll(() => app.evaluate(() => globalThis.__mandati.map((m) => [m.type, m.id, m.scelta ?? null])))
    .toEqual([['domanda_riapri', 'D-1', null], ['domanda_rispondi', 'D-1', 0]]);
});
