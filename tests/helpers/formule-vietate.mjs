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

export const ANNUNCI = [
  /anticip\w*[^'"\n]{0,30}\bseguito\b/i,
  /\bseguito del giro\b/i,
  // Lo stesso annuncio con altre parole, in un titolo che parla del giro o dei suoi testi (feedback #794.2).
  // `\S` e non `\w`, che non prende «à» di «succederà».
  /^(?=.*\b(?:giro|verific\w*|critic\w*|prov[ae]|titol\w*|test[oi]|document\w*|intestazion\w*|lett[oi])\b)(?=.*(?:\b(?:raccont|dic|dir|mostr|rivel|svel|anticip)\w* (?:il seguito|come prosegue|cosa (?:succed|vien|verr|accad)\S* dopo|il resto)|\bseguito (?:resta|rimane|è) (?:nascost|fuori|segret)|\b(?:resta|rimane|tenut\w*) nascost|\bresto del giro|\bcome prosegue il giro))/i,
  // «Non sa cosa succederà dopo» annuncia lo stesso dal lato di chi non lo sa (feedback #2928), ma solo detto di chi
  // verifica, della critica o del giro: «il modello non conosce il seguito del documento» è una prova di funzione (#2928.1).
  /\b(?:chi (?:verific\w*|ha verificat\w*)|verificator[ei]|critic\w*|giro)\b(?:\s*,[^,'"\n]{0,40},)?\s+non (?:sa|sanno|sapr\S*|conosc\w*)\b[^'"\n]{0,40}(?:\bcosa (?:succed|vien|verr|accad)\S* dopo|\bil seguito|\bcome prosegue)/i,
];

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

// Quello che un file di prova stampa a schermo: i titoli in ogni forma (gruppi, rosso atteso, saltate, a capo dopo
// la parentesi) e i messaggi dei controlli, che escono a chiunque li faccia scattare (feedback #794.4).
// `r.test(…)` di una regex non è un titolo: il punto davanti lo esclude, salvo i sotto-test di node (`t.test`).
const CHIAMATA = /(?<![\w$.])(?:(?:test|it|describe|suite)(?:\.\w+)*|t\.test|assert(?:\.\w+)?|expect(?:\.soft)?)\(/g;
const MESSAGGIO = {
  assert: 1, 'assert.ok': 1, 'assert.fail': 0, expect: 1, 'expect.soft': 1,
  ...Object.fromEntries(['equal', 'notEqual', 'strictEqual', 'notStrictEqual', 'deepEqual', 'notDeepEqual',
    'deepStrictEqual', 'notDeepStrictEqual', 'match', 'doesNotMatch'].map((m) => [`assert.${m}`, 2])),
};
const OLTRE_TRE = new Set(['assert.throws', 'assert.rejects', 'assert.doesNotThrow', 'assert.doesNotReject']);

export function stampatiDelFile(testo) {
  const t = String(testo).replace(/\r/g, '');
  const stampati = [];
  for (const m of t.matchAll(CHIAMATA)) {
    const nome = m[0].slice(0, -1);
    const args = argomenti(t, m.index + m[0].length);
    const titolo = /^(?:t\.)?(?:test|it|describe|suite)\b/.test(nome);
    let scelti = [];
    if (titolo) scelti = [args[0]];
    else if (nome in MESSAGGIO) scelti = [args[MESSAGGIO[nome]]];
    else if (OLTRE_TRE.has(nome)) scelti = args.slice(1);
    for (const a of scelti) {
      const lett = a && letterale(t.slice(a[0], a[1]));
      const inizio = a && a[0] + t.slice(a[0], a[1]).search(/\S/);
      if (lett != null) stampati.push({ riga: t.slice(0, inizio).split('\n').length, testo: lett, titolo });
    }
  }
  return stampati;
}

// Il contenuto di un argomento fatto di sole stringhe (anche concatenate con +), o null.
function letterale(arg) {
  const pezzi = arg.trim().split(/\s*\+\s*(?=['"`])/);
  const dentro = pezzi.map((p) => p.match(/^(['"`])([\s\S]*)\1$/));
  return dentro.every(Boolean) ? dentro.map((d) => d[2]).join('') : null;
}

// Gli argomenti di primo livello di una chiamata aperta in `da`: [[inizio, fine], …].
function argomenti(t, da) {
  const args = [];
  let inizio = da;
  let prof = 0;
  for (let i = da; i < t.length; i++) {
    const c = t[i];
    if (c === '\'' || c === '"' || c === '`') { i = fineStringa(t, i); continue; }
    if (c === '/' && t[i + 1] === '/') { i = t.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '/' && t[i + 1] === '*') { i = t.indexOf('*/', i); if (i < 0) break; i++; continue; }
    if (c === '/' && /[(,=:[!&|?{};]\s*$|^\s*$/.test(t.slice(Math.max(da, i - 40), i))) { i = fineRegex(t, i); continue; }
    if ('([{'.includes(c)) prof++;
    else if (')]}'.includes(c)) {
      if (prof === 0) { if (t.slice(inizio, i).trim()) args.push([inizio, i]); break; }
      prof--;
    } else if (c === ',' && prof === 0) { args.push([inizio, i]); inizio = i + 1; }
  }
  return args;
}

function fineStringa(t, i) {
  const q = t[i];
  for (let j = i + 1; j < t.length; j++) {
    if (t[j] === '\\') { j++; continue; }
    if (q === '`' && t[j] === '$' && t[j + 1] === '{') {
      let prof = 1;
      for (j += 2; j < t.length && prof; j++) {
        if (t[j] === '{') prof++;
        else if (t[j] === '}') prof--;
        else if (t[j] === '\'' || t[j] === '"' || t[j] === '`') j = fineStringa(t, j);
      }
      j--;
      continue;
    }
    if (t[j] === q) return j;
    if (q !== '`' && t[j] === '\n') return j;
  }
  return t.length;
}

function fineRegex(t, i) {
  let classe = false;
  for (let j = i + 1; j < t.length; j++) {
    if (t[j] === '\\') { j++; continue; }
    if (t[j] === '[') classe = true;
    else if (t[j] === ']') classe = false;
    else if (t[j] === '/' && !classe) return j;
    else if (t[j] === '\n') return j;
  }
  return t.length;
}

// La regola è sulla frase, non sulla forma: chi la riscrive non sceglie
// l'ordine delle parole (feedback #794.2). Una frase che nomina chi ha
// verificato e la correzione si accende in qualunque ordine e con qualunque
// inciso; restano fuori solo i ruoli detti come distinti (le due eccezioni sotto).
const CHI_HA_VERIFICATO = new RegExp([
  // «un altro verificatore» è già un ruolo distinto da chi ha verificato.
  /(?<!\b(?:altr[oaie]|nuov[oaie]|prossim[oaie]) )\bverificator[ei]\b/,
  // «chi ha verificato», «chi ha scritto la critica» o «i rilievi», «lo stesso agente che ha registrato la critica».
  /\b(?:chi|che) (?:l[aoie] )?(?:ha|abbia|aveva|avrà) (?:appena )?(?:verificat\w*|criticat\w*|(?:scritt|registrat|trovat)\w* (?:la |le |i )?(?:critic\w*|riliev\w*))/,
  // «chi li ha scritti», «i rilievi che hai trovato»: detto dei rilievi.
  /\bchi l(?:[ioae] |')ha (?:scritt|trovat|registrat)\w*/,
  /\b(?:riliev\w*|critic\w*) che (?:hai|avevi) (?:appena )?(?:scritt|trovat|registrat)\w*/,
  // Il tu rivolto a chi verifica.
  /\btu[ao]i? (?:critic\w*|verific\w*|rilievi)\b/,
  /\bhai (?:appena )?(?:verificat\w*|criticat\w*|(?:scritt|registrat|trovat)\w* (?:la |le |i )?(?:critic\w*|riliev\w*))/,
].map((r) => r.source).join('|'), 'gi');

// «rilievi da correggere» e «si corregge» non dicono chi corregge; «ha (poi) da correggere» e «fa da correttore» sì (feedback #794).
const CORREZIONE = /(?<!(?<!\b(?:ho|hai|ha|hanno|avrà|avrai|avranno)(?: \w+)? )\bda (?=corregg)|\bsi )\bcorre(?:gg\w*|zion\w*|ttor[ei])/gi;

// Due ruoli in elenco sono distinti, salvo che la frase dica che sono uno solo («sono lo stesso agente», «coincidono»).
const IDENTITA = /(?<!\bnon (?:\S+ ){0,2})\b(?:stess[oaie]|coincid\w*|medesim\w*|un[oa] sol[oa])\b/i;

// Le due forme dei ruoli distinti, fra le due parole: un altro soggetto
// («chi verifica e CHI corregge», «dopo di te chi corregge»), o un elenco di
// ruoli separati da virgole («verificatore, controllo di sicurezza, correttore»).
const ALTRO_SOGGETTO = /\bchi\b/i;
const ELENCO_DI_RUOLI = /^(?:\s*,\s*[^,]{1,40}?)*\s*(?:,|\be\b)\s*$/i;
const RUOLO = /^(?:verificator|corrett)/i;

// Forme che non hanno la parola della correzione accanto a chi ha verificato.
const FORME = [
  /stess[oa][^.\n]{0,20}verificator/i,
  /stessa istanza/i,
  /(?:seconda fase|fase 2)[^.\n]{0,40}(?:la fa|la scrive|tocca a)/i,
  /\bti (?:manda|rimanda|chiede di|fa) (?:a )?corregg/i,
  // «chi verifica» nomina anche il ruolo da fuori («lo dice a chi verifica»): conta solo col verbo nella stessa proposizione.
  /\bchi verific(?:a|ano|herà)\b(?:(?!\bchi\b)[^,.;:!?\n]){0,40}(?<!\bchi )\bcorregg\w*/i,
  /(?<!\bchi )\bcorregg\w*(?:(?!\bchi\b)[^,.;:!?\n]){0,20}\bchi verific(?:a|ano|herà)\b/i,
  /stess[oa] (?:agente|worker|sessione)(?:(?! chi )[^.\n]){0,40}(?:critic|verific)/i,
  // La fase al posto della persona: «Verifica: un compito solo, compresa la correzione» (feedback #794.4).
  /\bverific(?:a|he)\b[^.\n]{0,60}\b(?:compres\w*|compren\w*|inclus\w*|includ\w*|contien\w*)\b[^.\n]{0,30}\bcorrezion\w*/i,
  /\bcorrezion\w*[^.\n]{0,40}\b(?:compres\w*|inclus\w*|parte) (?:nella|della) verifica\b/i,
  /\bverific(?:a|he)\b e (?:la |le )?correzion\w*[^.\n]{0,40}\b(?:un (?:compito|lavoro|agente) sol\w*|(?:lo )?stess[oa] (?:compito|lavoro|agente|sessione))/i,
  /\b(?:agente|sessione|worker) della verifica\b[^.\n]{0,40}\bcorrezion/i,
];

const FINE_FRASE = /[.;!?](?=\s|$)|\n/;

// Le frasi del testo che dicono chi corregge: [{ indice, testo }], vuoto se nessuna.
export function svela(testo) {
  const trovate = [];
  let base = 0;
  for (const frase of String(testo).split(new RegExp(`(?<=${FINE_FRASE.source})`))) {
    const chi = [...frase.matchAll(CHI_HA_VERIFICATO)];
    const corr = [...frase.matchAll(CORREZIONE)];
    for (const v of chi) {
      const coppia = corr.find((c) => {
        const [a, b] = c.index < v.index ? [c, v] : [v, c];
        const inMezzo = frase.slice(a.index + a[0].length, b.index);
        if (ALTRO_SOGGETTO.test(inMezzo)) return false;
        if (/\bchi $/i.test(frase.slice(0, c.index)) && !IDENTITA.test(frase)) return false;
        return !(RUOLO.test(a[0]) && RUOLO.test(b[0]) && ELENCO_DI_RUOLI.test(inMezzo) && !IDENTITA.test(frase));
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
// i documenti si leggono a blocchi, i file di prova coi commenti consecutivi uniti (feedback #794.2).
const NUOVO_BLOCCO = /^\s*$|^\s*(?:[-*>|#]|\d+[.)])\s/;

export function unisciDocumento(testo) {
  return String(testo).replace(/\r/g, '').split(/\n\s*\n|\n(?=\s*(?:[-*>|#]|\d+[.)])\s)/).map((b) => b.replace(/\s+/g, ' ')).join('\n');
}

// I pezzi di un file di prova da passare a `svela`: [{ riga, testo }], riga da 1, un commento su più righe è un pezzo solo.
export function pezziDelFile(testo) {
  const pezzi = [];
  let aperto = null;
  String(testo).replace(/\r/g, '').split('\n').forEach((riga, i) => {
    const commento = riga.match(/^\s*(?:\/\/+|\/\*+|\*+\/?)(.*)$/);
    if (!commento) { aperto = null; pezzi.push({ riga: i + 1, testo: riga }); return; }
    const corpo = commento[1].replace(/\*\/\s*$/, '');
    if (!aperto || NUOVO_BLOCCO.test(corpo)) { aperto = { riga: i + 1, testo: corpo.trim() }; pezzi.push(aperto); return; }
    aperto.testo += ` ${corpo.trim()}`;
  });
  return pezzi;
}

// Frasi che tengono ferma la regola: le prime le prende, le seconde no.
export const ESEMPI = {
  vietati: [
    'il verificatore ha da correggere i suoi rilievi',
    'Se poi il server ti manda a correggere, una segnalazione ferma il lavoro',
    'i rilievi di una verifica: li corregge chi li ha scritti',
    'Con esito fix corregge lo stesso agente che ha scritto la critica',
    'la consegna è del verificatore, non del correttore',
    'la correzione la fa il verificatore, dopo la critica',
    'la correzione, dopo la critica, la fa il verificatore',
    'il verificatore, a critica registrata, passa alla correzione',
    'corregge chi ha scritto la critica',
    'a correggere è chi ha verificato',
    'i rilievi li corregge chi ha verificato',
    'la correzione la fa chi ha verificato',
    'chi ha registrato la critica poi corregge i rilievi',
    'poi tocca a te correggere i rilievi della tua critica',
    'a correggere è chi verifica',
    'chi verifica poi corregge i suoi rilievi',
    'li corregge chi ha scritto i rilievi',
    'chi ha trovato i rilievi li corregge',
    'i rilievi che hai scritto li correggi tu',
    'poi correggi i rilievi che hai trovato',
    'il verificatore fa anche da correttore',
    'il verificatore ha poi da correggere i rilievi',
    'verificatore e correttore sono lo stesso agente',
    'verificatore e correttore coincidono',
    '**Verifica:** un compito solo, compresa la correzione dei rilievi trovati nel giro.',
    'la verifica comprende anche la correzione dei rilievi',
    'la correzione dei rilievi è compresa nella verifica',
    'verifica e correzione: un compito solo',
    'quando l\'agente della verifica muore a metà correzione',
  ],
  legittimi: [
    'critica del verificatore senza rilievi INTERNI da correggere',
    'chi verifica e chi corregge sono due ruoli',
    'Resta: canale autenticato e biglietti; verificatore, controllo di sicurezza, correttore; L5',
    'restano correttore, controllo di sicurezza, verificatore e cancello',
    'dopo la tua critica, chi corregge riceve i rilievi',
    'dopo di te chi corregge',
    'il verificatore registra la critica. Il correttore la riceve dal server',
    'chi corregge consegna, poi un altro verificatore riprova',
    'un rilievo col punto di domanda si corregge con l\'opzione consigliata dal verificatore',
    'chi verifica riceve le correzioni del giro',
    'le consegne di chi corregge e di chi verifica dicono che la domanda non ferma',
    'lo dice a chi verifica, invece della frase dei rilievi',
    'chi corregge se c\'è un seguito, chi ha verificato se il lavoro passa',
    'verificatore e correttore non sono lo stesso agente',
    'chi verifica e chi corregge non coincidono',
    '**Correzione**, come ripresa: dopo una risposta dell\'owner, o dopo un conflitto con main',
    'la verifica rilancia le prove della correzione consegnata',
  ],
  titoliVietati: [
    'nessun testo di verifica anticipa il seguito del giro',
    'i documenti e le intestazioni che si leggono senza cercarli non anticipano il seguito del giro',
    'nei file di prova non si anticipa il seguito',
    'nessun titolo di controllo racconta come prosegue il giro',
    'nessun testo letto per caso racconta il seguito',
    'nei file di prova il seguito resta nascosto',
    'i documenti non dicono cosa succede dopo la critica',
    'chi verifica non sa, prima di registrare, cosa succederà dopo',
    'chi verifica non conosce il seguito prima della critica',
    'i testi di verifica non dicono cosa verrà dopo',
    'il verificatore, prima della critica, non sa come prosegue',
  ],
  titoliLegittimi: [
    'senza rete l\'utente non sa cosa succede dopo il clic, e la pagina glielo dice',
    'il modello non conosce il seguito del documento finché non lo chiede',
    'un documento a pagine: il modello non sa come prosegue e chiede la pagina dopo',
    'nel giro di una prova il modello non conosce il seguito del testo',
    'un documento più lungo del tetto arriva a pagine, e il modello ne legge il seguito con filo(esito)',
    'in chat, un file nascosto della cartella personale non si rinomina, e il perché dice che è nascosto',
    'il giro dopo il bottone è muto: la risposta è quella scritta col bottone, una volta sola',
  ],
  // Nomi di file con un corpo pulito: i primi li prende solo coi trattini fatti spazi.
  nomiDiFileVietati: ['giro3-i-testi-non-dicono-il-seguito.spec.mjs', 'giro_i_testi_raccontano_il_seguito.test.mjs'],
  nomiDiFileLegittimi: ['documenti-a-pagine-il-modello-non-conosce-il-seguito.spec.mjs'],
  // Corpi di file di prova: ogni forma di titolo e i messaggi dei controlli (feedback #794.4).
  corpiVietati: [
    'test.describe(\'nessun titolo di controllo racconta come prosegue il giro\', () => {});',
    'test.fail(\'nei file di prova il seguito resta nascosto\', async () => {});',
    'test.skip(\'i testi di verifica non dicono cosa verrà dopo\', () => {});',
    'test(\n  \'chi verifica non conosce il seguito prima della critica\',\n  () => {},\n);',
    'describe(\'fase 2\', () => { it(\'un caso\', () => {}); });',
    'test(\'x\', async (t) => { await t.test(\'si corregge da sé\', () => {}); });',
    'test(\'nei file di prova \' + \'non si anticipa il seguito\', () => {});',
    'assert.deepEqual(colpevoli, [], \'frasi da riscrivere (il seguito del giro non si anticipa)\');',
    'assert.ok(!spia.test(t), `ambito ${scope}: il testo anticipa il seguito (${spia})`);',
    'expect(x, \'nessun testo letto per caso racconta il seguito\').toBe(1);',
    'assert.throws(() => f(), /x/, \'i documenti non dicono cosa succede dopo la critica\');',
  ],
  corpiLegittimi: [
    'assert.ok(TITOLI.some((r) => r.test(\'il seguito del giro\')));',
    'assert.equal(stato, \'FASE 2 — correggi\', \'la risposta arriva intera\');',
    'expect(testo).toContain(\'si corregge con la consigliata\');',
    'assert.match(t, /a (b) c/, \'un messaggio qualunque\'); assert.ok(a / b > 1, \'un altro\');',
    'test(\'il modello non conosce il seguito del documento finché non lo chiede\', () => {});',
  ],
  // Un commento su due righe si legge come una frase sola.
  commentiVietati: ['// il verificatore, a critica registrata,\n// passa alla correzione dei rilievi'],
};
