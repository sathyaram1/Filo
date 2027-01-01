// Un computer finto per le prove del giro: la casa che si legge è una cartella della prova, i file e la custodia sono veri;
// l'ora, chi è al computer, i programmi e il modello li dice la prova.
import { mkdirSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';

const SALUTE = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'src', 'main', 'services', 'salute');
export const DISCO_JS = join(SALUTE, 'disco.js');
export const MB = 1024 ** 2;
const GIORNO = 86400000;

export async function computer(app) {
  await homeIntera(app);
  const casa = cartellaTemporanea('filo-verifica-casa-');
  const scrivi = (p, b, giorni = 0, usato = giorni) => {
    const x = join(casa, p);
    mkdirSync(dirname(x), { recursive: true });
    writeFileSync(x, b);
    utimesSync(x, new Date(Date.now() - usato * GIORNO), new Date(Date.now() - giorni * GIORNO));
    return x;
  };
  await app.evaluate(async (_e, { casa, DISCO_JS, FILE_JS }) => {
    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, models: { ...T.models }, modelRegistry: T.registry, security: { privacy: { livello: 'anticipo' } } });
    const D = process.mainModule.require(DISCO_JS);
    const File = process.mainModule.require(FILE_JS);
    const { gruppi } = D;
    D.gruppi = (i) => gruppi(i, { minimo: 1 }); // mezzo GB di copie non si scrive in una prova
    const GB = 1024 ** 3;
    const g = globalThis.__pc = { fermo: 3600, quando: new Date().setHours(23, 30, 0, 0), programmi: [], avvii: [], voci: null, risposte: [], chiamate: [] };
    const { vociProgrammi } = D;
    D.vociProgrammi = (...a) => g.voci || vociProgrammi(...a);
    globalThis.SN_SALUTE_MAIN.imposta({
      leggi: async () => ({ quando: g.quando, disco: { liberi: 300 * GB, totali: 476 * GB }, file: [], avvii: g.avvii.map((v) => ({ ...v })), programmi: g.programmi, aggiornamenti: null }),
      disco: async () => ({ liberi: 300 * GB, totali: 476 * GB }), processi: async () => ['altro'], programmi: async () => g.programmi, avvii: async () => g.avvii,
      togli: File.togli, fermo: () => g.fermo, corrente: () => true, carico: () => 0, adesso: () => g.quando,
      chiama: async ({ messages }) => { g.chiamate.push(JSON.parse(JSON.stringify(messages))); return { text: g.risposte.shift() || '{}', usd: 0.01 }; }, stima: async () => 0.01,
      luoghi: (o) => ({ ...D.luoghi({ casa, env: {}, piattaforma: 'linux', ...o }), escluse: [] }), radici: () => [casa],
    });
  }, { casa, DISCO_JS, FILE_JS: join(SALUTE, 'file.js') });
  const poi = (cosa) => app.evaluate((_e, c) => { Object.assign(globalThis.__pc, c); }, cosa);
  const controlla = () => app.evaluate(() => globalThis.SN_SALUTE_MAIN.controlla());
  const mattina = () => app.evaluate(() => { const g = globalThis.__pc; g.quando = new Date(g.quando + 86400000).setHours(9, 0, 0, 0); g.fermo = 2; });
  // Il controllo di ogni pochi giorni, col computer fermo.
  const giro = async () => { await app.evaluate(() => { const g = globalThis.__pc; g.quando += 4 * 86400000; g.fermo = 3600; }); return controlla(); };
  // Il primo sguardo, la notte che legge il disco, la mattina che parla.
  const notteEMattina = async () => { await controlla(); await controlla(); await mattina(); return controlla(); };
  const messaggi = () => app.evaluate(async () => (await globalThis.SN_FILO_CHATS.list()).flatMap((x) => x.messages).filter((m) => m.spontaneo && m.salute).map((m) => ({ testo: m.text, id: m.salute.id })));
  const vista = (id) => app.evaluate((_e, i) => globalThis.SN_SALUTE_MAIN.vista({ id: i, tipo: 'trovato' }), id);
  const rispondi = (id, r) => app.evaluate((_e, [i, x]) => globalThis.SN_SALUTE_MAIN.rispondi(i, x), [id, r]);
  return { casa, scrivi, poi, controlla, mattina, giro, notteEMattina, messaggi, vista, rispondi };
}
