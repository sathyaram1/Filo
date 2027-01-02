// Il Windows finto dei giri di verifica del #4308: finestre, documenti recenti e risposte dei programmi si cambiano a mano.

export const windowsFinto = (app) => app.evaluate(() => {
  const f = (nome, p, titolo, altro = {}) => ({ h: `h${p}`, p, exe: `C:\\Programmi\\${nome}.exe`, app: '', titolo, nome, appesa: false, chiede: false, ...altro });
  const pc = globalThis.__pc = {
    f, finestre: [], recenti: [], cartelle: [], scade: null, password: true, quali: ['kb1'], male: 0, parte: true,
    chiuse: [], riaperti: [], davanti: [], riavvii: 0, letture: 0, avviato: 0, fermoS: 5, notifiche: [], scarto: 0, aspetta: true, rotti: [],
    suChiudi: () => { pc.finestre = []; },
  };
  globalThis.SN_RIAVVIO_PC_MAIN.imposta({
    adatto: () => true, aspetta: async () => ({ aspetta: pc.aspetta, quali: pc.quali }),
    stato: async () => {
      pc.letture += 1;
      return { aspetta: pc.aspetta, quali: pc.quali, installa: false, scade: pc.scade, finestre: pc.finestre, copia: false, utenti: false, stampa: false, ascolta: false, corrente: true, password: pc.password,
        misura: { ora: pc.letture * 60000, rete: 0, processi: [] } };
    },
    finestre: async () => ({ finestre: pc.finestre, copia: false }),
    ritorno: async () => ({ cartelle: pc.cartelle, recenti: pc.recenti, vicino: [] }),
    esito: async () => ({ aspetta: false, male: pc.male }), suona: async () => false,
    chiudi: async (w) => { pc.chiuse.push(...w.map((x) => x.titolo)); pc.suChiudi(w); return Object.fromEntries(w.map((x) => [`${x.h}:${x.p}`, 'chiesto'])); },
    davanti: async (w) => { pc.davanti.push(w.nome); }, riavvia: async () => { pc.riavvii += 1; return pc.parte; }, riapriUnaVolta: async () => true,
    riapri: async (g) => { if (pc.rotti.includes(g.nome)) return false; pc.riaperti.push([g.nome, g.documenti]); pc.finestre = [...pc.finestre, f(g.nome, 100 + pc.riaperti.length, g.nome)]; return true; },
    apriCartella: async () => true, vicino: () => [], icona: async () => '', bios: async () => false,
    fermoS: () => pc.fermoS, avviato: () => pc.avviato, notifica: (t) => pc.notifiche.push(t),
    sveglio: () => () => {},
    adesso: () => Date.now() + pc.scarto,
    pausa: (ms) => { pc.scarto += ms; return new Promise((r) => setTimeout(r, Math.min(ms, 120))); },
  });
});
export const pc = (app, k) => app.evaluate((_e, k2) => globalThis.__pc[k2], k);
export const giro = (app) => app.evaluate(() => globalThis.SN_RIAVVIO_PC_MAIN.giro());
// Nessuno al PC da due ore, e nessuno tocca niente nell'ultimo minuto: qualche giro, e cosa è successo.
export const fermoDaDueOre = (app) => app.evaluate(async ({ powerMonitor }) => {
  powerMonitor.getSystemIdleTime = () => 7200;
  const g = globalThis.__pc;
  const R = globalThis.SN_RIAVVIO_PC_MAIN;
  R.imposta({ avviso: async () => ({ intatto: true, toccato: () => false, chiudi() {} }) });
  Object.assign(g, { fermoS: 7200, password: false });
  let perche = '';
  for (let i = 0; i < 8 && !g.riavvii; i++) { await R.giro(); perche = R.vista().perche; g.scarto += 60e3; }
  return { riavvii: g.riavvii, perche: g.riavvii ? '' : perche };
});
export const carta = (page) => page.locator('#accade .dash-carta', { hasText: 'Windows' });
// Il PC si è riavviato: lo stesso Filo rilegge ciò che ha scritto prima di spegnersi.
export const dopo = (app) => app.evaluate(async () => {
  const R = globalThis.SN_RIAVVIO_PC_MAIN;
  R._azzera();
  globalThis.__pc.finestre = [];
  globalThis.__pc.avviato = Date.now() + globalThis.__pc.scarto + 1000;
  await R.allAvvio();
  await R.dopoIlRiavvio();
});
