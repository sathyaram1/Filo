// Un Windows finto per le prove del giro 2 di #4269: `altro` cambia i dati letti e le offerte.
import { homeIntera } from '../../helpers/tastiHome.mjs';

export async function windowsFinto(app, altro = {}) {
  await homeIntera(app);
  await app.evaluate(async (_e, altro) => {
    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, models: { ...T.models }, modelRegistry: T.registry, security: { privacy: { livello: 'anticipo' } } });
    const GB = 1024 ** 3;
    const GIORNO = 86400000;
    const g = globalThis.__sis = { permessi: 0, passi: [], riavvii: 0, avviato: 0, lento: 250, corrente: { batteria: false }, esiti: {}, offerte: {}, ...altro };
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => { g.alModello = messages; return { provider: attempts[0].provider, model: attempts[0].model, usage: { promptTokens: 1, completionTokens: 1, costUsd: 0.01 }, text: JSON.stringify({ parla: true, rari: [], avvii: [], aggressivi: [], frase: '', message: '', suggestions: [] }) }; };
    const programma = (p) => ({ chiave: p.nome, ramo: 'HKLM', dove: `C:\\Program Files\\${p.nome}`, icona: '', togli: `"C:\\Program Files\\${p.nome}\\unins000.exe"`, quieto: '', dati: false, ...p });
    globalThis.SN_SALUTE_MAIN.imposta({
      fermo: () => 600, processi: async () => [], programmi: async () => [], avvii: async () => [],
      disco: async () => ({ liberi: 90 * GB, totali: 476 * GB }),
      leggi: async () => ({
        quando: Date.now(), disco: { liberi: 90 * GB, totali: 476 * GB }, file: [], avvii: [], programmi: (g.negozio || []).map((nome) => ({ nome, versione: '', ultimoUso: null })),
        installati: (g.installati || [{ id: 'p-opera', nome: 'Opera' }]).map(programma),
        uso: [{ nome: '{6D80}\\Word\\word.exe', quando: Date.now() }, ...(g.usati || [])],
      }),
      offerte: async () => ({
        admin: true, altri: 0, predefinito: '', antivirus: { possibile: true, difesa: true, altri: [] }, video: [], pezzi: {}, nvidia: null, bios: { versione: '1.1.0', data: Date.now() - 400 * GIORNO },
        windows: [{ id: 'w-1', uid: 'u1', rev: 1, kb: '5040001', bytes: GB }],
        driver: [{ id: 'd-1', uid: 'v1', rev: 1, classe: 'Display', fornitore: 'Intel', versione: '31.0.2.2', data: Date.now() - 30 * GIORNO, hw: 'PCI\\A', adesso: { versione: '31.0.1.1', data: Date.now() - 900 * GIORNO, fornitore: 'Intel', inf: 'oem1.inf' } }],
        ...g.offerte,
      }),
      dettagli: async (p) => p, corrente: async () => g.corrente, riavvia: async () => { g.riavvii += 1; return true; }, avviato: () => g.avviato, sveglio: () => () => {},
      poteri: async () => {
        g.permessi += 1;
        if (g.rifiuta) return { ok: false, causa: 'rifiutato' };
        return { ok: true, chiudi() {}, async passo({ fai, id }) {
          g.passi.push(id || fai);
          await new Promise((r) => setTimeout(r, g.lento));
          return g.esiti[id || fai] || { ok: true, letto: true, difesa: true, ora: { versione: '31.0.2.2', inf: 'oem2.inf' } };
        } };
      },
    });
  }, altro);
}
export const sis = (app, k) => app.evaluate((_e, k2) => globalThis.__sis[k2], k);
export const mettiSis = (app, o) => app.evaluate((_e, o2) => { Object.assign(globalThis.__sis, o2); }, o);
export const proponi = (app, o) => app.evaluate(async (_e, o2) => { const r = await globalThis.SN_SALUTE_MAIN.proponi(o2); return { esito: r.esito, testo: r.testo }; }, { chiesto: true, ...o });
export const bolla = (page, tipo) => page.locator(`.dash-bubble.dash-salute-${tipo}`).last();
