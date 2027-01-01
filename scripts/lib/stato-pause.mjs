// Le pause delle voci, i perché dei giri e i segnali nel quadro del manutentore, come li manda il server (#2488, #2770,
// #2995.1). Solo testo, niente chiamate; un testo lungo si accorcia dicendolo. Prove in tests/unit/manutentore.test.mjs.

const unaRiga = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
const DETTAGLIO_PAUSA_MAX = 600;
const ERRORE_CREAZIONE_MAX = 1000;
// Sopra i 20.000 che il server tiene di ogni testo: in una domanda il consiglio sta in fondo. Ferma solo un dettaglio fuori misura.
const SEGNALE_MAX = 30000;

export const istanteIso = (ms) => (Number(ms) > 0 ? new Date(Number(ms)).toISOString() : '?');

/** Il testo su una riga, accorciato a `max` con quanto resta fuori scritto accanto. PURA. */
export function conTetto(v, max) {
  const t = unaRiga(v);
  return t.length > max ? `${t.slice(0, max)}… (altri ${t.length - max} caratteri non mostrati)` : t;
}

/**
 * Le pause in corso di ogni voce e il perché dell'ultimo giro di ognuna (#2488): senza, «in pausa», «niente da fare» e
 * «posti pieni» si confondono. Un server che non le manda lo dice, invece di sembrare «nessuna pausa». PURA.
 */
export function righePause(pause, voci) {
  if (pause === undefined) return ['Pause delle voci: il server non le elenca ancora.'];
  const elenco = Object.entries(pause || {});
  const righe = [`Pause in corso (${pause ? elenco.length : 'stato del pacemaker non letto'}):`];
  for (const [voce, p] of elenco) {
    righe.push(`- ${unaRiga(voce)} fino a ${istanteIso(p && p.finoMs)}, perché ${unaRiga(p && p.perche) || '?'}, `
      + `fallimenti di fila ${Number(p && p.strikes) || 0}${p && p.dettaglio ? `: ${conTetto(p.dettaglio, DETTAGLIO_PAUSA_MAX)}` : ''}`);
    if (p && p.nataMorta && typeof p.nataMorta === 'object') righe.push(...righeSessioniDelGiro(p.nataMorta.sessioni, p.nataMorta));
  }
  const fermo = voci && voci.server && voci.server.fermo;
  if (fermo) righe.push(`Routine server tutte in pausa, ${rigaFermo(fermo)}. Una pausa si toglie con «pausa togli <voce>».`);
  const perche = Object.entries(voci || {}).filter(([, v]) => v && v.perche);
  righe.push(`Ultimo giro per voce: ${perche.map(([voce, v]) => `${unaRiga(voce)} ${unaRiga(v.perche)} dal ${istanteIso(v.percheMs)}`).join('; ') || 'nessuno scritto'}.`);
  for (const [voce, v] of perche) {
    if (v.conto && typeof v.conto === 'object') righe.push(rigaPostiDellaVoce(voce, v.conto, v.contoMs));
    righe.push(...righeStoriaDellaVoce(voce, v.storia, v.storiaTolte));
  }
  return righe;
}

const rigaFermo = (f) => `${Number(f.pronti) || 0} lavori del server pronti (priorità 3: ${Number(f.urgenti) || 0}), riprende ${istanteIso(f.ripresaMs)}`;

/** Il segnale `server_in_pausa` (#2560) a parole: chi aspetta, da quando si riparte, e di ogni voce motivo e colpi. PURA. */
function dettaglioServerInPausa(d) {
  const voci = (Array.isArray(d.voci) ? d.voci : []).filter((v) => v && typeof v === 'object')
    .map((v) => `${unaRiga(v.voce) || '?'} ${unaRiga(v.perche) || '?'}, fallimenti di fila ${Number(v.colpi) || 0}, fino a ${istanteIso(v.finoMs)}`);
  return `${rigaFermo(d)}${voci.length ? `: ${voci.join('; ')}` : ''}`;
}

/**
 * Il segnale `nessun_biglietto` (#3882) a parole: da quando, posti e lavori, e per account cosa è successo alle
 * accensioni. Quelle di un giro partono insieme: un'ora sola col numero. PURA.
 */
function dettaglioNessunBiglietto(d) {
  const n = (x) => (Number.isFinite(Number(x)) && x !== null ? String(Number(x)) : '-');
  const ore = (lista) => {
    const per = new Map();
    for (const ms of Array.isArray(lista) ? lista : []) per.set(ms, (per.get(ms) || 0) + 1);
    return [...per].map(([ms, k]) => `${k > 1 ? `${k} accese` : 'accesa'} ${istanteIso(ms)}`).join('; ');
  };
  const conti = (Array.isArray(d.conti) ? d.conti : []).filter((c) => c && typeof c === 'object').map((c) => {
    const via = Array.isArray(c.inViaggio) ? c.inViaggio : [];
    return `${c.account ? `account ${unaRiga(c.account)}` : 'account sconosciuto'} accese ${n(c.accese)}, arrivate ${n(c.arrivate)}, mai arrivate ${n(c.mancate)}, `
      + `in viaggio ${via.length}${via.length ? ` (${ore(via)})` : ''}`;
  });
  return `nessun biglietto preso da ${n(d.minuti)} minuti (dal ${istanteIso(d.dalMs)}), con ${n(d.liberi)} posti liberi e ${n(d.pronti)} lavori pronti: `
    + `${conti.join('. ') || 'nessuna accensione in questo tempo'}`;
}

const A_PAROLE = { server_in_pausa: dettaglioServerInPausa, nessun_biglietto: dettaglioNessunBiglietto };

/**
 * Le sessioni del giro di una nata morta come le porta la dichiarazione (#2995): una riga per sessione, intera, perché
 * una riga sola tagliata perdeva le ultime. `giro`: `fireMs` e `minuti` dall'accensione, se ci sono. PURA.
 */
export function righeSessioniDelGiro(sessioni, giro = {}) {
  const tutte = (Array.isArray(sessioni) ? sessioni : []).filter((s) => s && typeof s === 'object');
  const quando = [
    Number(giro.fireMs) > 0 ? `accese ${istanteIso(giro.fireMs)}` : '',
    Number.isFinite(Number(giro.minuti)) && giro.minuti !== undefined && giro.minuti !== null ? `lette ${Number(giro.minuti)} min dopo` : '',
  ].filter(Boolean).join(', ');
  return [`  sessioni del giro${quando ? ` (${quando})` : ''}: ${tutte.length || 'nessuna registrata'}`, ...tutte.map(rigaSessione)];
}

function rigaSessione(s) {
  const minuti = (v) => (v !== undefined && v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
  const chi = s.sessione ? `sessione ${unaRiga(s.sessione)}`
    : s.creazione === 'errore' ? `creazione respinta${s.errore ? ` «${conTetto(s.errore, ERRORE_CREAZIONE_MAX)}»` : ''}`
      : s.creazione === 'senza_id' ? 'creazione senza id della sessione' : `creazione ${unaRiga(s.creazione) || '?'}`;
  const pezzi = [
    unaRiga(s.stato) || '?',
    minuti(s.richiestaDopoMin) !== null ? `prima richiesta ${minuti(s.richiestaDopoMin)} min dopo l'accensione` : '',
    minuti(s.bigliettoDopoMin) !== null ? `biglietto ${minuti(s.bigliettoDopoMin)} min dopo` : '',
    s.risposta ? `ultima risposta ${unaRiga(s.risposta)}` : '',
    s.allaDichiarazione ? `alla dichiarazione era ${unaRiga(s.allaDichiarazione)}: avvio lento, non una morta` : '',
  ].filter(Boolean);
  return `  - ${unaRiga(s.voce) || '?'}, ${chi}: ${pezzi.join(', ')}`;
}

/** Un segnale non letto: il dettaglio su una riga, e le sessioni di una nata morta una per riga sotto. PURA. */
export function righeSegnale(x) {
  const d = x && x.dettaglio;
  const sessioni = d && typeof d === 'object' && Array.isArray(d.sessioni) ? d.sessioni : null;
  let resto = d;
  if (sessioni) {
    resto = Object.assign({}, d);
    delete resto.sessioni;
  }
  const aParole = x && d && typeof d === 'object' ? A_PAROLE[x.tipo] : null;
  const testo = aParole ? ` ${conTetto(aParole(d), SEGNALE_MAX)}` : resto && (typeof resto !== 'object' || Object.keys(resto).length) ? ` ${conTetto(JSON.stringify(resto), SEGNALE_MAX)}` : '';
  const crollo = x && x.tipo === 'taratura' && d && d.crollo === true
    ? ['  ATTENZIONE: la taratura è scesa di oltre la metà in una volta. Prima di crederci controlla che la nata morta non sia un avvio lento.'] : [];
  return [`- ${unaRiga(x && x.id)} ${unaRiga(x && x.tipo)} ${x && x.atMs ? new Date(x.atMs).toISOString() : ''}${testo}`, ...crollo,
    ...(sessioni ? righeSessioniDelGiro(sessioni, { minuti: d.minuti }) : [])];
}

/**
 * I numeri che decidono il perché di una voce (#2770), come li scrive il pacemaker: chi tiene un posto, la sessione fra
 * due biglietti, le accensioni in viaggio, N e i posti che lascia. Un numero che manca è un trattino. PURA.
 */
export function rigaPostiDellaVoce(voce, c, contoMs) {
  return `- ${unaRiga(voce)}, i numeri del perché dal ${istanteIso(contoMs)}: ${numeriDelConto(c)}.`;
}

/**
 * I conti dei giri da quando vale il perché (#2774), uno per tratto in cui non sono cambiati: un perché fermo da ore dice
 * cosa teneva i posti in ogni tratto. Quelli usciti oltre il tetto del server si contano. PURA.
 */
export function righeStoriaDellaVoce(voce, storia, tolte = 0) {
  const righe = (Array.isArray(storia) ? storia : []).filter((r) => r && r.conto && typeof r.conto === 'object');
  if (!righe.length) return [];
  const prima = Number(tolte) > 0 ? [`  (${Number(tolte)} tratti più vecchi non tenuti dal server)`] : [];
  return [`- ${unaRiga(voce)}, i conti dei giri da quando vale il perché:`, ...prima,
    ...righe.map((r) => `  - ${istanteIso(r.ms)} → ${istanteIso(r.finoMs)}: ${numeriDelConto(r.conto)}`)];
}

/**
 * Le accensioni mancate mentre l'account funzionava (#3617): non mettono pause e non svegliano, si leggono solo qui. Un
 * server che non le manda lo dice. PURA.
 */
export function righeMancate(mancate) {
  if (mancate === undefined) return ['Accensioni mancate con l\'account che funziona: il server non le elenca ancora.'];
  if (!Array.isArray(mancate)) return ['Accensioni mancate con l\'account che funziona: non lette.'];
  return [`Accensioni mancate con l'account che funziona, ultimi due giorni (nessuna pausa): ${mancate.length}`,
    ...mancate.flatMap((m) => [`- ${unaRiga(m && m.voce) || '?'}`, ...righeSessioniDelGiro(m && m.sessioni, m || {})])];
}

/**
 * L'ultimo giro del pacemaker (#3919): cominciato e finito quando, e il passo in cui si è fermato. Un giro caduto non
 * scrive altro: senza questa riga il buco si scopriva contando i biglietti che mancano. PURA.
 */
export function rigaGiro(giro) {
  if (giro === undefined) return 'Giro del pacemaker: il server non lo segna ancora.';
  if (!giro || typeof giro !== 'object' || giro.nonLetto) return 'Giro del pacemaker: non letto.';
  if (giro.quale === 'mai') return 'Giro del pacemaker: nessuno segnato finora.';
  const fermo = (g) => `al passo «${unaRiga(g.passo) || 'avvio'}» (dalle ${istanteIso(g.passoMs)})`;
  const finito = Number(giro.finitoMs) > 0 ? istanteIso(giro.finitoMs) : 'mai';
  const adesso = giro.quale === 'finito' ? `finito ${finito}`
    : `${giro.quale === 'in_corso' ? 'in corso' : 'NON FINITO, fermo'} ${fermo(giro)}; ultimo giro finito: ${finito}`;
  const u = giro.ultimoInterrotto;
  return `Giro del pacemaker: ultimo cominciato ${istanteIso(giro.iniziatoMs)}, ${adesso}.`
    + `${u ? ` Prima, un giro delle ${istanteIso(u.iniziatoMs)} non è finito: fermo ${fermo(u)}.` : ''}`;
}

/**
 * I tempi d'avvio della settimana per voce, dall'accensione alla prima richiesta del biglietto, contro la soglia
 * della nata morta (#3368): un massimo vicino alla soglia è la soglia da rialzare. Un server che non li manda lo dice. PURA.
 */
export function righeAvvii(avvii) {
  if (avvii === undefined) return ['Tempi d\'avvio: il server non li misura ancora.'];
  if (!avvii || typeof avvii !== 'object' || avvii.nonLetti) return ['Tempi d\'avvio: non letti.'];
  const min = (x) => (x === null || x === undefined || !Number.isFinite(Number(x)) ? '-' : `${Number(x)} min`);
  const conti = (v) => `accese ${Number(v && v.accese) || 0}, arrivate ${Number(v && v.arrivate) || 0}, `
    + `mediana ${min(v && v.mediana)}, massimo ${min(v && v.massimo)}, oltre la soglia ${Number(v && v.oltreSoglia) || 0}`;
  const voci = Object.entries(avvii.voci || {});
  const insieme = Array.isArray(avvii.insieme) ? avvii.insieme.filter((f) => f && typeof f === 'object') : [];
  const quante = (f) => (f.a === null || f.a === undefined ? `da ${Number(f.da) || '-'} in su` : `da ${Number(f.da) || '-'} a ${Number(f.a) || '-'}`);
  return [`Tempi d'avvio negli ultimi ${Number(avvii.giorni) || '-'} giorni, dall'accensione alla prima richiesta del biglietto (soglia della nata morta ${min(avvii.sogliaMin)}):`,
    ...(voci.length ? voci.map(([k, v]) => `- ${unaRiga(k)}: ${conti(v)}`) : ['- nessuna accensione registrata']),
    ...(insieme.length ? ['Gli stessi, per quante sessioni ha acceso il giro (#4034):',
      ...insieme.map((f) => `- ${quante(f)}, giri ${Number(f.giri) || 0}: ${conti(f)}, respinte per troppe richieste al minuto ${Number(f.respinte) || 0}`)] : []),
  ];
}

/**
 * I biglietti dell'ultima ora nati e mai aperti, per voce (#3894): un numero sopra zero è una risposta persa per strada o
 * una sessione morta appena nata. PURA.
 */
export function righeBiglietti(b) {
  if (b === undefined) return ['Biglietti dell\'ultima ora: il server non li conta ancora.'];
  if (!b || typeof b !== 'object' || b.nonLetti) return ['Biglietti dell\'ultima ora: non letti.'];
  const n = (x) => (x === null || x === undefined || !Number.isFinite(Number(x)) ? '-' : String(Number(x)));
  const voci = Object.entries(b.voci || {});
  return ['Biglietti dell\'ultima ora, per voce:',
    ...(voci.length ? voci.map(([k, v]) => `- ${unaRiga(k)}: nati ${n(v && v.nati)}, mai aperti ${n(v && v.maiAperti)}`)
      : ['- nessun biglietto'])];
}

function numeriDelConto(c) {
  const n = (x) => (Number.isFinite(Number(x)) && x !== null && x !== '' ? String(Number(x)) : '-');
  // Nella storia chi tiene un posto è già una riga senza battito (percheDelleVoci.contoDellaStoria).
  const chi = (Array.isArray(c.chi) ? c.chi : []).map((l) => (typeof l === 'string' ? unaRiga(l)
    : `${unaRiga(l && (l.numero || l.risorsa)) || '?'}${l && l.ruolo ? ` ${unaRiga(l.ruolo)}` : ''}, battito ${istanteIso(l && l.battitoMs)}`));
  const attese = (Array.isArray(c.attese) ? c.attese : []).map((a) => `${unaRiga(a && a.account) || '?'}${a && a.voce ? ` ${unaRiga(a.voce)}` : ''}${a && a.numero ? ` #${unaRiga(a.numero).replace(/^#/, '')}` : ''} accesa ${istanteIso(a && a.ms)}`);
  const elenco = (xs) => (xs.length ? ` (${xs.join('; ')})` : '');
  const sonda = (Array.isArray(c.sonda) ? c.sonda : []).map((a) => `${unaRiga(a && a.account) || '?'} accesa ${istanteIso(a && a.ms)}`);
  const suoi = c.suoi && typeof c.suoi === 'object' ? c.suoi : null;
  return `al lavoro ${n(c.alLavoro)}${elenco(chi)}; `
    + `fra due biglietti ${n(c.traBiglietti)}${Number(c.traBiglietti) ? ` (rilascio ${istanteIso(c.rilascioMs)})` : ''}; in viaggio ${n(c.inViaggio)}${elenco(attese)}; `
    + `N ${n(c.n)}, posti di N ${n(c.postiN)} (priorità 3 pronte ${n(c.urgenti)}, passano N al lavoro o in viaggio ${n(c.urgentiVive)})`
    + `${c.postiNormali !== undefined ? `, la normale ne prende ${n(c.postiNormali)}` : ''}; tetto ${n(c.tetto)}`
    + `${suoi ? `; suo tetto ${n(suoi.tetto)}, sue al lavoro ${n(suoi.alLavoro)}, sue in viaggio ${n(suoi.inViaggio)}` : ''}`
    + `${sonda.length ? `; aspetta il segno di vita di ${sonda.join('; ')}` : ''}`
    + `${Number(c.oltre) ? `; altre ${n(c.oltre)} non elencate` : ''}`;
}
