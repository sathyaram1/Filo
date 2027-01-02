// #4308, dopo il riallineamento — l'aggiornamento di Filo a PC fermo (#4296) non deve chiuderlo mentre ha dei programmi da riaprire.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';

const impedimento = (app) => app.evaluate(async () => {
  const rq = process.mainModule.require;
  const I = rq(rq('node:path').join(process.cwd(), 'src/main/impedimentiAggiornamento.js'));
  const r = await I.impedimento({ ...I.FONTI, schermoIntero: async () => false, batteria: async () => null });
  return r && r.codice;
});

test('r1 con Word già chiuso da Filo e Excel che chiede se salvare, Filo non si chiude per aggiornarsi', async ({ app }) => {
  await homeIntera(app);
  await home(app);
  await app.evaluate(() => {
    const f = (nome, p) => ({ h: `h${p}`, p, exe: `C:\\Programmi\\${nome}.exe`, app: '', titolo: nome, nome, appesa: false, chiede: false });
    const pc = globalThis.__pc = { finestre: [f('Excel', 11), f('Word', 12)], riaperti: [] };
    globalThis.SN_RIAVVIO_PC_MAIN.imposta({
      adatto: () => true, aspetta: async () => ({ aspetta: true, quali: ['kb1'] }),
      stato: async () => ({ aspetta: true, quali: ['kb1'], installa: false, scade: null, finestre: pc.finestre, copia: false, utenti: false, stampa: false, ascolta: false, corrente: true, password: true, misura: null }),
      finestre: async () => ({ finestre: pc.finestre, copia: false }), ritorno: async () => ({ cartelle: [], recenti: [], vicino: [] }),
      esito: async () => ({ aspetta: false, male: 0 }), suona: async () => false,
      chiudi: async (w) => { pc.finestre = [{ ...f('Excel', 11), chiede: true }]; return Object.fromEntries(w.map((x) => [`${x.h}:${x.p}`, 'chiesto'])); },
      davanti: async () => {}, riavvia: async () => true, riapriUnaVolta: async () => true, riapri: async (g) => { pc.riaperti.push(g.nome); return true; },
      apriCartella: async () => true, vicino: () => [], icona: async () => '', bios: async () => false, fermoS: () => 5, avviato: () => 0, notifica: () => {},
      pausa: (ms) => new Promise((r) => setTimeout(r, Math.min(ms, 120))),
    });
  });
  expect(await impedimento(app), 'prima niente impedisce l’aggiornamento').toBe(null);
  await app.evaluate(async () => { const R = globalThis.SN_RIAVVIO_PC_MAIN; await R.chiedi({ da: 'carta' }); await R.conferma(); });
  await expect.poll(() => app.evaluate(() => globalThis.SN_RIAVVIO_PC_MAIN.vista().fase)).toBe('attende');
  expect(await impedimento(app)).not.toBe(null);
});
