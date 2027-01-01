// Il Windows finto dei giri di verifica del #4308: finestre, documenti recenti e risposte dei programmi si cambiano a mano.

export const windowsFinto = (app) => app.evaluate(() => {
  const f = (nome, p, titolo, altro = {}) => ({ h: `h${p}`, p, exe: `C:\\Programmi\\${nome}.exe`, app: '', titolo, nome, appesa: false, chiede: false, ...altro });
  const pc = globalThis.__pc = {
    f, finestre: [], recenti: [], cartelle: [], processi: [], rete: 0, scade: null, password: true, quali: ['kb1'],
    chiuse: [], riaperti: [], davanti: [], riavvii: 0, letture: 0, avviato: 0, fermoS: 5, notifiche: [], scarto: 0, svegli: 0, aspetta: true,
    suChiudi: () => { pc.finestre = []; },
  };
  globalThis.SN_RIAVVIO_PC_MAIN.imposta({
    adatto: () => true, aspetta: async () => ({ aspetta: pc.aspetta, quali: pc.quali }),
    stato: async () => {
      pc.letture += 1;
      return { aspetta: pc.aspetta, quali: pc.quali, installa: false, scade: pc.scade, finestre: pc.finestre, copia: false, utenti: false, stampa: false, ascolta: false, corrente: true, password: pc.password,
        misura: { ora: pc.letture * 60000, rete: pc.letture * pc.rete * 60, processi: pc.processi.map((x) => ({ p: x.p, a: 1, e: x.e, c: pc.letture * 60 * (x.cpu || 0), b: 0 })) } };
    },
    finestre: async () => ({ finestre: pc.finestre, copia: false }),
    ritorno: async () => ({ cartelle: pc.cartelle, recenti: pc.recenti, vicino: [] }),
    esito: async () => ({ aspetta: false, male: 0 }), suona: async () => false,
    chiudi: async (w) => { pc.chiuse.push(...w.map((x) => x.titolo)); pc.suChiudi(w); return Object.fromEntries(w.map((x) => [`${x.h}:${x.p}`, 'chiesto'])); },
    davanti: async (w) => { pc.davanti.push(w.nome); }, riavvia: async () => { pc.riavvii += 1; return true; }, riapriUnaVolta: async () => true,
    riapri: async (g) => { pc.riaperti.push([g.nome, g.documenti]); pc.finestre = [...pc.finestre, f(g.nome, 100 + pc.riaperti.length, g.nome)]; return true; },
    apriCartella: async () => true, vicino: () => [], icona: async () => '', bios: async () => false,
    fermoS: () => pc.fermoS, avviato: () => pc.avviato, notifica: (t) => pc.notifiche.push(t),
    sveglio: () => { pc.svegli += 1; return () => { pc.svegli -= 1; }; },
    adesso: () => Date.now() + pc.scarto,
    pausa: (ms) => new Promise((r) => setTimeout(r, Math.min(ms, 120))),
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
export const carta =(page) => page.locator('#accade .dash-carta', { hasText: 'Windows' });
// Il PC si è riavviato: lo stesso Filo rilegge ciò che ha scritto prima di spegnersi.
export const dopo = (app) => app.evaluate(async () => {
  const R = globalThis.SN_RIAVVIO_PC_MAIN;
  R._azzera();
  globalThis.__pc.finestre = [];
  globalThis.__pc.avviato = Date.now() + globalThis.__pc.scarto + 1000;
  await R.allAvvio();
  await R.dopoIlRiavvio();
});
