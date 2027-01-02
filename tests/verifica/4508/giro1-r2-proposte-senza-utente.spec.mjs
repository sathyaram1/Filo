// #4508, rilievo 2: ciò che Filo propone mentre l'utente non c'è. La risposta data poi alla proposta è la risposta a quella
// domanda: un sì non lascia anche una «senza risposta», un no si conta; e una pagina che un compito ricorrente salta da sé
// non è una domanda, perché nessuno la vede.
import { test, expect } from '../../fixtures/electron.mjs';
import { modello, gmailDietro } from '../../helpers/postaInChat.mjs';

const chiama = (name, args) => ({ name, arguments: JSON.stringify(args) });
const letta = chiama('posta_letta', { riassunto: 'Una mail.', fatti: [] });

// Le conferme contate oggi e, passato più di un giorno, quelle rimaste senza risposta: tipo → { esito: quante }.
const conferme = (app, { dopoUnGiorno = false } = {}) => app.evaluate(async (_e, dopoUnGiorno) => {
  if (dopoUnGiorno && !globalThis.__avanti) { const vero = Date.now; globalThis.__avanti = true; Date.now = () => vero() + 25 * 3600 * 1000; }
  // Una misura qualunque fa passare le conferme scadute.
  await globalThis.SN_CONTATORI_MAIN.confermaDecisa('TIMER', { livello: 'default', costo: '1', origine: 'chat', risposta: 'si' }, 'automatica');
  await new Promise((r) => setTimeout(r, 1500));
  const s = await globalThis.SN_CONTATORI_MAIN.letto();
  const C = globalThis.SN_CONTATORI;
  const out = {};
  for (const [chiave, dati] of Object.entries(s.ore || {})) {
    const d = C.documento({ pseudonimo: 'a'.repeat(20), chiave, app: '0.0.1', os: 'linux', dati });
    for (const [t, righe] of Object.entries(d.conferme)) {
      for (const r of righe.split(';')) { const p = r.split('|'); out[t] = out[t] || {}; out[t][p[6]] = (out[t][p[6]] || 0) + Number(p[7]); }
    }
  }
  delete out.TIMER;
  return out;
}, dopoUnGiorno);

test('r2 un ricordo proposto da una mail: il sì e il no contano una volta sola, e niente resta «senza risposta»', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(150_000);
  const { page } = await gmailDietro(app, shell, openTab, testServer);
  await modello(app, [{ text: 'ok' }]);
  await app.evaluate((_e, per) => {
    const G = globalThis.SN_POSTA_GIRO_MAIN;
    G.imposta({
      adesso: () => Date.parse('2026-10-04T12:00:00'), attendi: async () => {},
      chiama: async ({ messages }) => {
        const chi = Object.keys(per).find((k) => messages[1].content.includes(k));
        return { text: '', toolCalls: (chi && per[chi][messages.filter((m) => m.role === 'assistant').length]) || [] };
      },
    });
  }, {
    'marco@uni.it': [[chiama('SALVA_LEZIONE', { testo: 'L\'esame di fisica è in aula B2' })], [letta, chiama('avvisa', { cosa: 'Esame in aula B2.', classe: 'appuntamento' })]],
    'promo@offerte-strane.example': [[chiama('SALVA_LEZIONE', { testo: 'Gli piacciono le offerte strane' })], [letta, chiama('avvisa', { cosa: 'Offerte strane.', classe: 'appuntamento' })]],
  });
  await app.evaluate(async () => { await globalThis.SN_POSTA_GIRO_MAIN.controlla(); return globalThis.SN_POSTA_GIRO_MAIN.finito(); });
  const carta = (t) => page.locator('.dash-carta[data-chiave^="posta:"]', { hasText: t });
  await expect(carta('Esame in aula B2')).toBeVisible({ timeout: 20_000 });
  await page.screenshot({ path: 'tests/.shots/v-posta.png' });
  await carta('Esame in aula B2').getByRole('button', { name: 'Sì, fallo' }).click();
  await expect(carta('Esame in aula B2')).toHaveCount(0, { timeout: 10_000 });
  const no = carta('Offerte strane').getByRole('button', { name: /^No/ });
  await no.click();
  await expect(carta('Offerte strane')).toHaveCount(0, { timeout: 10_000 });
  console.log('### subito', JSON.stringify(await conferme(app)));
  const c = await conferme(app, { dopoUnGiorno: true });
  console.log('### dopo un giorno', JSON.stringify(c));
  expect(c).toEqual({ SALVA_LEZIONE: { approvata: 1, rifiutata: 1 } });
});

test('r2 una pagina che un compito ricorrente salta perché il guardiano tace non è una domanda all’utente', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  await expect.poll(() => app.evaluate(() => Boolean(globalThis.SN_EXECUTE_FILO_ACTION)), { timeout: 15_000 }).toBe(true);
  const url = testServer.html('<title>x</title><p>ciao</p>');
  // Gli stessi argomenti con cui la chiama un compito ricorrente; senza un modello il guardiano non risponde.
  const res = await app.evaluate((_e, u) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'LEGGI_PAGINA', url: u }, {
    via: 'riflessione', origine: 'automazione', ricorrente: true, contesto: [], parole: 'Concerti\nCerca i concerti a Torino',
    provenienza: process.getBuiltinModule('module').createRequire(`${process.cwd()}/src/main/main.js`)('./services/pageRead').contestoChat(),
  }), url);
  console.log('### esito', JSON.stringify(res));
  expect(res.muto).toBe(true);
  const c = await conferme(app, { dopoUnGiorno: true });
  console.log('### ricorrente', JSON.stringify(c));
  expect(c.LEGGI_PAGINA || {}).not.toHaveProperty('senza-risposta');
});
