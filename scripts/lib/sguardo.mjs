// Lo sguardo (#2506), la parte di chi lavora: raccoglie le prove da mandare al server, che scrive il compito, e dice come
// passarlo a un'istanza nuova. Non legge il diff e non manda il resoconto: il compito non li deve contenere.
// Regole: tests/unit/sguardo.test.mjs; il server in functions/src/routine/sguardo.js di filo-security.

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { leggiTabella } from './consegna.mjs';

// Gli stessi tetti del server (modulo condiviso): oltre, il rifiuto arriva qui col numero, prima di chiamarlo.
export const SCHERMATE_MAX = globalThis.SN_CONSEGNA.SGUARDO_SCHERMATE_MAX;
export const PERCORSO_MAX = globalThis.SN_CONSEGNA.SGUARDO_PERCORSO_MAX;
const IMMAGINI = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const ESITO_PROVA = 'esito.md';

const lista = (v) => (typeof v === 'string' ? v.split(',').map((x) => x.trim()).filter(Boolean) : []);

/**
 * Le prove dello sguardo dai file: la consegna (tabella dei criteri e classe, senza l'esito della prova dei test nuovi,
 * che lo sguardo non giudica), le schermate e la cartella della prova da utente (il suo esito.md e le sue immagini).
 * @returns {{ dati: object } | { errore: string }}
 */
export function datiSguardo({ consegna, schermate, prova } = {}, { cwd = process.cwd() } = {}) {
  if (typeof consegna !== 'string' || !consegna) return { errore: 'lo sguardo vuole --consegna <file.json>: la stessa consegna della messa in revisione' };
  let c;
  try { c = JSON.parse(readFileSync(resolve(cwd, consegna), 'utf8')); } catch (e) {
    return { errore: `non leggo la consegna ${consegna} (${e.code || e.message})` };
  }
  if (!c || typeof c !== 'object' || Array.isArray(c)) return { errore: `la consegna ${consegna} non è un oggetto JSON` };
  delete c.provaTest;
  const file = [...new Set(lista(schermate).map((p) => resolve(cwd, p)))];
  const mancanti = file.filter((p) => !existsSync(p));
  if (mancanti.length) return { errore: `schermata che non c'è: ${mancanti[0]}` };
  let percorso = '';
  let cartellaProva = '';
  if (prova !== undefined) {
    if (typeof prova !== 'string' || !prova) return { errore: '--prova vuole la cartella della prova da utente (tests/agent/.out/prova-…)' };
    cartellaProva = resolve(cwd, prova);
    if (!existsSync(cartellaProva) || !statSync(cartellaProva).isDirectory()) return { errore: `la cartella della prova ${prova} non c'è` };
    const esito = join(cartellaProva, ESITO_PROVA);
    if (existsSync(esito)) percorso = readFileSync(esito, 'utf8');
    const immagini = readdirSync(cartellaProva).filter((n) => IMMAGINI.has(extname(n).toLowerCase())).sort().map((n) => join(cartellaProva, n));
    for (const p of immagini) if (!file.includes(p)) file.push(p);
  }
  if (file.length > SCHERMATE_MAX) return { errore: `${file.length} schermate, il massimo è ${SCHERMATE_MAX}: tieni quelle che mostrano la richiesta` };
  if (percorso.length > PERCORSO_MAX) return { errore: `l'esito della prova è di ${percorso.length} caratteri, il massimo è ${PERCORSO_MAX}` };
  if (!file.length && !percorso.trim()) return { errore: 'lo sguardo giudica le prove: passa le schermate (--schermate a.png,b.png) o la cartella della prova da utente (--prova)' };
  return { dati: { consegna: c, schermate: file, percorso, ...(cartellaProva ? { cartellaProva } : {}) } };
}

/** La riga con cui l'istanza dello sguardo registra l'esito: lo strumento vero e il biglietto di chi lavora. PURA. */
export function comandoEsito(strumento, biglietto) {
  return `node "${String(strumento).split('\\').join('/')}" sguardo-esito --ticket ${biglietto}`;
}

/** Cosa fa chi lavora quando il compito è pronto: lo passa a un'istanza nuova, senza aggiungere niente. PURA. */
export function testoCompitoPronto(reply, file) {
  return [
    `Lo sguardo è pronto per il commit ${String(reply.sha || '').slice(0, 12)}: il compito, scritto dal server, sta in ${file}.`,
    'Lancia UN sotto-agente in primo piano (`subagent_type: routine-sguardo`, `run_in_background: false`; se il tipo non c\'è, `general-purpose` con `model: opus`) con questo prompt, e niente altro:',
    '',
    `> Leggi per intero il file ${file} ed esegui quello che dice.`,
    '',
    'Non aggiungere spiegazioni, il diff o il tuo resoconto: lo sguardo giudica solo la richiesta e le prove. L\'esito lo registra lui, e vale per questo commit: se dopo cambi il codice, richiedilo.',
  ].join('\n');
}

/** La riga per chi registra l'esito, e per chi lavora che la ritrova nel testo del sotto-agente. PURA. */
export function testoEsito(reply) {
  const r = reply && typeof reply === 'object' ? reply : {};
  const sha = String(r.sha || '').slice(0, 12);
  if (r.outcome === 'si') return `OK: lo sguardo dice sì sul commit ${sha}. Chi lavora consegna adesso in revisione, senza cambiare il codice.`;
  if (r.verifica) return `OK: lo sguardo dice no sul commit ${sha}, ed è il secondo: chi lavora consegna in revisione, e parte la verifica.`;
  return `OK: lo sguardo dice no sul commit ${sha} (${Number(r.no) || 1} di 2). Chi lavora corregge, o aggiunge le prove che mancano, e lo richiede.`;
}
