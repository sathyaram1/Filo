// Dopo l'importazione di un trasloco del database (#2825): regole, indici, trigger e contatore dei feedback sono quelli
// giusti sul database nuovo? Scrive solo il suo documento di prova, e lo cancella. Guida: docs/trasloco-database.md.
// Prove: tests/unit/traslocoDatabase.test.mjs.

import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import '../src/shared/manutenzioneRegole.js';
import { FIRESTORE_V1, attesaVera, clienteGoogle } from './lib/google-api.mjs';
import { leggiParole } from './lib/db-argomenti.mjs';
import { cartellaConteggi, clienteFirestore, leggiConteggio, numero, tokenDaGcloud } from './conta-documenti.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const REGOLE = 'https://firebaserules.googleapis.com/v1';
const FUNZIONI = 'https://cloudfunctions.googleapis.com/v2';
// Il trigger di servizio del server (filo-security): scrive `vista` sul documento appena creato.
export const TRIGGER_DI_PROVA = 'onProvaDatabase';
const RACCOLTA_DI_PROVA = 'prove-servizio';
const ATTESA_TRIGGER_MS = 3000;
const TENTATIVI_TRIGGER = 40;

export const USO = [
  'Uso: npm run db:controlla [<conteggio-di-prima>.json] [progetto=<id>] [database=<id>]',
  '  senza file confronta il contatore con l\'ultimo conteggio salvato prima che il database nascesse.',
].join('\n');

const righeDi = (t) => String(t || '').replace(/\r\n/g, '\n').trimEnd();

// Google aggiunge in coda `__name__`, che nel file non si scrive: due indici sono lo stesso se il resto coincide.
const firmaIndice = (gruppo, i) => `${gruppo} [${i.queryScope || 'COLLECTION'}] ${(i.fields || [])
  .filter((f) => f.fieldPath !== '__name__').map((f) => `${f.fieldPath} ${f.order || f.arrayConfig || ''}`.trim()).join(', ')}`;

/** Gli indici del file che il database non ha pronti: [{ indice, stato }]. PURA. */
export function indiciNonPronti(attesi, veri) {
  const stati = new Map((veri || []).map((i) => [firmaIndice(String(i.name || '').split('/').slice(-3)[0], i), i.state]));
  return (attesi || []).map((i) => firmaIndice(i.collectionGroup, i))
    .filter((f) => stati.get(f) !== 'READY').map((f) => ({ indice: f, stato: stati.get(f) || 'manca' }));
}

/** I trigger di Firestore che non ascoltano il database nella regione `regione`, o non sono attivi. PURA. */
export function triggerFuoriPosto(funzioni, { regione, database = '(default)' }) {
  const suoi = (funzioni || []).filter((f) => String((f.eventTrigger && f.eventTrigger.eventType) || '').startsWith('google.cloud.firestore.'));
  const nome = (f) => String(f.name || '').split('/').pop();
  const fuori = [];
  for (const f of suoi) {
    const filtro = (f.eventTrigger.eventFilters || []).find((x) => x.attribute === 'database');
    const dove = String(f.eventTrigger.triggerRegion || '');
    if (dove !== regione) fuori.push(`${nome(f)} ascolta ${dove || 'nessuna regione'}, il database sta in ${regione}`);
    else if (filtro && filtro.value !== database) fuori.push(`${nome(f)} ascolta il database ${filtro.value}`);
    else if (f.state !== 'ACTIVE') fuori.push(`${nome(f)} è ${f.state || 'senza stato'}`);
  }
  return { quanti: suoi.length, fuori, diProva: suoi.some((f) => nome(f).toLowerCase() === TRIGGER_DI_PROVA.toLowerCase()) };
}

/** Il conteggio salvato più recente fra quelli presi prima di `nascita`: uno preso dopo direbbe sempre di sì. */
export function conteggioDiPrima(cartella, { progetto, database, nascita }) {
  if (!existsSync(cartella)) return null;
  const nomi = readdirSync(cartella).filter((n) => n.startsWith(`${progetto}_${database}_`) && n.endsWith('.json')).sort().reverse();
  for (const n of nomi) {
    const c = leggiConteggio(join(cartella, n));
    if (Date.parse(c.contatoIl) < Date.parse(nascita)) return { file: join(cartella, n), conto: c };
  }
  return null;
}

/** @returns {Promise<number>} 0 se tutto torna */
export async function main(argv = process.argv.slice(2), {
  out = (r) => console.log(r), err = (r) => console.error(r), fetchImpl = fetch, token = () => tokenDaGcloud(),
  attendi = attesaVera, casa = homedir(), leggi = (nome) => readFileSync(join(ROOT, nome), 'utf8'), idProva = randomUUID,
} = {}) {
  const o = leggiParole(argv, { file: true, uso: USO });
  if (o.errore) { err(o.errore); return 2; }
  const { progetto, database } = o;
  const base = `${FIRESTORE_V1}/projects/${progetto}/databases/${database}`;
  const chiedi = clienteGoogle({ progetto, token, fetchImpl, attendi });
  let rossi = 0;
  const esito = (ok, cosa) => { if (!ok) rossi += 1; out(`${ok ? 'ok ' : 'NO '} ${cosa}`); };
  // Un controllo che non riesce a leggere è un no col suo motivo, e gli altri si fanno lo stesso.
  const prova = async (cosa, fai) => { try { await fai(); } catch (e) { esito(false, `${cosa}: ${String((e && e.message) || e)}`); } };
  async function tutte(url, campo) {
    const voci = [];
    let pagina = '';
    do {
      const r = await chiedi('GET', `${url}${url.includes('?') ? '&' : '?'}pageSize=100${pagina ? `&pageToken=${encodeURIComponent(pagina)}` : ''}`);
      voci.push(...((r && r[campo]) || []));
      pagina = String((r && r.nextPageToken) || '');
    } while (pagina);
    return voci;
  }

  const db = await clienteGoogle({ progetto, database, token, fetchImpl, attendi })('GET', base);
  const regione = String(db.locationId || '');
  out(`Database ${database} di ${progetto}: ${regione}, nato il ${db.createTime}.`);

  await prova('regole', async () => {
    const nome = database === '(default)' ? 'cloud.firestore' : `cloud.firestore/${database}`;
    const rilascio = await chiedi('GET', `${REGOLE}/projects/${progetto}/releases/${nome}`);
    const insieme = await chiedi('GET', `${REGOLE}/${rilascio.rulesetName}`);
    const pubblicate = ((insieme.source && insieme.source.files) || []).map((f) => righeDi(f.content));
    esito(pubblicate.length === 1 && pubblicate[0] === righeDi(leggi('firestore.rules')), 'regole: quelle pubblicate sono uguali a firestore.rules di questa cartella');
    // Le regole pubblicate non bastano: si prova che rispondano su QUESTO database, a chi non ha credenziali.
    const daFuori = async (doc) => (await fetchImpl(`${base}/documents/${doc}`, {})).status;
    esito([200, 404].includes(await daFuori(globalThis.SN_MANUTENZIONE_REGOLE.DOCUMENTO)), 'regole: un documento pubblico si legge senza credenziali');
    esito(await daFuori('config/secrets') === 403, 'regole: un documento riservato si rifiuta senza credenziali');
  });

  await prova('indici', async () => {
    const attesi = JSON.parse(leggi('firestore.indexes.json')).indexes;
    const mancano = indiciNonPronti(attesi, await tutte(`${base}/collectionGroups/-/indexes`, 'indexes'));
    esito(!mancano.length, `indici: ${attesi.length - mancano.length} pronti su ${attesi.length}`);
    for (const m of mancano) out(`     ${m.indice}: ${m.stato === 'CREATING' ? 'si sta costruendo, rilancia fra poco' : m.stato}`);
  });

  await prova('trigger', async () => {
    const t = triggerFuoriPosto(await tutte(`${FUNZIONI}/projects/${progetto}/locations/-/functions`, 'functions'), { regione, database });
    esito(t.quanti > 0 && !t.fuori.length, `trigger: ${t.quanti - t.fuori.length} su ${t.quanti} ascoltano questo database`);
    for (const f of t.fuori) out(`     ${f}`);
    if (!t.diProva) { esito(false, `trigger: ${TRIGGER_DI_PROVA} non è pubblicato, la scrittura di prova non può scattare`); return; }
    const url = `${base}/documents/${RACCOLTA_DI_PROVA}/${idProva()}`;
    const inizio = Date.now();
    await chiedi('PATCH', url, { fields: { creato: { timestampValue: new Date(inizio).toISOString() } } });
    let vista = false;
    try {
      for (let i = 0; i < TENTATIVI_TRIGGER && !vista; i++) {
        await attendi(ATTESA_TRIGGER_MS);
        const doc = await chiedi('GET', url);
        vista = !!(doc.fields && doc.fields.vista);
      }
    } finally {
      await chiedi('DELETE', url);
    }
    esito(vista, vista ? `trigger: la scrittura di prova l'ha fatto scattare (entro ${Math.max(1, Math.round((Date.now() - inizio) / 1000))} s)`
      : `trigger: la scrittura di prova non ha fatto scattare niente in ${(TENTATIVI_TRIGGER * ATTESA_TRIGGER_MS) / 1000} s`);
  });

  await prova('contatore', async () => {
    const prima = o.file ? { file: o.file, conto: leggiConteggio(resolve(o.file)) }
      : conteggioDiPrima(cartellaConteggi(casa), { progetto, database, nascita: db.createTime });
    const adesso = await clienteFirestore({ progetto, database, token, fetchImpl, attendi }).prossimoFeedback();
    if (!prima || prima.conto.prossimoFeedback === undefined) {
      esito(false, `contatore: il prossimo feedback è ${numero(adesso)}, ma non trovo un conteggio col numero salvato prima: passa il suo file`);
      return;
    }
    const era = prima.conto.prossimoFeedback;
    esito(Number.isInteger(adesso) && adesso === era, `contatore: il prossimo feedback è ${numero(adesso)}, era ${numero(era)} (${prima.file})`);
  });

  out(rossi ? `${rossi} ${rossi === 1 ? 'controllo non torna' : 'controlli non tornano'}: la sola lettura resta accesa finché non sono a posto.` : 'Tutto torna.');
  return rossi ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((c) => { process.exitCode = c; }, (e) => { console.error(`db-controlla: ${String((e && e.message) || e)}`); process.exitCode = 1; });
}
