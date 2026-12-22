// #3239 giro 1: dove si parla ancora del vecchio saldo, e dove quello che Filo sa della settimana dice meno, o altro,
// della pagina Uso di Filo. Orologio e stato finti: la notte dell'azzeramento e il freno comune.

import { test, expect } from '../../fixtures/electron.mjs';

test.use({ envInPiu: { TZ: 'Europe/Rome' } });

test('r2 la Cronologia non nomina più il saldo fra le attese di una risposta', async ({ app, openTab }) => {
  await app.evaluate(async () => {
    await globalThis.SN_HISTORY.append({
      action: 'filo_chat', input: 'prova', output: 'risposta', provider: 'openrouter', model: 'x/y', usage: { promptTokens: 100, completionTokens: 5 },
      timing: { firstReasoningMs: 400, firstTextMs: 1500, totalMs: 2250, preparazioneMs: 900, sistemaMs: 300, saldoMs: 600 },
    });
  });
  const storia = await openTab('filo://history/history.html');
  const tempi = storia.locator('.sn-history-timing').first();
  await expect(tempi).toBeVisible({ timeout: 8_000 });
  const titolo = await tempi.getAttribute('title');
  expect(titolo).toContain('ha aspettato');
  expect(titolo).not.toMatch(/saldo/i);
});

// Le righe «USO DELLA SETTIMANA» che la chat riceve, con lo stato calcolato dal modulo vero su un orologio finto.
const righe = (app, caso) => app.evaluate(async (_, c) => {
  const L = globalThis.SN_LIMITE_SETTIMANALE;
  const M = globalThis.SN_LIMITE_MAIN;
  const I = globalThis.SN_INGRESSO_MAIN;
  const veri = [M.perLePagine, M.leggi, I.posto];
  const DataVera = Date;
  globalThis.Date = class extends DataVera {
    constructor(...a) { super(...(a.length ? a : [c.ora])); }

    static now() { return c.ora; }
  };
  M.leggi = async () => {};
  const chiave = c.resto == null ? null : { data: { limit: 10, limit_remaining: c.resto, limit_reset: 'weekly' } };
  M.perLePagine = () => ({
    ...L.calcola({ chiave, lettaIl: c.ora, ora: c.ora, server: c.server || null, chiavePropria: Boolean(c.propria), inAttesa: Boolean(c.attesa) }),
    personale: !c.attesa,
  });
  I.posto = () => (c.attesa ? { stato: 'attesa', posizione: 3 } : { stato: 'ok' });
  try {
    const { stateText } = await globalThis.SN_FILO_STATE.assemble({ sistema: false, settimanaFresca: true });
    return stateText.slice(stateText.indexOf('USO DELLA SETTIMANA')).split('TAB APERTE')[0];
  } finally {
    globalThis.Date = DataVera;
    [M.perLePagine, M.leggi, I.posto] = veri;
  }
}, caso);

test('r3 nella notte dell’azzeramento Filo sa che si azzera oggi, con l’ora, come la pagina', async ({ app }) => {
  // Lunedì 21 dicembre 2026, 00:30 a Roma: si azzera all'una di oggi, non «lunedì» prossimo.
  const t = await righe(app, { ora: Date.UTC(2026, 11, 20, 23, 30), resto: 1 });
  expect(t).toContain('90%');
  expect(t).toMatch(/alle 01[:.]00/);
});

test('r3 in modalità leggera col freno comune Filo sa fino a quando, come la pagina', async ({ app }) => {
  const server = { frenoComune: { acceso: true, fino: Date.UTC(2027, 0, 5, 12) } };
  const ora = Date.UTC(2026, 11, 23, 12);
  const freno = await righe(app, { ora, resto: 8, server });
  expect.soft(freno, 'solo freno').toMatch(/5 gennaio/);
  const tutti = await righe(app, { ora, resto: 0.5, server });
  expect.soft(tutti, 'freno e soglia').toMatch(/5 gennaio/);
  expect.soft(tutti, 'freno e soglia').not.toMatch(/leggero fino a lunedì/);
});

test('r3 in lista d’attesa con la propria chiave già messa, Filo non dice che si può mettere', async ({ app }) => {
  const t = await righe(app, { ora: Date.UTC(2026, 11, 23, 12), attesa: true, propria: true });
  expect(t).toContain('posizione 3');
  expect(t).not.toMatch(/può usare una sua chiave/);
});
