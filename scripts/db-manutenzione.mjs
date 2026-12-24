// L'interruttore della sola lettura del server (#2825): scrive `config/manutenzione`, che leggono le funzioni di
// filo-security, le regole (`aperto()`) e l'app. Quando usarlo: docs/trasloco-database.md.
// Prove: tests/unit/traslocoDatabase.test.mjs.

import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { acquireBearer } from './lib/firestore-auth.mjs';
import { FIRESTORE_V1, attesaVera, clienteGoogle, databaseMancante } from './lib/google-api.mjs';
import { leggiParole } from './lib/db-argomenti.mjs';
import { tokenDaGcloud } from './conta-documenti.mjs';

export const DOCUMENTO = 'config/manutenzione';
// Dal server (src/manutenzione.js): i trigger finiscono la coda per dieci minuti, e una funzione già partita dura al più nove.
export const CODA_TRIGGER_MIN = 10;
export const FERMO_MIN = 20;
const ATTESA_NUOVO_MS = 3000;
const TENTATIVI_NUOVO = 600;

export const USO = [
  'Uso: npm run db:manutenzione <parola> [progetto=<id>] [database=<id>]',
  '  stato          dice se la sola lettura è accesa, e da quando',
  '  accendi        accende la sola lettura, col token admin dell\'owner',
  '  spegni         la spegne, col token admin dell\'owner',
  '  accendi-nuovo  aspetta che nasca il database ricreato e la accende lì per prima, con l\'account di gcloud',
].join('\n');

const ora = (iso) => new Date(iso).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
const piu = (iso, min) => new Date(Date.parse(iso) + min * 60_000).toISOString();

/** Il documento letto → { attivo, dal }. PURA. */
export function statoDi(doc) {
  const f = (doc && doc.fields) || {};
  return { attivo: !!(f.attivo && f.attivo.booleanValue === true), dal: (f.dal && f.dal.timestampValue) || null };
}

/** Cosa si può fare e da che ora, a interruttore acceso. PURA. */
export function righeAccesa(dal) {
  if (!dal) return ['Sola lettura ACCESA.'];
  return [
    `Sola lettura ACCESA dalle ${ora(dal)}.`,
    `  fino alle ${ora(piu(dal, CODA_TRIGGER_MIN))} i trigger finiscono il lavoro delle ultime scritture accettate;`,
    `  dalle ${ora(piu(dal, FERMO_MIN))} non scrive più niente: i conteggi e l'esportazione si lanciano da lì.`,
  ];
}

/** @returns {Promise<number>} il codice d'uscita */
export async function main(argv = process.argv.slice(2), {
  out = (r) => console.log(r), err = (r) => console.error(r), fetchImpl = fetch, base = FIRESTORE_V1,
  tokenAdmin = () => acquireBearer(), tokenGcloud = () => tokenDaGcloud(), attendi = attesaVera, adesso = () => new Date(),
} = {}) {
  const o = leggiParole(argv, { parole: ['stato', 'accendi', 'spegni', 'accendi-nuovo'], uso: USO });
  if (o.errore) { err(o.errore); return 2; }
  if (o.parole.length !== 1) { err(USO); return 2; }
  const [cosa] = o.parole;
  const nuovo = cosa === 'accendi-nuovo';
  const url = `${base}/projects/${o.progetto}/databases/${o.database}/documents/${DOCUMENTO}`;
  const chiedi = clienteGoogle({ progetto: o.progetto, token: nuovo ? tokenGcloud : tokenAdmin, fetchImpl, attendi });

  // La lettura è pubblica: `stato` si chiede da qualunque macchina, senza credenziali.
  async function leggi() {
    const res = await fetchImpl(url, {});
    if (res.ok) return statoDi(await res.json());
    const e = { status: res.status, testo: await res.text().catch(() => '') };
    if (databaseMancante(e)) return { senzaDatabase: true };
    if (res.status === 404) return { attivo: false, dal: null };
    throw new Error(`non leggo lo stato (HTTP ${res.status}): ${String(e.testo).slice(0, 200)}`);
  }
  const scrivi = (attivo, dal) => chiedi('PATCH', url, { fields: { attivo: { booleanValue: attivo }, dal: { timestampValue: dal } } });

  if (nuovo) {
    err('Aspetto che il database nasca, per accendere la sola lettura prima che qualcuno ci scriva…');
    // Nel database appena nato non c'è una coda da finire: con una data passata i trigger escono subito.
    const dal = new Date(adesso().getTime() - 60 * 60_000).toISOString();
    for (let i = 0; ; i++) {
      try { await scrivi(true, dal); break; } catch (e) {
        if (!databaseMancante(e) || i >= TENTATIVI_NUOVO) throw e;
        await attendi(ATTESA_NUOVO_MS);
      }
    }
    out('Sola lettura ACCESA sul database nuovo: si può importare.');
    return 0;
  }

  const prima = await leggi();
  if (prima.senzaDatabase) {
    out(`Il database ${o.database} non c'è: per il server e per l'app è manutenzione.`);
    return cosa === 'stato' ? 0 : 1;
  }
  if (cosa === 'stato') {
    for (const r of prima.attivo ? righeAccesa(prima.dal) : ['Sola lettura spenta.']) out(r);
    return 0;
  }
  if (cosa === 'accendi' && prima.attivo) {
    // Riscriverla sposterebbe `dal`, e i trigger ricomincerebbero a lavorare per altri dieci minuti.
    out('Era già accesa, non tocco niente.');
    for (const r of righeAccesa(prima.dal)) out(r);
    return 0;
  }
  await scrivi(cosa === 'accendi', adesso().toISOString());
  const dopo = await leggi();
  if (dopo.attivo !== (cosa === 'accendi')) { err('Scritto, ma la rilettura dice il contrario: controlla con «stato».'); return 1; }
  for (const r of dopo.attivo ? righeAccesa(dopo.dal) : ['Sola lettura SPENTA: entro mezzo minuto il server torna a scrivere, e ciò che aspettava nell\'app parte da solo.']) out(r);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((c) => { process.exitCode = c; }, (e) => { console.error(`db-manutenzione: ${String((e && e.message) || e)}`); process.exitCode = 1; });
}
