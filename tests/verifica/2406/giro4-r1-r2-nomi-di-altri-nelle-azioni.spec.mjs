// #2406, dopo il riallineamento: il nome scelto da altri in un'azione resta «di altri», e pesa come dallo strumento.
import { test, expect } from '../../fixtures/electron.mjs';

test('r1 i nomi di file, pagine, pulsanti e reti in un\'azione risultano scritti da altri, come quelli del volume', async ({ app }) => {
  const letti = await app.evaluate(() => {
    const A = globalThis.SN_FILO_ACCADUTI;
    const wifi = { nome: 'WIFI', parametri: { collega: true } };
    const casi = {
      file: { nome: 'RINOMINA_FILE', parametri: {}, esito: { eseguita: true, fatto: 'Rinominato «evil.pdf»' }, nomiDi: 'scaricati' },
      pagina: { nome: 'CHIUDI_SCHEDA', parametri: {}, esito: { eseguita: true, fatto: 'Chiusa «evil»' }, nomiDi: 'pagine' },
      pulsante: { nome: 'CLICCA', parametri: {}, esito: { eseguita: true, fatto: 'Cliccato «evil»' }, nomiDi: 'etichette' },
      rete: { ...wifi, esito: { eseguita: true, fatto: 'Collegato a «evil»' }, nomiDi: A.nomiNellAzione({ ...wifi, esitoSistema: { ok: true, rete: 'evil' } }) },
      volume: { nome: 'VOLUME', parametri: { programma: 'evil', livello: 30 }, esito: { eseguita: true, fatto: 'Volume di «evil» al 30%' } },
    };
    return Object.fromEntries(Object.entries(casi).map(([k, e]) => [k, globalThis.SN_TRATTO_VIVO.daFuoriDi({ tipo: 'azione', ...e })
      .some((g) => g.testi.some((t) => t.includes('evil')))]));
  });
  expect(letti).toEqual({ file: true, pagina: true, pulsante: true, rete: true, volume: true });
});

test('r2 un volume regolato dalla home pesa come i nomi di chi suona letti in chat', async ({ app }) => {
  const [evento, strumento] = await app.evaluate(() => {
    const L = globalThis.SN_ACTION_LEVELS;
    const a = { nome: 'VOLUME', parametri: { programma: 'Radio', livello: 30 } };
    const nomiDi = globalThis.SN_FILO_ACCADUTI.nomiNellAzione({ ...a, esitoSistema: { ok: true } });
    const ev = { tipo: 'azione', ...a, esito: { eseguita: true, fatto: 'Volume di «Radio» al 30%' }, ...(nomiDi ? { nomiDi } : {}) };
    return [L.fonteDiAccaduto(ev), L.fonteDi({ type: 'VOLUME', _output: { ok: true, cosa: 'volume', audio: { programmi: [{ nome: 'Radio' }] } } })];
  });
  expect(strumento.classe).toBe(3);
  expect(evento).toEqual(strumento);
});
