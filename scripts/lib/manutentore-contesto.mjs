// Il testo che il manutentore legge (docs/SPEC-MANUTENTORE.md § 4): schede, rami, ordine, stato, taccuino, e i due contesti
// che li mettono insieme, l'intero e il piccolo. Prove: tests/unit/manutentore.test.mjs e tests/unit/manutentoreStrumenti.test.mjs.

import { fileConRepo, incroci, vociDiFile } from './su-main.mjs';
import { leggiTentativo } from './tentativi.mjs';
import { righeFila } from './fila-stato.mjs';
import { TIMBRATA, validaScheda } from '../schede.mjs';
import { righeCorseFerme, rigaRichiesteGithub } from './corse-ferme.mjs';
import { righePause, righeSegnale, righeAvvii } from './stato-pause.mjs';
import { righeAttese, righeCompitiAttese } from './stato-attese.mjs';
import { rigaFermiStato } from './manutentore-fermi-costi.mjs';
import { eCompito, unaRiga } from './manutentore-argomenti.mjs';
import { chiama, rifiuto } from './manutentore-canale.mjs';
import '../../src/shared/feedbackAttese.js';
import '../../src/shared/filoContesto.js';

/**
 * «aspetta #1563 (non ancora fuso)» e, a parte, «aspettava #1562» (#2262): chi legge non prende per bloccato un lavoro
 * libero. `nonFermano`: le attese che la coda non conta su una priorità 3. Un numero nudo (server di prima) resta com'è. PURA.
 */
export function pezziAttese(aspetta, aspettava, nonFermano) {
  const ATT = globalThis.SN_FB_ATTESE;
  const num = (n) => ATT.etichetta({ num: unaRiga(n).replace(/^#/, '') });
  const una = (w) => (w && typeof w === 'object'
    ? `${num(w.num)} (${ATT.ETICHETTA[w.stato] || ATT.ETICHETTA[ATT.STATO.IGNOTO]})` : num(w));
  const lista = (l) => (Array.isArray(l) ? l : []);
  return [
    lista(aspetta).length ? `aspetta ${lista(aspetta).map(una).join(', ')}` : '',
    lista(aspettava).length ? `aspettava ${lista(aspettava).map(num).join(', ')}` : '',
    lista(nonFermano).length ? `attese che non fermano una priorità 3: ${lista(nonFermano).map(num).join(', ')}` : '',
  ];
}

/**
 * Quanto ci si può fidare della scheda, in parole, o '' se è buona: non buona, scritta su una versione vecchia del
 * feedback, o un «toglie lavoro» che la rilettura non ha confermato. PURA.
 */
export function avvisoScheda(s, f = {}) {
  const num = unaRiga(s.numero).replace(/^#/, '');
  const fonte = s._fonte || {};
  const toglie = s.valido === 'no' || (Array.isArray(s.doppione_di) && s.doppione_di.length > 0);
  return [
    validaScheda(s, num).length ? 'SCHEDA NON BUONA, da rifare' : '',
    // L'aggiornamento cambia a ogni modifica del feedback, stato compreso.
    f && f.id && (fonte.id !== f.id || fonte.aggiornato !== f.aggiornato) ? 'SCHEDA VECCHIA, il feedback è cambiato' : '',
    // Data, fonte e rilettura valgono solo col timbro dello script (schede.mjs): un file riscritto dopo il giro non ce l'ha.
    s[TIMBRATA] === false ? 'SCHEDA SENZA IL TIMBRO DELLO SCRIPT (cambiata fuori dal giro, o di prima dei timbri): non fidarti, da rifare' : '',
    toglie && (!s._riletta || s[TIMBRATA] === false) ? 'non riletta: non togliere lavoro su questa' : '',
  ].filter(Boolean).join(' · ');
}

/**
 * id → numero dalle sole voci dell'indice che hanno l'id (le schede del server e i non fidati possono non averlo): una
 * chiave `undefined` darebbe l'ultimo numero a ogni ramo che non è un tentativo (#2480). PURA.
 */
export function numeroPerId(indice) {
  return new Map((indice || []).filter((f) => f && f.id && f.num).map((f) => [String(f.id), String(f.num)]));
}

/** I rami dei worker (`worker/<id del feedback>-<ora>`) prendono il numero dall'indice, davanti ai citati. PURA. */
export function conNumeri(rami, indice) {
  const perId = numeroPerId(indice);
  return (rami || []).map((r) => {
    const t = leggiTentativo(r.ramo);
    const n = t ? perId.get(t.id) : undefined;
    return n ? { ...r, feedback: [n, ...(r.feedback || []).filter((x) => x !== n)] } : r;
  });
}

/** { N: id } dall'indice, per leggere su main le fusioni «merge-gate: #N» dei worker (ramiInCorso). PURA. */
export function numeriDellIndice(indice) {
  return Object.fromEntries([...numeroPerId(indice)].map(([id, n]) => [n, id]));
}

/**
 * Toglie i rami i cui feedback citati sono tutti chiusi secondo l'indice (arrivati su main da un altro ramo, o
 * archiviati): non arriveranno su main. Un numero oltre l'ultimo dell'indice può essere nato dopo: resta. Senza indice
 * non si sa, e restano tutti. `fuori.chiusi` riceve i tolti. PURA.
 */
export function senzaChiusi(rami, indice, fuori = {}) {
  const aperti = new Set((indice || []).map((f) => String(f.num)));
  fuori.chiusi = [];
  if (!aperti.size) return rami || [];
  const ultimo = Math.max(...[...aperti].map((n) => Number(String(n).split('.')[0]) || 0));
  return (rami || []).filter((r) => {
    const fb = (r.feedback || []).map(String);
    if (!fb.length || fb.some((n) => aperti.has(n) || Number(n.split('.')[0]) > ultimo)) return true;
    fuori.chiusi.push(r.ramo);
    return false;
  });
}

/**
 * L'indice locale coi non fidati aperti, che l'elenca tiene fuori (#2337.3): senza, senzaChiusi conterebbe i loro rami
 * fra i chiusi. Un indice vuoto resta vuoto: senza indice non si sa, e i rami restano tutti. PURA.
 */
export function conNonFidati(indice, nonFidati) {
  const l = Array.isArray(indice) ? indice : [];
  if (!l.length) return l;
  const ci = new Set(l.map((f) => String(f.num)));
  const altri = (nonFidati || []).filter((x) => x && x.num).map((x) => ({ num: String(x.num).replace(/^#/, ''), ...(x.id ? { id: String(x.id) } : {}) }));
  return l.concat(altri.filter((x) => !ci.has(x.num)));
}

/** Un ramo in corso in una riga; uno di filo-security lo dice, e i suoi file portano il prefisso. PURA. */
export function rigaRamo(r) {
  const altri = r.feedback && r.feedback.length > 3 ? ` e altri ${r.feedback.length - 3}` : '';
  const fb = r.feedback && r.feedback.length ? ` (${r.feedback.slice(0, 3).map((n) => `#${n}`).join(', ')}${altri})` : '';
  const dove = r.repo === 'server' ? ' sul server' : '';
  const n = Array.isArray(r.fileNuovi) ? r.fileNuovi.length : 0;
  const nuovi = n ? `${r.file.length ? ', ' : ''}${n} file che su main non ci sono (non si mostrano)` : '';
  return `${r.ramo}${dove}${fb}, ${r.avanti} commit, ${String(r.data).slice(0, 10)}: ${r.file.map((f) => fileConRepo(r, f)).join(', ')}${nuovi}${r.file.length || nuovi ? '' : '(nessun file)'}`;
}

/** Un lavoro in un incrocio: il ramo, dove sta e il primo feedback. PURA. */
export function rigaLavoro(l) {
  const dove = l.repo === 'server' ? ' sul server' : l.repo === 'app e server' ? ' (app e server)' : '';
  return `${l.ramo}${dove}${l.feedback && l.feedback.length ? ` (#${l.feedback[0]})` : ''}`;
}

/** Il titolo dei rami in corso: se mancano quelli del server lo dice, col perché (`motivoServer`). PURA. */
export function titoloRami(rami, motivoServer) {
  if (motivoServer) return [`## Rami in corso dell'app (${rami.length})`, '', `I rami del server non li vedo: ${motivoServer}.`];
  const delServer = rami.filter((r) => r.repo === 'server').length;
  return [`## Rami in corso (${rami.length}: ${rami.length - delServer} dell'app, ${delServer} del server)`];
}

/**
 * Cosa dice `incroci` per una scheda: i rami che toccano i suoi file probabili, con tutti i loro feedback, o che nessuno
 * li tocca; «non so» quando non si può sapere (nessun file, percorsi fuori dal repo, rami del server non visti). PURA.
 */
export function testoIncroci(s, rami, { radice = '', motivoServer = '', trova = null } = {}) {
  const num = unaRiga(s.numero).replace(/^#/, '');
  const { voci, storte, ignote } = vociDiFile(s.file_probabili, { radice, trova });
  const righe = incroci(rami, s.file_probabili, { radice, trova })
    .map((c) => `${c.ramo}${c.repo === 'server' ? ' sul server' : ''}${c.feedback.length ? ` (${c.feedback.map((n) => `#${n}`).join(', ')})` : ''}: ${c.comuni.map((f) => fileConRepo(c, f)).join(', ')}`);
  const dubbi = [];
  const sono = (l, uno, tanti) => `${l.map(unaRiga).join(', ')} ${l.length === 1 ? uno : tanti}`;
  if (storte.length) dubbi.push(`${sono(storte, 'non è un percorso del repo', 'non sono percorsi del repo')}`);
  if (ignote.length) dubbi.push(`${sono(ignote, 'non c\'è', 'non ci sono')} fra i file di git${motivoServer ? ' dell\'app' : ' dell\'app né del server'}`);
  const delServer = s.area === 'server-filo-security' || voci.some((v) => v.startsWith('filo-security/'));
  if (motivoServer && delServer) dubbi.push(`i rami del server non li vedo (${motivoServer})`);
  const rifai = `Rifai la scheda (npm run feedback:schede -- scrivi --solo ${num}) o guarda i rami (npm run manutentore -- rami).`;
  if (!voci.length) return `Non so se un ramo in corso tocca #${num}: ${storte.length ? dubbi.join('; ') : `la scheda non ha file probabili${dubbi.length ? `; ${dubbi.join('; ')}` : ''}`}. ${rifai}`;
  const certe = voci.filter((v) => !ignote.includes(v));
  if (!righe.length && (storte.length || ignote.length)) {
    return `Non so se un ramo in corso tocca #${num}: ${dubbi.join('; ')}.${certe.length ? ` Di ${certe.join(', ')} nessun ramo in corso.` : ''} ${rifai}`;
  }
  if (!righe.length) {
    return `Nessun ramo in corso ${motivoServer ? 'dell\'app' : 'dell\'app né del server'} tocca i file probabili di #${num} (${voci.join(', ')})${dubbi.length ? `; ma ${dubbi.join('; ')}` : ''}.`;
  }
  return [...righe, ...(dubbi.length ? [`Non so il resto: ${dubbi.join('; ')}.`] : [])].join('\n');
}

/** Cosa l'elenco dei rami lascia fuori (ramiInCorso, `fuori`), in una riga; '' se niente. PURA. */
export function rigaFuori(fuori, giorni) {
  const f = fuori || {};
  const pezzi = [
    f.vecchi ? `${f.vecchi} rami fermi da più di ${giorni} giorni (--giorni N per vederli, --giorni 0 tutti)` : '',
    f.altri && f.altri.length ? `${f.altri.length} rami che non sono di lavoro (${f.altri.slice(0, 5).join(', ')}${f.altri.length > 5 ? ', …' : ''})` : '',
    f.chiusi && f.chiusi.length ? `${f.chiusi.length} rami di feedback già chiusi, non arriveranno su main (${f.chiusi.slice(0, 5).join(', ')}${f.chiusi.length > 5 ? ', …' : ''})` : '',
  ].filter(Boolean);
  return pezzi.length ? `Non elencati: ${pezzi.join('; ')}.` : '';
}

const PERCHE_PROGRAMMA = Object.freeze({
  ordine: 'nell\'ordine', partito: 'partito', priorita_3: 'priorità 3',
  attesa: 'lo aspetta', fratello: 'fratello che va prima di', padre: 'padre di', domanda: 'lo aspetta una domanda di',
});

/**
 * Chi il cambio d'ordine o un'attesa (#2823.1) ha portato in programma (#2823), col perché, e chi è tornato in deposito:
 * la risposta `programma` del server ({ entrati, usciti, rinviato }). PURA. → righe
 */
export function righeProgramma(p) {
  if (!p || typeof p !== 'object') return [];
  const entrati = Array.isArray(p.entrati) ? p.entrati : [];
  const voce = (e) => {
    const perche = PERCHE_PROGRAMMA[e.perche] || String(e.perche || '');
    return e.di ? `${e.numero} (${perche} ${e.di})` : `${e.numero} (${perche})`;
  };
  return [
    ...(entrati.length ? [`Entrati in programma (${entrati.length}): ${entrati.map(voce).join(', ')}.`] : []),
    ...(Array.isArray(p.usciti) && p.usciti.length ? [`Tornati in deposito (${p.usciti.length}): ${p.usciti.join(', ')}.`] : []),
    ...(p.rinviato ? [`Programma non aggiornato adesso (${p.rinviato}): quello che va portato dentro entra al prossimo giro del pacemaker.`] : []),
  ];
}

/**
 * I lavori dell'ordine che possono partire subito contro i 2×N che il ruolo chiede a ogni accensione (#2269), come li
 * conta il server: chi aspetta, è fermo, resta locale o è già preso non conta. PURA.
 */
export function rigaPronti(p) {
  if (p === null) return 'Pronti nell\'ordine: il server non ha letto la coda, contali dalle schede.';
  if (!p || !Array.isArray(p.pronti)) return 'Pronti nell\'ordine: il server non li conta ancora.';
  const n = p.pronti.length;
  const elenco = n ? `: ${p.pronti.map((v) => (eCompito(v) ? v : `#${v}`)).join(', ')}` : '';
  return n >= p.servono
    ? `Pronti nell'ordine: ${n}, ne servono almeno ${p.servono} (2×N)${elenco}.`
    : `ORDINE CORTO: pronti ${n}, ne servono almeno ${p.servono} (2×N)${elenco}. Allungalo coi criteri del mattino.`;
}


// Gli stati in cui un feedback aspetta l'owner: nessuna routine lo prende, e da sé non si muove.
const ASPETTANO_L_OWNER = ['design', 'aligned', 'unlabeled'];

/**
 * I numeri dell'ordine che non possono partire, con la regola del server (un numero conta se ha un lavoro che una
 * routine prende adesso o che si sbloccherà da sé): in uno stato che aspetta l'owner (`stato`); in attesa di un
 * feedback chiuso senza fusione o cancellato, cioè fuori dall'indice (`chiusi`, il server lo sposta in design); in
 * attesa di uno aperto che nell'ordine non c'è (`attesi`; anche l'unita di un pacchetto nato prima del 30/10, che
 * aspetta il pacchetto). Nell'ordine occuperebbero un posto senza mai partire. Senza indice non si sa. PURA.
 * → [{ num, attesi, chiusi, pacchetto, stato? }]
 */
export function bloccatiNellOrdine(numeri, indice) {
  const perNum = new Map((indice || []).map((f) => [String(f.num), f]));
  const nellOrdine = new Set((numeri || []).map(String));
  const out = [];
  for (const n of (numeri || []).map(String)) {
    const f = perNum.get(n);
    if (!f) continue;
    if (ASPETTANO_L_OWNER.includes(f.stato)) { out.push({ num: n, attesi: [], chiusi: [], pacchetto: '', stato: f.stato }); continue; }
    // Un compito aspettato (#2269) non sta nell'indice delle schede: fuori dall'indice non vuol dire chiuso.
    const attese = (f.attese || []).map(String).filter((w) => !eCompito(w));
    const chiusi = attese.filter((w) => !perNum.has(w));
    const attesi = attese.filter((w) => perNum.has(w) && !nellOrdine.has(w));
    if (!attesi.length && !chiusi.length) continue;
    out.push({ num: n, attesi, chiusi, pacchetto: attesi.find((w) => (perNum.get(w).unisce || []).map(String).includes(n)) || '' });
  }
  return out;
}

/**
 * I numeri che il rifiuto di «accendi» nomina: chi si muove lo decide il server (`vivi`, la sua regola dell'accensione,
 * select.numeriCheSiMuovono); l'indice dice solo perché non si muove chi resta. Senza `vivi` vale il solo indice. PURA.
 */
export function rifiutatiNellOrdine(bloccati, vivi = null) {
  if (!Array.isArray(vivi)) return bloccati || [];
  const muove = new Set(vivi.map((n) => String(n).replace(/^#/, '')));
  return (bloccati || []).filter((b) => !muove.has(String(b.num)));
}

/** Un numero che non può partire, in una riga, col rimedio. PURA. */
export function rigaBloccato(b) {
  if (b.stato) return `#${b.num} è in ${b.stato}: aspetta l'owner, nessuna routine lo prende; toglilo dall'ordine o decidi prima`;
  const elenco = (l) => l.map((w) => `#${w}`).join(', ');
  const pezzi = [];
  if (b.chiusi && b.chiusi.length) {
    const uno = b.chiusi.length === 1;
    pezzi.push(`#${b.num} aspetta ${elenco(b.chiusi)}, chius${uno ? 'o' : 'i'} senza fusione: non si scioglie, e il server lo sposta in design; togli l'attesa o togli #${b.num}`);
  }
  if (b.pacchetto) pezzi.push(`#${b.num} è unita nel pacchetto #${b.pacchetto}, che non è nell'ordine: al suo posto metti #${b.pacchetto}`);
  else if (b.attesi && b.attesi.length) {
    const uno = b.attesi.length === 1;
    pezzi.push(`#${b.num} aspetta ${elenco(b.attesi)}, ancora apert${uno ? 'o' : 'i'} e fuori dall'ordine: metti anche ${uno ? 'lui' : 'loro'}, o togli #${b.num}`);
  }
  return pezzi.join('; ');
}

/** Perché un numero dell'ordine non parte, in poche parole, per la riga dell'ordine. PURA. */
function percheFermo(b) {
  if (b.stato) return 'aspetta l\'owner';
  const chiusi = (b.chiusi || []).length;
  const nota = chiusi ? ` (${chiusi === 1 ? 'chiuso' : 'chiusi'} senza fusione: non si scioglie)` : '';
  return `aspetta ${[...(b.attesi || []), ...(b.chiusi || [])].map((w) => `#${w}`).join(', ')}${nota}`;
}

/**
 * L'ordine con lo stato di ogni numero secondo l'indice: chi non è fra gli aperti il server lo salta, chi aspetta fuori
 * non parte. `vivi`: i numeri che il server muove adesso (la sua regola dell'ordine, select.numeriCheSiMuovono), null se
 * non li ha detti: decidono loro chi è pronto, e un ordine senza nessuno vale come nessun ordine. `pronti`: il conto del
 * server contro i 2×N (rigaPronti), undefined se non chiesto. PURA.
 */
export function rigaOrdine(numeri, indice, { vivi = null, pronti = undefined } = {}) {
  if (!numeri.length) return 'Nessun ordine: il pacemaker accende per urgenza, come ripiego, con le priorità basse chiuse fino al rinnovo.';
  const perNum = new Map((indice || []).map((f) => [String(f.num), f]));
  const conIndice = (indice || []).length > 0;
  const bloccati = new Map(bloccatiNellOrdine(numeri, indice).map((b) => [b.num, b]));
  const dalServer = Array.isArray(vivi) ? new Set(vivi.map((n) => String(n).replace(/^#/, ''))) : null;
  const fermoDalServer = (n) => (dalServer && !dalServer.has(n) && !bloccati.has(n) ? ', il server non lo muove adesso' : '');
  const voce = (n) => (eCompito(n) ? `compito ${n}`
    : !conIndice ? `#${n}${fermoDalServer(n) ? ' (il server non lo muove adesso)' : ''}`
      : !perNum.has(n) ? `#${n} (non fra gli aperti)`
        : `#${n} (${perNum.get(n).stato || 'aperto'}${bloccati.has(n) ? `, non parte: ${percheFermo(bloccati.get(n))}` : fermoDalServer(n)})`);
  const conPronti = (riga) => [riga, ...(pronti === undefined ? [] : [rigaPronti(pronti)])].join('\n');
  if (dalServer && !dalServer.size) {
    return conPronti(`Ordine scritto (${numeri.length}): ${numeri.map(voce).join(', ')}. NON VALE: il server non muove adesso nessuno di questi numeri, quindi fa come senza ordine: la coda per urgenza. Togli i numeri fermi o metti quelli che aspettano.${bloccati.size ? ` ${[...bloccati.values()].map(rigaBloccato).join('; ')}.` : ''}`);
  }
  const feedback = numeri.filter((n) => !eCompito(n));
  const aperti = conIndice ? feedback.filter((n) => perNum.has(n)).length : feedback.length;
  const coda = !conIndice ? ' Senza l\'indice delle schede non so quali sono ancora aperti né chi aspetta chi.'
    : aperti ? (feedback.length - aperti ? ` Fuori dagli aperti: ${feedback.length - aperti}, il server li salta.` : '')
    : feedback.length ? ' Nessun feedback è fra gli aperti.' : '';
  const fermi = bloccati.size ? ` Non possono partire ${bloccati.size}: ${[...bloccati.values()].map(rigaBloccato).join('; ')}.` : '';
  return conPronti(`Ordine da accendere (${numeri.length}): ${numeri.map(voce).join(', ')}. Il pacemaker accende una sessione per ciascuno che può partire, a qualunque priorità, una priorità 3 fuori ordine davanti; fuori dall'ordine non comincia nient'altro. Un ordine senza lavori pronti vale come nessun ordine: la coda per urgenza.${coda}${fermi}`.trim());
}

const STATI_CHE_FERMANO = Object.freeze({ aperta: 'aspetta l\'owner', in_smistamento: 'in smistamento' });

/**
 * Le domande aperte o in smistamento che fermano un feedback aperto (#1790), una riga ciascuna, prima quelle dei
 * feedback dell'ordine: il manutentore le vede, non le smista (lo fa il compito «Gestisci la domanda»). PURA.
 */
export function righeDomandeFerme(domande, { indice = [], ordine = [], quando = (ms) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ') } = {}) {
  const numDi = numeroPerId(indice);
  const nellOrdine = new Set((ordine || []).map(String));
  const voci = [];
  for (const d of Array.isArray(domande) ? domande : []) {
    if (!d || !STATI_CHE_FERMANO[d.stato] || d.blocca === false || !d.legata) continue;
    // Il server la manda col numero del feedback (le schede non portano l'id); l'indice resta per chi non ce l'ha.
    const aperti = new Set((indice || []).map((f) => String(f.num)));
    const num = d.num && aperti.has(String(d.num).replace(/^#/, '')) ? String(d.num).replace(/^#/, '') : numDi.get(d.legata);
    if (!num) continue;
    const da = Number.isFinite(Number(d.creataIl)) && Number(d.creataIl) > 0 ? ` dal ${quando(Number(d.creataIl))}` : '';
    const ordine = nellOrdine.has(num) ? ' · nell\'ordine' : '';
    voci.push({ prima: nellOrdine.has(num) ? 0 : 1, num: Number(num.split('.')[0]) || 0,
      riga: `${unaRiga(d.id)} «${unaRiga(d.titolo)}» ferma #${num}${da} (${STATI_CHE_FERMANO[d.stato]}${ordine})` });
  }
  return voci.sort((a, b) => a.prima - b.prima || a.num - b.num).map((v) => v.riga);
}

// Il contesto si legge intero a ogni turno del manutentore: oltre questa misura conviene dividerlo (la spec ne stima
// 240k per 791 schede). Il fattore caratteri→token è quello di tutto Filo (schede.mjs carica filoContesto).
export const TOKEN_DA_DIVIDERE = 200_000;
const tokenDi = (caratteri) => Math.ceil(caratteri / globalThis.SN_FILO_CONTESTO.CARATTERI_PER_TOKEN);

/**
 * Le schede di questo giro: senza filtro tutte; con `priorita` le urgenti e quelle da quella priorità in su, con `turno`
 * ({ i, n }) l'i-esima parte delle altre (la spec: «solo le priorità alte e il resto a turni»). PURA. → { scelte, nota }
 */
export function schedeDelGiro(schede, perNum, { priorita = null, turno = null } = {}) {
  if (priorita === null && !turno) return { scelte: schede, nota: '' };
  const num = (s) => String(s.numero).replace(/^#/, '');
  const alta = (s) => s.urgente === true || (priorita !== null && Number.isInteger(perNum.get(num(s))?.priorita) && perNum.get(num(s)).priorita >= priorita);
  const alte = schede.filter(alta);
  const resto = schede.filter((s) => !alta(s));
  const passo = turno ? Math.ceil(resto.length / turno.n) : 0;
  const delTurno = turno ? resto.slice((turno.i - 1) * passo, turno.i * passo) : [];
  const scelte = [...alte, ...delTurno].sort((a, b) => Number(num(a)) - Number(num(b)));
  const pezzi = [
    priorita !== null ? `${alte.length} da priorità ${priorita} in su o urgenti` : alte.length ? `${alte.length} urgenti` : '',
    turno ? `${delTurno.length} delle altre, turno ${turno.i} di ${turno.n}${delTurno.length ? ` (da #${num(delTurno[0])} a #${num(delTurno[delTurno.length - 1])})` : ''}` : '',
  ].filter(Boolean);
  const altriTurni = turno && turno.n > 1 ? ` Gli altri turni: --turno ${Array.from({ length: turno.n }, (_, k) => k + 1).filter((k) => k !== turno.i).map((k) => `${k}/${turno.n}`).join(', ')}.` : '';
  return { scelte, nota: `Giro ridotto: ${scelte.length} schede su ${schede.length} (${pezzi.join('; ')}); fuori da questo giro ${schede.length - scelte.length}.${altriTurni}` };
}

/**
 * Le righe delle domande che fermano un feedback, dal server; il motivo in parole se non si leggono: il contesto esce
 * lo stesso. Il titolo di una domanda non fidata è testo d'altri: la sessione si sporca prima di stamparlo.
 */
export async function domandeFerme(cred, indice, ordine = []) {
  try {
    const { nonFidate, motivoNonFidate } = await import('../domanda.mjs');
    const r = await chiama(cred, 'domande');
    if (r.ok === false) return `Non so quali domande fermano un feedback: ${rifiuto(r)}.`;
    const righe = righeDomandeFerme(r.domande, { indice, ordine });
    const ferme = (r.domande || []).filter((d) => d && righe.some((x) => x.startsWith(`${unaRiga(d.id)} `)));
    const nf = nonFidate(ferme);
    if (nf.length) {
      const { rigaSporco } = await import('./biglietto-locale.mjs');
      console.error(await rigaSporco('contesto del manutentore', [motivoNonFidate(nf)]));
    }
    return righe;
  } catch (e) {
    return `Non so quali domande fermano un feedback: ${unaRiga(e && e.message ? e.message : e).slice(0, 200)}.`;
  }
}

// ── Schede, contesto intero e contesto piccolo ──────────────────────────────

/** «da <classe>», o «da routine/<ruolo>»: la tabella del recap per origine (filo-ricerche) legge questa forma (#2232). PURA. */
export function testoMittente(m) {
  const classe = unaRiga(m && m.classe);
  if (!classe) return '';
  const ruolo = classe === 'routine' ? unaRiga(m.ruolo) : '';
  return `da ${classe}${ruolo ? `/${ruolo}` : ''}`;
}

// Un lavoro server che resta locale porta motivi e ora (#2258): il recap li scrive invece di ipotizzarli.
function testoFermo(f) {
  if (f.tipo !== 'resta_locale') return `FERMO (${unaRiga(f.tipo)}${f.gruppo ? `: ${unaRiga(f.gruppo)}` : ''})`;
  const motivi = Array.isArray(f.motivi) && f.motivi.length ? f.motivi.map(unaRiga).join('; ') : unaRiga(f.gruppo);
  const ora = Number(f.atMs) > 0 ? `; visto ${new Date(Number(f.atMs)).toISOString().slice(0, 16).replace('T', ' ')}` : '';
  return `RESTA LOCALE (${motivi}${ora})`;
}

// Il segno riservato d'altra origine chiude il testo in ogni ambiente (#2857): riaccendere non lo apre.
export const TESTO_CHIUSO = 'testo chiuso al manutentore (segno riservato d’altra origine)';

/** La scheda del server in una riga, con la parte della scheda locale (area, riassunto, file) se c'è. PURA. */
export function rigaSchedaServer(s, locale = null) {
  const numeri = (l) => (Array.isArray(l) ? l : []).map((n) => `#${unaRiga(n).replace(/^#/, '')}`).join(', ');
  if (s && s.illeggibile) return `#${unaRiga(s.num)} · illeggibile sul server`;
  const pezzi = [
    `#${unaRiga(s.num)}`,
    // Mai assegnata non è lo 0 scelto né un'illeggibile (#2970): va assegnata.
    Number.isInteger(s.priorita) ? `p${s.priorita}${s.prioritaOwner ? ' (owner)' : ''}` : s.prioritaMaiScritta ? 'p– (mai assegnata)' : 'p?',
    unaRiga(s.stato) || '?',
    s.fermo ? testoFermo(s.fermo) : '',
    s.attesa ? `aspetta il server (${unaRiga(s.attesa)})` : '',
    Array.isArray(s.domandeBloccanti) && s.domandeBloccanti.length ? `fermo sulle domande ${s.domandeBloccanti.map(unaRiga).join(', ')}` : '',
    s.inLavorazione ? 'in lavorazione' : '',
    s.lavoroServer ? 'lavoro server' : '',
    s.testoChiuso ? TESTO_CHIUSO : '',
    s.fiducia && s.fiducia !== 'fidato' ? unaRiga(s.fiducia).replace(/_/g, ' ') : '',
    Array.isArray(s.unisce) && s.unisce.length ? `pacchetto di ${numeri(s.unisce)}` : '',
    ...pezziAttese(s.aspetta, s.aspettava, s.nonFermano),
    s.ramo ? `ramo ${unaRiga(s.ramo)}` : '',
    testoMittente(s.mittente),
    unaRiga(s.nato) ? `nato ${unaRiga(s.nato)}` : '',
  ].filter(Boolean).join(' · ');
  const titolo = s.titolo ? unaRiga(s.titolo) : (s.riservato ? '(riservato)' : '');
  // Della scheda locale contano anche il giudizio e quanto fidarsene (avvisoScheda): «non valido» o «doppione» tolgono lavoro.
  const giudizio = locale ? [avvisoScheda(locale), `valido ${unaRiga(locale.valido) || '?'}`,
    Array.isArray(locale.doppione_di) && locale.doppione_di.length ? `doppione di ${numeri(locale.doppione_di)}` : ''].filter(Boolean).join(' · ') : '';
  const loc = locale ? ` [${unaRiga(locale.area) || '?'}/${unaRiga(locale.tipo) || '?'}] ${giudizio}: ${unaRiga(locale.riassunto)}${
    Array.isArray(locale.file_probabili) && locale.file_probabili.length ? ` | file: ${locale.file_probabili.map(unaRiga).join(', ')}` : ''}` : '';
  return `${pezzi}${titolo ? ` — ${titolo}` : ''}${loc || rigaPerizia(s)}`;
}

/** La perizia di un feedback senza scheda locale (un non fidato, #2337.2): classe, area, unioni, file. PURA. */
export function rigaPerizia(s) {
  const pezzi = [
    Number.isInteger(s && s.classe) ? `classe ${s.classe}/10` : '',
    s && s.area ? `area ${unaRiga(s.area)}` : '',
    s && Array.isArray(s.unioni) && s.unioni.length ? `da unire a ${s.unioni.map((n) => `#${unaRiga(n).replace(/^#/, '')}`).join(', ')}` : '',
    s && Array.isArray(s.file) && s.file.length ? `file: ${s.file.map(unaRiga).join(', ')}` : '',
  ].filter(Boolean);
  return pezzi.length ? ` [perizia: ${pezzi.join(' · ')}]` : '';
}

/** L'indice per le funzioni sulle schede locali (rigaOrdine, conNumeri, senzaChiusi) dalle schede del server. PURA. */
export function indiceDalServer(schede) {
  return (schede || []).filter((s) => s && s.num).map((s) => ({
    num: String(s.num), stato: s.stato || '', priorita: Number.isInteger(s.priorita) ? s.priorita : null,
    unisce: s.unisce || [], attese: s.aspetta || [], aspettava: s.aspettava || [], nonFermano: s.nonFermano || [],
  }));
}

/**
 * L'indice del server con le attese dell'indice locale: il server le dà tutte, anche quelle già sciolte da una fusione,
 * e l'aspettato fuso, che non è più fra gli aperti, passerebbe per chiuso senza fusione. Senza indice locale nessuna. PURA.
 */
export function conAtteseLocali(indiceServer, indiceLocale) {
  const attese = new Map((indiceLocale || []).map((f) => [String(f.num), f.attese || []]));
  return (indiceServer || []).map((f) => ({ ...f, attese: attese.get(String(f.num)) || [] }));
}

/** Gli aperti senza priorità, deposito compreso (#2970): da assegnare a ogni giro. Nessuno, nessuna riga. PURA. */
export function rigaSenzaPriorita(sp) {
  if (!sp || typeof sp !== 'object') return [];
  if (sp.errore) return [`Senza priorità: non letti (${unaRiga(sp.errore).slice(0, 200)}).`];
  const numeri = Array.isArray(sp.numeri) ? sp.numeri : [];
  if (!numeri.length) return [];
  return [`Senza priorità (${numeri.length}${sp.altri ? ' e altri' : ''}), da assegnare: ${numeri.map((n) => `#${unaRiga(n)}`).join(', ')}.`];
}

/** La fila delle fusioni (#3746): quanti aspettano, da quanto il più vecchio, le prove di 24 ore. Un server di prima non la manda. PURA. */
export function rigaFilaFusioni(f) {
  if (!f || typeof f !== 'object') return [];
  if (f.nonLetta) return ['Fila delle fusioni: non letta.'];
  const n = (v) => (Number.isFinite(v) ? v : '-');
  const vecchia = Number.isFinite(f.piuVecchiaOre) ? `, il più vecchio${f.piuVecchia ? ` (${unaRiga(f.piuVecchia)})` : ''} da ${f.piuVecchiaOre} ore` : '';
  return [`Fila delle fusioni: ${n(f.inAttesa)} in attesa${vecchia}; nelle ultime 24 ore ${n(f.avviate)} prove avviate, ${n(f.verdi)} verdi, ${n(f.conflitti)} in conflitto, ${n(f.rossi)} rosse.`];
}

/** Lo stato del server in poche righe: accensione, ordine, N sotto il freno, account, sveglia, guasto, segnali. PURA. */
export function righeStato(st) {
  const s = st || {};
  const acc = s.account || {};
  const spenti = Object.entries(acc.spenti || {}).filter(([, v]) => v).map(([k]) => k);
  const esclusi = Object.entries(acc.esclusiDallOwner || {}).filter(([, v]) => v).map(([k]) => k);
  const segnali = Array.isArray(s.segnali) ? s.segnali : [];
  return [
    // Il primo numero (#3116): i lavori fermi sull'owner, per tipo ed età.
    rigaFermiStato(s.fermiOwner),
    ...rigaSenzaPriorita(s.senzaPriorita),
    `Accensione: ${s.accensione ? unaRiga(JSON.stringify(s.accensione)) : 'nessuna registrata'}.`,
    `Parallelismo: N ${s.parallelismo ?? 'non scritto'}, vale ${s.parallelismoEffettivo ?? '?'} sotto il freno dell'owner (${s.freno ?? '?'}).`,
    ...(s.pronti === undefined ? [] : [rigaPronti(s.pronti)]),
    // Con la fila accesa l'ordine scritto a mano non si legge più: il perché lo dice la fila (#3033).
    ...(Array.isArray(s.ordine) && s.ordine.length && !(s.fila && s.fila.accesa) ? righeAttese(s.attese) : []),
    ...righeFila(s.fila),
    ...righeCompitiAttese(s.compitiAttese),
    `Routine: ${s.routineAccese === false ? 'interruttore dell\'owner spento' : 'accese dall\'owner'}${s.routineSpente ? ', spente da te' : ''}.`,
    `Account: primo ${acc.primo || 'alternanza'}; spenti da te ${spenti.join(', ') || 'nessuno'}; esclusi dall'owner ${esclusi.join(', ') || 'nessuno'}.`,
    `Sveglia chiesta: ${s.sveglia && s.sveglia.ms ? new Date(s.sveglia.ms).toISOString() : 'nessuna'}. Mattino: ${unaRiga(JSON.stringify(s.mattino ?? null))}.`,
    `Ultimo guasto: ${s.ultimoGuasto ? `${new Date(s.ultimoGuasto.ms).toISOString()}${s.ultimoGuasto.testo ? ` ${unaRiga(s.ultimoGuasto.testo).slice(0, 300)}` : ''}` : 'nessuno'}.`,
    ...righePause(s.pause, s.voci),
    ...righeAvvii(s.avvii),
    `Segnali non letti (${segnali.length}):`,
    ...segnali.flatMap(righeSegnale),
    ...rigaFilaFusioni(s.filaFusioni),
    ...rigaRichiesteGithub(s.github),
    ...righeCorseFerme(s.corseFerme),
  ];
}

export const testoTaccuino = (t) => (t && typeof t.testo === 'string'
  ? [`Versione ${Number(t.versione) || 0} (la passi a «taccuino sezione <nome> --versione», o a «taccuino scrivi --versione» per riscriverlo intero).`, '',
    ...(t.nonFidato ? ['TACCUINO ARRIVATO VUOTO: il testo non è fidato e non ti arriva. Riscrivilo da capo e dillo nella prima riga del recap.', ''] : []),
    t.testo.trim() || '(vuoto)', ...righeIndicazioni(t)]
  : [String(t || 'Non letto.')]);

export const nomeCanale = (c) => ({ owner: 'dal canale dell\'owner', manutentore: 'dal manutentore', chiave: 'con una chiave' }[c] || 'canale non detto');
const rigaIndicazione = (x) => `- ${x.id || '?'} (${x.giorno || '?'}, ${nomeCanale(x.canale)}${x.fiducia === 'non_fidato' ? ', non fidata' : ''}): ${unaRiga(x.testo)}`;

/** Le indicazioni accanto al testo (#3016): un elenco loro, con id per toglierle, e il conto di quelle che non vedi. PURA. */
export function righeIndicazioni(t) {
  const lista = Array.isArray(t && t.indicazioni) ? t.indicazioni : [];
  const nascoste = Number(t && t.indicazioniNonFidate) || 0;
  if (!lista.length && !nascoste) return [];
  return ['', `## Indicazioni dell'owner (${lista.length}; una superata o esaurita la togli con «indicazione togli <id>»)`, '',
    ...lista.map(rigaIndicazione),
    ...(nascoste ? [`${nascoste === 1 ? 'Una indicazione mandata' : `${nascoste} indicazioni mandate`} con una chiave non fidata che non vedi: l'owner le vede in Gestione.`] : [])];
}

/**
 * Il contesto intero della decisione del mattino e della chat (§ 4, § 9). PURA rispetto ai suoi ingressi. `motivoServer`:
 * perché i rami del server mancano ('' = ci sono); `filtro`: { priorita, turno } di schedeDelGiro.
 */
export function testoIntero({
  ruolo, stato, taccuino, schede, locali = [], scartate = [], rami = [], fuori = null, giorni = 30, ferme = null, spesa = null, motivoServer = 'non cercati', filtro = {},
}) {
  // Una scheda locale senza il timbro dello script può averla riscritta chiunque: la sua parte non entra.
  const senzaTimbro = (locali || []).filter((s) => s[TIMBRATA] === false).map((s) => `#${unaRiga(s.numero).replace(/^#/, '')}`);
  const perNum = new Map((locali || []).filter((s) => s[TIMBRATA] !== false).map((s) => [String(s.numero).replace(/^#/, ''), s]));
  const elenco = [...(schede || [])].sort((a, b) => Number(String(a.num).split('.')[0]) - Number(String(b.num).split('.')[0]));
  const conteggio = [3, 2, 1, 0].map((p) => `${elenco.filter((s) => s.priorita === p).length} a ${p}`)
    .concat(elenco.some((s) => s.prioritaMaiScritta) ? [`${elenco.filter((s) => s.prioritaMaiScritta).length} mai assegnate`] : []).join(', ');
  const giro = schedeDelGiro(elenco.map((s) => ({ ...s, numero: s.num, urgente: (perNum.get(String(s.num)) || {}).urgente === true })),
    new Map(elenco.map((s) => [String(s.num), { priorita: s.priorita }])), filtro);
  const testa = [
    String(ruolo || '').trim(), '',
    '## Stato', '', ...righeStato(stato), '',
    '## Taccuino', '', ...testoTaccuino(taccuino), '',
    `## Schede (${giro.nota ? `${giro.scelte.length} su ` : ''}${elenco.length}: ${conteggio})`, '',
  ];
  const corpo = [
    ...(giro.nota ? [giro.nota, ''] : []),
    ...giro.scelte.map((s) => rigaSchedaServer(s, perNum.get(String(s.num)) || null)),
    ...(!(locali || []).length ? ['', 'SCHEDE LOCALI MANCANTI: area, riassunto, file, giudizio e doppioni non ci sono, solo quello che dice il server (npm run feedback:schede -- elenca).'] : []),
    ...(senzaTimbro.length ? ['', `SCHEDE SENZA IL TIMBRO DELLO SCRIPT (${senzaTimbro.length}): ${senzaTimbro.join(', ')}; area, riassunto, file e giudizio non mostrati. Si rifanno con npm run feedback:schede -- scrivi --solo N.`] : []),
    ...(scartate.length ? ['', `Scartate (${scartate.length}): ${scartate.map(unaRiga).join(', ')}; il numero dentro non è quello del nome del file, o non si leggono. Non valgono per nessun feedback: si rifanno con npm run feedback:schede -- scrivi.`] : []),
    ...(ferme ? ['', `## Domande che fermano un feedback (${Array.isArray(ferme) ? ferme.length : '?'})`, '',
      ...(Array.isArray(ferme) ? (ferme.length ? ferme : ['Nessuna: nessun feedback aperto aspetta una domanda.']) : [String(ferme)]),
      'Le smista il compito «Gestisci la domanda»: tu non le rispondi, ma un feedback fermo non si accende.'] : []),
    '', ...titoloRami(rami, motivoServer), '',
    ...rami.map(rigaRamo),
    ...(rigaFuori(fuori, giorni) ? ['', rigaFuori(fuori, giorni)] : []),
    '', '## Spesa della settimana', '', ...righeSpesa(spesa),
    '', '## Registro delle decisioni', '',
    'I principi delle domande chiuse: npm run manutentore -- registro <poche parole>, prima di chiedere all\'owner.',
  ];
  const caratteri = [...testa, ...corpo].join('\n').length;
  const grosso = tokenDi(caratteri) > TOKEN_DA_DIVIDERE
    ? ` Oltre ${TOKEN_DA_DIVIDERE.toLocaleString('it-IT')} token conviene dividerlo: --priorita 2 (solo le priorità alte e le urgenti) e --turno 1/3 (il resto a turni).` : '';
  return [...testa, `Misura del contesto: ${caratteri.toLocaleString('it-IT')} caratteri, circa ${tokenDi(caratteri).toLocaleString('it-IT')} token.${grosso}`, '', ...corpo].join('\n');
}

/** La spesa della settimana per account, dal server; il motivo in parole se non si legge. PURA. */
export function righeSpesa(spesa) {
  if (!spesa || spesa.ok === false || !spesa.accounts) return [`Non letta${spesa && spesa.ok === false ? `: ${unaRiga(spesa.detail || spesa.reason || '')}` : ''}: decidi senza, e dillo nel recap.`];
  const usd = (v) => (Number.isFinite(Number(v)) ? `${Number(v).toFixed(2)} $` : '?');
  const quando = (ms) => (Number.isFinite(Number(ms)) && Number(ms) > 0 ? new Date(Number(ms)).toISOString().slice(0, 16).replace('T', ' ') : '?');
  // #1787: un numero che il server non ha dato (conto delle accensioni partito dopo, storia corta) non compare, mai uno zero.
  const num = (v) => (v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
  const righe = Object.entries(spesa.accounts).sort(([a], [b]) => a.localeCompare(b)).map(([a, x]) => {
    const s = x || {};
    // #2884: vivo oltre il 100% stimato il server dà 99; la stima intera dice di quanto.
    const p = num(s.pct) === null ? '' : s.oltreStima === true
      ? `, oltre la stima (${num(s.pctStimata) === null ? '?' : Math.round(num(s.pctStimata))}% contato)` : `, ${Math.round(num(s.pct))}% della quota`;
    const resta = num(s.pct) !== null && num(s.limite) !== null && s.oltreStima !== true ? `, resta ${Math.max(0, Math.round(num(s.limite) - num(s.pct)))}%` : '';
    const giorno = num(s.usd24h) !== null ? `, ultime 24 ore ${usd(s.usd24h)}` : '';
    const acc = [num(s.accensioniSettimana) !== null ? `${num(s.accensioniSettimana)} in settimana` : '',
      num(s.accensioni24h) !== null ? `${num(s.accensioni24h)} nelle ultime 24 ore` : ''].filter(Boolean).join(', ');
    const prova = s.prova === true ? ', un lavoro alla volta' : '';
    const misura = s.misura && num(s.misura.usd) !== null ? `, taratura misurata ${usd(s.misura.usd)} il ${quando(s.misura.atMs)}` : '';
    const reset = num(s.resetAtMs) !== null ? `, resettato il ${quando(s.resetAtMs)}` : '';
    return `- ${unaRiga(a)}: ${usd(s.usdSettimana)} dal ${quando(s.settimanaDaMs)}${p}${resta}${prova}${giorno}${acc ? `, accensioni: ${acc}` : ''}, rinnovo ${quando(s.rinnovoAtMs)}${reset}${misura}${s.fermo ? `, fermo: ${unaRiga(s.fermo)}` : ''}.`;
  });
  if (spesa.freni === 'numeri_assenti') righe.push('Senza riserva di A né tetto di B i crediti non frenano: dosa tu sulla settimana.');
  return righe;
}

// Il contesto piccolo di una sveglia (§ 4) misura sui 27k token veri (#2869.1, dicembre 2026). Il tetto ne lascia il
// doppio: oltre, l'ordine è lungo, e l'alternativa è il contesto intero, che costa di più.
export const PICCOLO_TETTO_TOKEN = 60000;
// La stima della chat, tarata sul contatore di Anthropic (tests/unit/tettiDelContesto.test.mjs).
export const stimaToken = (testo) => globalThis.SN_FILO_CONTESTO.stimaToken(testo);

/**
 * Il contesto piccolo: ruolo, stato coi segnali, taccuino, le schede delle 3, dei lavori nell'ordine nella sua
 * sequenza (#2269, al posto della rosa) e le ferme, i rami dei loro lavori. → { ok, testo, token } | { ok:false, motivo,
 * token }. PURA.
 */
export function testoPiccolo({ ruolo, stato, taccuino, schede, rami = [] }) {
  const posto = new Map(((stato && stato.ordine) || []).map((n, i) => [String(n), i + 1]));
  const rango = (s) => (s.priorita === 3 ? 0 : posto.has(String(s.num)) ? 1 : 2);
  const scelte = (schede || []).filter((s) => !!s && (rango(s) < 2 || !!s.fermo)).sort((a, b) => rango(a) - rango(b)
    || (posto.get(String(a.num)) || 0) - (posto.get(String(b.num)) || 0)
    || Number(String(a.num).split('.')[0]) - Number(String(b.num).split('.')[0]));
  const numeri = new Set(scelte.map((s) => String(s.num)));
  const suoi = (rami || []).filter((r) => (r.feedback || []).some((n) => numeri.has(String(n))));
  const dove = (s) => (posto.has(String(s.num)) ? `[${posto.get(String(s.num))}° nell'ordine] ` : '');
  const parti = [
    ['il ruolo', [String(ruolo || '').trim(), '']],
    ['lo stato coi segnali', ['## Stato', '', ...righeStato(stato), '']],
    ['il taccuino', ['## Taccuino', '', ...testoTaccuino(taccuino), '']],
    [`le ${scelte.length} schede delle 3 e dell'ordine`, [`## Schede a priorità 3, dei lavori nell'ordine e le ferme (${scelte.length} di ${(schede || []).length})`, '',
      ...scelte.map((s) => `${dove(s)}${rigaSchedaServer(s)}`)]],
    ['i rami', ['', `## Rami di questi lavori (${suoi.length} di ${(rami || []).length} in corso)`, '', ...suoi.map(rigaRamo)]],
  ];
  const testo = parti.flatMap(([, righe]) => righe).join('\n');
  const token = stimaToken(testo);
  if (token > PICCOLO_TETTO_TOKEN) {
    // Il consiglio segue la parte che pesa di più: riportare a 1 delle schede non alleggerisce un taccuino lungo.
    const pesi = parti.map(([nome, righe]) => [nome, stimaToken(righe.join('\n'))]).sort((a, b) => b[1] - a[1]);
    const [nome, peso] = pesi[0];
    const rimedio = nome === 'il taccuino' ? 'Riscrivi il taccuino più corto'
      : nome === 'lo stato coi segnali' ? 'Segna letti i segnali che hai già visto (segnali-letti)'
        : nome.startsWith('le ') ? 'Togli dall\'ordine i lavori che oggi non partiranno (ne bastano 2×N pronti)' : 'Leggi il contesto intero';
    return { ok: false, token, motivo: `il contesto piccolo stima ${token} token, il tetto è ${PICCOLO_TETTO_TOKEN}: pesa di più ${nome} (${peso} token). ${rimedio}, o leggi il contesto intero` };
  }
  return { ok: true, testo, token };
}
