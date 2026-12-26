// Una tantum prima del trasloco del database (#2825): scrive `createdAt` nei documenti che non l'hanno, dalla data di
// creazione di Google, che l'importazione rifà. A secco di serie. Quando lanciarlo: docs/trasloco-database.md.
// Prove: tests/unit/traslocoDatabase.test.mjs.

import './lib/freno-letture.mjs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FIRESTORE_V1, attesaVera, clienteGoogle, messaggioGoogle } from './lib/google-api.mjs';
import { contatoreLetture } from './lib/letture.mjs';
import { leggiParole } from './lib/db-argomenti.mjs';
import { tokenDaGcloud } from './conta-documenti.mjs';

export const BLOCCO = 200;
const PAGINA = 1000;
const ORA_MS = 60 * 60_000;

// Le raccolte che mostrano o ordinano per `createdAt`. Dei percorsi si scrive l'ora tonda: due percorsi nati allo stesso
// secondo su siti diversi direbbero che sono della stessa persona (#584), e il campo lo legge chiunque.
export const RACCOLTE = Object.freeze([
  { nome: 'feedback', dove: { collectionId: 'feedback' }, dentro: /^feedback\/[^/]+$/, data: (iso) => iso },
  {
    nome: 'paths/*/entries', dove: { collectionId: 'entries', allDescendants: true }, dentro: /^paths\/[^/]+\/entries\/[^/]+$/,
    data: (iso) => new Date(Math.floor(Date.parse(iso) / ORA_MS) * ORA_MS).toISOString(),
  },
]);

export const USO = [
  'Uso: npm run db:date-trasloco [scrivi] [progetto=<id>] [database=<id>]',
  '  senza parole dice quanti documenti toccherebbe; con «scrivi» li scrive. Si lancia PRIMA dell\'esportazione.',
].join('\n');

/** Manca, o è scritto null: una data in un'altra forma non si tocca. PURA. */
export function senzaData(doc) {
  const v = doc && doc.fields && doc.fields.createdAt;
  return !v || 'nullValue' in v;
}

/** La scrittura di un documento: solo `createdAt`, e solo se esiste ancora. `updatedAt` resta com'è. PURA. */
export function scritturaDi(doc, raccolta) {
  return {
    update: { name: doc.name, fields: { createdAt: { timestampValue: raccolta.data(doc.createTime) } } },
    updateMask: { fieldPaths: ['createdAt'] },
    currentDocument: { exists: true },
  };
}

/** @returns {Promise<number>} il codice d'uscita */
export async function main(argv = process.argv.slice(2), {
  out = (r) => console.log(r), err = (r) => console.error(r), fetchImpl = fetch, base = FIRESTORE_V1,
  token = () => tokenDaGcloud(), attendi = attesaVera, pagina = PAGINA,
} = {}) {
  const o = leggiParole(argv, { parole: ['scrivi'], uso: USO });
  if (o.errore) { err(o.errore); return 2; }
  const scrivi = o.parole.includes('scrivi');
  const radice = `projects/${o.progetto}/databases/${o.database}/documents`;
  const chiedi = clienteGoogle({ progetto: o.progetto, database: o.database, token, fetchImpl, attendi });
  const letture = contatoreLetture();
  let falliti = 0;

  for (const r of RACCOLTE) {
    const mancano = [];
    let visti = 0;
    for (let dopo = ''; ;) {
      const structuredQuery = {
        from: [r.dove], select: { fields: [{ fieldPath: 'createdAt' }] }, orderBy: [{ field: { fieldPath: '__name__' } }], limit: pagina,
      };
      if (dopo) structuredQuery.startAt = { values: [{ referenceValue: dopo }], before: false };
      const righe = await chiedi('POST', `${base}/${radice}:runQuery`, { structuredQuery });
      const guasto = righe.find((x) => x && x.error);
      if (guasto) throw new Error(`lettura di ${r.nome} interrotta: ${messaggioGoogle(JSON.stringify(guasto))}`);
      const docs = righe.map((x) => x && x.document).filter(Boolean);
      letture.aggiungi(Math.max(1, docs.length), r.nome);
      const suoi = docs.filter((d) => r.dentro.test(d.name.slice(radice.length + 1)));
      visti += suoi.length;
      mancano.push(...suoi.filter(senzaData));
      if (docs.length < pagina) break;
      dopo = docs[docs.length - 1].name;
    }
    let scritti = 0;
    for (let i = 0; scrivi && i < mancano.length; i += BLOCCO) {
      const blocco = mancano.slice(i, i + BLOCCO);
      const esito = await chiedi('POST', `${base}/${radice}:batchWrite`, { writes: blocco.map((d) => scritturaDi(d, r)) });
      blocco.forEach((d, k) => {
        const s = ((esito && esito.status) || [])[k] || {};
        // 5 è NOT_FOUND e 9 FAILED_PRECONDITION: il documento è stato cancellato intanto, non c'è più niente da datare.
        if (!s.code) scritti += 1;
        else if (s.code !== 5 && s.code !== 9) { falliti += 1; err(`  ${d.name.slice(radice.length + 1)}: ${s.message || `errore ${s.code}`}`); }
      });
    }
    out(`${r.nome}: ${scrivi ? `${scritti} toccati` : `${mancano.length} da toccare`}, su ${visti} documenti`);
  }
  err(letture.riga());
  if (falliti) { err(`${falliti} documenti non scritti: rilancia, riprende da quelli.`); return 1; }
  if (!scrivi) out('A secco: niente scritto. «npm run db:date-trasloco scrivi» scrive.');
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((c) => { process.exitCode = c; }, (e) => { console.error(`db-date: ${String((e && e.message) || e)}`); process.exitCode = 1; });
}
