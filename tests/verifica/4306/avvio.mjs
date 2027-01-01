// Gli avvisi al centro con un computer finto (#4306, giro 1): finestra, regole e impostazioni sono quelle vere.
import { join } from 'node:path';

export const RADICE = join(process.cwd(), 'package.json');

export async function avvia(app, { windows = false } = {}) {
  await app.evaluate(async (_, a) => {
    globalThis.__coll = [];
    const win = { async allinea(tace) { const prima = globalThis.__tace; globalThis.__tace = tace; return { spento: tace && prima !== true }; }, rimettiSubito() {} };
    await globalThis.SN_AVVISI_CENTRO_MAIN.avvia({ computer: {
      finestra: async () => null, interoFinito: null, cariche: async () => new Map([['A', 80]]), collegamenti: () => '', online: () => true,
      firmaRete: () => 'wlan=1', leggi: async () => null, nomeRete: async (n) => n, dispositivi: true, elenco: async () => ({ ok: true }),
      collegati: async () => globalThis.__coll, radioSpenta: () => false, davanti: () => false, windows: a.windows ? win : null,
    } });
    globalThis.SN_AVVISI_CENTRO_MAIN._perProve.batteria({ livello: 41, collegata: false });
    const wc = globalThis.process.getBuiltinModule('module').createRequire(a.radice)('./src/main/avvisoCentro.js').finestra().webContents;
    globalThis.__mostrati = [];
    const manda = wc.send.bind(wc);
    wc.send = (canale, v) => { if (canale === 'avviso-centro:mostra') globalThis.__mostrati.push(v.tipo); return manda(canale, v); };
  }, { windows, radice: RADICE });
}
// Chi è collegato adesso, come lo direbbe una lettura del sistema.
export const collegati = (app, elenco) => app.evaluate((_, e) => { globalThis.__coll = e; return globalThis.SN_AVVISI_CENTRO_MAIN.collegati(); }, elenco);
// I soli dispositivi: la batteria della macchina che prova può dire la sua.
export const mostrati = (app) => app.evaluate(() => globalThis.__mostrati.filter((t) => t === 'collegato' || t === 'staccato'));
export const ferma = (app) => app.evaluate(() => { globalThis.SN_AVVISI_CENTRO_MAIN._perProve.ferma(); }).catch(() => {});
export const CUFFIE = { indirizzo: 'A', nome: 'Cuffie', icona: 'cuffie' };
