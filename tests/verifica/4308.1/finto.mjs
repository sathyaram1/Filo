// Un Windows finto per le prove del giro: l'orologio si sposta a mano, e il riavvio è un contatore.
export const finto = (app) => app.evaluate(() => {
  const f = (nome, p, titolo) => ({ h: `h${p}`, p, exe: `C:\\Programmi\\${nome}.exe`, app: '', titolo, nome, appesa: false, chiede: false });
  const pc = globalThis.__pc = { finestre: [f('Excel', 11, 'Conti.xlsx - Excel')], letture: 0, aspetta: true, fermoS: 5, riavvii: 0, adesso: Date.now(), avviato: 0 };
  globalThis.SN_RIAVVIO_PC_MAIN.imposta({
    adatto: () => true, aspetta: async () => ({ aspetta: pc.aspetta, quali: ['kb1'] }),
    stato: async () => {
      pc.letture += 1;
      return { aspetta: pc.aspetta, quali: ['kb1'], installa: false, scade: null, finestre: pc.finestre, copia: false, utenti: false, stampa: false, ascolta: false, corrente: true, portatile: true, password: true, misura: { ora: pc.letture * 60000, rete: 0, processi: [] } };
    },
    finestre: async () => ({ finestre: pc.finestre, copia: false }), ritorno: async () => ({ cartelle: [], recenti: [], vicino: [] }), esito: async () => ({ aspetta: false, male: 0 }), suona: async () => false,
    chiudi: async () => { pc.finestre = []; return {}; }, davanti: async () => {}, riavvia: async () => { pc.riavvii += 1; return true; }, riapriUnaVolta: async () => true, riapri: async () => true, apriCartella: async () => true,
    vicino: () => [], icona: async () => '', bios: async () => false, fermoS: () => pc.fermoS, avviato: () => pc.avviato, notifica: () => {}, adesso: () => pc.adesso, sveglio: () => () => {},
    avviso: async () => ({ intatto: true, toccato: () => false, chiudi() {} }), pausa: (ms) => { pc.adesso += ms; return new Promise((r) => setTimeout(r, 50)); },
  });
});
/** L'azione della chat, e ciò che il modello legge dopo. */
export const chat = (app, operazione, minuti = 0) => app.evaluate(async (_e, [op, m]) => {
  const rq = process.mainModule.require;
  const A = rq(rq('node:path').join(process.cwd(), 'src/main/services/azioni/riavvio.js'));
  return A.perModello((await A.RIAVVIO_PC({ operazione: op, ...(m ? { minuti: m } : {}) })).output);
}, [operazione, minuti]);
export const metti = (app, o) => app.evaluate((_e, x) => { Object.assign(globalThis.__pc, x); }, o);
export const avanti = (app, ore) => app.evaluate((_e, h) => { globalThis.__pc.adesso += h * 3600000; }, ore);
export const giri = (app, n) => app.evaluate(async (_e, k) => { for (let i = 0; i < k; i++) { await globalThis.SN_RIAVVIO_PC_MAIN.giro(); globalThis.__pc.adesso += 60000; } return globalThis.__pc.riavvii; }, n);
/** Il PC si riavvia e Filo si riapre. */
export const riaperto = (app) => app.evaluate(async () => {
  const R = globalThis.SN_RIAVVIO_PC_MAIN;
  R._azzera();
  globalThis.__pc.adesso += 5 * 60000;
  globalThis.__pc.avviato = globalThis.__pc.adesso - 60000;
  await R.allAvvio();
  await R.dopoIlRiavvio();
});
export const carta = (page) => page.locator('#accade .dash-carta', { hasText: 'Windows' });
