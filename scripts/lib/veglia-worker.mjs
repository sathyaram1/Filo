// La veglia di chi guida il giro su un worker spostato in sottofondo: uno fermo su un permesso che in cloud nessuno
// approva non manda mai la notifica di fine, e il giro restava appeso per ore (#1797). Quello che legge del worker va
// solo nel guasto, mai nella stampa per l'orchestratore. Regole: tests/unit/vegliaWorker.test.mjs.

import { closeSync, existsSync, openSync, readFileSync, readdirSync, readSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { gitIn } from './branch-integrity.mjs';
import { lavoroVivo, timbroFile, comandoLeggibile, cartelleDelLavoro, processiInOrdine } from './lavoro-vivo.mjs';
import { bigliettoFinito, leggiMarcatoreBiglietto } from './routine-ticket.mjs';
import { dirImpostazioniUtente, FILE_REGISTRO, impronta } from './orchestratore-cieco.mjs';
import { attesaDichiarata, codiceUscita, costoDeiFile, rigaSintetica } from '../session-report.mjs';
import { agentIdDi, CODA_META, idLanciatore, leggiMeta } from './meta-sotto-agente.mjs';
import {
  avviatoDopo, corsaInterrotta, guastoDellaCorsa, memoriaCEntra, oraUtc as ora, PREFISSO_CORSA, pulito, sessioneDellaCorsa, testoRipartenza, testoUcciso,
} from './corsa-controlli.mjs';
import { identitaContenitore, letturaMemoria } from './memoria-contenitore.mjs';

// Un sotto-agente vivo scrive il suo transcript almeno a ogni chiamata, e la più lunga (un comando in primo piano) ne
// dura dieci: il doppio, senza processi nella sua cartella, è silenzio vero.
export const SOGLIA_FERMO_MS = 20 * 60 * 1000;
// Un worker che ha già reso il suo esito non tornerà a rilasciare: dopo la chiusura basta il tempo del rilascio che stava
// per fare (spinta e rapporto), non venti minuti di posto occupato (#2324).
export const SOGLIA_CHIUSO_MS = 2 * 60 * 1000;
const CHIUSURE = new Set(['SubagentHandback']);
// Sotto i due minuti del tempo di serie di una chiamata: un timeout dimenticato non la uccide a metà rilascio.
export const FETTA_MS = 90 * 1000;
export const PASSO_MS = 10 * 1000;
export const USCITA_FINITO = 0;
export const USCITA_FERMO = 3;
export const USCITA_LAVORA = 5;
const CODA_BYTE = 512 * 1024;
// Chi aspetta un figlio ha una chiamata aperta che non è un permesso: il fermo è nel figlio.
const LANCI = new Set(['Agent', 'Task']);

/**
 * Il giudizio su un worker, da segni già letti. PURA.
 * `tempi`: i momenti in cui ha dato segni di vita; `processi`: quanti ne girano nella sua cartella; `chiusoMs`: quando
 * il worker ha chiuso la sua sessione (NaN se lavora ancora).
 * @returns {{ stato: 'finito'|'lavora'|'chiuso'|'fermo', fermoMs: number }}
 */
export function giudica({
  finito = false, processi = 0, tempi = [], chiusoMs = NaN, adesso = Date.now(), soglia = SOGLIA_FERMO_MS, sogliaChiuso = SOGLIA_CHIUSO_MS,
} = {}) {
  if (finito) return { stato: 'finito', fermoMs: 0 };
  const noti = tempi.filter((t) => Number.isFinite(t));
  if (processi > 0 || !noti.length) return { stato: 'lavora', fermoMs: 0 };
  const fermoMs = Math.max(0, adesso - Math.max(...noti));
  if (Number.isFinite(chiusoMs) && fermoMs >= sogliaChiuso) return { stato: 'chiuso', fermoMs };
  return { stato: fermoMs >= soglia ? 'fermo' : 'lavora', fermoMs };
}

/**
 * Quando un transcript ha chiuso la sua sessione: l'ultimo turno dell'assistente rende l'esito (handback) o finisce
 * senza strumenti. Un messaggio arrivato dopo (una notifica che lo risveglia) la riapre. NaN se lavora ancora. PURA.
 */
export function chiusuraDi(righe) {
  let chiuso = NaN;
  let consegna = '';
  for (const r of righe) {
    let o;
    try { o = typeof r === 'string' ? JSON.parse(r) : r; } catch (_) { continue; }
    if (!o || typeof o !== 'object') continue;
    const c = o.message && Array.isArray(o.message.content) ? o.message.content : [];
    if (o.type === 'assistant') {
      if (rigaSintetica(o.message)) { chiuso = NaN; continue; }
      const usi = c.filter((x) => x && x.type === 'tool_use');
      const resa = usi.find((x) => CHIUSURE.has(String(x.name || '')));
      const ms = Date.parse(String(o.timestamp || ''));
      if (resa) { chiuso = ms; consegna = String(resa.id || ''); } else if (usi.length) { chiuso = NaN; } else if (o.message && o.message.stop_reason === 'end_turn') { chiuso = ms; consegna = ''; }
    } else if (o.type === 'user') {
      const soloEsito = c.length > 0 && c.every((x) => x && x.type === 'tool_result' && consegna && x.tool_use_id === consegna);
      if (!soloEsito) chiuso = NaN;
    }
  }
  return chiuso;
}

/** Gli strumenti chiesti e rimasti senza risposta, dalle righe di un transcript: un solo abbinamento per tutti. PURA. */
function senzaRisposta(righe) {
  const aperti = new Map();
  for (const r of righe) {
    let o;
    try { o = typeof r === 'string' ? JSON.parse(r) : r; } catch (_) { continue; }
    const c = o && o.message && Array.isArray(o.message.content) ? o.message.content : [];
    for (const x of c) {
      if (o.type === 'assistant' && x && x.type === 'tool_use' && x.id) {
        aperti.set(x.id, { nome: String(x.name || ''), input: x.input || {}, ms: Date.parse(String(o.timestamp || '')) });
      } else if (o.type === 'user' && x && x.type === 'tool_result') {
        aperti.delete(x.tool_use_id);
      }
    }
  }
  return [...aperti.values()];
}

/** La voce più recente per `ms` (a parità l'ultima), o null. PURA. */
const piuRecente = (xs) => (xs.length ? xs.reduce((a, b) => ((b.ms || 0) >= (a.ms || 0) ? b : a)) : null);

/** L'ultimo strumento chiesto e rimasto senza risposta, dalle righe di un transcript. PURA. */
export function strumentoInAttesa(righe) {
  const v = piuRecente(senzaRisposta(righe).filter((x) => !LANCI.has(x.nome)));
  if (!v) return null;
  const i = v.input;
  const cosa = typeof i.command === 'string' ? i.command : (i.url || i.file_path || i.pattern || '');
  return { nome: v.nome, comando: String(cosa || ''), ms: v.ms };
}

/** Il sotto-agente lanciato per ultimo e ancora senza risposta, con la sua descrizione e l'ora del lancio. PURA. */
export function lancioInAttesa(righe) {
  const v = piuRecente(senzaRisposta(righe).filter((x) => LANCI.has(x.nome)));
  return v ? { nome: v.nome, descrizione: String(v.input.description || v.input.subagent_type || ''), ms: v.ms } : null;
}

/** Il programma di un comando di shell, per il gruppo del guasto: dopo cd, export e assegnazioni. PURA. */
export function programmaDi(comando) {
  const pezzi = String(comando || '').split(/&&|\|\||[;|\n]/);
  for (const p of pezzi) {
    const parole = p.trim().split(/\s+/).filter(Boolean);
    while (parole.length && (/^[A-Za-z_][A-Za-z0-9_]*=/.test(parole[0]) || ['env', 'sudo', 'timeout', 'nohup'].includes(parole[0]) || /^-?\d+[smh]?$/.test(parole[0]))) parole.shift();
    const primo = (parole[0] || '').replace(/^["']|["']$/g, '');
    if (!primo || ['cd', 'export', 'set', 'unset', 'source', '.'].includes(primo)) continue;
    const nome = primo.split('/').pop().toLowerCase().replace(/[^a-z0-9._-]/g, '');
    if (nome) return nome;
  }
  return '';
}


const nomeSicuro = (t) => String(t || '').replace(/[^A-Za-z0-9._:-]/g, '').slice(0, 60);

/**
 * L'ultimo passo di un transcript, senza il testo del worker: lo strumento chiamato per ultimo (ora, risposta avuta),
 * di che tipo è l'ultima riga, il modello dell'ultimo turno, l'attesa dichiarata che finisce più tardi e l'ora dell'ultima
 * riga non scritta da Claude Code al posto del modello (`rigaMs`). PURA.
 */
export function ultimoPasso(righe) {
  const nomi = new Map();
  const risposte = new Map();
  let strumento = null;
  let passo = null;
  let modello = '';
  let attesa = null;
  let rigaMs = NaN;
  for (const r of righe) {
    let o;
    try { o = typeof r === 'string' ? JSON.parse(r) : r; } catch (_) { continue; }
    if (!o || typeof o !== 'object') continue;
    const ms = Date.parse(String(o.timestamp || ''));
    // Una riga scritta da Claude Code al posto del modello (una richiesta interrotta) non è un passo del worker (#4028).
    if (Number.isFinite(ms) && !(o.type === 'assistant' && rigaSintetica(o.message)) && !(ms < rigaMs)) rigaMs = ms;
    const c = o.message && Array.isArray(o.message.content) ? o.message.content : [];
    const dichiarata = attesaDichiarata(o);
    if (dichiarata && (!attesa || dichiarata.finoMs >= attesa.finoMs)) attesa = dichiarata;
    let cosa = '';
    if (o.type === 'assistant' && rigaSintetica(o.message)) {
      cosa = 'errore dell\'API o richiesta interrotta';
    } else if (o.type === 'assistant') {
      if (o.message && o.message.model) modello = nomeSicuro(o.message.model);
      for (const x of c) {
        if (x && x.type === 'tool_use' && x.id) {
          const nome = nomeSicuro(x.name) || 'strumento';
          nomi.set(x.id, nome);
          strumento = { id: x.id, nome, ms, comando: x.input && typeof x.input.command === 'string' ? x.input.command : '' };
          cosa = `chiamata a ${nome}`;
        } else if (x && x.type === 'thinking' && !cosa) cosa = 'ragionamento';
        else if (x && x.type === 'text' && !cosa) cosa = 'testo del modello';
      }
    } else if (o.type === 'user') {
      for (const x of c) {
        if (x && x.type === 'tool_result') {
          risposte.set(x.tool_use_id, codiceUscita(x.content));
          cosa = `risposta a ${nomi.get(x.tool_use_id) || 'uno strumento'}`;
        }
      }
      if (!cosa) cosa = 'messaggio in arrivo';
    } else if (o.type === 'system') {
      cosa = `sistema ${nomeSicuro(o.subtype)}`.trim();
    }
    if (cosa) passo = { cosa, ms };
  }
  return {
    strumento: strumento ? {
      nome: strumento.nome,
      ms: strumento.ms,
      risposta: risposte.has(strumento.id),
      // Del comando solo il programma: il testo del worker non arriva a chi guida il giro.
      ...(Number.isFinite(risposte.get(strumento.id)) ? { uscita: risposte.get(strumento.id), programma: programmaDi(strumento.comando) || nomeSicuro(strumento.nome).toLowerCase() } : {}),
    } : null,
    passo,
    modello,
    attesa,
    rigaMs,
  };
}

// Oltre, il guasto diventa un muro: le tracce e i processi in più si contano invece di elencarli.
export const TRACCE_MOSTRATE = 6;
export const PROCESSI_MOSTRATI = 3;

/**
 * I processi che nomina un guasto, gli stessi nel battito e nel quadro del fermo (#3110.1): i primi comandi diversi
 * nell'ordine comune, e quanti processi restano fuori da quelli nominati. Voci `{ pid, ppid, cmd }` o righe. PURA.
 */
export function processiDelGuasto(comandi) {
  const voci = (Array.isArray(comandi) ? comandi : []).map((c) => (typeof c === 'string' ? { cmd: c } : c))
    .map((c) => ({ ...c, cmd: c && pulito(comandoLeggibile(c.cmd)) }));
  const righe = processiInOrdine(voci).map((c) => c.cmd);
  const mostrati = [...new Set(righe)].slice(0, PROCESSI_MOSTRATI);
  return { totale: righe.length, mostrati, altri: righe.filter((r) => !mostrati.includes(r)).length };
}

/** Lo strumento chiamato per ultimo fra tutte le tracce, o null. PURA. */
export function ultimoStrumento(tracce) {
  const elenco = tracce && tracce.viste && Array.isArray(tracce.elenco) ? tracce.elenco : [];
  return elenco.map((e) => e.strumento).filter(Boolean).reduce((a, b) => (!a || (b.ms || 0) >= (a.ms || 0) ? b : a), null);
}

// Oltre 128 l'uscita è un segnale: 137 è SIGKILL, che il processo non può intercettare.
const UCCISO_DA = 128;

/**
 * Il quadro di un worker fermo (#2182), dai segni già letti: ultimo strumento con ora e risposta, ultimo passo di ogni
 * traccia, processi nella cartella, modello. Solo nomi, orari e conteggi: nessun testo del worker. PURA.
 */
export function quadroDelFermo({ tracce = null, processiLetti = false, comandi = [] } = {}) {
  const t = tracce || {};
  const elenco = t.viste && Array.isArray(t.elenco) ? t.elenco : [];
  const parti = [];
  if (!elenco.length) {
    parti.push('Transcript del worker non visto: niente strumenti, tracce o modello.');
  } else {
    const ultimo = ultimoStrumento(t);
    const uscita = ultimo && Number.isFinite(ultimo.uscita) ? `, uscita ${ultimo.uscita}` : '';
    parti.push(ultimo
      ? `Ultimo strumento: ${ultimo.nome} alle ${ora(ultimo.ms)}, ${ultimo.risposta ? `con risposta${uscita}` : 'senza risposta'}.`
      : 'Ultimo strumento: nessuno nel transcript.');
    const righe = elenco.slice(0, TRACCE_MOSTRATE).map((e) => `${e.nome} alle ${ora(Number.isFinite(e.passo && e.passo.ms) ? e.passo.ms : e.ms)} (${e.passo ? e.passo.cosa : 'nessun passo leggibile'})`);
    const altre = elenco.length > TRACCE_MOSTRATE ? `, e altre ${elenco.length - TRACCE_MOSTRATE}` : '';
    parti.push(`Ultimo passo per traccia: ${righe.join(', ')}${altre}${elenco.length === 1 ? '; nessun sotto-agente' : ''}.`);
    const attesa = elenco.map((e) => e.attesa).filter(Boolean).reduce((a, b) => (!a || b.finoMs >= a.finoMs ? b : a), null);
    if (attesa) {
      const tentativo = attesa.tentativo ? `, tentativo ${attesa.tentativo}${attesa.di ? ` di ${attesa.di}` : ''}` : '';
      parti.push(`Ultima attesa dichiarata dal fornitore: dalle ${ora(attesa.inizioMs)} alle ${ora(attesa.finoMs)}${tentativo}.`);
    }
  }
  const p = processiDelGuasto(comandi);
  if (!processiLetti) parti.push('Processi nella cartella: non letti.');
  else if (!p.totale) parti.push('Processi nella cartella: nessuno.');
  else parti.push(`Processi nella cartella: ${p.totale} (${p.mostrati.join('; ')}${p.altri ? `; e altri ${p.altri}` : ''}).`);
  const modelli = [...new Set(elenco.map((e) => e.modello).filter(Boolean))];
  if (elenco.length) parti.push(`Modello: ${modelli.length ? modelli.join(', ') : 'non letto'}.`);
  return pulito(parti.join(' '));
}

// Il prefisso fisso della nota nel rapporto di fine sessione: chi conta i fermi li riconosce da qui.
export const NOTA_FERMO = 'fermo dalla veglia:';
export const notaDelFermo = (quadro) => (String(quadro || '').trim() ? `${NOTA_FERMO} ${pulito(quadro).trim()}` : '');

/**
 * Il guasto da dichiarare per un worker fermo, col gruppo davanti e il quadro prima della coda. `passoMs`, se c'è, è
 * l'ultimo passo prima di una ripartenza provata del contenitore: lo strumento senza risposta non è un permesso. PURA.
 */
export function testoGuasto({
  fermoMs = 0, attesa = null, tracceViste = true, quadro = '', chiusoMs = NaN, ultimo = null, corsa = null, memoria = null, passoMs = NaN,
} = {}) {
  const minuti = Math.round(fermoMs / 60000);
  const segni = tracceViste ? 'niente commit, salvataggi, processi o passi nel suo transcript' : 'niente commit, salvataggi o processi; transcript non visibile';
  const coda = `${String(quadro || '').trim() ? `${String(quadro).trim()} ` : ''}Rilasciato dalla veglia di chi guida il giro.`;
  if (Number.isFinite(chiusoMs)) {
    return pulito(`guasto: strumento worker: il worker ha chiuso la sessione alle ${ora(chiusoMs)} senza rilasciare il biglietto, e da ${minuti} minuti nella cartella non lavora nessuno. ${coda}`);
  }
  // #2571.1: una sessione di Claude Code ripartita dopo l'ultimo strumento non torna, e la risposta che manca non è un
  // permesso. Un worker vivo risponde a un'uscita di segnale (oltre 128): tacere dopo vuol dire che col comando si è
  // fermato anche lui. «Sessione» resta il processo di Claude Code, che può essere vivo con il worker morto (#2571.1).
  const ultimoMs = attesa && Number.isFinite(attesa.ms) ? attesa.ms : ultimo && Number.isFinite(ultimo.ms) ? ultimo.ms : NaN;
  const ripartita = sessioneDellaCorsa(memoria, corsa && corsa.memoria, ultimoMs) === 'ripartita';
  const ucciso = !attesa && ultimo && ultimo.risposta && ultimo.uscita >= UCCISO_DA;
  const contenitore = Number.isFinite(passoMs);
  if (contenitore || ripartita || ucciso) {
    const dopo = `${ucciso ? `Il suo ultimo strumento è uscito ${ultimo.uscita} e da lì` : 'Da lì'} il worker non dà segni di vita da ${minuti} minuti (${segni}): ${contenitore ? 'col contenitore si è fermato anche lui' : ripartita ? 'la sua sessione non è tornata' : 'col comando si è fermato anche il worker, il sotto-agente che girava nella sessione'}. ${coda}`;
    if (corsa) return guastoDellaCorsa(corsa, memoria, dopo);
    const quale = attesa || ultimo;
    const programma = attesa ? (attesa.nome === 'Bash' ? programmaDi(attesa.comando) : attesa.nome) : quale ? ultimo.programma || ultimo.nome : '';
    return testoUcciso({ programma, cosa: quale ? `${quale.nome} delle ${ora(ultimoMs)}` : '', codice: ucciso ? ultimo.uscita : NaN, memoria, daMs: contenitore ? passoMs : ultimoMs, coda: dopo });
  }
  if (attesa) {
    const cosa = attesa.comando ? `${attesa.nome} «${comandoLeggibile(attesa.comando)}»` : attesa.nome;
    // Da qui non si sa se era un permesso: il gruppo «permessi» manderebbe il lavoro all'owner. «strumento senza risposta:
    // il worker non dà segni di vita» lo riconosce il server (guasti.js).
    return pulito(`guasto: strumento worker: strumento senza risposta: il worker non dà segni di vita da ${minuti} minuti (${segni}) e il suo ultimo strumento non ha mai avuto risposta: ${cosa}. ${coda}`);
  }
  // Una corsa interrotta senza un'uscita di segnale può averla fermata il worker stesso: è un fatto del quadro, non il fermo.
  const primaCorsa = corsa ? `Prima: ${guastoDellaCorsa(corsa, memoria).slice(PREFISSO_CORSA.length)} ` : '';
  return pulito(`guasto: strumento worker: worker fermo da ${minuti} minuti (${segni}), senza uno strumento in attesa: forse un permesso, forse il modello. ${primaCorsa}${coda}`);
}

// La frase fissa delle note del rapporto da cui si contano le ripartenze (manutentore-rapporti), guasto o ripresa che sia.
export const NOTA_RIPARTENZA = 'contenitore ripartito alle';

/**
 * Il contenitore è ripartito sotto il worker (#4028)? L'ora dell'ultimo passo del worker, o NaN se la prova manca: il
 * contenitore deve essere un altro da quello in cui è nato il biglietto (una pausa della macchina sposta solo l'orologio)
 * e avviato dopo ogni segno del worker, sotto-agenti compresi. La prova è l'avvio della macchina, mai della sessione
 * (#2571.3). PURA.
 */
export function ripartitoSottoIlWorker(s, memoria) {
  const elenco = s && s.tracce && s.tracce.viste && Array.isArray(s.tracce.elenco) ? s.tracce.elenco : [];
  if (!s || !s.mio || s.finito || Number.isFinite(s.chiusoMs) || s.altroContenitore !== true || !elenco.length) return NaN;
  // Una traccia senza righe leggibili vale la sua ultima scrittura.
  const righe = elenco.map((e) => (Number.isFinite(e.rigaMs) ? e.rigaMs : e.ms)).filter(Number.isFinite);
  const passoMs = Math.max(...righe);
  const segni = [...righe, ...(s.segniPropri || []).filter(Number.isFinite)];
  return avviatoDopo(memoria, Math.max(...segni)) ? passoMs : NaN;
}

/** Le righe degli ultimi 512 KB di un transcript: la prima può essere tagliata, e si salta. Illeggibile: nessuna. */
function codaDi(file) {
  let fd = null;
  try {
    const size = statSync(file).size;
    const da = Math.max(0, size - CODA_BYTE);
    const buf = Buffer.alloc(size - da);
    fd = openSync(file, 'r');
    readSync(fd, buf, 0, buf.length, da);
    return buf.toString('utf8').split('\n').filter((r) => r.trim());
  } catch (_) {
    return [];
  } finally {
    if (fd !== null) { try { closeSync(fd); } catch (_) { /* già chiuso */ } }
  }
}

/** La cartella dei transcript dei sotto-agenti della sessione `sessione`, o ''. */
export function cartellaSottoAgenti({ sessione = '', configDir = '' } = {}) {
  const s = String(sessione || '').trim();
  if (!/^[A-Za-z0-9_-]+$/.test(s)) return '';
  const progetti = join(configDir || dirImpostazioniUtente(), 'projects');
  let nomi = [];
  try { nomi = readdirSync(progetti); } catch (_) { return ''; }
  for (const n of nomi) {
    const d = join(progetti, n, s, 'subagents');
    if (existsSync(d)) return d;
  }
  return '';
}

/** Il tipo di agente di una traccia, dal meta che Claude Code le scrive accanto; senza, «sotto-agente». */
function nomeTraccia(file) {
  const m = leggiMeta(file);
  return (m && nomeSicuro(m.agentType)) || 'sotto-agente';
}

/**
 * Le tracce dei sotto-agenti scritte da `dopoMs` in poi: l'ultima scrittura, lo strumento rimasto senza risposta e
 * l'ultimo passo di ognuna (`elenco`, la più recente prima). Con un worker alla volta sono tutte del worker e dei suoi
 * figli. `viste` falso: nessun transcript di questo biglietto.
 */
export function tracceSottoAgenti({ dir = '', dopoMs = -Infinity } = {}) {
  let nomi = [];
  try { nomi = dir ? readdirSync(dir).filter((n) => n.endsWith('.jsonl')) : []; } catch (_) { nomi = []; }
  const file = nomi.map((n) => { const p = join(dir, n); try { return { p, m: statSync(p).mtimeMs }; } catch (_) { return null; } })
    .filter((f) => f && f.m >= dopoMs);
  if (!file.length) return { viste: false, ultimoMs: NaN, attesa: null, lancio: null, elenco: [], chiusoMs: NaN, fornitoreFinoMs: NaN, file: [] };
  const ultimoMs = Math.max(...file.map((f) => f.m));
  const lette = file.map((f) => ({ f, righe: codaDi(f.p) }));
  const attesa = piuRecente(lette.map((l) => strumentoInAttesa(l.righe)).filter(Boolean));
  const lancio = piuRecente(lette.map((l) => lancioInAttesa(l.righe)).filter(Boolean));
  const elenco = lette.map(({ f, righe }) => ({ nome: nomeTraccia(f.p), ms: f.m, ...ultimoPasso(righe) })).sort((a, b) => b.ms - a.ms);
  // Il worker è la traccia lanciata da chi guida il giro (senza lanciatore nel meta); i suoi figli ne hanno uno.
  const worker = lette.filter(({ f }) => !idLanciatore(leggiMeta(f.p)))
    .reduce((a, b) => (!a || b.f.m >= a.f.m ? b : a), null);
  const fini = elenco.map((e) => (e.attesa ? e.attesa.finoMs : NaN)).filter(Number.isFinite);
  return {
    viste: true, ultimoMs, attesa, lancio, elenco,
    chiusoMs: worker ? chiusuraDi(worker.righe) : NaN,
    fornitoreFinoMs: fini.length ? Math.max(...fini) : NaN,
    file: file.map((f) => f.p),
  };
}

/**
 * I sotto-agenti lanciati da un agente e non ancora chiusi, dalle voci della cartella delle tracce (`id`, `meta`, `ms`
 * dell'ultima scrittura): Claude Code segna `finished` nel meta quando un agente chiude. Il worker senza un'attesa per
 * loro faceva un turno al secondo per non sembrare fermo (#2304). Non contano i figli di un agente già chiuso, né
 * quelli zitti da più della soglia della veglia: un figlio morto non tiene fermo il rilascio per sempre. PURA.
 */
export function sottoAgentiAlLavoro(voci, { adesso = Date.now(), soglia = SOGLIA_FERMO_MS } = {}) {
  const lista = Array.isArray(voci) ? voci.filter((v) => v && v.meta && typeof v.meta === 'object') : [];
  const chiusi = new Set(lista.filter((v) => v.meta.finished === true).map((v) => v.id));
  return lista
    .filter((v) => {
      const padre = idLanciatore(v.meta);
      return padre && v.meta.finished !== true && !chiusi.has(padre) && Number.isFinite(v.ms) && adesso - v.ms < soglia;
    })
    .map((v) => ({
      tipo: 'sotto-agente',
      nome: nomeSicuro(v.meta.agentType) || 'sotto-agente',
      descrizione: pulito(v.meta.description).replace(/\s+/g, ' ').trim().slice(0, 80),
      etaMs: Math.max(0, adesso - v.ms),
    }));
}

/** Le voci della cartella delle tracce: id, meta e ultima scrittura della traccia (del meta, se la traccia manca). */
export function vociSottoAgenti(dir) {
  let nomi = [];
  try { nomi = dir ? readdirSync(dir).filter((n) => n.endsWith(CODA_META)) : []; } catch (_) { nomi = []; }
  return nomi.map((n) => {
    const file = join(dir, `${n.slice(0, -CODA_META.length)}.jsonl`);
    const traccia = mtime(file);
    return { id: agentIdDi(file), meta: leggiMeta(file), ms: Number.isFinite(traccia) ? traccia : mtime(join(dir, n)) };
  });
}

/** I sotto-agenti al lavoro nella sessione, come segni di lavoro vivo per l'attesa e il rilascio del worker. */
export function sottoAgentiVivi({ sessione = process.env.CLAUDE_CODE_SESSION_ID, configDir = '', adesso = Date.now() } = {}) {
  return sottoAgentiAlLavoro(vociSottoAgenti(cartellaSottoAgenti({ sessione, configDir })), { adesso });
}

/** Quando il server ha dato il biglietto, dal registro che il comando ticket scrive per il gancio. NaN se non c'è. */
export function inizioDalRegistro(ticket, { dir = dirImpostazioniUtente() } = {}) {
  try {
    const voci = JSON.parse(readFileSync(join(dir, FILE_REGISTRO), 'utf8')).voci;
    const mia = impronta(ticket);
    const v = Array.isArray(voci) ? voci.find((x) => x && x.impronta === mia) : null;
    return v ? Date.parse(String(v.ora || '')) : NaN;
  } catch (_) {
    return NaN;
  }
}

function mtime(p) {
  try { return statSync(p).mtimeMs; } catch (_) { return NaN; }
}

/**
 * I segni di vita del worker che tiene `ticket` in `root`. Un processo nella sua cartella lo tiene vivo anche col
 * transcript fermo: chi aspetta un comando in sottofondo (una verifica lunga) non scrive niente finché quello non esce.
 */
export function segniDiVita({ root, ticket, sessione = process.env.CLAUDE_CODE_SESSION_ID, configDir = '', leggiProcessi, contenitore = identitaContenitore } = {}) {
  const m = leggiMarcatoreBiglietto(root);
  const mio = !!(m && String(m.ticket || '') === String(ticket || ''));
  const dalRegistro = inizioDalRegistro(ticket, configDir ? { dir: configDir } : {});
  const dalMarcatore = mio ? Date.parse(String(m.since || '')) : NaN;
  const tempi = [dalRegistro, dalMarcatore];
  if (mio) {
    const c = gitIn(root)(['log', '-1', '--format=%ct']);
    tempi.push(c.ok ? Number(c.out) * 1000 : NaN, mtime(timbroFile(root)));
  }
  // Senza margine: il worker del biglietto prima scrive la sua ultima riga pochi secondi prima di questo (#2182).
  const partenze = [dalRegistro, dalMarcatore].filter(Number.isFinite);
  const dopoMs = partenze.length ? Math.min(...partenze) : -Infinity;
  const tracce = tracceSottoAgenti({ dir: cartellaSottoAgenti({ sessione, configDir }), dopoMs });
  const segniPropri = [...tempi];
  const natoIn = mio ? String(m.macchina || '') : '';
  const adessoIn = natoIn ? contenitore() : '';
  if (tracce.viste) tempi.push(tracce.ultimoMs);
  // Un'attesa dichiarata dal fornitore vale come un passo fino alla sua fine: il segno di vita sta nel futuro.
  if (Number.isFinite(tracce.fornitoreFinoMs)) tempi.push(tracce.fornitoreFinoMs);
  const vivo = mio ? lavoroVivo(root, { cosa: ['processi'], altre: cartelleDelLavoro(root), ...(leggiProcessi ? { leggiProcessi } : {}) }) : null;
  const comandi = vivo ? vivo.segni.filter((x) => x.tipo === 'processo').map(({ pid, ppid, cmd }) => ({ pid, ppid, cmd })) : [];
  // Il tetto di costo della corsa di un compito (#2303), scritto da dispatch nel marcatore; `dalMs` è da quando contare.
  const tetto = mio ? Number(m.tettoUsd) : NaN;
  return {
    mio, finito: mio && bigliettoFinito(m), tempi, processi: vivo ? vivo.segni.length : 0, comandi, processiLetti: !!(vivo && vivo.processiVisti), tracce,
    chiusoMs: tracce.viste ? tracce.chiusoMs : NaN,
    // I segni diversi dai transcript, e se il contenitore non è più quello in cui è nato il biglietto (ripartitoSottoIlWorker).
    segniPropri, altroContenitore: !!natoIn && !!adessoIn && natoIn !== adessoIn,
    ...(Number.isFinite(tetto) && tetto > 0 ? { tettoUsd: tetto, dalMs: dopoMs } : {}),
  };
}

/**
 * Il tetto superato, dai segni e dai dollari misurati: { usd, tettoUsd } da rilasciare, o null. PURA.
 * Senza tetto, o senza una misura, non si ferma niente.
 */
export function oltreIlTetto(s, misura) {
  const tetto = Number(s && s.tettoUsd);
  const usd = Number(misura && misura.usd);
  if (!(tetto > 0) || !Number.isFinite(usd)) return null;
  return usd > tetto ? { usd: Math.round(usd * 100) / 100, tettoUsd: tetto } : null;
}

/** I dollari spesi dal lavoro del biglietto, dai segni già letti: la misura della veglia e quella che vede il worker. */
export async function misuraDelTetto(s) {
  return costoDeiFile((s && s.tracce && s.tracce.file) || [], { since: Number.isFinite(s && s.dalMs) ? new Date(s.dalMs).toISOString() : '' });
}

/** La spesa della corsa del compito `ticket` in `root` (#2303.1): { usd, tettoUsd }, o null senza tetto. */
export async function spesaDelCompito({ root, ticket, ...resto } = {}) {
  const s = segniDiVita({ root, ticket, ...resto });
  if (!(s.tettoUsd > 0)) return null;
  const m = await misuraDelTetto(s);
  return { usd: Number(m.usd) || 0, tettoUsd: s.tettoUsd };
}

/**
 * La spesa del compito che il battito porta al server (#2705), dai segni già letti: { usd, tettoUsd }, 0 senza tetto. Se
 * la sessione muore senza rilasciare è l'unica traccia di quanto è costata. null se non c'è niente di misurato.
 */
export async function spesaPerBattito(s) {
  if (!s || !s.mio || s.finito || !(s.tracce && s.tracce.file && s.tracce.file.length)) return null;
  const usd = Number((await misuraDelTetto(s)).usd);
  return Number.isFinite(usd) ? { usd: Math.round(usd * 100) / 100, tettoUsd: s.tettoUsd > 0 ? s.tettoUsd : 0 } : null;
}

// Passata questa parte del tetto il worker deve aver consegnato un rapporto parziale: la veglia misura ogni 90 secondi.
export const SOGLIA_PARZIALE = 0.5;

/** La riga della spesa per il worker, con l'invito al rapporto parziale passata la soglia. PURA. */
export function testoSpesa(spesa) {
  if (!spesa || !(spesa.tettoUsd > 0)) return '';
  const d = (n) => `${(Math.round(Number(n) * 100) / 100).toFixed(2).replace('.', ',')} $`;
  const quota = Math.round((Number(spesa.usd) / spesa.tettoUsd) * 100);
  const riga = `Spesa della corsa: ${d(spesa.usd)} su un tetto di ${d(spesa.tettoUsd)} (${quota}%).`;
  if (Number(spesa.usd) / spesa.tettoUsd < SOGLIA_PARZIALE) return riga;
  return `${riga} Oltre il tetto la corsa si ferma e riparte solo dal tuo ultimo rapporto: consegna adesso un rapporto parziale (rapporto --parziale), e aggiornalo a ogni passo.`;
}

/**
 * La misura del lavoro che il battito porta al server (#1797), dai segni già letti. PURA. Vuota quando non si misura
 * niente di vero (biglietto non di questa cartella, finito, nessun transcript): senza, il server protegge il permesso
 * vivo come prima. Un processo nella cartella vale «adesso».
 */
export function attivitaPerBattito(segni, adesso = Date.now()) {
  const s = segni || {};
  if (!s.mio || s.finito) return {};
  const tracce = s.tracce || {};
  if (!(s.processi > 0) && !tracce.viste) return {};
  const noti = (s.tempi || []).filter((t) => Number.isFinite(t));
  // Un segno nel futuro (un'attesa dichiarata dal fornitore) vale «adesso».
  const attivitaMs = s.processi > 0 ? adesso : (noti.length ? Math.min(adesso, Math.max(...noti)) : NaN);
  if (!Number.isFinite(attivitaMs)) return {};
  const out = { attivitaMs: Math.round(attivitaMs) };
  const a = tracce.attesa;
  if (a && a.nome) out.inAttesa = pulito(a.comando ? `${a.nome} «${comandoLeggibile(a.comando)}»` : a.nome).slice(0, 300);
  // Le ore d'inizio e il sotto-agente in corso: il recupero di una sessione morta li scrive nel guasto (#3110).
  if (out.inAttesa && Number.isFinite(a.ms)) out.inAttesaMs = a.ms;
  const l = tracce.lancio;
  if (l && l.nome) {
    out.sottoAgente = pulito(l.descrizione ? `${l.nome} «${comandoLeggibile(l.descrizione)}»` : l.nome).slice(0, 300);
    if (Number.isFinite(l.ms)) out.sottoAgenteMs = l.ms;
  }
  // Le prove lunghe girano in sottofondo, dove lo strumento in primo piano è solo l'attesa: i processi della cartella.
  const p = processiDelGuasto(s.comandi);
  if (p.mostrati.length) {
    const testo = p.mostrati.join(' · ') + (p.altri ? ` (e altri ${p.altri})` : '');
    out.inSottofondo = testo.length > 300 ? `${testo.slice(0, 299)}…` : testo;
  }
  return out;
}

/** Cosa è morto con un worker fermo: la sua corsa di finish:check rimasta a metà e la memoria di adesso. */
export function autopsiaDelWorker(root, segni, { memoria = letturaMemoria } = {}) {
  return { corsa: segni && segni.mio ? corsaInterrotta(root) : null, memoria: memoria() };
}

export const FERMA_IL_WORKER = 'Il worker però è ancora acceso e spende: fermalo adesso con lo strumento TaskStop (se non lo vedi, caricalo con ToolSearch «select:TaskStop»), passandogli l’id che ti ha dato il suo lancio.';

export const SEGNO_MANCATO = 'Se il gancio rifiuta TaskStop, il segno della veglia non si è scritto: chiudi il giro lo stesso, il worker finisce da solo.';

export const TESTO_FINITO ='Worker finito: ha rilasciato il suo biglietto. Prosegui da «A worker finito», nel tuo ruolo.';

// Rilanciata dopo una sua uscita 3, la veglia troverebbe il biglietto rilasciato e direbbe TESTO_FINITO: chi guida il
// giro lancerebbe un altro worker con quello vecchio ancora acceso (#3107.1).
export const TESTO_GIA_CHIUSO = 'La veglia è già uscita con 3 per questo worker e ha rilasciato il suo biglietto. Chiudi il giro come dopo un guasto, senza fermare il worker: non chiedere biglietti e non lanciare altri worker.';
export const TESTO_GIA_OLTRE = 'La veglia è già uscita con 3 per questo worker, oltre il tetto di costo, e ha rilasciato il suo biglietto. Se non l’hai ancora fermato, fermalo con lo strumento TaskStop e l’id che ti ha dato il suo lancio. Poi chiudi il giro: non chiedere biglietti e non lanciare altri worker.';

/**
 * Veglia per una fetta: torna appena il worker ha finito o risulta fermo (e allora `rilascia(guasto, mio, quadro)`
 * dichiara il guasto), altrimenti alla fine della fetta. Col contenitore ripartito sotto il worker e nessuno più al lavoro
 * non aspetta la soglia, e se la memoria non lo spiega `rilascia` riceve anche `ripresa`, il testo per chi prosegue
 * (#4028): il guasto vale allora solo se il server risponde che è la seconda di fila (`r.ripresa` falso). Un compito col tetto di costo (#2303) si misura con `costo(s)`
 * una volta per fetta, e oltre il tetto `rilasciaOltre(oltre, mio)` lo ferma e `segnaFermata()` lascia al gancio il
 * permesso di TaskStop; ogni altra uscita 3 lascia `segnaFermata({ ferma: false })`, e `giaUscita()` ("ferma",
 * "chiudi" o "") la ripete a una veglia rilanciata. I testi sono fissi: niente del worker arriva a chi guida il giro.
 * @returns {Promise<{ uscita: number, testo: string, guasto?: string, oltreTetto?: object }>}
 */
export async function veglia({
  leggi, rilascia, costo = null, rilasciaOltre = null, segnaFermata = null, giaUscita = null, autopsia = () => ({}), adesso = () => Date.now(), dorme = (ms) => new Promise((ok) => setTimeout(ok, ms)),
  fetta = FETTA_MS, passo = PASSO_MS, soglia = SOGLIA_FERMO_MS,
} = {}) {
  const prima = giaUscita ? giaUscita() : '';
  if (prima) return { uscita: USCITA_FERMO, testo: prima === 'chiudi' ? TESTO_GIA_CHIUSO : TESTO_GIA_OLTRE };
  const fine = adesso() + fetta;
  let misurato = false;
  for (;;) {
    const s = await leggi();
    const g = giudica({ ...s, adesso: adesso(), soglia });
    if (g.stato === 'finito') return { uscita: USCITA_FINITO, testo: TESTO_FINITO };
    if (!misurato && costo && rilasciaOltre && s && s.tettoUsd > 0) {
      misurato = true;
      const oltre = oltreIlTetto(s, await costo(s));
      if (oltre) {
        const r = await rilasciaOltre(oltre, s.mio);
        const esito = r && r.ok
          ? 'biglietto rilasciato, il compito non riparte'
          : `rilascio non riuscito (${(r && r.motivo) || 'motivo ignoto'}): battito spento, il biglietto scade da solo`;
        // Senza il segno il gancio di chi guida il giro rifiuta TaskStop (#3107).
        const segno = segnaFermata ? segnaFermata() : { ok: true };
        const ferma = segno && segno.ok ? FERMA_IL_WORKER : `${FERMA_IL_WORKER} ${SEGNO_MANCATO}`;
        return {
          uscita: USCITA_FERMO,
          oltreTetto: oltre,
          // Un worker in sottofondo sopravvive al giro chiuso e spenderebbe ancora col biglietto già chiuso (#2303).
          testo: `Compito oltre il tetto di costo della corsa (${oltre.usd} $ su ${oltre.tettoUsd} $): ${esito}. ${ferma} Poi chiudi il giro: non chiedere biglietti e non lanciare altri worker.`,
        };
      }
    }
    const minuti = Math.round(g.fermoMs / 60000);
    const chiuso = g.stato === 'chiuso';
    const fermo = g.stato === 'fermo' || chiuso;
    const morto = s && s.altroContenitore === true && !(s.processi > 0) && !chiuso ? autopsia(s) || {} : null;
    const passoMs = morto ? ripartitoSottoIlWorker(s, morto.memoria) : NaN;
    const ripartito = Number.isFinite(passoMs);
    // Prima della soglia si rilascia solo sapendo che nella cartella non lavora nessuno.
    if (fermo || (ripartito && s.processiLetti)) {
      const visto = quadroDelFermo(s);
      const a = morto || (!chiuso && autopsia(s)) || {};
      const quadro = ripartito ? `${NOTA_RIPARTENZA} ${ora(a.memoria.avvioS * 1000)}. ${visto}` : visto;
      const ripresa = ripartito && !memoriaCEntra(a.memoria, a.corsa || null) ? testoRipartenza({ memoria: a.memoria, corsa: a.corsa || null, passoMs }) : '';
      const guasto = testoGuasto({
        fermoMs: g.fermoMs, attesa: chiuso ? null : s.tracce && s.tracce.attesa, tracceViste: !!(s.tracce && s.tracce.viste), quadro, chiusoMs: chiuso ? s.chiusoMs : NaN,
        ultimo: ultimoStrumento(s.tracce), corsa: a.corsa || null, memoria: a.memoria || null, passoMs,
      });
      const r = rilascia(guasto, s.mio, quadro, ripresa);
      if (segnaFermata) segnaFermata({ ferma: false });
      const inCoda = !!(ripresa && r && r.ok && r.ripresa);
      const esito = !(r && r.ok)
        ? `rilascio non riuscito (${(r && r.motivo) || 'motivo ignoto'}): battito spento, il biglietto scade da solo`
        : inCoda ? 'biglietto rilasciato per la ripresa, il lavoro torna in coda' : 'biglietto rilasciato con un guasto dichiarato';
      const cosa = chiuso ? 'Worker chiuso senza rilasciare il biglietto'
        : ripartito ? 'Worker fermato da una ripartenza del contenitore' : `Worker fermo da ${minuti} minuti senza segni di vita`;
      return {
        uscita: USCITA_FERMO,
        guasto,
        ...(ripresa ? { ripresa } : {}),
        testo: `${cosa}: ${esito}. Chiudi il giro${inCoda ? '' : ' come dopo un guasto'}: non chiedere biglietti e non lanciare altri worker.`,
      };
    }
    if (adesso() + passo >= fine) {
      return { uscita: USCITA_LAVORA, testo: `Worker al lavoro (ultimo segno di vita ${minuti} minuti fa, fermo dopo ${Math.round(soglia / 60000)}). Rilancia lo stesso comando.` };
    }
    await dorme(passo);
  }
}
