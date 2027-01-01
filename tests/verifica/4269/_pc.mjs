// Un Windows finto per le prove del giro 1 di #4269: ogni prova dice solo ciò che cambia.
import { homeIntera } from '../../helpers/tastiHome.mjs';

export const GIORNO = 86400000;
export const programma = (id, nome, altro) => ({ id, nome, chiave: nome, ramo: 'HKLM', dove: `C:\\Program Files\\${nome}`, icona: '', togli: `"C:\\Program Files\\${nome}\\unins000.exe"`, quieto: '', dati: false, ...altro });
export const bolla = (page, tipo) => page.locator(`.dash-bubble.dash-salute-${tipo}`).last();

export async function pc(app, { offerte = {}, installati = [], uso = [], esiti = {}, attesaOfferte = 0, permesso = '' } = {}) {
  await homeIntera(app);
  await app.evaluate(async (_e, d) => {
    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, models: { ...T.models }, modelRegistry: T.registry, security: { privacy: { livello: 'anticipo' } } });
    const GB = 1024 ** 3;
    const G = 86400000;
    const g = globalThis.__sis = { passi: [], avviato: 0, adesso: Date.now() };
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts }) => ({ provider: attempts[0].provider, model: attempts[0].model, usage: { promptTokens: 1, completionTokens: 1, costUsd: 0.01 }, text: JSON.stringify({ parla: true, rari: [], avvii: [], aggressivi: [], frase: '', message: '', suggestions: [] }) });
    g.offerte = {
      admin: true, altri: 0, predefinito: '', antivirus: { possibile: true, difesa: true, altri: [] }, video: [], pezzi: {}, nvidia: null, bios: null, windows: [],
      driver: [{ id: 'd-1', uid: 'v1', rev: 1, classe: 'Display', fornitore: 'Intel', versione: '31.0.2.2', data: Date.now() - 30 * G, hw: 'PCI\\A', adesso: { versione: '31.0.1.1', data: Date.now() - 900 * G, fornitore: 'Intel', inf: 'oem1.inf' } }],
      ...d.offerte,
    };
    globalThis.SN_SALUTE_MAIN.imposta({
      adesso: () => g.adesso, fermo: () => 600, processi: async () => [], programmi: async () => [], avvii: async () => [], disco: async () => ({ liberi: 90 * GB, totali: 476 * GB }),
      leggi: async () => ({ quando: g.adesso, disco: { liberi: 90 * GB, totali: 476 * GB }, file: [], avvii: [], programmi: [], installati: d.installati, uso: d.uso }),
      offerte: async () => { await new Promise((r) => setTimeout(r, d.attesaOfferte)); return g.offerte; },
      dettagli: async (p) => p, corrente: async () => ({ batteria: false }), riavvia: async () => true, avviato: () => g.avviato, sveglio: () => () => {}, intervista: async () => ({ finita: true }),
      poteri: async () => (d.permesso ? { ok: false, causa: d.permesso } : { ok: true, chiudi() {}, async passo({ fai, id }) { g.passi.push(`${fai}:${id}`); return d.esiti[id] || { ok: true, letto: true, ora: { versione: '31.0.2.2', inf: 'oem2.inf' } }; } }),
    });
  }, { offerte, installati, uso, esiti, attesaOfferte, permesso });
}
