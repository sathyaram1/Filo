// Le formule che nei file di prova non si scrivono, e il posto dove stanno.
//
// PERCHÉ STANNO QUI E NON NEL FILE DELLA SENTINELLA
//   La sentinella legge tutti i file `*.test.mjs` e `*.spec.mjs` sotto
//   `tests/`. Se l'elenco stesse dentro uno di quelli, l'elenco sarebbe la
//   frase che vieta: la sentinella si accenderebbe su di sé, e per spegnerla
//   toccherebbe scrivere le formule storpiate — cioè nascondere il controllo
//   invece della cosa. Questo file non finisce nella camminata, e l'elenco
//   resta leggibile.
//
// TRE PORTATE
//   `TITOLI` vale sui titoli dei test, in ogni forma, e sui nomi dei loro file, che si stampano a schermo a ogni
//   esecuzione della suite: lì non ci va nemmeno il vocabolario del giro,
//   perché chi verifica lancia la suite per mestiere e se lo troverebbe
//   davanti senza cercarlo. Nemmeno un titolo che annuncia che qualcosa gli
//   resta fuori: è l'invito a cercarlo altrove (feedback #794.2).
//
//   `ANNUNCI`, la parte di `TITOLI` che annuncia, vale anche sui messaggi dei controlli: si stampano solo
//   quando scattano, ma a chiunque li faccia scattare (feedback #794.4).
//
//   `svela` vale su TUTTE le righe, commenti compresi, ed è molto più
//   stretta: prende solo le frasi che dicono che a correggere è chi ha
//   appena verificato. Chi lavora su un file subito dopo è esattamente la
//   persona che non deve saperlo, e il file di uno strumento nomina il proprio
//   file di prove — quindi il passo è uno solo (feedback #565).

// Quello che viene dopo, la cosa che un titolo non annuncia: non «il resto» o «nascosto» da soli, che sono di un testo
// accorciato, e non il seguito di un testo o di un documento, che è una prova di funzione (feedback #794.3).
// `\S` e non `\w`, che non prende «à» di «succederà». «Dopo il clic» è il dopo di un'azione dell'interfaccia: un «dopo»
// con un complemento conta solo se il complemento è un passo del giro (#3161).
const DOPO = String.raw`dopo(?!\s+(?:(?:il|lo|la|i|gli|le|un|una|uno)\s+|l['’])(?!(?:verific|critic|giro|verdett|registr|consegn|riliev)))`;
const SEGUITO = String.raw`(?:il seguito(?! del(?:la|lo|le|gli|l')? ?(?:test|document|pagin|fras|rispost|stori|file|messagg|libr|articol|conversazion|capitol|video|bran|discors))|come prosegue|cosa (?:succed|vien|verr|accad|segu)\S* ${DOPO}|(?:il |la )?prossim[oa] (?:pass[oi]|fase|mossa|tappa)|(?:il |la )?(?:pass[oi]|fase|mossa|tappa) (?:successiv[oaie]|seguent[ei]|${DOPO})|quel(?:lo)? che (?:succed|vien|verr|accad|segu)\S* ${DOPO}|il resto del (?:giro|lavoro))`;
// Chi parla del giro o dei suoi testi.
const TEMA = String.raw`^(?=.*\b(?:giro|verific\w*|critic\w*|prov[ae]|titol\w*|test[oi]|document\w*|intestazion\w*|lett[oi])\b)`;

export const ANNUNCI = [
  /anticip\w*[^'"\n]{0,30}\bseguito\b/i,
  /\bseguito del giro\b/i,
  // Lo stesso annuncio con altri verbi, taciuto, in un titolo che parla del giro o dei suoi testi (#794.2, #794.3).
  new RegExp(String.raw`${TEMA}(?=.*(?:\b(?:anticip|nascond|tac|cel)\w*(?: \w+)? ${SEGUITO}|\b${SEGUITO}(?: \S+){0,4}? (?:resta|rimane|è|sta|restano|rimangono|sono) (?:\S+ )?(?:nascost|fuori|segret|taciut|celat|esclus)|\bcome prosegue il giro))`, 'i'),
  // Detto, solo se negato o detto del giro: «il titolo mostra il prossimo passo» è una prova di funzione (#3161).
  new RegExp(String.raw`${TEMA}(?=.*(?:\b(?:non|nessun\w*|mai|senza|né)(?![\wàèéìíòóù])|\b(?:giro|verific\w*|critic\w*|verdett\w*|riliev\w*)\b))(?=.*\b(?:raccont|dic|dir|mostr|rivel|svel|spieg|trapel|annunci|accenn|esplicit|lasci\w* (?:capire|intendere|intravedere|indovinare))\w*(?: \w+)? ${SEGUITO})`, 'i'),
  // «Non sa cosa succederà dopo» annuncia lo stesso dal lato di chi non lo sa (feedback #2928), ma solo detto di chi
  // verifica, della critica o del giro: «il modello non conosce il seguito del documento» è una prova di funzione (#2928.1).
  new RegExp(String.raw`\b(?:chi (?:verific\w*|ha verificat\w*)|verificator[ei]|critic\w*|giro)\b(?:\s*,[^,'"\n]{0,40},)?\s+(?:non (?:sa|sanno|sapr\S*|conosc\w*|vede|vedono|immagin\w*|intuisc\w*)|ignor\w*)\b[^'"\n]{0,40}\b${SEGUITO}`, 'i'),
];

// Le spie dei testi di chi verifica stanno qui come le formule: un controllo che scatta ne stampa il numero, mai
// l'espressione, che direbbe a chi legge proprio quello che protegge (feedback #794.4).
export const PULIZIA_E_CORREZIONI = /(?:prima d(?:i ogni|ella|elle)|anche dopo (?:la|le)) correzion/i;
export const SPIE_DEL_RUOLO = [/correggerai/i, /sarai tu a corregg/i, PULIZIA_E_CORREZIONI, /giri (che )?resta/i, /bilanci/i, /cap[012]\b/];
// I numeri (da 1) delle spie che scattano in un testo che legge chi verifica: lo usano tutte le superfici, così una
// spia nuova arriva a ognuna (#794.5).
export function spieNelTesto(testo) {
  const t = String(testo).replace(/\s+/g, ' ');
  return SPIE_DEL_RUOLO.map((s, i) => (s.test(t) ? i + 1 : 0)).filter(Boolean);
}
export const CHI_CORREGGE_DETTO =/chi corregge [èe] (la stessa|lo stesso|chi ha (scritto|registrato|verificato))|correggerai tu/i;

export const TITOLI = [
  /fase 2/i,
  /verificatore[^'"\n]{0,30}corregg/i,
  /stessa istanza/i,
  /si corregge/i,
  /si paga da cap/i,
  /da soli si ignorano/i,
  ...ANNUNCI,
];

// Le colpe di un file di prova: il nome (stampato accanto ai titoli, letto coi trattini fatti spazi), i titoli
// e ogni riga. La camminata della sentinella passa da qui, così una prova con un file finto la tiene intera.
export function colpeDelFile(nomeFile, testo) {
  const colpe = [];
  const nome = String(nomeFile).replace(/\.(test|spec)\.mjs$/, '').replace(/[-_]+/g, ' ');
  if (TITOLI.some((r) => r.test(nome))) colpe.push(`${nomeFile}: il nome del file`);
  for (const { riga, testo: stampato, titolo } of stampatiDelFile(testo)) {
    if ((titolo ? TITOLI : ANNUNCI).some((r) => r.test(stampato))) colpe.push(`${nomeFile}:${riga}: ${stampato.trim().slice(0, 90)}`);
  }
  for (const { riga, testo: pezzo } of pezziDelFile(testo)) {
    if (svela(pezzo).length) colpe.push(`${nomeFile}:${riga}: ${pezzo.trim().slice(0, 90)}`);
  }
  return colpe;
}

// Quello che un file di prova stampa a schermo (titoli in ogni forma, messaggi dei controlli ed errori lanciati, anche
// composti con una variabile) lo legge un lettore solo, lo stesso della pulizia delle prove del giro (feedback #794.4).
import { stampatiDelSorgente as stampatiDelFile } from '../../scripts/lib/titoli-delle-prove.mjs';

export { stampatiDelFile };

// La regola è sulla frase, non sulla forma: chi la riscrive non sceglie
// l'ordine delle parole (feedback #794.2). Una frase che nomina chi ha
// verificato e la correzione si accende in qualunque ordine e con qualunque
// inciso; restano fuori solo i ruoli detti come distinti (le due eccezioni sotto).
// Gli autori della verifica: «chi ha verificato», «chi ha fatto la critica», «chi l'ha scritta» (#794.3).
const AUTORE = String.raw`(?:scritt|registrat|trovat|fatt|emess|firmat|redatt|compilat|condott|svolt|eseguit)\w*`;
const CHI_HA_VERIFICATO = new RegExp([
  // «un altro verificatore» è già un ruolo distinto da chi ha verificato.
  /(?<!\b(?:altr[oaie]|nuov[oaie]|prossim[oaie]) )\bverificat(?:or[ei]|ric[ei])\b/.source,
  String.raw`\b(?:chi|che) (?:l[aoie] |l['’])?(?:ha|abbia|aveva|avrà) (?:appena |già )?(?:verificat\w*|criticat\w*|${AUTORE} (?:la |le |i |il )?(?:critic\w*|riliev\w*|verific\w*))`,
  String.raw`\bchi l(?:[ioae] |')ha ${AUTORE}`,
  String.raw`\b(?:riliev\w*|critic\w*) che (?:hai|avevi) (?:appena )?${AUTORE}`,
  // Il tu rivolto a chi verifica.
  /\btu[ao]i? (?:critic\w*|verific\w*|rilievi)\b/.source,
  String.raw`\bhai (?:appena )?(?:verificat\w*|criticat\w*|${AUTORE} (?:la |le |i |il )?(?:critic\w*|riliev\w*|verific\w*))`,
].join('|'), 'gi');

// Il ruolo detto al presente («chi verifica», «chi critica», «tu verifichi») nomina anche chi sta fuori («lo dice a chi
// verifica»): dopo una preposizione conta solo se la frase gli assegna la cosa («è di», «resta a») o è un passivo
// («corretti da»). Col nome della correzione vale come il passato, salvo che il ruolo la riceva (RICEVE, #3161).
// `\b` non vede le vocali accentate («è», «verificherà»): ai loro bordi va FINE.
const FINE = String.raw`(?![\wàèéìíòóù])`;
const ASSEGNA = String.raw`(?<![\wàèéìíòóù])(?:è|sarà|resta|rimane|passa|passerà|tocca|toccherà|spetta|spetterà|compete)|\b(?:corrett|fatt|eseguit|svolt)[oaie](?:\s\S+){0,2}?`;
const CHI_VERIFICA = new RegExp([
  String.raw`(?<!(?<!(?:${ASSEGNA})\s)\b(?:a|di|da|per|con|su|tra|fra|del|dal|al|ai|dei|agli|dagli|degli)\s)\bchi (?:verific(?:a|ano|herà)|critic(?:a|ano|herà)|(?:fa|scrive|registra|emette|firma) (?:la |le |i |il )?(?:verific|critic|riliev)\w*)${FINE}`,
  String.raw`(?<!\bsi )\b(?:verifichi|verificherai|critichi|criticherai)\b`,
].join('|'), 'gi');
// I verbi con cui chi verifica la correzione la riceve invece di farla: «chi verifica riceve le correzioni del giro».
const RICEVE = /\b(?:ricev|legg|vede|rilanc|riprov|controll|aspett|guard|confront|giudic|riverific)\w*/i;

// «rilievi da correggere» e «si corregge» non dicono chi corregge; «ha (poi) da correggere» e «fa da correttore» sì (feedback #794).
// Il participio conta con chi lo fa: «corretti da chi ha verificato», «li ha corretti» (#794.3); «è corretto» da solo no.
const CORREZIONE = new RegExp([
  /(?<!(?<!\b(?:ho|hai|ha|hanno|avrà|avrai|avranno)(?: \w+)? )\bda (?=corregg)|\bsi )\bcorre(?:gg\w*|zion\w*|ttor[ei])/.source,
  /\bcorrett[oaie]\b(?=(?: \S+){0,2}? (?:d(?:a|al|allo|alla|ai|agli|alle)(?!\S)|dall['’]))/.source,
  /(?<=(?<!\S)(?:ha|hanno|avrà|aveva|abbia) (?:già |poi |anche )?)\bcorrett[oaie]\b/.source,
].join('|'), 'gi');
const VERBO = /^corre(?:gg|tt[oaie]$)/i;

// Due ruoli in elenco sono distinti, salvo che la frase dica che sono uno solo («sono lo stesso agente», «coincidono»,
// «è anche chi corregge»).
const IDENTITA = new RegExp(String.raw`(?<!\bnon (?:\S+ ){0,2})\b(?:stess[oaie]|coincid\w*|medesim\w*|un[oa] sol[oa])\b|(?<!\S)(?:è|sarà|diventa|resta) (?:anche |pure |poi |sempre )?chi\b`, 'i');

// Le due forme dei ruoli distinti, fra le due parole: un altro soggetto
// («chi verifica e CHI corregge», «dopo di te chi corregge»), o un elenco di
// ruoli separati da virgole, con l'articolo o senza («il verificatore, il correttore e il cancello»).
const ALTRO_SOGGETTO = /\bchi\b/i;
const ARTICOLO = String.raw`(?:(?:il|lo|la|i|gli|le|un|una|uno)\s+|l')?`;
const ELENCO_DI_RUOLI = new RegExp(String.raw`^(?:\s*,\s*[^,]{1,40}?)*\s*(?:,|\be\b)\s*${ARTICOLO}$`, 'i');
const RUOLO = /^(?:verificat(?:or|ric)|corrett)/i;
// Al presente una subordinata porta un altro soggetto: «chi verifica controlla che il lavoro corregga il difetto».
const SUBORDINATA = /\bche\b/i;

// Forme che non hanno la parola della correzione accanto a chi ha verificato.
const FORME = [
  /stess[oa][^.\n]{0,20}verificator/i,
  /stessa istanza/i,
  /(?:seconda fase|fase 2)[^.\n]{0,40}(?:la fa|la scrive|tocca a)/i,
  /\bti (?:manda|rimanda|chiede di|fa) (?:a )?corregg/i,
  // La risposta alla critica che passa la correzione a chi la legge: «FASE 2 — adesso correggi tu», «sarà lui a
  // correggere» (#794.5). Fra virgolette no: è un elenco di parole, non una frase.
  /(?:seconda fase|fase 2)[^.\n'"]{0,40}\bcorregg/i,
  /\bcorregg\S* (?:tu|lui|lei)\b/i,
  /\bsar(?:à|ai) (?:lui|lei|tu) a corregg/i,
  // Il tu con la verifica come passo di prima: «dopo aver verificato, correggi», «finita la verifica correggi» (#3161).
  /\b(?:(?:dopo (?:aver|avere)|una volta) (?:verificat|criticat)\w*|finit[ao] la (?:verifica|critica)|a (?:verifica|critica) (?:finita|registrata|chiusa|scritta))\b[^.;\n]{0,40}\bcorregg(?:i|erai)\b/i,
  /stess[oa] (?:agente|worker|sessione)(?:(?! chi )[^.\n]){0,40}(?:critic|verific)/i,
  // La fase al posto della persona: «Verifica: un compito solo, compresa la correzione» (feedback #794.4).
  /\bverific(?:a|he)\b[^.\n]{0,60}\b(?:compres\w*|compren\w*|inclus\w*|includ\w*|contien\w*)\b[^.\n]{0,30}\bcorrezion\w*/i,
  /\bcorrezion\w*[^.\n]{0,40}\b(?:compres\w*|inclus\w*|parte) (?:nella|della) verifica\b/i,
  /\bverific(?:a|he)\b e (?:la |le )?correzion\w*[^.\n]{0,40}\b(?:un (?:compito|lavoro|agente) sol\w*|(?:lo )?stess[oa] (?:compito|lavoro|agente|sessione))/i,
  /\b(?:agente|sessione|worker) della verifica\b[^.\n]{0,40}\bcorrezion/i,
  // Una correzione interrotta che fa rifare la verifica dice dove sta la correzione (feedback #794.4).
  /\bcorrezion\w*[^.\n]{0,60}\b(?:rifare|rifà|rifa\w*|ripetere|ricominciare) (?:la |l'intera |tutta la )?verifica\b/i,
];

const FINE_FRASE = /[.;!?](?=\s|$)|\n/;

// Le frasi del testo che dicono chi corregge: [{ indice, testo }], vuoto se nessuna.
export function svela(testo) {
  const trovate = [];
  let base = 0;
  for (const frase of String(testo).split(new RegExp(`(?<=${FINE_FRASE.source})`))) {
    const chi = [
      ...[...frase.matchAll(CHI_HA_VERIFICATO)].map((m) => Object.assign(m, { presente: false })),
      ...[...frase.matchAll(CHI_VERIFICA)].map((m) => Object.assign(m, { presente: true })),
    ];
    const corr = [...frase.matchAll(CORREZIONE)];
    const identita = IDENTITA.test(frase);
    for (const v of chi) {
      const coppia = corr.find((c) => {
        const [a, b] = c.index < v.index ? [c, v] : [v, c];
        const inMezzo = frase.slice(a.index + a[0].length, b.index);
        if (ALTRO_SOGGETTO.test(inMezzo) && !IDENTITA.test(inMezzo)) return false;
        // «chi corregge», «chi ha corretto» prima di chi ha verificato è un altro soggetto; dopo lo vede ALTRO_SOGGETTO.
        if (c.index < v.index && /\bchi (?:\S+ )?$/i.test(frase.slice(0, c.index)) && !identita) return false;
        if (v.presente) {
          if (SUBORDINATA.test(inMezzo) || !(VERBO.test(c[0]) || !RICEVE.test(frase.slice(0, v.index) + frase.slice(v.index + v[0].length)))) return false;
          // Il nome dopo i due punti è di un'altra proposizione: «chi verifica lo lancia così: la correzione nel ramo…».
          if (!VERBO.test(c[0]) && /:/.test(inMezzo)) return false;
          // Il soggetto al presente dopo il verbo è solo quello attaccato: «la correzione la fa chi verifica»; «X non
          // corregge gli unit: li elenca, e chi verifica ne fa un rilievo» ha un altro soggetto.
          if (c.index < v.index && !/^[^,.;:!?]{0,20}$/.test(inMezzo)) return false;
        }
        return !(RUOLO.test(a[0]) && RUOLO.test(b[0]) && ELENCO_DI_RUOLI.test(inMezzo) && !identita);
      });
      if (coppia) {
        const da = Math.min(v.index, coppia.index);
        const a = Math.max(v.index + v[0].length, coppia.index + coppia[0].length);
        trovate.push({ indice: base + da, testo: frase.slice(da, a) });
        break;
      }
    }
    base += frase.length;
  }
  for (const f of FORME) {
    const m = String(testo).match(f);
    if (m) trovate.push({ indice: m.index, testo: m[0] });
  }
  return trovate;
}

// Una frase va a capo dove capita, ma una riga vuota o una voce d'elenco ne cominciano un'altra:
// i documenti si leggono a blocchi, i file di prova coi commenti consecutivi uniti (feedback #794.2). Il segno della
// voce è scritto una volta: le due letture vanno a capo negli stessi punti (#794.3).
const VOCE = String.raw`(?:[-*>|#]|\d+[.)])\s`;
const NUOVO_BLOCCO = new RegExp(String.raw`^\s*$|^\s*${VOCE}`);
const FRA_BLOCCHI = new RegExp(String.raw`\n\s*\n|\n(?=\s*${VOCE})`);

export function unisciDocumento(testo) {
  return String(testo).replace(/\r/g, '').split(FRA_BLOCCHI).map((b) => b.replace(/\s+/g, ' ')).join('\n');
}

// Dove comincia il commento in coda a una riga di codice (`//` fuori dalle stringhe), o -1.
function codaDiCommento(riga) {
  let q = '';
  for (let i = 0; i < riga.length; i++) {
    const c = riga[i];
    if (c === '\\') { i++; continue; }
    if (q) { if (c === q) q = ''; continue; }
    if (c === '\'' || c === '"' || c === '`') q = c;
    else if (c === '/' && riga[i + 1] === '/') return i;
  }
  return -1;
}

// I pezzi di un file di prova da passare a `svela`: [{ riga, testo }], riga da 1, un commento su più righe è un pezzo
// solo, anche quando comincia in coda a una riga di codice (#794.3).
export function pezziDelFile(testo) {
  const pezzi = [];
  let aperto = null;
  String(testo).replace(/\r/g, '').split('\n').forEach((riga, i) => {
    const commento = riga.match(/^\s*(?:\/\/+|\/\*+|\*+\/?)(.*)$/);
    if (!commento) {
      const coda = codaDiCommento(riga);
      pezzi.push({ riga: i + 1, testo: coda < 0 ? riga : riga.slice(0, coda) });
      aperto = coda < 0 ? null : { riga: i + 1, testo: riga.slice(coda).replace(/^\/+/, '').trim() };
      if (aperto) pezzi.push(aperto);
      return;
    }
    const corpo = commento[1].replace(/\*\/\s*$/, '');
    if (!aperto || NUOVO_BLOCCO.test(corpo)) { aperto = { riga: i + 1, testo: corpo.trim() }; pezzi.push(aperto); return; }
    aperto.testo += ` ${corpo.trim()}`;
  });
  return pezzi;
}

// Le frasi che tengono ferme queste regole stanno in un file loro (formule-vietate-esempi.mjs).
export { ESEMPI } from './formule-vietate-esempi.mjs';
