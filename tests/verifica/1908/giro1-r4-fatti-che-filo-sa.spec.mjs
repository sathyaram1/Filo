// Verifica #1908 giro 1, r4: i fatti dello schema che Filo ha già nel registro dei cambi e nella cronologia non arrivano nel
// riquadro: chi ha messo il tetto e quando, da quando una protezione è accesa, quante volte hai visto il sito di cui ti fidi.
import { test, expect } from '../../fixtures/electron.mjs';

const esegui = (app, a, opz = {}) => app.evaluate((_e, [x, o]) => globalThis.SN_EXECUTE_FILO_ACTION(x, o), [a, opz]);
const pref = (chiave, valore) => ({ type: 'IMPOSTA_PREFERENZA', chiave, valore });
// «oggi», «dal 22 dicembre», «22/12»: qualunque modo di dire quando.
const QUANDO = /\b(oggi|ieri|stamattina|poco fa|adesso)\b.*|\b\d{1,2} (gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre)\b|\b\d{1,2}\/\d{1,2}\b/i;
const registro = (app) => app.evaluate(async () => { await globalThis.SN_REGISTRO_CAMBI.attesa?.(); return JSON.stringify(await globalThis.SN_REGISTRO_CAMBI.lista()); });
const detto = (r) => (r.riquadro.fatti || []).filter((f) => !/^Oggi: [\d.,]+ € al mese$/.test(f)).join('\n');

test('r4 alzare il tetto: il riquadro dice quando è stato messo quello di oggi', async ({ app }) => {
  await esegui(app, pref('limite_spesa', '3'), { confirmed: true });
  expect(await registro(app), 'Filo lo sa: il cambio sta nel registro').toContain('monthlyLimitEur');
  const r = await esegui(app, pref('limite_spesa', '800'));
  expect(r.needsConfirm).toBe(3);
  expect(detto(r), 'chi ha messo il tetto di oggi e quando').toMatch(QUANDO);
});

test('r4 spegnere il blocco dei popup: il riquadro dice da quando è acceso', async ({ app }) => {
  await esegui(app, pref('blocco_popup', 'no'), { confirmed: true });
  // Un altro cambio in mezzo: spegnere e riaccendere di fila il registro lo ritira.
  await esegui(app, pref('limite_spesa', '3'), { confirmed: true });
  await esegui(app, pref('blocco_popup', 'si'), { confirmed: true });
  expect(await registro(app), 'Filo lo sa: il cambio sta nel registro').toContain('blockPopups');
  const r = await esegui(app, pref('blocco_popup', 'no'));
  expect(r.needsConfirm).toBe(3);
  expect(detto(r), 'da quando la protezione è accesa').toMatch(QUANDO);
});
