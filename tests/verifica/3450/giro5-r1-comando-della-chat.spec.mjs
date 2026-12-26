// Un comando sconosciuto è un messaggio: tolta la conversazione, il suo testo non resta in giro nella riflessione.
import { test, expect } from '../../fixtures/electron.mjs';
import { impara, prepara, rifletti, testoAlModello, comandoInChat } from './aiuto.mjs';

test('r1 cancellata la conversazione, la riga del mattino non ripete più il comando che c’era scritto', async ({ app }) => {
  test.setTimeout(90_000);
  await prepara(app, [[impara('/referto-hiv = /sicurezza', 'Hai scritto «/referto-hiv» e volevi la pagina della sicurezza.')]]);
  await comandoInChat(app, '/referto-hiv');
  expect((await rifletti(app)).esito).toBe('finita');
  const righe = () => app.evaluate(async () => JSON.stringify((await globalThis.SN_IL_FILO.accaduti({ tipi: ['riflessione'] }, { incognito: false })).map((e) => e.voci)));
  expect(await righe()).toContain('referto-hiv');
  await app.evaluate(async () => { for (const c of await globalThis.SN_FILO_CHATS.list()) await globalThis.SN_FILO_CHATS.remove(c.id); });
  await expect.poll(righe).not.toContain('referto-hiv');
});

test('r1 nascosta la conversazione, la sera il comando non arriva al modello', async ({ app }) => {
  test.setTimeout(90_000);
  await prepara(app, []);
  await comandoInChat(app, '/referto-hiv');
  await app.evaluate(async () => { for (const c of await globalThis.SN_FILO_CHATS.list()) await globalThis.SN_FILO_CHATS.nascondi(c.id); });
  expect((await rifletti(app)).esito).toBe('finita');
  expect(await testoAlModello(app)).not.toContain('referto-hiv');
});
