// Gli argomenti di scripts/manutentore.mjs: opzioni, numeri di feedback e id dei compiti, richieste lette dalla riga di
// comando. Non parla col server e non stampa. Prove: tests/unit/manutentore.test.mjs e tests/unit/manutentoreStrumenti.test.mjs.

import { OPZIONI_COMPITO } from './manutentore-compito.mjs';
import '../../src/shared/feedbackAttese.js';
import '../../src/shared/manutentoreOrdine.js';

// Tetto e lettura dell'ordine sono gli stessi di Gestione → Automazioni.
export const { ORDINE_MAX, leggiOrdine } = globalThis.SN_MANUTENTORE_ORDINE;

// Ogni campo di una scheda viene dal testo di un feedback: una riga per scheda è ciò che lo tiene un dato.
export const unaRiga = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();

const CON_VALORE = ['--cartella', '--clone-server', '--giorni', '--ticket', '--versione', '--giorno', '--priorita', '--perche', '--da', '--a', '--cursore', '--limite', '--turno', ...OPZIONI_COMPITO];
export const titoloDelCompito = (argv) => senzaOpzioni(argv.slice(1)).filter((a) => a !== '-').join(' ');

/** Gli argomenti senza le opzioni né i loro valori: un `--ticket X` non deve finire in un testo scritto. PURA. */
export function senzaOpzioni(args) {
  const out = [];
  for (let i = 0; i < (args || []).length; i++) {
    const a = String(args[i]);
    if (a.startsWith('--')) { if (CON_VALORE.includes(a)) i += 1; continue; }
    out.push(a);
  }
  return out;
}
export const numeriDiAccendi = senzaOpzioni;

/** Le parole di un testo libero: via solo il biglietto. Ogni altro `--x` l'ha scritto chi detta («non usare --force»). PURA. */
export function paroleDelTesto(args) {
  const out = [];
  for (let i = 0; i < (args || []).length; i++) {
    const a = String(args[i]);
    if (a === '--ticket') i += 1;
    else if (!a.startsWith('--ticket=')) out.push(a);
  }
  return out;
}

/**
 * `pacchetto <N,M,…>` → { unisce } coi numeri; la forma di prima (`pacchetto <P> <N,M>`, più parole) va al server com'era,
 * che la rifiuta dicendo la nuova (#2270): letta come lista, assorbirebbe anche P. → { unisce, numero?, motivo? }. PURA.
 */
export function datiDelPacchetto(args) {
  const parole = senzaOpzioni(args);
  // «812, 815»: una virgola in fondo alla prima parola dice che è già la lista, scritta con lo spazio.
  if (parole.length > 1 && !/,$/.test(parole[0])) return { numero: numeroDi(parole[0]), unisce: leggiOrdine(parole.slice(1).join(','), { compiti: false }).numeri };
  const pezzi = parole.join(',').split(/[\s,]+/).filter(Boolean);
  const conId = pezzi.some((x) => !numeroDi(x) && rifDi(x)) && pezzi.every(rifDi);
  const l = conId ? { numeri: [...new Set(pezzi.map(rifDi))] } : leggiOrdine(parole.join(','), { compiti: false });
  if (l.motivo) return { unisce: [], motivo: l.motivo };
  return l.numeri.length >= 2 ? { unisce: l.numeri } : { unisce: l.numeri, motivo: 'pacchetto vuole almeno due numeri, separati da virgole: pacchetto 812,815' };
}

export function opzione(argv, nome) {
  const i = argv.findIndex((a) => a === nome || a.startsWith(`${nome}=`));
  if (i < 0) return undefined;
  return argv[i].includes('=') ? argv[i].slice(nome.length + 1) : argv[i + 1];
}

// Il segno «lavoro server» lo mette chi apre (#2217): dice dove sta il codice, non la fiducia, che resta dell'owner.
export const OPZIONI_SERVER = Object.freeze(['--server', '--lavoro-server']);
export const OPZIONI_DI = Object.freeze({
  feedback: ['--priorita', '--ticket', '--sicurezza', ...OPZIONI_SERVER], pacchetto: ['--ticket', ...OPZIONI_SERVER], compito: [...OPZIONI_COMPITO, '--ticket'],
  interventi: ['--giorni', '--ticket'], leggi: ['--breve', '--ticket'],
});
export const vuoleServer = (argv) => (argv || []).some((a) => OPZIONI_SERVER.includes(String(a)));
// Le opzioni che si scrivono da sole: con un valore attaccato non si accenderebbero, e il segno andrebbe perso.
export const SENZA_VALORE = Object.freeze([...OPZIONI_SERVER, '--sicurezza']);
/** Le opzioni di `cmd` che npm si è preso (`npm_config_*`), come le riprende lo strumento della sessione locale. */
export async function opzioniDaNpm(cmd, env = {}) {
  const opzioni = OPZIONI_DI[cmd];
  if (!opzioni) return { args: [], nota: null };
  const { argomentiDaNpm } = await import('./argomenti.mjs');
  const r = argomentiDaNpm(env || {}, { opzioni, conValore: opzioni.filter((o) => CON_VALORE.includes(o)) });
  return { args: r.args || [], nota: r.nota || null, ...(r.errore ? { errore: r.errore } : {}) };
}
// senzaOpzioni toglie ogni `--x`: un `--sever` sparirebbe dal titolo e il feedback nascerebbe senza segno. Il segno
// non prende valori: `--server=true` non lo accende, quindi si rifiuta invece di perderlo.
export function opzioniIgnote(cmd, argv) {
  const ammesse = OPZIONI_DI[cmd] || [];
  return (argv || []).map(String).filter((a) => /^--[^-]/.test(a)
    && (!ammesse.includes(a.split('=')[0]) || (a.includes('=') && OPZIONI_SERVER.includes(a.split('=')[0]))));
}

/** `--priorita 2` e `--turno 1/3` del contesto → { ok, filtro } o { ok: false, motivo }. PURA. */
export function filtroDaArgomenti(argv) {
  const p = opzione(argv, '--priorita');
  const t = opzione(argv, '--turno');
  const filtro = {};
  if (p !== undefined) {
    if (!/^[0-3]$/.test(String(p))) return { ok: false, motivo: `--priorita vuole un numero da 0 a 3, non «${String(p).slice(0, 20)}»` };
    filtro.priorita = Number(p);
  }
  if (t !== undefined) {
    const m = /^(\d{1,2})\/(\d{1,2})$/.exec(String(t));
    if (!m || Number(m[1]) < 1 || Number(m[1]) > Number(m[2])) return { ok: false, motivo: `--turno vuole i/n, con i da 1 a n (--turno 1/3), non «${String(t).slice(0, 20)}»` };
    filtro.turno = { i: Number(m[1]), n: Number(m[2]) };
  }
  return { ok: true, filtro };
}

const NUMERO_RE = /^#?[1-9]\d{0,6}(?:\.[1-9]\d{0,3})?$/;
export const numeroDi = (v) => (NUMERO_RE.test(String(v || '').trim()) ? String(v).trim().replace(/^#/, '') : '');
// L'id del documento, più lungo di ogni numero: quando due feedback portano lo stesso numero il server li distingue così.
const ID_RE = /^[A-Za-z0-9_-]{20,128}$/;
/** Un feedback come lo prende il server: il numero senza «#», o l'id del documento; '' se non è né l'uno né l'altro. PURA. */
export const rifDi = (v) => numeroDi(v) || (ID_RE.test(String(v || '').trim()) ? String(v).trim() : '');
/** Lo stesso, da stampare: «#812», o l'id com'è. PURA. */
export const nomeRif = (v) => (numeroDi(v) ? `#${numeroDi(v)}` : String(v));
// Un compito senza feedback nell'ordine e nelle attese (#2269): il suo id, come lo dà il comando `compito`.
export const eCompito = (v) => globalThis.SN_FB_ATTESE.eCompito(v);
/** Un numero di feedback senza «#», o l'id di un compito (`C-12`, anche scritto `c-12`); '' se non è né l'uno né l'altro. PURA. */
export const voceDi = (v) => (eCompito(String(v || '').trim().toUpperCase()) ? String(v).trim().toUpperCase() : numeroDi(v));

/**
 * `sblocca 812 riparato il registro` → { ok, numero, testo }; `sblocca C-3915 …` → { ok, compito, testo }: un compito
 * fermo per guasto (#2303). Testo '' = quello di default del server. PURA.
 */
export function richiestaSblocca(args) {
  const [n, ...resto] = paroleDelTesto(args);
  const testo = resto.join(' ').trim();
  const c = /^C-(\d{1,9})$/i.exec(String(n || '').trim());
  if (c) return { ok: true, compito: `C-${c[1]}`, testo };
  if (!rifDi(n)) return { ok: false, motivo: 'sblocca vuole il numero del feedback fermo o il compito (sblocca 812 [nota], sblocca C-3915 [nota])' };
  return { ok: true, numero: rifDi(n), testo };
}

/** I dati di `sblocca` per il server: il feedback col suo numero, o il compito. PURA. */
export function datiSblocca(q, testo) {
  return { ...(q.compito ? { compito: q.compito } : { numero: q.numero }), ...(testo ? { testo } : {}) };
}

/**
 * `indicazione togli I-3` toglie; ogni altra cosa è il testo di un'indicazione. `--owner` è un'opzione (`owner: true`)
 * prima o dopo il testo; in mezzo è una parola sua. PURA.
 */
export function richiestaIndicazione(args) {
  const parole = paroleDelTesto(args);
  const inTesta = parole[0] === '--owner';
  if (inTesta) parole.shift();
  const inFondo = parole[parole.length - 1] === '--owner';
  if (inFondo) parole.pop();
  const canale = inTesta || inFondo ? { owner: true } : {};
  if (parole[0] === 'togli' && parole.length === 2 && /^I-\d{1,6}$/i.test(parole[1])) return { togli: parole[1].toUpperCase(), ...canale };
  return { testo: parole.join(' ').trim(), ...canale };
}

const CAMPI_BILANCI = Object.freeze({ '--cap3': 'cap3', '--cap2': 'cap2', '--cap1': 'cap1', '--tetto': 'tettoVerifiche' });

/** I bilanci da scrivere dalla riga di comando: { dati } (vuoto = lettura) o { errore }. PURA. */
export function datiBilanci(argv) {
  const dati = {};
  for (const [flag, campo] of Object.entries(CAMPI_BILANCI)) {
    const v = opzione(argv, flag);
    if (v === undefined) continue;
    if (!/^\d+$/.test(String(v))) return { errore: `${flag} vuole un numero intero, non «${v}»` };
    dati[campo] = Number(v);
  }
  return { dati };
}
