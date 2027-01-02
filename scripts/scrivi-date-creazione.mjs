// scrivi-date-creazione.mjs — prima di un trasloco del database (#1764): scrive `createdAt` nei feedback e nei percorsi
// dell'Aiuto che non ce l'hanno, dalla createTime di Google, che un import riscrive. Rilanciarlo non cambia niente.
// Uso: npm run db:date -- --aiuto. Prove: tests/unit/dateCreazione.test.mjs.

import './lib/freno-letture.mjs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { argomentiDaNpm, controllaArgomenti, espandiUguali, opzioneStorpiata } from './lib/argomenti.mjs';
import { dataDiArrivo } from './backfill-feedback-numbers.mjs';
import {
  PROGETTO_FILO, bersaglioSbagliato, clienteFirestore, raccoltaDi, soloLettura, tokenDaGcloud,
} from './conta-documenti.mjs';

const OPZIONI = ['--progetto', '--database', '--scrivi', '--dry-run', '--aiuto', '--help'];
const CON_VALORE = ['--progetto', '--database'];
const CAMPI = ['createdAt', 'seq', 'subSeq'];
const PAGINA = 1000;
const BLOCCO = 200;
const GIORNO_MS = 24 * 60 * 60 * 1000;
// La data di un percorso è arrotondata al giorno: la createTime vera può starle avanti quasi di un giorno intero.
const SCARTO_MS = 2 * GIORNO_MS;

export const USO = [
  'Uso: npm run db:date -- [opzioni]',
  '  senza opzioni     a secco: mostra cosa scriverebbe',
  '  --scrivi          scrive (se c\'è anche --dry-run, resta a secco)',
  '  --progetto <id>   il progetto Google Cloud (di serie quello di Filo)',
  '  --database <id>   il database (di serie "(default)")',
  'Va lanciato PRIMA dell\'export: dopo un import la data di Google è quella dell\'import, e lo strumento si rifiuta.',
].join('\n');

/** Le parole della riga di comando, con quelle che npm si è tenuto. PURA. */
export function leggiArgomenti(argv, env = {}) {
  const storpiata = opzioneStorpiata(env, OPZIONI);
  if (storpiata) return { errore: storpiata };
  const daNpm = argomentiDaNpm(env, { opzioni: OPZIONI, conValore: CON_VALORE });
  if (daNpm.errore) return { errore: daNpm.errore };
  const a = [...(Array.isArray(argv) ? argv : []).map(String), ...daNpm.args];
  const errore = controllaArgomenti(a, { opzioni: OPZIONI, conValore: CON_VALORE, senzaParoleLibere: true });
  if (errore) return { errore: `${errore}\n${USO}` };
  const parole = espandiUguali(a, CON_VALORE);
  const valore = (nome, serie) => (parole.includes(nome) ? parole[parole.indexOf(nome) + 1].trim() : serie);
  const o = {
    progetto: valore('--progetto', PROGETTO_FILO),
    database: valore('--database', '(default)'),
    scrivi: parole.includes('--scrivi') && !parole.includes('--dry-run'),
    aiuto: parole.includes('--aiuto') || parole.includes('--help'),
    nota: daNpm.nota || '',
  };
  const male = bersaglioSbagliato(o);
  return male ? { errore: male } : o;
}

/** Le letture di sempre, più la scrittura a blocchi. PURA. */
export function letturaODate(url, init = {}) {
  let percorso = '';
  try { percorso = decodeURIComponent(new URL(String(url)).pathname); } catch (_) { percorso = ''; }
  if (/\/documents:batchWrite$/.test(percorso) && String(init.method) === 'POST') return;
  soloLettura(url, init);
}

/** Che ne è della data di un documento: 'ha', 'manca' o 'illeggibile' (c'è qualcosa, ma non è una data). PURA. */
export function statoData(doc) {
  const v = doc && doc.fields && doc.fields.createdAt;
  if (!v || 'nullValue' in v || (typeof v.stringValue === 'string' && !v.stringValue.trim())) return 'manca';
  const ms = dataDiArrivo(doc);
  if (ms === 0) return 'manca';
  return Number.isFinite(ms) ? 'ha' : 'illeggibile';
}

/**
 * La data da scrivere. Quella di un percorso è arrotondata al giorno: la raccolta la legge chiunque, e l'ora esatta
 * rimetterebbe in fila i percorsi della stessa persona (SECURITY.md §8). PURA.
 */
export function dataDaScrivere(raccolta, createTime) {
  if (raccolta === 'feedback') return createTime;
  return `${new Date(Date.parse(createTime)).toISOString().slice(0, 10)}T00:00:00Z`;
}

function etichetta(doc, relativo) {
  const n = (k) => Number(doc.fields && doc.fields[k] && doc.fields[k].integerValue) || 0;
  return n('seq') ? `#${n('seq')}${n('subSeq') ? `.${n('subSeq')}` : ''} (${relativo})` : relativo;
}

/** Cosa manca, da tutti i feedback e i percorsi. */
export async function piano(cliente, { quanti = PAGINA } = {}) {
  const p = { letti: { feedback: 0, paths: 0 }, daScrivere: [], illeggibili: [], conData: 0, inRitardo: 0 };
  for (const id of ['feedback', 'paths']) {
    let dopo = '';
    for (;;) {
      const docs = await cliente.documenti(id, dopo, quanti, CAMPI);
      if (!docs.length) break;
      for (const doc of docs) {
        const raccolta = raccoltaDi(doc.name, cliente.radice);
        if (id === 'feedback' && raccolta !== 'feedback') continue;
        p.letti[id] += 1;
        const nato = Date.parse(doc.createTime);
        const stato = statoData(doc);
        if (stato === 'ha') {
          p.conData += 1;
          if (nato - dataDiArrivo(doc) > SCARTO_MS) p.inRitardo += 1;
          continue;
        }
        if (!Number.isFinite(nato)) throw new Error(`Firestore non ha detto quando è nato ${doc.name}`);
        const relativo = doc.name.slice(cliente.radice.length + 1);
        const voce = { name: doc.name, raccolta: id, chi: etichetta(doc, relativo), updateTime: doc.updateTime, data: dataDaScrivere(id, doc.createTime) };
        if (stato === 'manca') p.daScrivere.push(voce);
        else p.illeggibili.push({ ...voce, prima: JSON.stringify(doc.fields.createdAt) });
      }
      const ultimo = docs[docs.length - 1].name;
      if (ultimo === dopo) throw new Error(`Firestore ripete la stessa pagina di ${id}`);
      dopo = ultimo;
    }
  }
  return p;
}

/**
 * Perché la createTime qui non è la data di creazione, o ''. Dopo un import sta molto dopo la data che i documenti
 * portano scritta: allora scriverla renderebbe definitivo proprio l'errore da evitare. PURA.
 */
export function dateNonBuone(p) {
  if (!p.conData) return 'nessun documento ha già una data con cui confrontare quella di Google: non so se è quella vera';
  if (p.inRitardo * 2 > p.conData) {
    return `in ${p.inRitardo} documenti su ${p.conData} la data di Google sta giorni dopo quella scritta dentro: `
      + 'questo database è stato riempito da un import, e la data di creazione vera qui non c\'è più';
  }
  return '';
}

/** La scrittura di una voce: solo sul documento com'era quando è stato letto. PURA. */
export function scritturaDi(v) {
  // Nessuna firma su `updatedAt`, nemmeno sui feedback: scrivere quando è nato non è una modifica (#2825).
  return {
    update: { name: v.name, fields: { createdAt: { timestampValue: v.data } } },
    updateMask: { fieldPaths: ['createdAt'] },
    currentDocument: { updateTime: v.updateTime },
  };
}

/** Una riga per raccolta, anche a zero: `quante` dice i documenti toccati, o da toccare. PURA. */
export function righePerRaccolta(p, quante, cosa) {
  return Object.keys(p.letti).map((id) => `${id}: ${quante[id] || 0} ${cosa}, su ${p.letti[id]} documenti`);
}

function perRaccolta(voci) {
  const n = {};
  for (const v of voci) n[v.raccolta] = (n[v.raccolta] || 0) + 1;
  return n;
}

/** Il comando. Le dipendenze si passano per provarlo senza rete né gcloud. @returns {Promise<number>} il codice d'uscita */
export async function main(argv = process.argv.slice(2), {
  out = (r) => console.log(r), env = process.env, fetchImpl = fetch, token = () => tokenDaGcloud(), attendi, base, quanti,
} = {}) {
  const o = leggiArgomenti(argv, env);
  if (o.errore) { out(o.errore); return 2; }
  if (o.nota) out(o.nota);
  if (o.aiuto) { out(USO); return 0; }
  const cliente = clienteFirestore({
    progetto: o.progetto, database: o.database, token, fetchImpl, controlla: o.scrivi ? letturaODate : soloLettura,
    ...(attendi ? { attendi } : {}), ...(base ? { base } : {}),
  });
  out(`Database ${o.database} di ${o.progetto}, con l'account attivo di gcloud. ${o.scrivi ? 'Scrivo le date che mancano.' : 'A secco: non scrivo niente.'}`);
  const scritte = [];
  try {
    const p = await piano(cliente, { quanti });
    out(`Letti ${p.letti.feedback} feedback e ${p.letti.paths} percorsi: ${p.daScrivere.length} senza data di creazione, ${p.illeggibili.length} con una data illeggibile.`);
    for (const v of p.illeggibili) out(`  ! ${v.chi}: ${v.prima} non è una data. Non la tocco; per Google è nato il ${v.data}`);
    for (const v of p.daScrivere) out(`  ${v.chi} → ${v.data}`);
    if (!p.daScrivere.length) {
      for (const r of righePerRaccolta(p, {}, o.scrivi ? 'toccati' : 'da toccare')) out(r);
      out('Niente da scrivere.');
      return p.illeggibili.length ? 1 : 0;
    }
    const male = dateNonBuone(p);
    if (male) { out(`RIFIUTATO, non ho scritto niente: ${male}.`); return 1; }
    if (!o.scrivi) {
      for (const r of righePerRaccolta(p, perRaccolta(p.daScrivere), 'da toccare')) out(r);
      out('A secco: niente scritto. Rilancia con --scrivi per scrivere.');
      return 0;
    }
    const rimaste = [];
    for (let i = 0; i < p.daScrivere.length; i += BLOCCO) {
      const blocco = p.daScrivere.slice(i, i + BLOCCO);
      const esiti = await cliente.scrivi(blocco.map(scritturaDi));
      esiti.forEach((e, j) => { if (e.code) rimaste.push({ ...blocco[j], ...e }); else scritte.push(blocco[j]); });
    }
    out(`Scritte ${scritte.length} date su ${p.daScrivere.length}.`);
    for (const r of righePerRaccolta(p, perRaccolta(scritte), 'toccati')) out(r);
    for (const v of rimaste) out(`  ✗ ${v.chi}: non scritta (${v.message || `codice ${v.code}`})`);
    if (rimaste.length) out('Quelle non scritte sono cambiate mentre lavoravo, o Firestore le ha rifiutate: rilancia.');
    return rimaste.length || p.illeggibili.length ? 1 : 0;
  } catch (e) {
    out(`Interrotto dopo ${scritte.length} date scritte: ${String((e && e.message) || e)}\nRilanciarlo riprende da quelle che mancano.`);
    return 1;
  } finally {
    out(cliente.letture.riga());
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((code) => { process.exitCode = code; }, (e) => { console.error(`scrivi-date-creazione: ${String((e && e.message) || e)}`); process.exitCode = 1; });
}
