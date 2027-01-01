// Un Windows finto per le prove del giro 3: `globalThis.__w` dice cosa c'è sul computer, e la prova lo cambia.
import { homeIntera } from '../../helpers/tastiHome.mjs';

export async function windowsFinto(app) {
  await homeIntera(app);
  await app.evaluate(async () => {
    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, models: { ...T.models }, modelRegistry: T.registry, security: { privacy: { livello: 'anticipo' } } });
    const GB = 1024 ** 3;
    const GIORNO = 86400000;
    const ORA = Date.now();
    const programma = (id, nome, altro) => ({ id, nome, chiave: nome, ramo: 'HKLM', dove: `C:\\Program Files\\${nome}`, icona: '', togli: `"C:\\Program Files\\${nome}\\unins000.exe"`, quieto: '', dati: false, ...altro });
    const driver = (id, classe, fornitore) => ({ id, uid: `u-${id}`, rev: 1, classe, fornitore, versione: '31.0.2.2', data: ORA - 30 * GIORNO, hw: `PCI\\${id}`, adesso: { versione: '31.0.1.1', data: ORA - 900 * GIORNO, fornitore, inf: 'oem1.inf' } });
    const agg = (kb, altro) => ({ id: `w-${kb}`, uid: `u-${kb}`, rev: 1, kb, bytes: GB, ...altro });
    const g = globalThis.__w = {
      adesso: ORA, windows: true, programma, driver, agg, passi: [], permesso: null, ripristino: null,
      aggiornamenti: [agg('5040001')], pezzi: [driver('d-video', 'Display', 'Intel')], installati: [programma('p-opera', 'Opera'), programma('p-word', 'Word')],
      uso: [{ nome: '{6D80}\\Word\\word.exe', quando: ORA }],
    };
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts }) => ({ provider: attempts[0].provider, model: attempts[0].model, usage: { promptTokens: 1, completionTokens: 1, costUsd: 0.01 }, text: JSON.stringify({ parla: true, rari: [], avvii: [], aggressivi: [], frase: '', message: '', suggestions: [] }) });
    globalThis.SN_SALUTE_MAIN.imposta({
      adesso: () => g.adesso, fermo: () => 600, processi: async () => [], programmi: async () => [], avvii: async () => [],
      disco: async () => ({ liberi: 90 * GB, totali: 476 * GB }),
      leggi: async () => ({ quando: g.adesso, disco: { liberi: 90 * GB, totali: 476 * GB }, file: [], avvii: [], programmi: [], ...(g.windows ? { installati: g.installati, uso: g.uso } : {}) }),
      offerte: async () => (g.windows ? { admin: true, altri: 0, predefinito: '', antivirus: { possibile: true, difesa: true, altri: [] }, video: [], pezzi: {}, nvidia: null, bios: null, windows: g.aggiornamenti, driver: g.pezzi } : null),
      dettagli: async (p) => p, corrente: async () => ({ batteria: false }), difesa: async () => true, riavvia: async () => true, avviato: () => 0, sveglio: () => () => {},
      poteri: async () => {
        await g.permesso;
        return { ok: true, chiudi() {}, async passo({ fai, id }) {
          g.passi.push(id || fai);
          if (fai === 'ripristino') await g.ripristino;
          return { ok: true, letto: true, difesa: true, ora: { versione: '31.0.2.2', inf: 'oem2.inf' } };
        } };
      },
    });
  });
}
export const giorni = (app, n) => app.evaluate((_e, n2) => { globalThis.__w.adesso += n2 * 86400000; }, n);
export const passi = (app) => app.evaluate(() => globalThis.__w.passi);
// Ciò che Filo sa dopo «aggiorna Windows», «togli Opera»…: la stessa strada dello strumento della chat.
export const chiedi = (app, o) => app.evaluate(async (_e, o2) => {
  const r = await globalThis.SN_SALUTE_MAIN.proponi({ chiesto: true, ...o2 });
  return { testo: r.testo || '', voci: r.piano ? r.piano.voci.map((v) => v.nome) : [] };
}, o);
export const bolla = (page, tipo) => page.locator(`.dash-bubble.dash-salute-${tipo}`).last();
