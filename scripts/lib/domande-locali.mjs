// Le domande dei rilievi col «?» nella verifica locale (#1202.4): chi verifica le scrive con la critica, il registro del
// ramo le tiene, e si aprono con domanda.mjs. Un 2 col «?» già corretto non diventa un feedback: la sua domanda va sul
// lavoro fuso, dove la consigliata non fa ripartire niente e un'altra scelta continua in un figlio.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { leggiDomandeDaFile, rilieviConDomanda } from './rilievi-con-domanda.mjs';

const require = createRequire(import.meta.url);
require('../../src/shared/verifierRound.js');
const ROUND = globalThis.SN_VERIFIER_ROUND;
const DOMANDA = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'domanda.mjs');

export const OPZIONE_DOMANDA = '--domanda';
export const COMANDO_DOMANDE = 'node scripts/verify-local.mjs domande';
// Chi verifica non sa il numero della pratica (l'isolamento), e un derivato non è ancora nato: il feedback vero lo
// mette chi apre la domanda.
export const LAVORO = 'LAVORO';

/**
 * Il codice che dice se due rilievi sono lo stesso (livello, sede, «?» e testo intero): la regola unica per i feedback e
 * per le domande. Corto e senza segni, perché finisce in comandi incollati nella shell, dove un titolo si romperebbe. PURA.
 */
export const chiaveRilievo = (f) => createHash('sha256').update(ROUND.formatFinding(f)).digest('hex').slice(0, 10);

/** I messi da parte di tutti i giri, uno per rilievo: conta com'è andato l'ultima volta. PURA. */
export function unici(derived) {
  const per = new Map();
  for (const f of Array.isArray(derived) ? derived : []) if (f && typeof f === 'object') per.set(chiaveRilievo(f), f);
  return [...per.values()];
}

const primaFraseNuda = (f) => ROUND.primaFrase(f && f.text, 400).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/**
 * I messi da parte dei giri prima senza quelli che questo giro ha corretto: fra un giro e l'altro livello, sede e passi
 * cambiano, la prima frase dice il difetto. Resta il corretto con la consigliata, che porta la domanda del lavoro. PURA.
 */
export function senzaCorretti(derived, corretti) {
  const si = new Set((Array.isArray(corretti) ? corretti : []).map(primaFraseNuda).filter(Boolean));
  return (Array.isArray(derived) ? derived : []).filter((f) => f && (f.inCorrezione === true || !si.has(primaFraseNuda(f))));
}

/** Quello che l'owner legge quando il lavoro si ferma: i rilievi con le loro scelte, da ogni strada che ferma. PURA. */
export const criticaDelFermo = (findings) => [ROUND.formatFindings(findings), scelteText(findings)].filter(Boolean).join('\n\n');

/** Il rilievo è già corretto con la consigliata, e la sua domanda va sul lavoro: niente feedback suo. PURA. */
export const sulLavoro = (f) => !!f && f.inCorrezione === true && !!f.domanda;

/** `--domanda <file>` tolto dagli argomenti della critica. PURA. → { resto, file, errore } */
export function estraiDomanda(args) {
  const lista = (Array.isArray(args) ? args : []).map((a) => String(a ?? ''));
  const resto = [];
  let file = '';
  for (let i = 0; i < lista.length; i += 1) {
    const a = lista[i];
    if (a !== OPZIONE_DOMANDA && !a.startsWith(`${OPZIONE_DOMANDA}=`)) { resto.push(a); continue; }
    if (file) return { resto: lista, file: '', errore: `${OPZIONE_DOMANDA} va passata una volta sola: con più rilievi «?» il file ha un elenco` };
    file = (a === OPZIONE_DOMANDA ? lista[++i] ?? '' : a.slice(OPZIONE_DOMANDA.length + 1)).trim();
    if (!file || file.startsWith('--')) return { resto: lista, file: '', errore: `${OPZIONE_DOMANDA} vuole il percorso del file JSON con la domanda` };
  }
  return { resto, file, errore: '' };
}

/** Una domanda che non dice di riprendere il LAVORO, o nomina un id inventato, si scoprirebbe solo a lavoro fuso. PURA. */
export function errorePerIlLavoro(domanda) {
  const azioni = (domanda.opzioni || []).map((o) => o.azione || {});
  const storto = azioni.find((a) => a.feedbackId !== undefined && a.feedbackId !== LAVORO && !String(a.feedbackId).startsWith('#'));
  if (storto) return `«${domanda.titolo}» nomina il feedback «${String(storto.feedbackId).slice(0, 40)}»: qui il lavoro si scrive "feedbackId": "${LAVORO}", un altro feedback col suo numero («#812»)`;
  if (!azioni.some((a) => a.tipo === 'riprendi' && a.feedbackId === LAVORO)) {
    return `«${domanda.titolo}» non ha un'opzione che riprende il lavoro: { "tipo": "riprendi", "feedbackId": "${LAVORO}" }`;
  }
  return '';
}

/** Come i rilievi di una critica prendono le domande del suo file: la regola delle routine, più il segnaposto. */
export async function aggancioDalFile(file) {
  const lette = file ? await leggiDomandeDaFile(file, { elenco: true }) : { ok: true, domande: [] };
  return (findings) => {
    if (!lette.ok) return { ok: false, errore: lette.errore };
    const r = rilieviConDomanda(findings, lette.domande);
    if (!r.ok) return r;
    const storta = lette.domande.map(errorePerIlLavoro).find(Boolean);
    return storta ? { ok: false, errore: `${storta}. Non ho registrato niente.` } : r;
  };
}

/** Le scelte dei rilievi con la domanda, per chi corregge e per l'owner quando il lavoro si ferma. '' se nessuno. PURA. */
export function scelteText(findings) {
  return (Array.isArray(findings) ? findings : []).filter((f) => f && f.domanda).map(({ domanda: d }) => [
    `Scelte per «${d.titolo}»:`,
    ...d.opzioni.map((o, i) => `  ${i + 1}. ${o.testo} (pro: ${o.pro}; contro: ${o.contro})`),
    ...(d.consiglio ? [`  Consigliata: la ${d.consiglio.opzione + 1}. ${d.consiglio.perche}`] : []),
  ].join('\n')).join('\n');
}

/**
 * La domanda del rilievo pronta per `rif` (id, o numero col cancelletto). Sul lavoro già fuso non ferma niente e la
 * consigliata è la decisione provvisoria; sul feedback a parte lo ferma finché l'owner non sceglie. PURA.
 */
export function domandaSu(f, rif) {
  const corretto = sulLavoro(f);
  const verso = (x) => (x === LAVORO ? rif : x);
  return {
    ...f.domanda,
    blocca: !corretto,
    opzioni: f.domanda.opzioni.map((o) => ({
      ...o,
      // Su un lavoro fuso ogni scelta che lo riguarda è una ripresa: archiviarlo toglierebbe un lavoro già su main.
      azione: corretto && o.azione.feedbackId === LAVORO
        ? { tipo: 'riprendi', feedbackId: rif }
        : { ...o.azione, ...(o.azione.feedbackId === undefined ? {} : { feedbackId: verso(o.azione.feedbackId) }) },
    })),
    collegamenti: (f.domanda.collegamenti || []).map((c) => ({ ...c, id: verso(c.id) })),
  };
}

/** I rilievi del registro con la domanda non ancora aperta: `corretti` quelli da aprire sul lavoro, `aParte` gli altri. PURA. */
export function daAprire(entry) {
  const e = entry || {};
  const aperte = new Set((Array.isArray(e.domandeAperte) ? e.domandeAperte : []).map((x) => x.chiave));
  const restano = unici(e.derived).filter((f) => f.domanda && !aperte.has(chiaveRilievo(f)));
  return { corretti: restano.filter(sulLavoro), aParte: restano.filter((f) => !sulLavoro(f)) };
}

/** Una risposta di domanda.mjs: `id` se si è aperta, `gia` se il server ne ha già una così, `certo` se l'esito si sa. PURA. */
export function letturaEsito({ code, out }) {
  const t = String(out || '');
  if (code === 0) return { id: (/\bdomanda (D-\d+) aperta/.exec(t) || [])[1] || 'aperta', gia: '', certo: true };
  return { id: '', gia: (/\b(D-\d+) è già aperta su questo feedback/.exec(t) || [])[1] || '', certo: /RIFIUTAT/.test(t) };
}

function lanciaDomanda(domanda, root) {
  const r = spawnSync(process.execPath, [DOMANDA, 'chiedi', '-'], { cwd: root, input: JSON.stringify(domanda), encoding: 'utf8', timeout: 120000, windowsHide: true });
  return { code: r.status, out: `${r.stdout || ''}${r.stderr || ''}${r.error ? r.error.message : ''}` };
}

/** La stessa domanda con un titolo che nessun'altra dello stesso lavoro può avere; il titolo vero apre il contesto. PURA. */
const colTitoloSuo = (domanda, codice) => ({
  ...domanda,
  titolo: `Altra scelta dello stesso lavoro, ${codice}`,
  contesto: [`«${domanda.titolo}»`, domanda.contesto].filter(Boolean).join('\n\n'),
});

/**
 * Apre le domande di `rilievi` su `rif` e le segna una per una nel registro del ramo, così un ritentativo riparte da
 * quelle mancate. `leggi`/`scrivi` sono readState/writeState di verify-local. → quante non si sono aperte
 */
export function apri({ rilievi, rif, ramo, root, leggi, scrivi, lancia = lanciaDomanda, log = console.log }) {
  const registra = (cambia) => { const s = leggi(); scrivi({ ...s, [ramo]: { ...(s[ramo] || {}), ...cambia(s[ramo] || {}) } }); };
  let mancate = 0;
  for (const f of rilievi) {
    const k = chiaveRilievo(f);
    const base = domandaSu(f, rif);
    let id = '';
    let r = {};
    for (const domanda of [base, colTitoloSuo(base, k)]) {
      const segno = `${rif} ${domanda.titolo}`;
      const prima = leggi()[ramo] || {};
      const incerta = (prima.domandeTentate || {})[k] === segno;
      registra((e) => ({ domandeTentate: { ...e.domandeTentate, [k]: segno } }));
      r = lancia(domanda, root);
      const esito = letturaEsito(r);
      if (esito.certo) registra((e) => ({ domandeTentate: { ...e.domandeTentate, [k]: undefined } }));
      // «Già aperta» vuol dire anche «con un titolo simile»: è la nostra solo se di un tentativo si era persa la risposta,
      // o col titolo che porta il codice, e se quel numero non è già di un altro rilievo.
      const nostra = esito.gia && (incerta || domanda !== base) && !(prima.domandeAperte || []).some((x) => x.id === esito.gia);
      id = esito.id || (nostra ? esito.gia : '');
      if (id || !esito.gia) break;
      if (domanda === base) log(`«${f.domanda.titolo}» somiglia a ${esito.gia}, che è un'altra domanda dello stesso lavoro: la riprovo con un titolo suo.`);
    }
    if (!id) {
      mancate += 1;
      log(`Domanda «${f.domanda.titolo}» NON aperta: ${String(r.out || '').trim().slice(-400) || `uscita ${r.code}`}`);
      continue;
    }
    registra((e) => ({ domandeAperte: [...(e.domandeAperte || []), { chiave: k, id }] }));
    log(`Domanda per l'owner aperta (${id}): «${f.domanda.titolo}».`);
  }
  return mancate;
}

/** Come si apre la domanda di un rilievo che ha il suo feedback: la riga per chi li apre a mano. PURA. */
export const comandoAParte = (f, num = '<numero del feedback>') => `${COMANDO_DOMANDE} ${num} ${chiaveRilievo(f)}`;

/**
 * `domande`: senza argomenti quelle dei rilievi corretti, sulla pratica del lavoro; `domande <N> <codice>` quella di
 * un rilievo sul feedback che gli è stato aperto. `fuori()` dice cosa non è ancora su main, '' se niente. → uscita
 */
export function comandoDomande({ args = [], ramo, root, leggi, scrivi, fuori, lancia, log = console.log, errore = console.error }) {
  const entry = leggi()[ramo];
  if (!entry) { errore(`Nessuna verifica registrata per '${ramo}': non ho aperto niente.`); return 1; }
  const { corretti, aParte } = daAprire(entry);
  const con = lancia ? { lancia } : {};
  if (args.length) {
    const num = /^#?(\d{1,7}(?:\.\d{1,6})?)$/.exec(args[0]);
    if (!num || args.length > 2) { errore(`Uso: ${COMANDO_DOMANDE} [<numero del feedback> <codice della domanda>] — non ho aperto niente.`); return 1; }
    const scelti = aParte.filter((f) => args[1] === undefined || chiaveRilievo(f) === args[1]);
    if (scelti.length !== 1) {
      errore(`${scelti.length ? 'Più domande possibili' : 'Nessuna domanda da aprire'} su #${num[1]}${args[1] === undefined ? '' : ` col codice «${args[1]}»`}: non ho aperto niente.`);
      for (const f of aParte) errore(`  ${chiaveRilievo(f)}  ${f.domanda.titolo}`);
      return 1;
    }
    return apri({ rilievi: scelti, rif: `#${num[1]}`, ramo, root, leggi, scrivi, log, ...con }) ? 1 : 0;
  }
  if (aParte.length) log(`Queste si aprono ognuna sul suo feedback:\n${aParte.map((f) => `  ${comandoAParte(f)}   («${f.domanda.titolo}»)`).join('\n')}`);
  if (!corretti.length) { log('Nessuna domanda da aprire sui rilievi corretti.'); return 0; }
  if (!entry.feedbackId) { errore('Il lavoro non ha una pratica registrata (start --feedback <N>): non so su quale feedback aprire le domande.'); return 1; }
  const manca = fuori();
  if (manca) { errore(`${manca}: una scelta diversa dalla consigliata si perderebbe. Le domande si aprono a lavoro fuso, non ho aperto niente.`); return 1; }
  return apri({ rilievi: corretti, rif: entry.feedbackId, ramo, root, leggi, scrivi, log, ...con }) ? 1 : 0;
}

/** I rami del registro di una cartella che hanno ancora una domanda da aprire: buttata la cartella, si perde con lei. PURA. */
export const ramiConDomande = (stato) => Object.keys(stato || {}).filter((ramo) => {
  const { corretti, aParte } = daAprire(stato[ramo]);
  return corretti.length + aParte.length > 0;
});

/**
 * Le domande sui rilievi corretti quando il finish ha finito: `code` e `reply` sono il suo esito. Prima della fusione,
 * parte del server compresa, una scelta diversa si accoderebbe a un lavoro che nessuno riprende: lì si dice solo come
 * aprirle dopo. → quante non aperte
 */
export function dopoIlFinish({ code, reply, ramo, rif, root, leggi, scrivi, lancia, log = console.log }) {
  const { corretti } = daAprire(leggi()[ramo]);
  if (!corretti.length) return 0;
  const fuso = code === 0 && !(reply && reply.pending && reply.pending.length);
  const mancate = fuso && rif ? apri({ rilievi: corretti, rif, ramo, root, leggi, scrivi, log, ...(lancia ? { lancia } : {}) }) : corretti.length;
  if (mancate) log(`${mancate === 1 ? 'Una domanda per l\'owner aspetta' : `${mancate} domande per l'owner aspettano`}: a lavoro tutto su main, da questa cartella, ${COMANDO_DOMANDE}`);
  return mancate;
}
