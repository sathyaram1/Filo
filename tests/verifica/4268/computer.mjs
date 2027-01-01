// Il computer finto delle prove del giro (#4268): letture e modello li dice la prova, file e custodia sono veri.
import { existsSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';

export const SALUTE_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'src', 'main', 'services', 'salute');
const GB = 1024 ** 3;

const SERIE = [
  { file: 'Blender-setup.exe', prodotto: 'Blender', versione: '4.1.0', peso: 6 },
  { file: 'jre-8u202.exe', prodotto: 'Java 8 Update 202', versione: '8.0.2020', peso: 0.4 },
  { file: 'Cinema4D-setup.exe', prodotto: 'Cinema 4D', versione: '23', peso: 6 },
];

// `cache`: i GB della cache di Chrome (0: non c'è). `programmi`: quelli installati.
export async function computer(app, { lento = 0, liberi = 3, installatori = SERIE, cache = 28, livello = 'anticipo', avvii = ['Steam', 'Spotify'], programmi = [{ nome: 'Blender', versione: '4.1.0' }, { nome: 'Java 8 Update 202', versione: '8.0.2020' }] } = {}) {
  await homeIntera(app);
  const dir = cartellaTemporanea('filo-salute-verifica-');
  for (const { file } of installatori) {
    writeFileSync(join(dir, file), file);
    utimesSync(join(dir, file), new Date(Date.now() - 40 * 86400000), new Date(Date.now() - 40 * 86400000));
  }
  await app.evaluate(async (_e, o) => {
    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, models: { ...T.models }, modelRegistry: T.registry, security: { privacy: { livello: o.livello } } });
    const File = process.mainModule.require(`${o.SALUTE_DIR}/file.js`);
    const g = globalThis.__salute = { liberi: o.liberi * o.GB, spenti: [], chiamate: [] };
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => {
      const base = { provider: attempts[0].provider, model: attempts[0].model, usage: { promptTokens: 2000, completionTokens: 100, costUsd: 0.01 } };
      if (!String(messages[0].content).includes('hai appena guardato il computer')) return { ...base, text: JSON.stringify({ message: '', suggestions: [] }) };
      g.chiamate.push(JSON.stringify(messages));
      return { ...base, text: JSON.stringify({ parla: true, rari: [], frase: '', avvii: o.avvii.map((n) => ({ id: `a-${n}`, conosciuto: true, categoria: 'altro', motivo: 'lo apri quando vuoi' })) }) };
    };
    const tutti = o.avvii.map((nome) => ({ id: `a-${nome}`, tipo: 'avvio', nome, mio: true, conosciuto: true }));
    const accesi = () => tutti.filter((v) => !g.spenti.includes(v.id));
    const PESI = Object.fromEntries(o.installatori.map((x) => [x.file, x.peso * o.GB]));
    const disco = () => ({ liberi: g.liberi, totali: 476 * o.GB });
    globalThis.SN_SALUTE_MAIN.imposta({
      fermo: () => 600, processi: async () => ['bash'], programmi: async () => o.programmi, disco: async () => disco(), avvii: async () => accesi(),
      cambiaAvvio: async (v, acceso) => { g.spenti = acceso ? g.spenti.filter((x) => x !== v.id) : [...g.spenti, v.id]; return { ok: true, prima: '' }; },
      leggi: async () => {
        const file = (await File.installatori(o.dir, o.installatori.map((x) => ({ ...x, descrizione: 'Setup' })), o.programmi)).map((v) => ({ ...v, vero: v.peso, peso: PESI[v.nome] }));
        if (o.cache) file.push({ id: 'c-chrome', tipo: 'cache', nome: 'Chrome', programma: 'Chrome', peso: o.cache * o.GB, parti: [] });
        return { quando: Date.now(), disco: disco(), file, avvii: accesi(), programmi: o.programmi };
      },
      togli: async (v, x) => {
        if (o.lento) await new Promise((r) => setTimeout(r, o.lento));
        if (v.tipo === 'cache') { g.liberi += v.peso; return { ok: true, peso: v.peso }; }
        const r = await File.togli({ ...v, peso: v.vero }, x);
        if (r.ok && !r.custodia) g.liberi += v.peso;
        return r.ok ? { ...r, peso: v.peso } : r;
      },
    });
  }, { dir, lento, liberi, installatori, cache, livello, avvii, programmi, SALUTE_DIR, GB });
  return { dir, c: (n) => existsSync(join(dir, n)) };
}
export const controlla = (app) => app.evaluate(() => globalThis.SN_SALUTE_MAIN.controlla());
export const messaggio = (page, tipo) => page.locator(`.dash-bubble.dash-salute-${tipo}`);
