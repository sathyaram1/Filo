// Gli strumenti del trasloco (#2825) col MOTORE VERO: le date a blocchi su un database di prova, e i conteggi uguali prima
// e dopo un'esportazione e un'importazione. Non è un unit test (vuole Java e l'emulatore ufficiale, fuori dal repo):
// FIRESTORE_EMULATOR_HOST=127.0.0.1:8089 node <repo>/tests/unit/trasloco.motore-vero.mjs

import { join } from 'node:path';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';
import * as conta from '../../scripts/conta-documenti.mjs';
import { main as date } from '../../scripts/scrivi-date-creazione.mjs';
import { main as interruttore } from '../../scripts/db-manutenzione.mjs';

const BASE = `http://${process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8089'}/v1`;
const GIRO = Date.now().toString(36);
const [VECCHIO, NUOVO] = [`filo-prova-a-${GIRO}`, `filo-prova-b-${GIRO}`];
let rossi = 0;
const esito = (ok, cosa, dettaglio = '') => { if (!ok) rossi += 1; console.log(`${ok ? 'ok ' : 'NO '} ${cosa}${ok ? '' : ` → ${dettaglio}`}`); };

const radice = (p) => `projects/${p}/databases/(default)/documents`;
const chiama = async (metodo, via, corpo) => {
  const r = await fetch(`${BASE}/${via}`, { method: metodo, headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: corpo && JSON.stringify(corpo) });
  if (!r.ok) throw new Error(`${metodo} ${via}: ${r.status} ${await r.text()}`);
  return r.json();
};
const T = (t) => ({ timestampValue: t });
const metti = (p, voci) => chiama('POST', `${radice(p)}:batchWrite`, { writes: voci.map(([n, fields]) => ({ update: { name: `${radice(p)}/${n}`, fields } })) });

// 230 feedback senza data (più di un blocco), uno con la sua (di adesso, o il comando si crede dopo un import), un percorso senza, una sottoraccolta sotto un documento che manca.
const VOCI = [
  ...Array.from({ length: 230 }, (_, i) => [`feedback/f${i}`, { text: { stringValue: `t${i}` }, updatedAt: T('2026-01-02T00:00:00Z') }]),
  ['feedback/datato', { createdAt: T(new Date().toISOString()) }], ['paths/x.com/entries/1', { success: { booleanValue: true } }],
  ['feedback/f0/note/1', {}], ['feedback/assente/note/2', {}], ['config/models', {}], ['counters/feedbackSeq', { value: { integerValue: '2899' } }],
];
for (let i = 0; i < VOCI.length; i += 200) await metti(VECCHIO, VOCI.slice(i, i + 200));

const giraDate = async (parole) => { const r = []; const c = await date([...parole, '--progetto', VECCHIO], { out: (x) => r.push(x), env: {}, base: BASE, token: async () => 'owner' }); return { c, r }; };
const secco = await giraDate([]);
esito(secco.r.includes('feedback: 230 da toccare, su 231 documenti'), 'date a secco: conta i 230 senza data', secco.r.slice(-6).join(' | '));
const uno = await giraDate(['--scrivi']);
esito(uno.c === 0 && uno.r.includes('feedback: 230 toccati, su 231 documenti') && uno.r.includes('paths: 1 toccati, su 1 documenti'), 'date: scrive a blocchi e dice i toccati', uno.r.slice(-6).join(' | '));
const f0 = await chiama('GET', `${radice(VECCHIO)}/feedback/f0`);
esito(f0.fields.createdAt.timestampValue === f0.createTime && f0.fields.updatedAt.timestampValue === '2026-01-02T00:00:00Z' && f0.fields.text.stringValue === 't0',
  'date: createdAt è la data di Google, il resto del documento non cambia', JSON.stringify(f0));
const due = await giraDate(['--scrivi']);
esito(due.r.includes('feedback: 0 toccati, su 231 documenti') && due.r.includes('paths: 0 toccati, su 1 documenti'), 'date: alla seconda corsa zero', due.r.join(' | '));

const clienteDi = (p) => conta.clienteFirestore({ progetto: p, token: async () => 'owner', base: BASE });
const conteggio = async (p) => { const c = clienteDi(p); return { ...await conta.contaRaccolte(c, { quanti: 100 }), prossimoFeedback: await c.prossimoFeedback() }; };
const prima = await conteggio(VECCHIO);
const casa = cartellaTemporanea('trasloco-');
const trasloca = (p, verbo, corpo) => chiama('POST', `../emulator/v1/projects/${p}:${verbo}`, { database: `projects/${p}/databases/(default)`, ...corpo });
await trasloca(VECCHIO, 'export', { export_directory: casa, export_name: 'prova' });
await trasloca(NUOVO, 'import', { export_directory: join(casa, 'prova', 'prova.overall_export_metadata') });
const dopo = await conteggio(NUOVO);
const confronto = conta.confronta(prima, dopo);
esito(confronto.uguale && dopo.prossimoFeedback === 2900 && prima.raccolte['feedback/assente/note'] === 1, 'conteggi: uguali prima e dopo, sottoraccolte e numero del prossimo feedback compresi', conta.righeConfronto(confronto).join(' | '));
esito(JSON.stringify(conta.righeElenco(prima)) === JSON.stringify(conta.righeElenco(dopo)), 'conteggi: le righe stampate sono le stesse');
const f0Nuovo = await chiama('GET', `${radice(NUOVO)}/feedback/f0`);
esito(f0Nuovo.createTime !== f0.createTime && f0Nuovo.fields.createdAt.timestampValue === f0.createTime, 'la data scritta sopravvive, quella di Google no', JSON.stringify(f0Nuovo));

const gira = async (parola) => { const r = []; const c = await interruttore([parola, `progetto=${NUOVO}`], { out: (x) => r.push(x), err: () => {}, base: BASE, tokenAdmin: async () => 'owner', tokenGcloud: async () => 'owner' }); return `${c} ${r.join(' ')}`; };
esito(await gira('stato') === '0 Sola lettura spenta.', 'interruttore: stato');
esito(/^0 .*ACCESA/.test(await gira('accendi')), 'interruttore: accendi');
esito(/^0 .*ACCESA dalle/.test(await gira('stato')), 'interruttore: lo stato lo rilegge');
esito(/^0 .*SPENTA/.test(await gira('spegni')), 'interruttore: spegni');

console.log(rossi ? `${rossi} rossi` : 'tutto verde');
process.exitCode = rossi ? 1 : 0;
