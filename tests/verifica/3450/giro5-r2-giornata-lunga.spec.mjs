// Una giornata di sessanta domande: la pagina aperta poco prima della ricerca a vuoto deve arrivare al modello.
import { test, expect } from '../../fixtures/electron.mjs';
import { prepara, visita, aVuoto, rifletti, testoAlModello } from './aiuto.mjs';

test('r2 in una giornata lunga il modello vede la pagina aperta appena prima della ricerca a vuoto', async ({ app }) => {
  test.setTimeout(90_000);
  await prepara(app, []);
  await app.evaluate(async () => {
    const E = globalThis.SN_FILO_EVENTI;
    const qui = await globalThis.SN_IL_FILO.dispositivo();
    const da = globalThis.SN_RIFLESSIONE.inizioDi(globalThis.SN_RIFLESSIONE.giornoDi(Date.now()));
    const passo = (Date.now() - da - 60000) / 130;
    const ev = [];
    for (let i = 0; i < 60; i++) {
      const chat = `chat-lunga-${Math.floor(i / 10)}`;
      const t = (k) => new Date(da + (i * 2 + k) * passo).toISOString();
      ev.push(E.crea(E.TIPI.MESSAGGIO, { chat, msg: { role: 'user', text: `Domanda ${i} sul lavoro di oggi, con due righe di dettagli su cosa mi serve.`, ts: t(0) } }, { ts: t(0), dispositivo: qui, autore: 'utente' }));
      ev.push(E.crea(E.TIPI.MESSAGGIO, { chat, msg: { role: 'filo', text: `Risposta ${i}. ${'Una spiegazione lunga come quelle vere, con esempi e passaggi. '.repeat(35)}`, ts: t(1) } }, { ts: t(1), dispositivo: qui, autore: 'filo' }));
    }
    await globalThis.SN_IL_FILO.importa(ev.map(E.riga).join(''));
  });
  await visita(app, 'Enel Energia, la tua fornitura');
  await aVuoto(app, 'bollette');
  expect((await rifletti(app)).esito).toBe('finita');
  const letto = await testoAlModello(app);
  expect(letto).toContain('«bollette»');
  expect(letto).toContain('Enel Energia');
});
