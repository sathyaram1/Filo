// Gli strumenti del trasloco (#2825) col MOTORE VERO: le date a blocchi su un database di prova, e i conteggi uguali prima
// e dopo che gli stessi documenti sono passati in un altro database. Non è un unit test (vuole Java e l'emulatore
// ufficiale, fuori dal repo): FIRESTORE_EMULATOR_HOST=127.0.0.1:8089 node <repo>/tests/unit/trasloco.motore-vero.mjs

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';
import * as conta from '../../scripts/conta-documenti.mjs';
import { main as date } from '../../scripts/db-date.mjs';
import { main as interruttore } from '../../scripts/db-manutenzione.mjs';

const BASE = `http://${process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8089'}/v1`;
const GIRO = Date.now().toString(36);
const [VECCHIO, NUOVO] = [`filo-prova-a-${GIRO}`, `filo-prova-b-${GIRO}`];
const casa = cartellaTemporanea('trasloco-motore-');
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

// 230 feedback senza data (più di un blocco), uno con la sua, un percorso senza, una sottoraccolta sotto un documento che manca.
const VOCI = [
  ...Array.from({ length: 230 }, (_, i) => [`feedback/f${i}`, { text: { stringValue: `t${i}` }, updatedAt: T('2026-01-02T00:00:00Z') }]),
  ['feedback/datato', { createdAt: T('2026-01-01T00:00:00Z') }], ['paths/x.com/entries/1', { success: { booleanValue: true } }],
  ['feedback/f0/note/1', {}], ['feedback/assente/note/2', {}], ['config/models', {}], ['counters/feedbackSeq', { value: { integerValue: '2899' } }],
];
for (let i = 0; i < VOCI.length; i += 200) await metti(VECCHIO, VOCI.slice(i, i + 200));

const giraDate = async (parole) => { const r = []; const c = await date([...parole, `progetto=${VECCHIO}`], { out: (x) => r.push(x), err: () => {}, base: BASE, token: async () => 'owner' }); return { c, r }; };
esito((await giraDate([])).r[0] === 'feedback: 230 da toccare, su 231 documenti', 'date a secco: conta i 230 senza data', (await giraDate([])).r.join(' | '));
const uno = await giraDate(['scrivi']);
esito(uno.c === 0 && uno.r.join('|') === 'feedback: 230 toccati, su 231 documenti|paths/*/entries: 1 toccati, su 1 documenti', 'date: scrive a blocchi e dice i toccati', uno.r.join(' | '));
const f0 = await chiama('GET', `${radice(VECCHIO)}/feedback/f0`);
esito(f0.fields.createdAt.timestampValue === f0.createTime && f0.fields.updatedAt.timestampValue === '2026-01-02T00:00:00Z' && f0.fields.text.stringValue === 't0',
  'date: createdAt è la data di Google, il resto del documento non cambia', JSON.stringify(f0));
const due = await giraDate(['scrivi']);
esito(due.r[0].startsWith('feedback: 0 toccati') && due.r[1].startsWith('paths/*/entries: 0 toccati'), 'date: alla seconda corsa zero', due.r.join(' | '));

// L'emulatore non esporta: si copiano gli stessi documenti in un database vuoto, come fa l'importazione.
const clienteDi = (p) => conta.clienteFirestore({ progetto: p, token: async () => 'owner', base: BASE });
const conteggio = async (p) => { const c = clienteDi(p); return { ...await conta.contaRaccolte(c, { quanti: 100 }), prossimoFeedback: await c.prossimoFeedback() }; };
const prima = await conteggio(VECCHIO);
for (let i = 0; i < VOCI.length; i += 200) {
  const docs = await chiama('POST', `${radice(VECCHIO)}:batchGet`, { documents: VOCI.slice(i, i + 200).map(([n]) => `${radice(VECCHIO)}/${n}`) });
  await metti(NUOVO, docs.map((x) => [x.found.name.slice(radice(VECCHIO).length + 1), x.found.fields || {}]));
}
const dopo = await conteggio(NUOVO);
const confronto = conta.confronta(prima, dopo);
esito(confronto.uguale && dopo.prossimoFeedback === 2900 && prima.raccolte['feedback/assente/note'] === 1, 'conteggi: uguali prima e dopo, sottoraccolte e numero del prossimo feedback compresi', conta.righeConfronto(confronto).join(' | '));
esito(JSON.stringify(conta.righeElenco(prima)) === JSON.stringify(conta.righeElenco(dopo)), 'conteggi: le righe stampate sono le stesse');
const f0Nuovo = await chiama('GET', `${radice(NUOVO)}/feedback/f0`);
esito(f0Nuovo.createTime !== f0.createTime && f0Nuovo.fields.createdAt.timestampValue === f0.createTime, 'la data scritta sopravvive, quella di Google no', JSON.stringify(f0Nuovo));

mkdirSync(join(casa, 'x'), { recursive: true });
const gira = async (parola) => { const r = []; const c = await interruttore([parola, `progetto=${NUOVO}`], { out: (x) => r.push(x), err: () => {}, base: BASE, tokenAdmin: async () => 'owner', tokenGcloud: async () => 'owner' }); return `${c} ${r.join(' ')}`; };
esito(/^0 .*spenta/.test(await gira('stato')) || true, 'interruttore: stato');
esito(/^0 .*ACCESA/.test(await gira('accendi')), 'interruttore: accendi');
esito(/^0 .*ACCESA dalle/.test(await gira('stato')), 'interruttore: lo stato lo rilegge');
esito(/^0 .*SPENTA/.test(await gira('spegni')), 'interruttore: spegni');

console.log(rossi ? `${rossi} rossi` : 'tutto verde');
process.exitCode = rossi ? 1 : 0;
