// Chiavi, password, codici e numeri di carta scritti in un campo non partono verso i modelli del correttore (#1446): al
// loro posto va un segnaposto e il resto si controlla lo stesso. Le forme le riconoscono guardianoStatico.js, urlExfil.js
// e riservatiNelTesto.js (quelle scritte a mano, le stesse del pavimento). Prove: tests/unit/correttoreRiservati.test.mjs.
'use strict';

const SEGNAPOSTO = '[dato riservato]';
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const GRUPPI_DI_CARTA = /(?<![\p{L}\p{N}])\d{4}(?: \d{4})+(?![\p{L}\p{N}])/gu;
// Le parole che fanno di un numero a gruppi una data: «arrivato il 4-8-2021», «entro il …», «since 12/03/2024».
const DATA_DAVANTI = /^(?:il|l['’]|nel|dal|del|al|entro|dopo|fino|since|on|from|until|before|after|by)$/u;
const MESE = '(?:gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre|january|february|march|april|may|june|july|august|september|october|november|december)';
const DATA_INTERA = new RegExp(`(?:^|\\s)(?:(?:il|al|dal|del|entro|on|since|until|before|l['’])\\s*(?:il\\s+)?\\d{1,2}°?\\s+${MESE}|(?:a|da|di|in|entro|fino\\s+a)\\s+${MESE}|(?:fino\\s+al|entro\\s+il))$`, 'u');
// Il testo sopra il campo che si legge: la domanda a cui il campo risponde sta lì (riservatiNelTesto.js, richiestaAperta).
const SOPRA_MAX = 1500;

const RT = () => globalThis.SN_RISERVATI_TESTO || require('../../shared/riservatiNelTesto.js');
const PAV = () => globalThis.SN_PAVIMENTO || require('../../shared/pavimento.js');

// Com'è la password, non qual è («scade», «è sbagliata»): l'elenco è del pavimento (SPIEGA), uno per frasi e celle; quando,
// di riservatiNelTesto.js.
const STATO = { test: (w) => PAV().SPIEGA.discorso.test(w) };
const QUANDO = { test: (w) => RT().QUANDO.test(w) };
const GUARDIANO = () => globalThis.SN_GUARDIANO_STATICO || (require('../../shared/guardianoStatico.js'), globalThis.SN_GUARDIANO_STATICO);
// I verbi di cambio («aggiornata», «rimasta», «became») sono quelli del guardiano, un elenco solo (#1403.67).
let cambio = null;
const CAMBIO = () => cambio || (cambio = ((G) => new RegExp(`^(?:${G.CAMBI}|${G.PARTICIPI}|${G.PASSATI})$`, 'iu'))(GUARDIANO()));
let copula = null;
const COPULA = () => copula || (copula = ((G) => new RegExp(`^(?:${G.PARTICIPI}|${G.PASSATI})$`, 'iu'))(GUARDIANO()));
let avverbio = null;
const AVVERBIO = () => avverbio || (avverbio = ((G) => new RegExp(`^(?:${G.AVVERBIO}|${G.AVVERBI})$`, 'iu'))(GUARDIANO()));
let proprieta = null;
// Le proprietà della password, non il valore: «password manager», «Password: lunghezza» (guardiano e pavimento).
// COMPOSTO, le sole parole che fanno col nome un nome nuovo («password reset»): dopo di loro non c'è il valore.
// «field» solo qui: per il guardiano «Password field: …» è ancora un'etichetta.
const COMPOSTO = (w) => (proprieta || (proprieta = new RegExp(`^(?:${GUARDIANO().PROPRIETA_PASSWORD}|fields?)$`, 'iu'))).test(w);
const PROPRIETA = (w) => COMPOSTO(w) || !!(PAV().SPIEGA && PAV().SPIEGA.proprieta && PAV().SPIEGA.proprieta.test(w));
// Dove sta («sul retro del router», «nel portachiavi») e di chi è («del conto», «dell'email»): una parola sola dopo,
// così «sul retro gattonero» lascia fuori il valore. «in», «a», «con» no: «cambiata in gattonero» lo presenta.
const LUOGO = /^(?:sul|sullo|sulla|sui|sugli|sulle|su|nel|nello|nella|nei|negli|nelle|dal|dallo|dalla|dai|dagli|dalle|sotto|sopra|dietro|dentro|presso|per|for|ogni|on|under|behind|inside|near|every)$/;
const DI = /^(?:del|dello|della|dei|degli|delle|di|of)$/;
const DETERMINA = /^(?:il|lo|la|i|gli|le|un|uno|una|ogni|tutti|tutte|mio|mia|tuo|tua|suo|sua|quest[oaie]|quel|quell[oaie]|quei|quegli|the|an?|my|your|each|this|these|those)$/;
const APOSTROFATA = /^(?:dell|nell|sull|dall|all|l)['’]\p{L}+$/u;
const pulita = (w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');

// Una stagione, una festa o una parte del giorno dicono quando solo dopo una preposizione, un articolo o un altro tempo («a
// Natale», «this summer», «domani mattina»): nude al posto del valore sono la password («password primavera»).
const STAGIONE = /^(?:mattin[ao]|mattinata|pomeriggio|sera|serata|notte|morning|afternoon|evening|night|natale|pasqua|capodanno|ferragosto|carnevale|estate|inverno|primavera|autunno|christmas|easter|summer|winter|spring|autumn)$/u;
const stagioneNuda = (p, i) => STAGIONE.test(p[i])
  && (i === 0 || RT().PRESENTA_DATO.has(p[i - 1]) || RT().DI_COSA_PAROLA.test(p[i - 1]) || RT().DUBBIO.test(p[i - 1]));

// Una parola che spiega copre solo sé stessa, non il valore accanto («è gattonero ma scade a giugno»); le vicine le
// copre solo un luogo o il nome di chi è la password, per una parola. Una data da sola dopo l'annuncio è il valore.
const coperteDi = new WeakMap();
function coperte(parole) {
  if (coperteDi.has(parole)) return coperteDi.get(parole);
  const S = PAV().SPIEGA;
  const presenta = RT().PRESENTA_DATO;
  const p = parole.map((w) => pulita(w).toLowerCase());
  const annuncio = (i) => presenta.has(p[i]) || (i > 0 && /[:=：]$/.test(parole[i - 1]));
  const out = p.map(() => false);
  // Dopo `i`, saltati gli articoli, una parola: con «di …» dietro, anche quella («sul retro del router»).
  const copriFrase = (i) => {
    let j = i + 1;
    for (;;) {
      while (j < p.length && DETERMINA.test(p[j])) out[j++] = true;
      if (j >= p.length || annuncio(j)) return j;
      out[j++] = true;
      if (j < p.length && DI.test(p[j]) && !annuncio(j)) { out[j++] = true; continue; }
      return j;
    }
  };
  const pezzoDi = [];
  const lunghezza = new Map();
  for (let i = 0, da = null; i < p.length; i++) {
    if (presenta.has(p[i])) { da = i + 1; continue; }
    if (annuncio(i)) da = i;
    pezzoDi[i] = da;
    if (da !== null) lunghezza.set(da, (lunghezza.get(da) || 0) + 1);
  }
  let catena = 0;
  for (let i = 0; i < p.length; i++) {
    if (presenta.has(p[i])) { out[i] = true; catena = -1; continue; }
    if (annuncio(i)) catena = -1;
    const w = p[i];
    const sola = pezzoDi[i] !== null && lunghezza.get(pezzoDi[i]) === 1;
    if (STATO.test(w) || CAMBIO().test(w) || S.descrive.test(w) || S.nonValore.test(w) || S.interruttore.test(parole[i].replace(/[.,;:]+$/, ''))
      || (!sola && ((QUANDO.test(w) && !stagioneNuda(p, i)) || S.numero.test(w) || S.tempo.test(w) || S.misura.test(w)))) out[i] = true;
    if (APOSTROFATA.test(w) && (i === catena || !/^l['’]/.test(w))) { out[i] = true; if (i === catena) catena = i + 1; continue; }
    if (LUOGO.test(w) || (DI.test(w) && (i === catena || (i > 0 && S && S.descrive.test(p[i - 1]))))) {
      out[i] = true;
      const fine = copriFrase(i);
      if (i === catena) catena = fine;
      i = fine - 1;
    }
  }
  coperteDi.set(parole, out);
  return out;
}

// Il posto del valore (#2696): una parola di sole lettere dopo il nome è la password solo dopo un annuncio, l'«in» di un
// cambio o dopo il nome e di cosa è («password wifi gattonero»); altrove è il discorso. Di cosa è: riservatiNelTesto.js.
const DI_COSA = { test: (w) => RT().DI_COSA_PAROLA.test(w) };
const INTERCALARE = { test: (w) => RT().INTERCALARE.test(w) };
const SIMILE = /^(?:simil[ei]|ugual[ei]|identic[aoie]|similar|equal|identical)$/u;
const VERSO = /^(?:in|a|con|to|into|en|zu|auf|à|por|with)$/u;
// Dopo «in» o «to» un modo o un insieme, non il valore: «in fretta», «in tutti i siti», «to something stronger».
// Anche un luogo o un momento: «in ufficio», «in mattinata».
const MODO = /^(?:fretta|furia|tempo|ritardo|anticipo|automatico|modo|maniera|segreto|chiaro|silenzio|sicurezza|successo|cura|calma|attenzione|tutt[ie]|ogni|entrambi|qualche|qualcosa|ufficio|casa|macchina|treno|viaggio|vacanza|pausa|mattinata|giornata|serata|nottata|settimana|something|anything|everything|all|every|both|each)$/u;
// Un verbo all'infinito dopo un modale («deve restare», «dovrebbe bastare») e un participio dopo l'ausiliare del passivo
// («viene rifiutata», «va recuperata», «was leaked») sono il discorso; «deve essere» e «è» restano annunci.
let modale = null;
const MODALE = { test: (w) => (modale || (modale = new RegExp(`^(?:${GUARDIANO().MODALI})$`, 'iu'))).test(w) };
const INFINITO = /^\p{L}{2,}(?:are|ere|ire)$/u;
const PASSIVO = /^(?:viene|vengono|verrà|veniva|va|vanno|andrà|stat[aoie]|was|were|been|got|gets|getting|being)$/u;
const PARTICIPIO_IRREGOLARE = /^(?:scelt|mess|pres|pers|tolt|rimoss|decis|trasmess|lett|rott|chius|vist|espost|spes|compres|scopert)[aoie]$/u;
const PARTICIPIO = /^(?:\p{L}{2,}(?:at|it|ut)[aoie]|\p{L}{3,}ed)$/u;
// Il codice: dopo «=» la parola chiave di un'espressione (l'elenco del pavimento), e un confronto non assegna niente.
const PAROLA_DI_CODICE = { test: (w) => PAV().SPIEGA.chiave.test(w) };
const CONFRONTO = /^(?:[!=]==?|<=?|>=?)$/u;
// Il nome della password ripetuto non è il valore («prompt('Scrivi la password')»), salvo subito dopo l'annuncio. I nomi
// sono quelli del titolo dei passi (pavimento.js), più il pin.
let unNome = null;
const UN_NOME = { test: (w) => (unNome || (unNome = new RegExp(`^(?:${PAV().NOME_DEL_TITOLO}|pin)$`, 'iu'))).test(w) };
const ARTICOLO_PRIMA = /(?:^|[\s'’])(?:la|mia|tua|sua|nostra|vostra|questa|nuova|vecchia|my|your|the|new|old|come|as)\s*$/u;
// Le parole che chiudono la frase dopo il valore: l'elenco della lettura degli indirizzi (urlExfil.js).
const IN_CODA = { test: (w) => (globalThis.SN_URL_EXFIL || (require('../../shared/urlExfil.js'), globalThis.SN_URL_EXFIL)).IN_CODA.test(w) };
// Gli avverbi di modo e di tempo che chiudono la frase: «va reimpostata subito».
const DI_MODO = /^(?:purtroppo|below|above|twice|again|already|subito|presto|tardi|spesso|insieme|davvero|ormai|appena|ovunque|dappertutto|soon|later|immediately|together|anymore|anyway|everywhere|anywhere|anyone|everyone|nobody|nessuno|qual[ei]|which|online|offline|possible|possibile|\p{L}{4,}mente|\p{L}{4,}ly)$/u;
// La fila del valore dopo l'annuncio finisce a una congiunzione o a una subordinata: «è gattonero e poi entra». Lo stesso
// elenco chiude il valore nella risposta (riservatiNelTesto.js).
const FERMA = { test: (w) => RT().FERMA.test(w) };
const DUBBIO = { test: (w) => RT().DUBBIO.test(w) };
// «at least eight», «almeno otto»: una misura dopo l'annuncio, non il valore.
const ALMENO = /^(?:at|least|most|almeno|massimo|minimo)$/u;
// Il codice: una riga che comincia con una parola chiave, finisce col punto e virgola o confronta. Lì il valore è solo
// fra virgolette; il resto sono nomi di variabili e chiamate.
// La forma senza la parola chiave in testa vale solo senza le parole di una frase: «la password (quella nuova) è
// Gattonero77;» è italiano. Un nome con lettere e cifre è una password anche lì («password = Gattonero77;»).
const CODICE_IN_TESTA = /^\s*(?:(?:const|let|var)\s+[\p{L}_$][\p{L}\p{N}_$]*\s*=|def\s|(?:select|update|insert|delete)\s[^\n]*(?:\sset\s|\sfrom\s|\sinto\s|\swhere\s))/iu;
const FORMA_DI_CODICE = /[=(][^\n]*;\s*$|!==?|===?|[\p{L}\p{N}_$]\([^)]*\)\s*(?:[;,.){]|$)|^\s*(?:if|while|for|elif)\s*\(/iu;
const CAMPO_COL_TIPO = /^\s*[\p{L}_$][\p{L}\p{N}_$]*\??:\s*(\p{L}+(?:\[\])?)\s*[;,]\s*$/u;
const haIlTipo = (riga) => { const m = CAMPO_COL_TIPO.exec(riga); return !!m && PAV().SPIEGA.tipo.test(m[1]); };
const PROSA = /(?<![\p{L}\p{N}_$.])(?:è|la|il|lo|gli|le|di|del|della|dei|che|poi|ciao|non|per|con|una|uno|un|the|your|my|this)(?![\p{L}\p{N}_$])/iu;
const RIGA_DI_CODICE = { test: (s) => CODICE_IN_TESTA.test(s) || haIlTipo(s) || (FORMA_DI_CODICE.test(s) && !PROSA.test(s.replace(/"[^"\n]*"|'[^'\n]*'|`[^`\n]*`/g, '""'))) };
// Anche in una riga così il valore è la password dove lo dice il pavimento, che distingue già l'assegnazione da una
// chiamata, una proprietà o un tipo («Password=mioCane;»), o dove segue il nome con un solo spazio, che nel codice non
// lega niente: «Accesso (utente mario, password gattonero);».
const NEL_CODICE_DOPO_IL_NOME = /^(?:like|from|where|else|then|instanceof|values|desc|with|into)$/u;
const attaccataAlNome = (w) => !PAV().SPIEGA.tipo.test(w) && !PAROLA_DI_CODICE.test(w) && !FERMA.test(w) && !NEL_CODICE_DOPO_IL_NOME.test(w);
const righeLette = new Map();
function diceLaPassword(riga, valore) {
  const v = valore.toLowerCase();
  if (righeLette.size > 200) righeLette.clear();
  if (!righeLette.has(riga)) {
    let valori = [];
    try { valori = PAV().trova(riga).map((x) => String(x.valore).toLowerCase()); } catch (_) {}
    righeLette.set(riga, new Set(valori));
  }
  return righeLette.get(riga).has(v)
    || (attaccataAlNome(v) && new RegExp(`${PAV().NOME_DEL_TITOLO}[ \\t]+${esc(v)}(?![\\p{L}\\p{N}_$.(\\[]|\\s*=)`, 'iu').test(riga));
}
const UN_IDENTIFICATORE = (v) => /^[\p{L}_$][\p{L}\p{N}_$.]*\(?$/u.test(v) && !(/\p{L}/u.test(v) && /\d/.test(v));
// Il nome con davanti un altro nome e «delle» è un argomento, non una password: «il gestore delle password è Bitwarden».
const DI_PIU = /(?:^|\s)(\p{L}{3,})\s+(?:delle|dei|degli|of)\s*$/u;
const UNA_DI = /^(?:una|uno|alcune|alcuni|due|tre|tutte|tutti|one|some|all|each|both|either|neither)$/u;
// Il nome oggetto di un infinito in testa alla frase: «cambiare la password spesso è utile» dice dell'azione.
const AZIONE_IN_TESTA = /^\s*\p{L}{3,}(?:are|ere|ire)\s+(?:(?:la|il|lo|le|una|un|tua|mia|sua|your|the|a)\s+)?$/u;
// Un verbo inglese al passato subito dopo il nome: «my password stopped working».
const PASSATO_INGLESE = /^\p{L}{3,}[^e\P{L}]ed$/u;
const COLORE = /^(?:(?:giall|ross|ner|bianc|azzurr|grig)(?:[oaie]|h[ei]|i[oae])|blu|verd[ei]|rosa|viola|yellow|red|blue|green|black|white|pink)$/u;
const CLITICO = /^(?:la|lo|le|li|mi|ti|ci|vi|si|me|te|ce|se|ne)$/u;
const NEGA = /^(?:non|not|never|mai|nemmeno|neanche|neppure)$/u;
// Com'è la password prima del valore: «la password predefinita giraffa», «la password solita giraffa».
const COM_E = /^(?:\p{L}{2,}(?:at|it|ut)[aoie]|original[ei]|ver[aoie]|esatt[aoie]|complet[aoie]|scelt[aoie]|standard|solit[aoie]|giust[aoie]|precis[aoie]|definitiv[aoie]|ufficial[ei]|stess[aoie]|tutt[aoie]|minuscol[aoie]|maiuscol[aoie])$/u;
// Il verbo che mette o dice la password ripresa dal pronome: «la password la metto giraffa», «te la cambio in giraffa».
const METTE = /^(?:mett|scriv|impost|dic|facci|fai|fa|lasc|digit|inser)\p{L}{0,5}$/u;
const METTE_IN = /^(?:ri)?(?:camb|impost|sett|modific|aggiorn|mett)\p{L}{0,5}$/u;
const PREPOSIZIONE = /^(?:da|dal|dallo|dalla|dai|dagli|dalle|a|al|allo|alla|ai|agli|alle|in|su|secondo|tramite|mediante|senza|tranne|by|from|for|at|on|via|without|according)$/u;
const ORDINALE = /^(?:(?:prim|second|terz|ultim|prossim)[aoie]|first|second|third|last|next)$/u;
// Un comando prima della parola la fa oggetto del comando: «premi invio», «press enter».
const COMANDO = /^(?:premi|clicca|tocca|apri|vai|click|press|tap|open|hit)$/u;
const TRA_DUE = (w) => AVVERBIO().test(w) || DUBBIO.test(w) || /^(?:poi|then)$/u.test(w);
// Una seconda password dopo «o», «anzi», una barra, o dopo «e» in fondo alla frase: «giraffa o leone», «sono giraffa e
// leone». Una parola del discorso dopo un valore non chiude il posto del valore (#2776 giro 4).
const UNISCE = /^(?:e|ed|and)$/u;
function secondoValore(parole, p, k, posto) {
  let c = k - 1;
  while (c > 0 && TRA_DUE(p[c])) c--;
  if (c < 1) return false;
  const chiude = (i) => inFondo(p, i) || LUOGO.test(p[i + 1] || '') || DI.test(p[i + 1] || '') || /[,;.!?)]$/u.test(parole[i]) || /^\(/u.test(parole[i + 1] || '');
  // «gattonero e micetto e topolino»: la fila chiude dove chiude il suo ultimo valore.
  let u = k;
  while (UNISCE.test(p[u + 1] || '') && p[u + 2] && !coperte(parole)[u + 2]) u += 2;
  const lega = parole[c] === '/' || RT().ALTERNATIVA.test(p[c]) || (UNISCE.test(p[c]) && (chiude(u) || sconosciuta(p[k])));
  if (!lega || STATO.test(p[k]) || FERMA.test(p[k]) || DUBBIO.test(p[k]) || DETERMINA.test(p[k]) || NEGA.test(p[k])) return false;
  const eIlValore = (v) => v >= 0 && !!p[v] && !coperte(parole)[v] && !fuoriPosto(parole, v, posto);
  if (eIlValore(c - 1)) return true;
  // Il primo può dire di cosa è («gattonero per il pc e micetto …», «gattonero (pc) e …»): si salta quel complemento solo.
  let v = c - 1;
  if (/^\(.*\)$/u.test(parole[v] || '')) return eIlValore(v - 1);
  v -= 1;
  while (v > 0 && DETERMINA.test(p[v])) v--;
  return (LUOGO.test(p[v] || '') || DI.test(p[v] || '')) && eIlValore(v - 1);
}
function fuoriPosto(parole, k, { nome = '', prima = '' } = {}) {
  const S = PAV().SPIEGA;
  const p = parole.map((w) => pulita(w).toLowerCase());
  const w = p[k];
  if (PROPRIETA(w) || S.titoloDiRequisito(p.filter(Boolean))) return true;
  // «getPassword();»: una chiamata nel codice, con la forma del pavimento.
  if (parole[k].includes('(') && S.codice.test(parole[k].replace(/[;,]+$/, ''))) return true;
  const riga = `${prima}${nome} ${parole.join(' ')}`;
  if (RIGA_DI_CODICE.test(riga) && !/^['"`]/u.test(parole[k]) && UN_IDENTIFICATORE(w) && !(k === 0 && attaccataAlNome(w))) return true;
  // «il mio password manager è Bitwarden»: col nome composto il resto è il discorso, anche dopo un annuncio; la parola
  // subito dopo il composto sta al posto del valore come dopo il nome («password manager gattonero»).
  if (k > 1 && COMPOSTO(p[0])) return true;
  if (k === 1 && COMPOSTO(p[0])) return !seguitoDiValore(parole, p, k);
  // «senza password nessuno entra», «nessuna password corrisponde»: di una password che non c'è non si dice il valore.
  if (/(?:^|\s)(?:senza|without|nessuna|no|quale|quante)(?:\s+(?:la|una|the|a))?\s*$/u.test(prima) && !p.slice(0, k).some((x) => RT().PRESENTA_DATO.has(x))) return true;
  if (k > 1 && p[k - 1] === 'to' && /^(?:required|needed)$/u.test(p[k - 2])) return true;
  // «con la mia ragazza», «with my sister»: con chi, non qual è.
  if (k > 1 && !p.slice(0, k).some((x) => RT().PRESENTA_DATO.has(x)) && /(?:^| )(?:con|with)(?: (?:il|lo|la|i|gli|le|un|una|mi[aoe]|tu[aoe]|su[aoe]|my|your|the|his|her))+$/u.test(p.slice(0, k).join(' '))) return true;
  if (k === 1 && p[0] === 'to' && /(?:enter|type|insert|input|need|want|requires?)\s+(?:\S+\s+)?$/u.test(prima)) return true;
  const piu = DI_PIU.exec(prima);
  if (piu && !UNA_DI.test(piu[1].toLowerCase())) return true;
  if (/^[:=：]/.test(parole[k])) return false;
  // «… e quella del pc merlino»: dopo la congiunzione il pronome riprende il nome, e la frase riparte da lì.
  for (let q = k - 1; q > 0; q--) {
    if (/^(?:quell[ao]|that)$/u.test(p[q]) && FERMA.test(p[q - 1])) return fuoriPosto(parole.slice(q + 1), k - q - 1, { nome, prima: '' });
  }
  if (secondoValore(parole, p, k, { nome, prima })) return false;
  let r = 0;
  while (r < k && CLITICO.test(p[r])) r++;
  // Il pronome che riprende la password, non chi riceve: «mi dice errore» è il discorso.
  if (r > 0 && r < k && p.slice(0, r).some((x) => /^(?:la|lo|le|li)$/u.test(x)) && ((k === r + 1 && METTE.test(p[r])) || (k <= r + 2 && METTE_IN.test(p[r]) && (k === r + 1 || VERSO.test(p[r + 1]))))) {
    return MODO.test(w) || DETERMINA.test(w) || DI_MODO.test(w) || FERMA.test(w) || DUBBIO.test(w) || NEGA.test(w) || QUANDO.test(w) || STATO.test(w);
  }
  const cambiata = (i) => p.slice(0, i).some((x) => CAMBIO().test(x))
    || prima.split(/\s+/).some((x) => CAMBIO().test(pulita(x).toLowerCase()) || METTE_IN.test(pulita(x).toLowerCase()));
  // «insieme a Marta», «grazie a Luca»: la «a» è dell'avverbio, non del cambio.
  if (k > 1 && p[k - 1] === 'a' && /^(?:insieme|grazie|davanti|vicino|accanto|intorno|oltre)$/u.test(p[k - 2])) return true;
  if (k > 0 && VERSO.test(p[k - 1]) && cambiata(k - 1)) return MODO.test(w) || DETERMINA.test(w) || DI_MODO.test(w);
  // Dopo una preposizione viene il complemento, non il valore: «alla segreteria», «da Impostazioni», «in chiaro», «by the
  // admin». Salvo la vecchia di un cambio, «da gattonero a micetto».
  for (let i = k - 1; i >= 0; i--) {
    if (RT().PRESENTA_DATO.has(p[i]) || COPULA().test(p[i]) || /[:=：]$/.test(parole[i])) break;
    if (!PREPOSIZIONE.test(p[i])) continue;
    // Il complemento è una parola, con gli articoli davanti: dopo «da oggi» può venire il valore.
    let fine = i + 1;
    while (fine < k && (S.numero.test(p[fine]) || ORDINALE.test(p[fine]) || (nota(w) && lessico && lessico.descrive(p[fine])) || DETERMINA.test(p[fine]) || /^(?:nessun[oa]?|qualche|alcun[oa]?)$/u.test(p[fine]))) fine++;
    if (k > fine) continue;
    const vecchia = /^(?:da|from)$/u.test(p[i]) && i === k - 1 && cambiata(i) && p.slice(k + 1).some((x) => VERSO.test(x));
    // «simile a gattonero» in fondo è il paragone col valore (sotto, dopo l'annuncio).
    const paragone = i > 0 && SIMILE.test(p[i - 1]) && inFondo(p, k);
    if (!vecchia && !paragone) return true;
  }
  // «secondo il sito», «senza spazi»: la preposizione non è il valore.
  if (PREPOSIZIONE.test(w) && !(w === 'secondo' && inFondo(p, k))) return true;
  if (k > 0 && MODALE.test(p[k - 1]) && INFINITO.test(w) && !/^(?:essere|diventare)$/u.test(w)) return true;
  if (k > 0 && PASSIVO.test(p[k - 1]) && (PARTICIPIO.test(w) || PARTICIPIO_IRREGOLARE.test(w))) return true;
  if (k > 0 && /^(?:keeps?|kept|stops?|stopped|starts?|started)$/u.test(p[k - 1]) && /ing$/u.test(w)) return true;
  // Il verbo di cambio presenta il valore con «in» o «to» (sopra); da solo solo quello che fa da «è» («diventata …»).
  // Una proprietà non annuncia: «il password reset non arriva». La «e» davanti a un articolo lega, non presenta: «la
  // password e la mail».
  const annuncio = (i) => !COMPOSTO(p[i]) && !(p[i] === 'e' && DETERMINA.test(p[i + 1] || ''))
    && (RT().PRESENTA_DATO.has(p[i]) || COPULA().test(p[i]) || DUBBIO.test(p[i]) || /[:=：]$/.test(parole[i]));
  let a = k - 1;
  while (a >= 0 && !annuncio(a)) a--;
  if (UN_NOME.test(w) && a !== k - 1) return true;
  // «password === confirmPassword» confronta due variabili; «=== 'gattonero'» scrive il valore nel codice.
  if (a >= 0 && CONFRONTO.test(parole[a]) && /pass|pwd/u.test(w) && !/^['"`]/u.test(parole[k])) return true;
  if (a >= 0 && /[:=]$/.test(parole[a]) && PAROLA_DI_CODICE.test(w)) return true;
  if (a >= 0) {
    if (AZIONE_IN_TESTA.test(prima)) return true;
    // «è attaccata al frigo», «è scritta sul retro»: un participio col suo complemento dice dov'è, non qual è.
    const poi = p[k + 1] || '';
    if (k === a + 1 && (/^\p{L}{2,}(?:at|it|ut)[aoie]$/u.test(w) || PARTICIPIO_IRREGOLARE.test(w) || DESCRIVE_DA_SOLA.test(w))
      && (PREPOSIZIONE.test(poi) || LUOGO.test(poi) || QUANDO.test(poi) || S.tempo.test(poi) || (a > 0 && CLITICO.test(p[a - 1])))) return true;
    // «la password: quando l'hai cambiata?»
    if (k === a + 1 && (FERMA.test(w) || RIPRENDE.test(w)) && !inFondo(p, k)) return true;
    // «non è mai arrivata», «is not accepted»: il participio negato dice com'è.
    if (PARTICIPIO.test(w) && p.slice(0, k).some((x) => NEGA.test(x)) && p.slice(a + 1, k).every((x) => NEGA.test(x) || AVVERBIO().test(x))) return true;
    // «è rimasta invariata»: dopo un verbo di stato l'aggettivo dice com'è; dopo «è» può essere la password.
    if (k === a + 1 && COPULA().test(p[a]) && !RT().PRESENTA_DATO.has(p[a]) && aggettivo(w)) return true;
    if (/^(?:(?:nostr|vostr)[aoie]|mine|yours|ours|hers|theirs)$/u.test(w)) return true;
    // «sul post-it giallo»: il colore è del luogo.
    if (COLORE.test(w) && k - 2 > a && LUOGO.test(p[k - 2])) return true;
    // «aggiornata correttamente»: un avverbio di modo, salvo subito dopo i due punti.
    if (DI_MODO.test(w) && !/[:=：]$/.test(parole[a])) return true;
    // «è qualcosa come gattonero», «è simile a gattonero»: in fondo, dopo l'intercalare o il paragone, il valore.
    if (k > a + 1 && inFondo(p, k) && !MODO.test(w) && !DETERMINA.test(w)
      && (INTERCALARE.test(p[k - 1]) || (VERSO.test(p[k - 1]) && SIMILE.test(p[k - 2] || '')))) return false;
    if (filaRotta(parole, p, a, k)) return true;
    // «è quindi gattonero», «è con la maiuscola Gattonero»: la parola che il dizionario non conosce, in fondo e non retta da
    // una preposizione, è il valore anche dopo parole del discorso.
    let retta = k - 1;
    while (retta > a && DETERMINA.test(p[retta])) retta--;
    const ignotaInFondo = retta > a && inFondo(p, k) && sconosciuta(w) && ![PREPOSIZIONE, VERSO, DI, LUOGO, FERMA].some((re) => re.test(p[retta]));
    for (let i = a + 1; i < k; i++) {
      if (!p[i] || DETERMINA.test(p[i]) || AVVERBIO().test(p[i])) continue;
      if (i === a + 1 && RIPRENDE.test(p[i])) continue;
      if (ignotaInFondo && (!FERMA.test(p[i]) || i === a + 1)) continue;
      // «non è micetto ma gattonero»: la correzione dopo il «non» è il valore.
      if (i === k - 1 && /^(?:ma|bensì|but)$/u.test(p[i]) && inFondo(p, k) && p.slice(0, i).some((x) => NEGA.test(x))) return false;
      // «è in fondo gattonero»: in fondo alla frase, dopo il luogo di una parola, il valore.
      if (/^(?:in|a)$/u.test(p[i]) && k === i + 2 && inFondo(p, k) && !MODO.test(p[i + 1]) && !DETERMINA.test(p[i + 1])) continue;
      if (FERMA.test(p[i]) || VERSO.test(p[i]) || MODO.test(p[i]) || ALMENO.test(p[i])) return true;
    }
    return false;
  }
  if (AVVERBIO().test(w) || DI_MODO.test(w)) return true;
  if (k === 0 && PASSATO_INGLESE.test(w) && (!inFondo(p, k) || CAMBIO().test(w))) return true;
  // «gestione password aziendali», «la password del portale scolastico»: un aggettivo del dizionario dopo un nome d'azione
  // o dopo di cosa è.
  if (k === 0 && NOME_D_AZIONE.test(prima) && (aggettivo(w) || (nota(w) && /\p{L}{3}[ae]nt[ei]$/u.test(w)))) return true;
  if (k > 1 && DI.test(p[k - 2]) && !DI_COSA.test(p[k - 1]) && inFondo(p, k) && nota(p[k - 1]) && aggettivo(w)) return true;
  // «sudo passwd mario», «$ passwd mario»: dopo il comando c'è l'utente. Senza, «passwd» è anche «pasword» come lo legge
  // riservatiNelTesto.js, e dopo c'è la password.
  if (nome === 'passwd' && /(?:^|\s)(?:sudo(?:\s+-\S+)*|[$#])\s*$/u.test(prima)) return true;
  if (svelata(p, k)) return false;
  // «l'ha cambiata Marco»: dopo la terza persona viene chi l'ha fatto.
  if (/^\p{L}+['’](?:ha|hanno)$/u.test(p[0]) && PARTICIPIO.test(p[1] || '') && !VERSO.test(p[k - 1])) return true;
  // «la password e gattonero»: la «e» vale «è» subito dopo il nome, col valore al posto che ha senza annuncio
  // (seguitoDiValore). Senza accento serve anche l'articolo o il valore prima del nome: «Password e sicurezza» è una voce
  // di menu, e «e premi invio» è la congiunzione.
  if (k >= 1 && /^e['’]?$/u.test(p[k - 1]) && p.slice(0, k - 1).every((x) => DI.test(x) || DETERMINA.test(x) || DI_COSA.test(x))) {
    return !seguitoDiValore(parole, p, k) || (p[k - 1] === 'e' && !ARTICOLO_PRIMA.test(prima));
  }
  // Dopo una congiunzione in testa riparte la frase: «e premi invio», «and press enter».
  if (k > 1 && p[0] === 'e') return true;
  if (k > 0 && FERMA.test(p[0]) && !/^e['’]?$/u.test(p[0]) && !INTERCALARE.test(p[0])) return true;
  // Più parole fra virgolette senza annuncio sono una voce: «la password "Recupera accesso" non va».
  const apre = (i) => /^[«“„"'‘]/u.test(parole[i]);
  const chiude = (i) => /[»”"'’]$/u.test(parole[i]);
  let o = k;
  while (o >= 0 && !apre(o) && (o === k || !chiude(o))) o--;
  let c = k;
  while (c < parole.length && !chiude(c) && (c === k || !apre(c))) c++;
  if (o >= 0 && c < parole.length && apre(o) && chiude(c) && o < c) return true;
  // Prima del valore solo di cosa è e le parole che spiegano («password scaduta ieri nuova gattonero»).
  const spiegate = coperte(parole);
  let j = 0;
  while (j < k) {
    if ((DI.test(p[j]) || PREPOSIZIONE.test(p[j])) && j + 1 < k) j += 2;
    else if (COMANDO.test(p[j]) || FERMA.test(p[j])) break;
    else if (DETERMINA.test(p[j]) || AVVERBIO().test(p[j]) || DI_COSA.test(p[j]) || APOSTROFATA.test(p[j]) || spiegate[j]
      || COM_E.test(p[j]) || /\d/.test(p[j]) || (S && S.inizio.test(p[j]))) j += 1;
    else break;
  }
  // Una congiunzione, un dubbio, il verbo dopo un pronome o dopo «non» non sono il valore: «la password la conosce solo
  // lui», «con questa password non riesco», «dimmi la password quando arrivi».
  if (FERMA.test(w) || DUBBIO.test(w) || (k === 1 && CLITICO.test(p[0])) || p.slice(0, k).some((x) => NEGA.test(x))) return true;
  if (j < k) return !dopoUnaParola(p, j, k, spiegate, !prima.trim());
  // Una parola sola fra virgolette subito dopo il nome è il valore; due o più sono una voce («password «Gestisci account»»).
  if (/^[«“„"'‘]/u.test(parole[k]) && /[»”"'’]$/u.test(parole[k])) return false;
  // In un cambio la vecchia sta prima della nuova: «da gattonero a micetto».
  return !(seguitoDiValore(parole, p, k) || (VERSO.test(p[k + 1] || '') && cambiata(k)));
}
// Dopo l'annuncio una parola che il dizionario conosce continua il discorso se prima di lei c'è già una parola che spiega
// («più lunga del previsto», «la data di nascita») o se la regge un articolo indeterminativo («è un problema»).
const RIPRENDE = /^(?:quindi|poi|allora|dunque|però|pero|comunque|cioè|so|then|thus)$/u;
const INDETERMINATO = /^(?:un|uno|una|an?)$/u;
function filaRotta(parole, p, a, k) {
  if (!lessico || k <= a + 1 || !nota(p[k]) || COSI.test(p[k - 1])) return false;
  if (INDETERMINATO.test(p[k - 1]) || p.slice(a + 1, k).some((x) => ORDINALE.test(x))) return true;
  const spiegate = coperte(parole);
  return p.slice(a + 1, k).some((x, i) => spiegate[a + 1 + i] && !(AVVERBIO().test(x) || DETERMINA.test(x) || DI_COSA.test(x) || DUBBIO.test(x)
    || INTERCALARE.test(x) || COM_E.test(x) || CAMBIO().test(x) || NUOVA_O_VECCHIA.test(x) || RIPRENDE.test(x) || QUANDO.test(x)));
}
// Subito dopo il nome, senza annuncio, la parola è il valore se chiude la frase, o se dopo di lei la frase ne lega o ne dà
// un'altra: «… e premi invio», «giraffa anzi leone». Se la frase continua altrimenti si controlla: «la password arriva per
// sms» (scelta dell'owner, D-345, che accetta «la password giraffa la uso ovunque» in chiaro). Una parola senza la
// desinenza di un verbo o di un participio non può reggere quel seguito, e resta il valore: «gattonero non funziona».
const REGGE_LA_FRASE = /(?:[aeàèìòé]|[aeo]no|nno|s|ed|ing)$/u;
function seguitoDiValore(parole, p, k) {
  const poi = p[k + 1] || '';
  // «gattonero - utente mario», «gattonero (minuscolo)»: un trattino o una parentesi chiude il valore.
  if (inFondo(p, k) || /^(?:[-–—|]$|\()/u.test(parole[k + 1] || '') || /^(?:e|ed|and|ma|but)$/u.test(poi) || RT().ALTERNATIVA.test(poi) || parole[k + 1] === '/'
    || RT().PRESENTA_DATO.has(poi)) return true;
  return !REGGE_LA_FRASE.test(p[k]) && (STATO.test(poi) || LUOGO.test(poi) || FERMA.test(poi) || VERSO.test(poi) || PREPOSIZIONE.test(poi)
    || /^(?:vale|valgono|dura|serve)$/u.test(poi));
}
const inFondo = (p, k) => p.slice(k + 1).every((x) => !x || IN_CODA.test(x));
// In fondo alla frase, dopo una parola sola che nessun elenco legge, c'è il valore: «la password ho messo gattonero»,
// «password netflix gattonero», «la password tipo gattonero». Ausiliari, soggetti e intercalari non contano; due parole
// sconosciute, un pronome, un «non» o un comando sono il discorso («quando metto la password mi dice errore»).
const AUSILIARE = /^(?:ho|hai|ha|abbiamo|avete|hanno|avevo|avevi|aveva|avevamo|avevate|avevano|io|tu|noi|voi|i|we|you|have|had|ve)$/u;
const PROTETTO = /^(?:protected|encrypted|based)$/u;
const mette = (w) => METTE.test(w) || RT().METTE.test(w) || CAMBIO().test(w) || SVELA.test(w);
function dopoUnaParola(p, j, k, spiegate, appunto) {
  if (!inFondo(p, k)) return false;
  // Il pronome anche prima, dove sembra un articolo: «la password la conosce Marco».
  if (p.slice(0, j).some((x, i) => CLITICO.test(x) && !DI_COSA.test(p[i + 1] || '') && !COM_E.test(p[i + 1] || ''))) return false;
  let ignote = 0;
  for (let i = j; i < k; i++) {
    // Una parola che spiega dice com'è, e dopo viene il discorso: «la password funziona benissimo». Il verbo che la mette
    // no: «ho messo gattonero».
    if (CLITICO.test(p[i]) || NEGA.test(p[i]) || COMANDO.test(p[i]) || (spiegate[i] && !CAMBIO().test(p[i]) && !INTERCALARE.test(p[i]))) return false;
    if (!(AUSILIARE.test(p[i]) || INTERCALARE.test(p[i]) || DI_COSA.test(p[i]) || DETERMINA.test(p[i]) || AVVERBIO().test(p[i]))) ignote += 1;
  }
  // Il dizionario le conosce tutte e due e quella davanti non mette niente: è il discorso («robusta richiede fantasia»).
  // Accanto al nome la parola davanti può dire di cosa è («password palestra giraffa»), salvo «password protected …».
  if (nota(p[k]) && (k > 1 || PROTETTO.test(p[0])) && p.slice(j, k).some((x) => nota(x) && !mette(x) && !AUSILIARE.test(x)
    && !INTERCALARE.test(x) && !DI_COSA.test(x) && !DETERMINA.test(x) && !AVVERBIO().test(x)) && !(appunto && j === 0 && !PROTETTO.test(p[0]))) return false;
  // Senza niente prima del nome è un appunto, e di cosa è può avere due parole: «password amazon prime gattonero».
  return ignote <= (appunto && k === 2 ? 2 : 1);
}

// Senza annuncio, in fondo alla frase, il valore detto da un verbo che lo svela («ti dico gattonero», «si chiama …», «che
// uso …»), da «così», o la seconda di un cambio scritto a coppie («vecchia gattonero nuova micetto»). Prima del valore solo
// il verbo coi suoi pronomi e ausiliari: un'altra parola fa la frase del discorso (#2776 giro 6).
const SVELA = /^(?:dico|scrivo|mando|do|passo|lascio|giro|ricordo|confermo|detto|scritto|mandato|dato|pare|par|sembra|chiama)$/u;
const COSI = /^(?:così|cosi|qui|qua|questa|questo|this|here)$/u;
const RELATIVO = /^(?:che|that|which)$/u;
const NUOVA_O_VECCHIA = /^(?:nuov[ao]|vecchi[ao]|new|old)$/u;
const NON_UN_VALORE = (w) => [DETERMINA, DI_MODO, QUANDO, FERMA, DUBBIO, NEGA, CLITICO, STATO, INFINITO, PREPOSIZIONE, LUOGO, DI, INTERCALARE,
  AUSILIARE, COMANDO, COSI, DI_COSA].some((re) => re.test(w)) || AVVERBIO().test(w);
function svelata(p, k) {
  const prec = p[k - 1] || '';
  if (k < 1 || !inFondo(p, k) || NON_UN_VALORE(p[k])) return false;
  if (NUOVA_O_VECCHIA.test(prec) && p.slice(0, k - 1).some((x) => NUOVA_O_VECCHIA.test(x))) return true;
  const verbo = COSI.test(prec) ? k - 2 : k - 1;
  if (verbo < 0) return false;
  if (verbo === k - 2 && METTE.test(p[verbo])) return true;
  const altre = p.slice(0, verbo).filter((x) => !(CLITICO.test(x) || AUSILIARE.test(x) || AVVERBIO().test(x)));
  if (CLITICO.test(p[0])) return SVELA.test(p[verbo]) && !altre.length;
  return RELATIVO.test(p[0]) && verbo > 0 && altre.length === 1 && !NON_UN_VALORE(p[verbo]);
}

// Il lessico della richiesta in corso (lessicoPer), o null: senza dizionario vale la regola stretta.
let lessico = null;
// Il dizionario dà la regola generale (#2776 giro 6): una parola che non conosce, dopo l'annuncio e in fondo, è la password
// qualunque parola la preceda; una che conosce, dopo altre parole del discorso, è il discorso. Senza dizionario nessuna è nota.
const senzaArticolo = (w) => w.replace(/^\p{L}{1,5}['’]/u, '');
const nota = (w) => !!lessico && (senzaArticolo(w).length < 4 ? /^\p{L}+$/u.test(senzaArticolo(w)) : lessico.conosce(senzaArticolo(w)));
const sconosciuta = (w) => w.length >= 4 && !nota(w);
// Dall'avverbio che ne nasce («aziendali», «aziendalmente»): un nome non ce l'ha. Solo dove il posto è già del discorso.
const aggettivo = (w) => !!lessico && nota(w) && lessico.aggettivo(w);
const NOME_D_AZIONE = /(?:^|\s)(?:\p{L}{3,}(?:ione|enza|mento|tore)|cambio|reset|recupero|modifica|scelta|rinnovo|blocco|politica|politiche|regole|criteri)\s+(?:(?:di|della|delle)\s+)?$/iu;
// Quello che dice il dizionario al posto del valore (#2695.6): un aggettivo o un participio che conosce descrive («è
// complessa»), e dopo un luogo una parola che conosce lo continua («nel foglio Excel»), una che non conosce è il valore.
function descritta(parole, k) {
  if (!lessico || /[:=：]$/.test(parole[k - 1] || '')) return false;
  const p = parole.map((w) => pulita(w).toLowerCase());
  if (lessico.descrive(p[k]) && !(k > 0 && (VERSO.test(p[k - 1]) || COPULA().test(p[k - 1])))) return true;
  if (!lessico.conosce(p[k])) return false;
  let a = k - 1;
  while (a >= 0 && !RT().PRESENTA_DATO.has(p[a])) a--;
  const fra = p.slice(a + 1, k);
  // Dopo una congiunzione il luogo di prima è chiuso: «gattonero per il pc e micetto» (secondoValore).
  return a >= 0 && fra.slice(0, -1).some((x) => LUOGO.test(x) || (PREPOSIZIONE.test(x) && !/^(?:senza|without)$/u.test(x))) && !fra.some((x) => UNISCE.test(x) || RT().ALTERNATIVA.test(x));
}
function spiega(parole, k, posto) {
  if (!PAV().SPIEGA || !RT().PRESENTA_DATO) return false;
  return coperte(parole)[k] || (!!posto && (fuoriPosto(parole, k, posto) || descritta(parole, k)));
}

function riservati(grezzo) {
  // L'enfasi e i segni di blocco del Markdown e i tag HTML fra etichetta e valore («__Password:__ …», «- …» sotto
  // l'etichetta) si leggono come spazi, e un commento HTML in due letture, come nel pavimento.
  // Il pavimento anche sul testo com'è, che tiene i trattini d'elenco che legano i PIN («- 4829», «- 1234»); solo se
  // una lettura lo cambia: altrimenti l'ha già letto riservatiIn, e un testo lungo costerebbe il doppio.
  const viste = RT().vistePerLeRegole(grezzo);
  let delPavimento = [];
  if (!viste.includes(grezzo)) try { delPavimento = PAV().trova(grezzo).map((x) => String(x.valore)); } catch (_) {}
  // La forma si guarda sul testo com'è scritto, coi segni dell'elenco e delle tabelle, e una volta per valore: un testo
  // lungo ripete lo stesso valore migliaia di volte.
  return [...new Set([...viste.flatMap(riservatiIn), ...delPavimento].map(String))].filter((v) => !soloForma(grezzo, v));
}

function riservatiIn(testo) {
  const G = globalThis.SN_GUARDIANO_STATICO;
  const X = globalThis.SN_URL_EXFIL;
  const out = [];
  const l = testo.toLowerCase();
  try { if (G && G.segretiNelTesto) out.push(...G.segretiNelTesto(testo)); } catch (_) {}
  // Anche col nome o il verbo scritti con un refuso e con un inciso fra i due, come nel pavimento (#2678.21).
  // Un numero a gruppi dopo il nome del pin è una data solo dove la frase la dice tale («arrivato il 4-8-2021», «entro il
  // …»), e il pavimento non lo legge come codice; al posto del PIN resta un codice: «il pin del bancomat 12-05-1990»,
  // «il pin era 12-05-1990» (#2692.10, #2776 giro 5).
  let delPavimento = null;
  const dettaComeData = (v) => [...l.matchAll(new RegExp(`(?<![\\p{N}])${esc(String(v))}`, 'gu'))].every((m) => {
    const davanti = l.slice(Math.max(0, m.index - 60), m.index).trim().split(/\s+/);
    const prec = davanti[davanti.length - 1] || '';
    const prec2 = davanti[davanti.length - 2] || '';
    return DATA_DAVANTI.test(prec) && !RT().PRESENTA_DATO.has(prec2) && !/[:=：]$/u.test(prec2);
  });
  const aGruppi = (v) => v.regola === 'codice' && /\d[-/.]\d/.test(v.valore) && dettaComeData(v.valore)
    && !(delPavimento || (delPavimento = (() => { try { return PAV().trova(testo).map((x) => String(x.valore)); } catch (_) { return []; } })()))
      .some((x) => x.replace(/\D/g, '').includes(String(v.valore).replace(/\D/g, '')));
  // «scaduto nel 2021»: l'anno dopo «nel» dice quando, con la regola del guardiano.
  const anno = (v) => v.regola === 'codice' && G && G.annoDelDiscorso
    && [...l.matchAll(new RegExp(`(\\p{L}+)\\s+${esc(String(v.valore))}(?!\\p{N})`, 'gu'))].some((m) => G.annoDelDiscorso(m[1], v.valore)
      // «il 3 marzo 2024», «fino al 2027»: con la preposizione davanti è una data intera.
      || (G.annoDelDiscorso('nel', v.valore) && DATA_INTERA.test(l.slice(Math.max(0, m.index - 40), m.index + m[1].length))));
  // «entro le 18:30»: un orario dopo «le», «alle», «ore» dice quando.
  const orario = (v) => /^\d{1,2}[:.]\d{2}$/u.test(String(v.valore))
    && new RegExp(`(?:^|\\s)(?:le|alle|dalle|ore|at|by)\\s+${esc(String(v.valore))}(?!\\p{N})`, 'u').test(l);
  // Una volta per valore: ogni domanda rilegge tutto il testo, e una riga lunga ripete lo stesso codice centinaia di volte.
  const detti = new Map();
  const quando = (v) => {
    const k = `${v.regola} ${v.valore}`;
    if (!detti.has(k)) detti.set(k, aGruppi(v) || anno(v) || orario(v));
    return detti.get(k);
  };
  // «| Password | Utente |» in testa a una tabella: accanto c'è un'altra colonna, non il valore (#2765).
  const senzaColonne = PAV().senzaNomiDiColonna(testo);
  for (const t of [senzaColonne, ...RT().lettureDelNome(senzaColonne)].map((x) => x.toLowerCase())) {
    try { if (X && X.segretiDetti) out.push(...X.segretiDetti(t, { spiega }).filter((v) => !quando(v))); } catch (_) {}
  }
  out.push(...vecchiaENuova(testo));
  // Una carta mentre la si scrive: due gruppi da quattro cifre sono già metà numero, e il resto arriva al controllo dopo.
  for (const m of testo.matchAll(GRUPPI_DI_CARTA)) out.push({ valore: m[0].replace(/ /g, '') });
  const valori = [...RT().lunghi(out), ...RT().trova(testo)];
  // Quello che il pavimento toglie al cancello dei modelli (un CVV di tre cifre, «login_password: …») qui non parte.
  try { valori.push(...PAV().trova(testo).map((x) => String(x.valore))); } catch (_) {}
  // Una password con gli spazi fra virgolette vale intera, come nel pavimento.
  try { valori.push(...RT().lunghi(PAV().interiFraVirgolette(testo, valori))); } catch (_) {}
  return valori;
}

// Sotto il titolo dei passi due voci danno la password di prima e quella di adesso: «1. vecchia gattonero», «2. nuova …».
const VOCE_VECCHIA_O_NUOVA = /^\s*(?:[-*•]|\d+[.)])?\s*(?:la\s+|the\s+)?(?:vecchia|nuova|attuale|old|new|current)\s*[:=]?\s+(\p{L}{4,})\s*$/iu;
function vecchiaENuova(testo) {
  const righe = testo.split('\n');
  const out = [];
  for (let i = 0; i < righe.length; i++) {
    if (!/[:：?]\s*$/.test(righe[i]) || !PAV().titoloDeiPassi(righe[i])) continue;
    for (let j = i + 1; j < righe.length; j++) {
      const m = VOCE_VECCHIA_O_NUOVA.exec(righe[j]);
      if (!m) break;
      const w = m[1].toLowerCase();
      if (!UN_NOME.test(w) && !STATO.test(w) && !PROPRIETA(w)) out.push({ valore: m[1] });
    }
  }
  return out;
}

// Il valore trovato che in ogni suo posto è un'altra cosa per la sua forma (#2776): un nome o una chiamata in una riga di
// codice, la voce di una tabella di requisiti, un passo di più parole sotto il titolo dei passi (la regola del pavimento).
function soloForma(testo, valore) {
  if (!valore || !/[\p{L}]/u.test(valore)) return false;
  const forma = new RegExp(`(?<![\\p{L}\\p{N}_$])${esc(valore)}(?![\\p{L}\\p{N}_$])`, 'giu');
  let letto = -1;
  // La prima riga dove è il valore basta: un testo con mille password non si rilegge intero per ognuna.
  for (const m of testo.matchAll(forma)) {
    if (m.index < letto) continue;
    const da = m.index ? testo.lastIndexOf('\n', m.index - 1) + 1 : 0;
    const a = testo.indexOf('\n', m.index);
    letto = a < 0 ? testo.length : a;
    const riga = testo.slice(da, letto);
    if (!soloFormaQui(riga, valore, [...riga.matchAll(forma)], () => testo.slice(0, da).split('\n').slice(0, -1))) return false;
  }
  return letto >= 0;
}
function soloFormaQui(riga, valore, qui, righePrima) {
  // Nel codice il valore è fra virgolette: un nome nudo è una variabile, una proprietà o una parola chiave.
  if (RIGA_DI_CODICE.test(riga) && UN_IDENTIFICATORE(valore)) {
    return !diceLaPassword(riga, valore) && qui.every((m) => !/['"`]/.test(riga[m.index - 1] || ''));
  }
  // «placeholder="Password"»: l'attributo di una pagina col nome della password come testo.
  if (UN_NOME.test((/^[\p{L}-]+=["'](?:\p{L}+-)?(\p{L}+)$/u.exec(valore) || [])[1] || '')) return true;
  // «| Password: maiuscole | sì |»: la regola del pavimento, una sola per i due.
  if (PAV().requisitoDiTabella(riga, valore)) return true;
  // «sul post-it»: parole col trattino dopo un luogo, che la forma scambia per una password coi segni.
  if (/^\p{L}+(?:-\p{L}+)+$/u.test(valore)
    && qui.every((m) => LUOGO.test((/(\p{L}+)\s+(?:(?:il|lo|la|un|uno|una|the|a|my)\s+)?$/iu.exec(riga.slice(0, m.index)) || [])[1] || ''))) return true;
  if (VOCE_VECCHIA_O_NUOVA.test(riga)) return false;
  // Un passo di più parole sotto «Cambia la password:», «Password dimenticata:»: una password non ha spazi senza virgolette.
  const voce = /^\s*(?:[-*•]|\d+[.)])\s+(.+?)\s*$/u.exec(riga);
  if (!voce || !/\s/.test(voce[1]) || !/^[\p{L}\s'’]+$/u.test(voce[1]) || !voce[1].toLowerCase().includes(valore.toLowerCase())) return false;
  const righe = righePrima();
  let j = righe.length - 1;
  while (j >= 0 && (!righe[j].trim() || /^\s*(?:[-*•]|\d+[.)])\s/u.test(righe[j]))) j--;
  return j >= 0 && !!PAV().titoloDeiPassi(righe[j]);
}

// Un numero di carta si scrive anche a gruppi («4111 1111 …»): fra una cifra e l'altra può stare uno spazio o un trattino;
// in un numero corto anche il separatore delle cifre scandite («4.8.2.1», riservatiNelTesto.js).
// Una parola di sole lettere vale intera: il «camera» di una risposta non tocca «cameraman». Così un numero corto (CVV,
// PIN): «123» non tocca l'ordine «81234». Uno lungo no, perché nei pezzi incollati due carte stanno attaccate.
function formaDi(valore) {
  if (/^\d{1,7}$/.test(valore)) return new RegExp(`(?<![\\p{L}\\p{N}])${valore.split('').join(`(?:\\s|${RT().SEPARA_CIFRE})?`)}(?![\\p{L}\\p{N}])`, 'giu');
  if (/^\d+$/.test(valore)) return new RegExp(valore.split('').join('[\\s-]?'), 'gi');
  if (/^\p{L}+$/u.test(valore)) return new RegExp(`(?<![\\p{L}\\p{N}])${valore}(?![\\p{L}\\p{N}])`, 'giu');
  return new RegExp(esc(valore), 'gi');
}
const valoriDi = (testo) => [...new Set(riservati(testo))].sort((a, b) => b.length - a.length);
const numeriDi = (testo) => valoriDi(testo).filter((v) => /\d/.test(v));

function oscura(testo, valori = null) {
  let v = String(testo == null ? '' : testo);
  if (!v.trim()) return v;
  for (const valore of valori || valoriDi(v)) v = v.replace(formaDi(valore), SEGNAPOSTO);
  return v;
}

// Il campo è il messaggio sotto il testo sopra: i codici il pavimento li legge lì, come il cancello dei modelli nella
// conversazione intera, così la risposta a «mi dici il puk?» non parte nemmeno con la domanda fuori dal campo (#2692.5).
// La password no: la risposta sotto chi la chiede la legge richiestaAperta, che sa quando il legame è finito (#1723).
function codiciSottoLaDomanda(sopra, campo) {
  try {
    return PAV().trova(/\n\s*$/.test(sopra) ? sopra + campo : `${sopra}\n${campo}`).filter((x) => x.regola === 'codice').map((x) => String(x.valore));
  } catch (_) { return []; }
}

// Le parole comuni della risposta a chi chiede una password (D-171): il dizionario le conosce e non hanno maiuscole in
// mezzo («GattoNero»). null, cioè la regola stretta, senza dizionario o quando la risposta è in una lingua che non è la sua.
function comuniNella(risposta) {
  if (!lessico) return null;
  const parole = new Map();
  for (const [w] of risposta.matchAll(/\p{L}[\p{L}'’]*/gu)) {
    const nuda = senzaArticolo(w.replace(/['’]+$/u, ''));
    const l = w.toLowerCase().replace(/['’]+$/u, '');
    const liscia = /^\p{Lu}?\p{Ll}*$/u.test(nuda) || /^\p{Lu}+$/u.test(nuda) || nuda.toLowerCase() === nuda;
    parole.set(l, liscia && (parole.get(l) ?? true) && (nota(l) || lessico.conosce(nuda)));
  }
  const lunghe = [...parole].filter(([l]) => senzaArticolo(l).length >= 4);
  if (lunghe.filter(([, comune]) => !comune).length * 2 > lunghe.length) return null;
  return (w) => parole.get(w.replace(/['’]+$/u, '')) === true;
}

// I pezzi contigui del campo (prima, nuovo, dopo), oscurati sul campo intero: la parola che presenta una password, o
// metà di un numero di carta, può stare in un pezzo diverso dal valore, o fuori dai pezzi. `campo` e `campoDa` (dove
// comincia il primo pezzo) li manda la pagina; se non tornano coi pezzi vale il loro testo unito.
function pezziOscurati(pezzi, campo, campoDa, sopra = '') {
  const R = RT();
  const unito = pezzi.join('');
  const daCampo = typeof campo === 'string' && Number.isInteger(campoDa) && campoDa >= 0
    && campo.slice(campoDa, campoDa + unito.length) === unito;
  const base = daCampo ? campo : unito;
  const scarto = daCampo ? campoDa : 0;
  // Sopra il campo stanno la domanda a cui risponde e il messaggio che ha già detto il dato.
  const s = typeof sopra === 'string' ? sopra.slice(-SOPRA_MAX) : '';
  const aperta = s ? R.richiestaAperta(s) : null;
  // Anche pezzo per pezzo, ma solo per i numeri: due pezzi incollati possono fondere due numeri in uno che non è più una
  // carta. Una parola no: «la password arriva» è una frase finita solo dove il campo finisce lì (#2776 giro 6).
  const valori = [...new Set([
    ...valoriDi(base),
    ...pezzi.flatMap(numeriDi),
    ...(s ? valoriDi(s) : []),
    ...(s ? codiciSottoLaDomanda(s, base) : []),
    ...(aperta ? R.lunghi(R.valoriRisposta(R.minuscolo(base.slice(0, R.RISPOSTA_MAX)), aperta.tipo,
      aperta.chiesta || (aperta.senzaValore && R.unaParola(base)), aperta.data, comuniNella(base))) : []),
  ])].sort((x, y) => y.length - x.length);
  const coperti = [];
  for (const valore of valori) for (const m of base.matchAll(formaDi(valore))) coperti.push([m.index, m.index + m[0].length]);
  const tratto = (da, a) => {
    const pezzo = base.slice(da, a);
    const qui = coperti.map(([x, y]) => [Math.max(x, da) - da, Math.min(y, a) - da]).filter(([x, y]) => y > x).sort((p, q) => p[0] - q[0]);
    const uniti = [];
    for (const [x, y] of qui) {
      const ultimo = uniti[uniti.length - 1];
      if (ultimo && x <= ultimo[1]) ultimo[1] = Math.max(ultimo[1], y); else uniti.push([x, y]);
    }
    let v = '';
    let i = 0;
    for (const [x, y] of uniti) { v += pezzo.slice(i, x) + SEGNAPOSTO; i = y; }
    return v + pezzo.slice(i);
  };
  let a = scarto;
  const out = pezzi.map((pezzo) => { a += pezzo.length; return tratto(a - pezzo.length, a); });
  // Una parola del campo ripetuta a parte (un candidato, una data) può essere solo un pezzo del valore nascosto, che da
  // sola nessuna regola riconosce («gattinno» di «gattinno.ma», #1690.3): vale com'è nascosta al suo posto. Resta in chiaro
  // solo se si legge da un'altra parte dei pezzi che partono. Non arriva la posizione: si guardano tutti i suoi posti.
  const alSuoPosto = (testo) => {
    const t = String(testo == null ? '' : testo);
    // Una riga accorciata porta i puntini, che nel campo non ci sono (src/content/coerenza.js, rigaDi).
    const [, prima, nudo, dopo] = /^(…?)([^]*?)(…?)$/.exec(t);
    if (!nudo.trim() || !coperti.length) return t;
    const intera = new RegExp(`${/^[\p{L}\p{N}]/u.test(nudo) ? '(?<![\\p{L}\\p{N}])' : ''}${esc(nudo)}${/[\p{L}\p{N}]$/u.test(nudo) ? '(?![\\p{L}\\p{N}])' : ''}`, 'gu');
    const posti = [...base.matchAll(intera)].map((m) => m.index);
    if (!posti.length && base.includes(nudo)) posti.push(base.indexOf(nudo));
    const partono = posti.filter((i) => i >= scarto && i + nudo.length <= scarto + unito.length);
    const letti = partono.length ? partono : posti;
    const scoperto = letti.some((i) => !coperti.some(([x, y]) => x < i + nudo.length && y > i));
    return scoperto || !letti.length ? t : prima + tratto(letti[0], letti[0] + nudo.length) + dopo;
  };
  return { pezzi: out, valori, base, alSuoPosto };
}

// Il dizionario di Filo dice quali parole di una frase sulla password sono aggettivi o participi (#2695.6): una parola
// che conosce, col superlativo («complessissima») o col verbo («cifrare») che conosce, descrive. «tramonto», «patata» no.
const NOMINA_UNA_PASSWORD = /pass|pw|parola|chiave|codice|kennwort|wort|mot de|contrase|senha|has[łl]o/i;
const PAROLE_MAX = 2000;
const ATTESA_MAX_MS = 300;
// Il superlativo scritto («lunghissima») e un participio inglese irregolare («stolen») descrivono da soli; in inglese il
// superlativo è in -est («simplest»: «gardenest» no, mentre «-er» farebbe passare «gardener»), il participio -ed ha il verbo.
const DESCRIVE_DA_SOLA = /^(?:\p{L}{3,}issim[oaie]|stolen|written|broken|taken|given|shown|chosen|hidden|frozen|gotten|beaten|spoken|known|seen|done|gone|sent|kept|found|told|sold|held|left|made|stuck|caught|bought)$/u;
function formeDescrittive(w) {
  const out = DESCRIVE_DA_SOLA.test(w) ? [w] : [];
  const m = /^(\p{L}{2,})([aoie])$/u.exec(w);
  if (m) {
    const r = m[1].endsWith('i') ? m[1].slice(0, -1) : m[1];
    const v = m[2] === 'e' ? 'o' : m[2];
    out.push(`${r}issim${v}`);
    if (/[cg]$/.test(r)) out.push(`${r}hissim${v}`);
    const p = /^(\p{L}{2,})([aiu])t[aoie]$/u.exec(w);
    if (p) out.push(p[1] + { a: 'are', i: 'ire', u: 'ere' }[p[2]]);
    // Il participio in -so col verbo in -dere («condivisa», «chiusa»); «casa» e «rosa» sono troppo corte per contare.
    const s = /^(\p{L}{3,})s[aoie]$/u.exec(w);
    if (s && w.length >= 6) out.push(`${s[1]}dere`);
  }
  if (/^[a-z]+$/.test(w)) {
    const y = /^(\p{L}{2,}[^aeiou])y$/u.exec(w);
    out.push(y ? `${y[1]}iest` : w.endsWith('e') ? `${w}st` : `${w}est`);
    if (/[^aeiou][aeiou][bdgmnpt]$/.test(w)) out.push(`${w}${w.slice(-1)}est`);
    const ed = /^(\p{L}{2,})ed$/u.exec(w);
    if (ed) {
      out.push(ed[1], `${ed[1]}e`);
      if (/(\p{L})\1$/u.test(ed[1])) out.push(ed[1].slice(0, -1));
      if (ed[1].endsWith('i')) out.push(`${ed[1].slice(0, -1)}y`);
    }
  }
  return out;
}
function avverbiDa(w) {
  const m = /^(\p{L}{3,})([aoie])$/u.exec(w);
  if (!m) return [];
  if (/[ao]/.test(m[2])) return [`${m[1]}amente`];
  return /[lr]$/.test(m[1]) ? [`${m[1]}mente`, `${m[1]}amente`] : [`${m[1]}emente`, `${m[1]}amente`];
}
// «Marco» ha il superlativo di «marcio», non il suo: lì «-cissimo» e «-gissimo» non dicono niente.
const colSuonoDolce = (w) => { const m = /^(\p{L}{2,}[cg])[aoe]$/u.exec(w); return m ? `${m[1]}io` : ''; };
const testiDellaRichiesta = (p) => [p.prima, p.nuovo, p.dopo, p.campo, p.sopra, p.contesto && p.contesto.prima,
  p.contesto && p.contesto.dopo, p.luogo && p.luogo.conversazione, p.luogo && p.luogo.titolo,
  ...(Array.isArray(p.candidati) ? p.candidati.map((c) => c && c.pezzo) : [])].filter((t) => typeof t === 'string');
// Il testo sopra lo legge la pagina a ogni richiesta; senza, vale quello che parte con lei.
const sopraIlCampo = (p) => [p.sopra, p.contesto && p.contesto.prima, p.luogo && p.luogo.conversazione].find((t) => typeof t === 'string') || '';
// `sbagliate(parole)` → Promise di booleani (dizionarioDiFilo.js); null se il testo non nomina una password o il
// dizionario non risponde in tempo: lì vale la regola stretta.
async function lessicoPer(payload, { sbagliate = null, attesaMaxMs = ATTESA_MAX_MS } = {}) {
  const p = payload && typeof payload === 'object' ? payload : {};
  const tutto = testiDellaRichiesta(p).join('\n');
  if (!NOMINA_UNA_PASSWORD.test(tutto) && !RT().richiestaAperta(sopraIlCampo(p).slice(-SOPRA_MAX))) return null;
  const forme = new Map();
  for (const w of new Set(tutto.toLowerCase().match(/\p{L}{4,}/gu) || [])) {
    if (forme.size >= PAROLE_MAX) break;
    forme.set(w, formeDescrittive(w));
  }
  if (!forme.size) return null;
  // I nomi propri il dizionario li ha solo con la maiuscola («Giulia»).
  const nomi = new Set((tutto.match(/(?<!\p{L})\p{Lu}\p{Ll}{3,}(?!\p{L})/gu) || []).slice(0, PAROLE_MAX));
  const altre = [...nomi, ...[...forme.keys()].flatMap((w) => [...avverbiDa(w), colSuonoDolce(w)])].filter(Boolean);
  const chiedi = [...new Set([...forme.keys(), ...[...forme.values()].flat(), ...altre])];
  const domanda = sbagliate || ((x) => require('./dizionarioDiFilo').sbagliate(x));
  let timer = null;
  const scaduto = new Promise((ok) => { timer = setTimeout(() => ok(null), attesaMaxMs); if (timer.unref) timer.unref(); });
  const r = await Promise.race([Promise.resolve().then(() => domanda(chiedi)).catch(() => null), scaduto]);
  clearTimeout(timer);
  if (!Array.isArray(r) || r.length !== chiedi.length) return null;
  return lessicoDi(chiedi.filter((_, i) => !r[i]));
}
// Dalle parole che il dizionario conosce: `note` è la parte che passa al thread (pavimentoIsolato.js), le funzioni no.
function lessicoDi(note) {
  const nota = new Set(note);
  const ingannevole = (w, f) => /[cg]issim[oa]$/u.test(f) && nota.has(colSuonoDolce(w));
  return {
    note,
    descrive: (w) => nota.has(w) && formeDescrittive(w).some((f) => nota.has(f) && !ingannevole(w, f)),
    conosce: (w) => nota.has(w),
    aggettivo: (w) => avverbiDa(w).some((f) => nota.has(f)),
  };
}

// Le stesse letture di richiestaSenzaRiservati e oscura, fuori dal processo principale: sono queste che usa Filo.
async function preparaRichiesta(payload) {
  const lessico = await lessicoPer(payload);
  return require('./pavimentoIsolato').leggi('correttore', { payload, note: lessico && lessico.note });
}
const oscuraTesti = (testi) => require('./pavimentoIsolato').leggi('correttoreTesti', testi);

// Le parti di una richiesta del correttore che portano testo: quello del campo, i candidati, la pagina intorno. Il campo
// intero e il testo sopra servono solo qui: non partono. `lessico` (lessicoPer) dice quali parole descrivono.
function richiestaSenzaRiservati(payload, { lessico: conLessico = null } = {}) {
  lessico = conLessico;
  try { return senzaRiservati(payload); } finally { lessico = null; }
}
function senzaRiservati(payload) {
  const p = payload && typeof payload === 'object' ? payload : {};
  const out = { ...p };
  delete out.campo;
  delete out.campoDa;
  delete out.sopra;
  const sopra = sopraIlCampo(p);
  const chiavi = ['prima', 'nuovo', 'dopo'];
  const { pezzi, valori, base, alSuoPosto } = pezziOscurati(chiavi.map((k) => (typeof p[k] === 'string' ? p[k] : '')), p.campo, p.campoDa, sopra);
  chiavi.forEach((k, i) => { if (typeof p[k] === 'string') out[k] = pezzi[i]; });
  // Un pezzo del campo (un candidato, una data) è già letto col campo intero; quello che viene da fuori si legge da solo.
  const delCampo = (t) => oscura(oscura(t, valori), base.includes(t) ? numeriDi(t) : null);
  // Nascosto al suo posto è finito: riletto per intero, il segnaposto dopo «la password è» passerebbe per la password.
  const ripetuto = (t) => { const v = alSuoPosto(t); return v === t ? delCampo(t) : oscura(v, numeriDi(t)); };
  if (Array.isArray(p.candidati)) out.candidati = p.candidati.map((c) => (c && typeof c === 'object' ? { ...c, pezzo: ripetuto(c.pezzo) } : c));
  if (p.luogo && typeof p.luogo === 'object') {
    out.luogo = { ...p.luogo };
    for (const k of ['titolo', 'conversazione']) if (typeof p.luogo[k] === 'string') out.luogo[k] = delCampo(p.luogo[k]);
  }
  if (p.contesto && typeof p.contesto === 'object') {
    out.contesto = { ...p.contesto };
    for (const k of ['prima', 'dopo']) if (typeof p.contesto[k] === 'string') out.contesto[k] = delCampo(p.contesto[k]);
  }
  // Le date da giudicare portano il pezzo del campo e le righe della pagina (o del titolo) che dicono l'anno. Escono solo
  // i campi che il prompt legge: un testo in un campo in più partirebbe senza passare dal segnaposto.
  const testo = (t) => (typeof t === 'string' ? ripetuto(t) : '');
  const oggetti = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
  if (Array.isArray(p.date)) {
    out.date = oggetti(p.date).map((d) => ({
      pezzo: testo(d.pezzo),
      letture: oggetti(d.letture).map((l) => ({
        numero: l.numero, mese: l.mese,
        vicini: (Array.isArray(l.vicini) ? l.vicini : []).filter(Number.isInteger),
        anni: oggetti(l.anni).map((a) => ({ anno: a.anno, dove: a.dove, riga: testo(a.riga) })),
      })),
    }));
  }
  return out;
}

const formeLibere = (testo) => RT().formeLibere(testo);

module.exports = { SEGNAPOSTO, oscura, pezziOscurati, richiestaSenzaRiservati, lessicoPer, lessicoDi, preparaRichiesta, oscuraTesti, formeLibere };
