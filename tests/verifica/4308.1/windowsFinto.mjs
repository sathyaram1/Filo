// Un Windows finto per le prove di questo giro: il comando che riavvia è un contatore.
export const finestra = (nome, p, titolo, exe = nome) => ({ h: `h${p}`, p, exe: `C:\\Programmi\\${exe}.exe`, app: '', titolo, nome, appesa: false, chiede: false });

export const windowsFinto = (app, finestre = []) => app.evaluate((_e, finestre) => {
  const pc = globalThis.__pc = { finestre, riavvii: 0, letture: 0, fermoS: 5, parte: true };
  globalThis.SN_RIAVVIO_PC_MAIN.imposta({
    adatto: () => true, aspetta: async () => ({ aspetta: true, quali: ['kb1'] }),
    stato: async () => {
      pc.letture += 1;
      return { aspetta: true, quali: ['kb1'], installa: false, scade: null, finestre: pc.finestre, copia: false, utenti: false, stampa: false, ascolta: false, corrente: true, password: true,
        misura: { ora: pc.letture * 60000, rete: 0, processi: [] } };
    },
    finestre: async () => ({ finestre: pc.finestre, copia: false }), ritorno: async () => ({ cartelle: [], recenti: [], vicino: [] }), esito: async () => ({ aspetta: false, male: 0 }), suona: async () => false,
    chiudi: async () => { pc.finestre = []; return {}; }, davanti: async () => {}, riavvia: async () => { pc.riavvii += 1; return pc.parte; }, riapriUnaVolta: async () => true,
    riapri: async () => true, apriCartella: async () => true, vicino: () => [], icona: async () => '', bios: async () => false, fermoS: () => pc.fermoS, avviato: () => 0, notifica: () => {},
    pausa: (ms) => new Promise((r) => setTimeout(r, Math.min(ms, 100))),
  });
}, finestre);

/** Ciò che Filo legge dopo aver usato l'azione del riavvio in chat. */
export const inChat = (app, azione) => app.evaluate(async (_e, a) => {
  const rq = process.mainModule.require;
  const A = rq(rq('node:path').join(process.cwd(), 'src/main/services/azioni/riavvio.js'));
  return A.perModello((await A.RIAVVIO_PC(a)).output);
}, azione);
