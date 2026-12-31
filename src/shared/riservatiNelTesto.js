// Le password scritte a mano, fuori dall'etichetta di un modulo: la risposta a chi la chiede in chat e le forme libere
// (#1446, #1649). Un posto solo per il correttore (correttoreRiservati.js) e per il pavimento (pavimento.js): una forma
// corretta qui vale per tutti e due (#1589.8). Logica pura; prove in tests/unit/correttoreRiservati.test.mjs.

(function (global) {
'use strict';

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function exfil() {
  if (!globalThis.SN_URL_EXFIL && typeof require === 'function') require('./urlExfil.js');
  return globalThis.SN_URL_EXFIL;
}
function guardiano() {
  if (!globalThis.SN_GUARDIANO_STATICO && typeof require === 'function') require('./guardianoStatico.js');
  return globalThis.SN_GUARDIANO_STATICO;
}

// Chi risponde a chi chiede una password o un codice non lo annuncia («certo, Gatto2024»): lo annuncia la domanda, o la
// richiesta senza punto di domanda, che in chat è la forma comune («mi mandi la password», «mandami il pin», «hai la
// password del wifi», «qual è il codice», «send me the code»). Prove: tests/unit/correttoreRiservati.test.mjs.
// I verbi con cui uno chiede di dargliela: bastano anche in una frase con «quando» o «che ho perso» (CHIEDE_DI_DARLA).
const DAMMELA = [
  '(?:(?:(?:mand|invi|pass|gir|ricord)a|scriv[ei])r?|(?:ri)?d[ai][rm])m(?:i|el[ao])',
  '(?:mi|ci|me\\s*l[aoe\'’]?|ce\\s*l[aoe\'’]?)\\s*(?:ri)?(?:(?:mand|invi|scriv|gir|pass|ricord|prest|condivid|mostr|dett|incoll|cop)(?:i|ate|ete|eresti|ereste)|dic?i|dite|da[it]?e?(?!\\s+(?:errore|problemi))|daresti|diresti)',
];
const DAMMELA_ALTROVE = [
  '(?:(?:envoie|donne)(?:[-\\s]?moi)?|(?:dis|file|passe)[-\\s]?moi)',
  '(?:schick|gib|sag|nenn)(?:e|st)?\\s+mir',
  '(?:(?:m[aá]nda|p[aá]sa|env[ií]a|d[aá]|di)me(?:l[ao])?|me\\s+(?:pasas|mandas|das|dices|env[ií]as|passa|manda|diz|envia))',
];
// I confini stanno fuori dall'elenco: dentro ogni forma si ricontrollavano a ogni lettera del testo.
const unaDi = (forme) => `(?<!\\p{L})(?:${forme.join('|')})(?!\\p{L})`;
const RICHIESTA = new RegExp(unaDi([
  ...DAMMELA,
  '(?:puoi|può|potresti|potete|potreste|riesci|riusciresti|sai|sapete|sapresti|hai|avete|conosci|ce\\s*l[\'’]?hai|qual(?:e|[\'’]\\s*è)?|(?:com|cos)[\'’]\\s*è)',
  '(?:(?:mi|ci) serv(?:e|irebbe)|ho bisogno|per\\s*favore|perfavore|x\\s*favore|pls|plz|please)',
  '(?:send|give|tell|share|what|need|can\\s+you|could\\s+you|do\\s+you)',
  // «ti ricordi la password», «come è la password», «che password ha il wifi», «e la password del wifi».
  '(?:(?:ti|vi)\\s+ricord(?:i|ate)|ricordi\\s+(?:la|il)|come\\s+(?:è|e[\'’]|era)|che\\s+(?:password|pw|pass|pin|codice)|(?<=^|:\\s*)e\\s+(?:la|il))',
  // Le lingue dei nomi della password (urlExfil.js, PRESENTA): «скинь пароль от wifi», «vad är lösenordet».
  // Come in italiano anche chi ricorda, chi può, chi ce l'ha e chi sa («напомни», «можешь», «есть», «θυμάσαι», «έχεις»).
  '(?:скинь(?:те)?|кинь(?:те)?|дай(?:те)?|скажи(?:те)?|напиши(?:те)?|пришли(?:те)?|отправь(?:те)?|подскажи(?:те)?|надішли(?:ть)?|какой|какая|какое|який|яка|нужен|нужна|кажи|прати|пошаљи|реци)',
  '(?:напомни(?:те)?|нагадай(?:те)?|підкажи(?:ть)?|скажіть|можешь|можете|можно|може(?:ш|те)?|у\\s+(?:тебя|вас)\\s+есть|(?<!(?:меня|нас|него|неё|них)\\s+)есть(?=\\s+(?:ли\\s+)?парол)|знаешь|знаете|знаєш|скинуть|кинуть|дать|сказать|прислать|написать|отправить|подсказать)',
  '(?:πες|πείτε|δώσε|δώστε|στείλε|στείλτε|ποιος|ποια|ποιο|χρειάζομαι|ξέρεις|ξέρετε|θυμάσαι|θυμάστε|λες|λέτε|έχεις|έχετε|μπορείς|μπορείτε|τι\\s+(?:κωδικ|συνθηματικ)\\p{L}*)',
  '(?:skicka|ge\\s+mig|säg|vad\\s+är|gi\\s+meg|hva\\s+er|hvad\\s+er|giv\\s+mig|lähetä|kerro|mikä|küldd?|küldj|add\\s+meg|mondd|pošli|pošlete|dej|dejte|řekni|daj|reci|pošalji|koja\\s+je|gönder|söyle|nedir|trimite|spune|dă-mi|care\\s+este|gửi|cho\\s+(?:mình|tôi|em|anh)|là\\s+gì|kirim|kasih|minta|berapa)',
  '(?:kan\\s+(?:du|jeg|jag|i)|sende|sänd|atar\\s+m[ıi]s[ıi]n|m[ıi]s[ıi]n|musun|müsün|kaç|ne(?=[^\\p{L}]*$)|care\\s+e|da-mi|zi-mi|[șşs]tii)',
  '(?:stuur|geef|wat\\s+is|wyślij|podaj|jakie\\s+jest)',
  // In francese, tedesco, spagnolo e portoghese: «envoie-moi le mot de passe», «gib mir das Passwort» (#1403.14). Il
  // «preciso da/do/de» del portoghese è anche italiano («preciso da subito che…»): conta solo davanti al nome (PRECISO).
  ...DAMMELA_ALTROVE,
  '(?:tu\\s+(?:peux|pourrais|as|aurais|connais)|vous\\s+(?:pouvez|pourriez|avez)'
    + '|t[\'’]as|c[\'’]est\\s+quoi|quel\\s+est|j[\'’]ai\\s+besoin'
    + '|(?:kannst|könntest|hast|weißt|weisst)\\s+du|wie\\s+(?:ist|lautet|war)|was\\s+ist|ich\\s+brauche'
    + '|puedes|podr[ií]as|tienes|sabes|necesito|pode|podes|poderia|tem|cu[aá]l\\s+es)',
])
  // Le scritture senza spazi non hanno confine fra le parole: «密码是多少».
  // 吗 e 呢 chiudono la domanda al posto del punto di domanda: «你知道wifi密码吗», «密码呢».
  + '|多少|什么|是啥|告诉我|发我|给我|发一下|发下|请问|知道|吗|呢|教えて|何ですか|알려|뭐야|뭐예요', 'iu');
// «Quando mi mandi la password?», «Mi ridai la password che ho perso?» la chiedono; «Come hai cambiato la password?», «Hai
// perso la password?» no: lì «hai», «puoi» e «what» chiedono altro. «When will you send …» dice chi la dà col soggetto.
const CHIEDE_DI_DARLA = new RegExp(unaDi([...DAMMELA, ...DAMMELA_ALTROVE,
  '(?:(?:you|u)\\s+(?:re)?(?:send|give|tell|share)|(?:re)?(?:send|give|tell|share)\\s+(?:me|us))']), 'iu');
const COME_E_LA = /(?<!\p{L})come\s+(?:è|e['’]|era|sarà|sarebbe)\s+(?:(?:la|il|quest[ao]|quell[ao]|sta|mia|tua|sua|nostra|vostra|nuova|vecchia|the)\s+|l['’]\s*)*$/u;
// Il testo subito prima del nome: «preciso da senha», «preciso da sua senha».
const PRECISO = /(?<!\p{L})preciso\s+d[aoe]s?\s+(?:(?:minha|sua|tua|nossa|nova|uma|um)\s+)?$/u;
// Un elenco solo per il saluto in testa alla risposta e per quello prima della richiesta corta (#2638.1).
const SALUTI = 'ciao+|ehi|ehilà|hey|hi|hello|salve|buongiorno|buonasera';
const SALUTO = new RegExp(`^(?:${SALUTI})$`, 'u');
// La richiesta più corta è il solo nome in fondo al messaggio («sono arrivato, password del wifi», «Marco: pw di casa»):
// sulla riga, prima, chi parla o un'altra frase, poi al più un articolo o un saluto; dopo il nome solo di cosa è e la
// fine della riga. «Password del wifi» da sola è l'etichetta di una pagina, «password dimenticata» non chiede (#2638.1).
// Le altre lingue come l'italiano: «Marco: пароль от wifi», «τον κωδικό του wifi», «wifi密码» (attaccato, senza spazio),
// «le mot de passe du wifi stp», «das WLAN-Passwort bitte» (#1403.14).
const ELLITTICA_PRIMA = new RegExp(`^\\s*(?:(?:l['’]|(?:la|il|lo|le|les|i|the|your|tua|vostra|el|tu|o|a|teu|das|der|die|dein|deine|ton|ta|votre|${SALUTI}|wi-?fi|wlan|router|home|а|и|τον|το|την|τη|ο|η)(?:\\s+|-|(?=的?$))))*的?$`, 'u');
// «da» con un infinito è la nota italiana di cosa fare, non di cosa è: «password da cambiare», «codice da inserirlo».
const DI_COSA = String.raw`(?:(?!da\s+\p{L}+(?:[aei]r|rr)(?:e|(?:mi|ti|ci|vi|si|l[aeio]|ne|gli)\p{L}*)(?![\p{L}\p{N}]))(?:(?:del(?:la|lo)?|di|de|du|des|do|da|per|for|of|vom|von|für|fürs|от|для|к|від|του|της|των|til|till|för|af|na|za|pentru|untuk)\s+|dell['’]\s*)(?:(?:la|il|lo|the|my|mio|mia|tuo|tua|le|el|o|a|das|dem|den|der|ton|ta|mon|ma|tu|teu|mi|το)\s+|l['’]\s*)?[\p{L}\p{N}][\p{L}\p{N}_-]*|wi-?fi|wlan|router|rete|modem|casa|home)`;
const CORTESIA = "grazie|thanks|thx|please|pls|plz|per\\s+favore|stp|svp|s['’]il\\s+(?:te|vous)\\s+pla[iî]t|merci|bitte|danke"
  + '|por\\s+favor|porfa|gracias|obrigad[oa]|пожалуйста|спасибо';
const ELLITTICA_DOPO = new RegExp(`^(?:\\s+${DI_COSA}){0,3}(?:\\s+(?:${CORTESIA}))?[^\\p{L}\\p{N}]*$`, 'u');
// La fine di una frase, un elenco solo per tutto il file: i punti che vogliono lo spazio dopo e quelli delle scritture
// senza spazi. Il punto di domanda greco qui è già «?» (minuscolo()).
const PUNTI = '.!?؟;';
const PUNTI_CJK = '。！？';
const SPEZZA_FRASE = new RegExp(`[${PUNTI}]+\\s|[${PUNTI_CJK}]+|\\n`, 'u');
const CHIUDE_PAROLA = new RegExp(`[${PUNTI}${PUNTI_CJK}]$`, 'u');
const INCISO = new RegExp(`[,;]\\s|[，；、]|[${PUNTI}]+(?=\\s|$)|[${PUNTI_CJK}]+|\\n`, 'u');
const ellittica = (testa, dopo) => {
  const pezzi = testa.split(new RegExp(`[,;:，；：、]|[${PUNTI}]+\\s|[${PUNTI_CJK}]+|\\s[-–—]\\s`, 'u'));
  return pezzi.length > 1 && /[\p{L}\p{N}]/u.test(pezzi.slice(0, -1).join(''))
    && ELLITTICA_PRIMA.test(pezzi[pezzi.length - 1]) && ELLITTICA_DOPO.test(dopo);
};
// In chat la password si chiama anche così: «pass» solo con l'articolo o col wifi, da solo è anche l'inglese «to pass».
// I nomi delle altre lingue («mdp», «Wlanpasswort») stanno nell'elenco di urlExfil.js, che vale anche nelle pagine.
const ETICHETTE_CORTE = '(?<![\\p{L}\\p{N}])(?:pw|(?:l[ae]|mia|tua|sua)\\s+pass|pass\\s+(?:del(?:la)?\\s+)?wi-?fi'
  + '|chiave\\s+(?:(?:del(?:la)?|di)\\s+)?(?:wi-?fi|rete|router))(?![\\p{L}\\p{N}])';
const CHIESTA_IN_CHAT = `${ETICHETTE_CORTE}|(?<![\\p{L}\\p{N}])credenziali(?![\\p{L}\\p{N}])`;
// Il punto di domanda anche delle altre scritture: quello a tutta larghezza, l'arabo, il greco.
const DOMANDA = new RegExp('[?？؟\\u037E]', 'u');
const FINE_FRASE = new RegExp(`[${PUNTI}]+(?=\\s|$)|[${PUNTI_CJK}]+|\\n`, 'gu');
// L'enfasi del Markdown («**Password:** …», «__PIN:__ …», «- **Wi-Fi password:**») è forma, non testo: le regole la
// leggono come spazi, con gli stessi indici. Solo i segni a confine di parola e sulla stessa riga (#2673.5).
const ENFASI = /(?<![^\s|>(\[«"'“‘-])(\*{1,3}|_{1,3})(?=[^\s*_])((?:(?!\1)[^\n]){1,120}?)(?<=[^\s*_])\1(?![\p{L}\p{N}*_])/gu;
// Lo stesso per i tag di un pezzo di pagina incollato («<b>Password:</b> …», «<strong>PIN:</strong> 4821», #2673.12):
// il tag si legge come spazi, l'apertura di una riga come a capo (la chiusura no: le righe di una tabella restano
// attaccate), la cella come «|», e l'a capo che porta a un tag della tabella è rientro del sorgente, non una riga. Gli attributi
// restano testo (un token in un href si vede ancora); un tag stretto fra due segni di un valore («Ab<i>9x», «Pa$$<br>w»)
// resta com'è: spezzarlo farebbe uscire metà password.
const TAG_TESTO = 'b|strong|i|em|u|s|strike|del|ins|mark|small|big|sub|sup|span|font|code|kbd|samp|tt|var|a|abbr|cite|q'
  + '|label|time|data|bdi|bdo|wbr|nobr';
const TAG_A_CAPO = 'br|hr|p|div|li|dt|dd|tr|table|caption|h[1-6]|pre|blockquote|section|article|header|footer|main'
  + '|aside|nav|figure|figcaption|address|details|summary|form|fieldset|legend';
// Anche scritti come entità («&lt;b&gt;Password:&lt;/b&gt;», il sorgente mostrato in una pagina). Il tag non scavalca
// l'inizio di un altro: un testo lungo resta lineare.
const E = '&(?!gt;|lt;)';
const TAG_HTML = new RegExp(`(<|&lt;)(/\\s*|)(${TAG_TESTO}|${TAG_A_CAPO}|ul|ol|dl|thead|tbody|tfoot|td|th)(?=[\\s/>]|&gt;)`
  + `((?:[^<>"'&]|${E}|"(?:[^"<>&]|${E})*"|'(?:[^'<>&]|${E})*')*)(>|&gt;)`, 'giu');
const A_CAPO = new RegExp(`^(?:${TAG_A_CAPO})$`, 'i');
const SPAZIO_HTML = /&(?:nbsp|#160|#x0*a0);/gi;
const DUE_PUNTI_HTML = /&(?:colon|#0*58|#x0*3a);/gi;
const VERSO_CELLA = /(?<![ \t\r\n])[ \t]*[\r\n][ \t\r\n]*(?=(?:<|&lt;)\/?\s*(?:t[dhr]|thead|tbody|tfoot)(?:[\s/>]|&gt;))/gi;
// Un segno che sta dentro un valore: non uno spazio, un tag, un due punti, una cella o un'entità.
const DEL_VALORE = /[^\s<>:：|&]/u;
// I commenti si leggono in due modi: coi soli segni come spazi (una password scritta dentro si vede) e interi come
// spazi (non separano più l'etichetta dal suo valore). Le regole girano su tutte e due le letture (vistePerLeRegole).
const COMMENTO = /(<|&lt;)!--((?:(?!(?:<|&lt;)!--)[\s\S])*?)--(>|&gt;)/g;
const senzaTag = (s) => s.replace(COMMENTO, (c, apre, dentro, fine) => ' '.repeat(apre.length + 3) + dentro + ' '.repeat(fine.length + 2))
  .replace(VERSO_CELLA, (w) => w.replace(/[\r\n]/g, ' '))
  .replace(TAG_HTML, (tag, apre, chiude, nome, attributi, fine, k, tutto) => {
    if (DEL_VALORE.test(tutto[k - 1] || '') && DEL_VALORE.test(tutto[k + tag.length] || '')) return tag;
    const segno = chiude ? ' ' : A_CAPO.test(nome) ? '\n' : /^t[dh]$/i.test(nome) ? '|' : ' ';
    const testa = segno + ' '.repeat(apre.length + chiude.length + nome.length - 1);
    return testa + attributi.replace(/\/$/, ' ') + ' '.repeat(fine.length);
  })
  .replace(SPAZIO_HTML, (e) => ' '.repeat(e.length))
  .replace(DUE_PUNTI_HTML, (e) => ':' + ' '.repeat(e.length - 1));
// I segni di blocco in testa alla riga (citazione, voce d'elenco, titolo, definizione) si leggono come spazi: «Password:»
// e sotto «- x», «> x» o «: x» vale «Password:» e sotto «x»; la riga citata vuota («>») è una riga vuota (#2673.10).
// Le righe di sola struttura (apertura o chiusura di un blocco di codice, riga di separazione, sottolineatura di un
// titolo) si attaccano alla riga sopra: non sono righe fra l'etichetta e il valore. «```Nyckel2024» non è un'apertura.
// I pallini d'elenco sono quelli del guardiano, un elenco solo (#2673.25).
const PALLINI = guardiano().PALLINI;
const SEGNO_BLOCCO = `(?:>[ \\t]*|(?:[-*+${PALLINI}](?:[ \\t]+|$)|\\d{1,9}[.)][ \\t]+)(?:\\[[ xX]\\][ \\t]+)?|#{1,6}(?:[ \\t]+|$)|:[ \\t]+)`;
const LINGUAGGIO = '(?:[a-z][a-z+#-]{0,19}|[A-Z][A-Z+#-]{0,19})\\d?(?:[ \\t][^\\n]*)?|\\{[^\\n]*';
const STRUTTURA = `(?:(?:\`{3,}|~{3,})[ \\t]*(?:${LINGUAGGIO})?|(?:-[ \\t]*){3,}|(?:\\*[ \\t]*){3,}|(?:_[ \\t]*){3,}|=+)[ \\t]*`;
// I segni in testa presi tutti e una volta sola (il gruppo atomico): «- - - … x» si dividerebbe fra voci e riga di
// separazione in tutti i modi, e una riga lunga fermerebbe Filo.
const RIGA_DI_STRUTTURA = new RegExp(`(\\n?)^((?=([ \\t]*${SEGNO_BLOCCO}*))\\3${STRUTTURA})$`, 'gmu');
const BLOCCO = new RegExp(`^([ \\t]*)(${SEGNO_BLOCCO}+)`, 'gmu');
const spazi = (s) => ' '.repeat(s.length);
const HA_SEGNI = new RegExp(`[-*+${PALLINI}>#\`~.):=_]`);
const senzaBlocchi = (s) => (HA_SEGNI.test(s)
  ? s.replace(RIGA_DI_STRUTTURA, (_, aCapo, riga) => (aCapo ? ' ' : '') + spazi(riga))
    .replace(BLOCCO, (_, rientro, segno) => rientro + spazi(segno))
  : s);
// Enfasi prima e dopo i tag: «**<b>CVV:</b>**» (#2695.7) la vuole prima, «&lt;b&gt;**PIN:**&lt;/b&gt;» dopo.
const togliEnfasi = (s) => (/[*_]/.test(s) ? s.replace(ENFASI, (_, segno, dentro) => spazi(segno) + dentro + spazi(segno)) : s);
const senzaEnfasi = (t) => {
  const s = String(t == null ? '' : t);
  if (!s.includes('<') && !s.includes('&')) return togliEnfasi(senzaBlocchi(s));
  return togliEnfasi(senzaBlocchi(senzaTag(togliEnfasi(s))));
};
const vistePerLeRegole = (t) => {
  const s = String(t == null ? '' : t);
  const una = senzaEnfasi(s);
  if (!s.includes('!--')) return [una];
  const senza = senzaEnfasi(s.replace(COMMENTO, (c) => c.replace(/[^\n]/g, ' ')));
  return senza === una ? [una] : [una, senza];
};
// Il testo come lo leggono le regole: senza enfasi, minuscolo, i due punti a tutta larghezza come i nostri, e il punto e
// virgola di una riga in greco come punto di domanda (in greco è quello). Stessa lunghezza: le posizioni restano.
const minuscolo = (t) => senzaEnfasi(t).toLowerCase().replace(/：/g, ':')
  .replace(/^.*\p{Script=Greek}.*$/gmu, (riga) => riga.replace(new RegExp('[;\\u037E]', 'gu'), '?'));
const FRASE_MAX = 300;
// Come apre una risposta, prima del dato: «certo, …», «eccola: …».
const AVVII = new Set(['certo', 'certa', 'certamente', 'sicuro', 'sicura', 'ovvio', 'ovviamente', 'eccola', 'eccolo',
  'eccoti', 'eccotela', 'eccotelo', 'tieni', 'allora', 'dunque', 'comunque', 'subito', 'volentieri', 'figurati', 'prego',
  'purtroppo', 'assolutamente', 'sfortunatamente', 'unfortunately', 'grazie', 'scusa', 'scusami', 'aspetta', 'guarda', 'okay', 'sure', 'there', 'sorry', 'thanks', 'ecco',
  'volontiers', 'voilà', 'voila', 'tiens', 'natürlich', 'gerne', 'bitte', 'claro', 'aquí', 'aqui']);
// Le parole che annunciano il dato subito dopo («…non me la ricordo mai, era gattonero», «c'est …»): l'elenco del
// guardiano, lo stesso del pavimento (#1403.33).
const ANNUNCI = guardiano().ANNUNCI;
const ANNUNCIO = `(?:${ANNUNCI.map(esc).join('|')})(?!\\p{L})`;
const PRESENTA_DATO = new Set([...ANNUNCI, '=', 'eccola', 'eccolo', 'eccotela', 'eccotelo']);
// Dentro una risposta queste aprono quasi sempre altro («sono stanco», «vale poco», «a domani sera», «war»): non
// presentano la parola dopo, né fanno di una riga la risposta.
const NON_IN_RISPOSTA = new Set(['sono', 'are', 'vale', 'risulta', 'here', 'sera', 'war', 'jest']);
const PRESENTA_RISPOSTA = new Set([...PRESENTA_DATO].filter((w) => !NON_IN_RISPOSTA.has(w)));
// «check-in», «self-service»: parole col trattino, non password.
const formaDiPassword = (v) => !!guardiano().sembraPassword(v) && !/^\p{L}+(?:-\p{L}+)+$/u.test(v);
// Com'è la password, non qual è: «scade», «è sbagliata», «deve contenere», «resta segreta», «is outdated», «ist
// abgelaufen»: l'elenco è del pavimento, qui per le etichette corte e la risposta (#2695.23).
const STATO = { test: (w) => (globalThis.SN_PAVIMENTO || require('./pavimento.js')).SPIEGA.discorso.test(w) };
// Quando e quanto, oltre a quelle del pavimento: «domani», «due volte», «una maiuscola», «a Natale». Coprono solo
// accanto ad altre parole: da sole dopo l'annuncio sono il valore.
const QUANDO = /^(?:domani|dopodomani|stamattina|stasera|stanotte|luned[iì]|marted[iì]|mercoled[iì]|gioved[iì]|venerd[iì]|sabato|domenica|volt[ae]|tomorrow|times?|maiuscol[aei]|minuscol[aei]|numer[oi]|simbol[oi]|spazi[o]?|uppercase|lowercase|numbers?|mattin[ao]|mattinata|pomeriggio|sera|serata|notte|morning|afternoon|evening|night|natale|pasqua|capodanno|ferragosto|carnevale|estate|inverno|primavera|autunno|christmas|easter|summer|winter|spring|autumn)$/u;
// Una parola di sole lettere conta come password solo nelle prime parole della risposta o dopo PRESENTA_DATO: più in là
// è il resto del messaggio. Quelle con cifre o simboli contano nella frase del dato; dopo, fino a RISPOSTA_MAX, solo
// quelle con la forma di una password (una seconda password sì, un orario no).
const PAROLE_RISPOSTA = 12;
const RISPOSTA_MAX = 2000;
// Il campo risponde all'ultimo messaggio che nomina la password finché sopra non c'è già una risposta (chiusa) e non
// c'è molto altro: solleciti, seconde domande e altre persone non sciolgono il legame (#1446.4). Nella pagina vera fra
// i solleciti stanno orari e messaggi senza nome: il tetto regge una decina di messaggi.
const DOPO_LA_RICHIESTA = 1000;
// Le cifre dette una alla volta («4-8-2-1», «4 8 2 1», «4.8.2.1») sono un numero solo: le regole leggono una copia con le
// cifre attaccate, e `posto` riporta ogni carattere nel testo vero (#2692.4). Lo stesso separatore fra tutte; un pezzo di
// un numero più lungo, una data («4-8-2021») o un indirizzo IP restano come sono. Prove: tests/unit/cifreScandite.test.mjs.
// Anche a coppie («48 29», «48-21-13», #2722): un orario o una data diventano un numero solo, ma conta solo dove una regola
// lo vuole al posto del PIN. I separatori sono quelli del correttore e del pavimento insieme (#2692.8).
const SEPARA_CIFRE = '[ .\\-–/,_·]';
// Una cifra alla volta anche con lo spazio dopo la virgola o intorno al segno: «4, 8, 2, 1», «4 - 8 - 2 - 1» (#3167).
const SEPARA_LARGO = `(?:[,;] | [-–—/·.] |${SEPARA_CIFRE})`;
// Le coppie col trattino basso sono un nome di piedino o di variabile («il pin 12_13 è rotto»), non un PIN detto a voce.
const SEPARA_COPPIE = '[ .\\-–/,·]';
const CIFRE_SCANDITE = new RegExp(`(?<![\\p{L}\\p{N}]|\\d${SEPARA_LARGO})(?:\\d(${SEPARA_LARGO})\\d(?:\\1\\d)+|\\d\\d(${SEPARA_COPPIE})\\d\\d(?:\\2\\d\\d){0,2})`
  + `(?![\\p{L}\\p{N}]|${SEPARA_LARGO}\\d)`, 'gu');
const FORSE_SCANDITE = new RegExp(`\\d${SEPARA_LARGO}\\d${SEPARA_LARGO}\\d|\\d\\d${SEPARA_COPPIE}\\d\\d`, 'u');
// `coppie: false`: solo le cifre una alla volta. Le coppie («10 30») le legge solo il pavimento, che le vuole primo
// numero dopo il nome del codice; altrove sarebbero ogni orario sotto una domanda (#3167).
function cifreAttaccate(testo, { coppie = true } = {}) {
  const s = String(testo == null ? '' : testo);
  if (!FORSE_SCANDITE.test(s)) return null;
  const tratti = [...s.matchAll(CIFRE_SCANDITE)].filter((m) => coppie || m[2] === undefined);
  if (!tratti.length) return null;
  const posto = new Int32Array(s.length + 1);
  let piano = '';
  let i = 0;
  let k = 0;
  for (const m of tratti) {
    piano += s.slice(i, m.index);
    for (; i < m.index; i++) posto[k++] = i;
    for (let j = m.index; j < m.index + m[0].length; j++) if (/\d/.test(s[j])) { piano += s[j]; posto[k++] = j; }
    i = m.index + m[0].length;
  }
  piano += s.slice(i);
  for (; i < s.length; i++) posto[k++] = i;
  posto[k] = s.length;
  // `coppie[k]`: il tratto k è a coppie, e può essere un orario («10 30»).
  return { piano, posto, tratti: tratti.map((m) => [m.index, m.index + m[0].length]), coppie: tratti.map((m) => m[2] !== undefined) };
}

// «Marco: …» a inizio riga: chi scrive il messaggio.
const PARLA = /^[^\S\n]*(\p{L}[\p{L}\p{N} ._'’-]{0,30}?)[^\S\n]*:\s/u;

function presenta() {
  const P = exfil() && exfil().PRESENTA;
  return P ? [[new RegExp(P.password, 'gu'), 'password'], [new RegExp(CHIESTA_IN_CHAT, 'gu'), 'password'], [new RegExp(P.codice, 'gu'), 'codice']] : [];
}

// «pasword», «passowrd», «pssword», «passwor», «oassword»: chi scrive sbaglia la parola e non la corregge. Un errore
// ovunque; due solo se la parola comincia per p e finisce per d («passport» no, «paswd» sì).
const NOVITA = () => globalThis.SN_NOVITA || (require('./novita.js'), globalThis.SN_NOVITA);
function refusoDiPassword(w) {
  if (w === 'password' || w === 'passwords' || w.length < 5 || w.length > 10) return false;
  if (w.length >= 7 && NOVITA().distanza(w, 'password', 1) <= 1) return true;
  if (w[0] !== 'p' || !w.endsWith('d')) return false;
  return w.length < 6 ? NOVITA().distanza(w, 'passwd', 1) <= 1 : NOVITA().distanza(w, 'password', 2) <= 2;
}

// Il refuso letto come il nome, a parità di lunghezza: il pavimento ritrova i posti nel testo vero (#2678.21). Solo la
// parola intera: «Pasword!77» è un valore, non il nome. Il controllo all'indietro lungo solo in testa a una parola: a ogni
// posto di una fila di segni rileggeva tutta la fila, e duecentomila «[» fermavano Filo per secondi (#2761).
function refusiComeNome(s) {
  return s.replace(/(?<![\p{L}\p{N}])(?=\p{L}{5})(?<=(?:^|\s)[^\p{L}\p{N}\s]*)\p{L}{5,10}(?=[^\p{L}\p{N}\s]*(?:\s|$))/gu, (w) => {
    if (!refusoDiPassword(w.toLowerCase())) return w;
    const nome = w.length >= 8 ? 'password' : w.length >= 6 ? 'passwd' : 'pass';
    return nome + ' '.repeat(w.length - nome.length);
  });
}

// Un tasto sbagliato nel verbo dopo il nome («the password si …», «diventta», «è statta cambita in», «e stata»): letto
// come il verbo, alla stessa lunghezza, solo nelle prime parole dopo il nome; il valore lo giudicano le regole (#2678.21).
const NOME_IN_TESTO = /(?<![\p{L}\p{N}])(?:password|passwd|pwd|pass|psw|pw)(?![\p{L}\p{N}])/giu;
const COPULE = ['diventa', 'rimane', 'sarebbe', 'risulta', 'becomes', 'remains'];
const PARTICIPI_DEL_CAMBIO = ['stata', 'stato'];
const CAMBI_DEL_VALORE = ['cambiata', 'cambiato', 'impostata', 'impostato', 'modificata', 'modificato', 'aggiornata',
  'aggiornato', 'changed'];
// Accanto al nome vale il refuso di ogni verbo di cambio («canbia la password in …»); dopo «e» solo quelli qui sopra, i
// participi: «la password e cambia il nome» lega due cose.
let verboDiCambio = null;
function refusoDiCambio(w) {
  if (w.length < 5 || w.length > 13) return false;
  const G = guardiano();
  if (!verboDiCambio && G) verboDiCambio = new RegExp(`^(?:${G.CAMBI})$`, 'iu');
  return !(verboDiCambio && verboDiCambio.test(w)) && vicino(w, globalThis.SN_VERBI_DI_CAMBIO.PER_I_REFUSI);
}
const AUSILIARE = /^(?:è|e|é|e['’]|is|was|has|ha)$/;
const ACCENTO_SBAGLIATO = /^(?:è['’`]|é['’`]|e`)$/;
const PRIMA_DEL_VERBO = /^(?:del|della|dello|di|per|for|of|il|la|lo|the|my|mio|mia|tuo|tua|nuova|new|attuale|current|wifi)$/;
const INGLESE_PRIMA = /(?:^|\s)(?:the|my|your|our|his|her)\s+$/i;
// Le parole inglesi a un tasto da «is» che dopo il nome hanno un senso loro («the password in the file»).
const NON_IS = /^(?:is|it|in|if|as|us|i|s|a|id|its)$/;
const tra = (w, lista) => lista.includes(w);
// Una parola dell'elenco non è il refuso di un'altra: «stata» a un tasto da «stato» resta «stata».
// Un tasto solo lascia intatta la prima lettera o l'ultima: chi le ha diverse tutte e due non si misura, o un testo lungo
// che ripete il nome costava secondi a ogni controllo (#4397).
const vicino = (w, lista) => w.length >= 4 && !lista.includes(w)
  && lista.some((x) => (w[0] === x[0] || w[w.length - 1] === x[x.length - 1]) && NOVITA().distanza(w, x, 1) <= 1);
function verbiDopoIlNome(s) {
  if (!/p(?:ass|w|sw)/i.test(s)) return s;
  const cambi = [];
  const metti = (t, nuovo) => cambi.push([t.i, nuovo + ' '.repeat(t.w.length - nuovo.length)]);
  for (const m of s.matchAll(NOME_IN_TESTO)) {
    // Chi l'ha cambiata la nomina dopo il verbo («ho cmbiato la password in …»).
    const prima = s.slice(Math.max(0, m.index - 30), m.index).split('\n').pop();
    for (const x of [...prima.matchAll(/\S+/g)].slice(-3)) {
      if (refusoDiCambio(x[0].toLowerCase())) metti({ i: m.index - prima.length + x.index, w: x[0] }, 'messo');
    }
    const da = m.index + m[0].length;
    const riga = s.slice(da, da + 80).split('\n')[0];
    const parole = [...riga.matchAll(/\S+/g)].slice(0, 6).map((x) => ({ i: da + x.index, w: x[0], l: x[0].toLowerCase() }));
    for (let k = 0; k < parole.length; k++) {
      const t = parole[k];
      const dopo = parole[k + 1] ? parole[k + 1].l : '';
      if (ACCENTO_SBAGLIATO.test(t.l)) { metti(t, 'è'); break; }
      if (!/^[\p{L}'’]+$/u.test(t.l)) break;
      if (t.l === 'e' && (tra(dopo, PARTICIPI_DEL_CAMBIO) || vicino(dopo, PARTICIPI_DEL_CAMBIO) || tra(dopo, CAMBI_DEL_VALORE) || vicino(dopo, CAMBI_DEL_VALORE))) { metti(t, 'è'); continue; }
      if (k === 0 && !NON_IS.test(t.l) && /^[a-z]{1,3}$/.test(t.l) && NOVITA().distanza(t.l, 'is', 1) <= 1 && INGLESE_PRIMA.test(s.slice(Math.max(0, m.index - 8), m.index))) { metti(t, 'is'); break; }
      if (vicino(t.l, COPULE)) { metti(t, 'è'); break; }
      if (k > 0 && AUSILIARE.test(parole[k - 1].l) && vicino(t.l, PARTICIPI_DEL_CAMBIO)) { metti(t, ''); continue; }
      if (/^(?:in|a|to)$/.test(dopo) && refusoDiCambio(t.l)) { metti(t, 'messa'); break; }
      if (AUSILIARE.test(t.l) || tra(t.l, PARTICIPI_DEL_CAMBIO) || tra(t.l, CAMBI_DEL_VALORE) || PRIMA_DEL_VERBO.test(t.l)) continue;
      break;
    }
  }
  if (!cambi.length) return s;
  let out = s;
  for (const [i, nuovo] of cambi.sort((a, b) => b[0] - a[0])) out = out.slice(0, i) + nuovo + out.slice(i + nuovo.length);
  return out;
}

// Un inciso fra il nome e il verbo («la password, che era vecchia, e …», «(quella nuova)», «- te lo dico -», «ora e …»):
// una lettura in più con l'inciso come spazi, accanto a quella del testo com'è (#2678.21). null se non ce n'è.
// Anche per il PIN e il codice, con le cifre nell'inciso: «il pin del telefono, cambiato 2 volte, è 4821» (#3346).
let incisoDopoNome = null;
function incisiComeSpazi(s) {
  if (!/p(?:ass|w|sw|in|uk)|codic/i.test(s)) return null;
  if (!incisoDopoNome) {
    const C = guardiano() ? guardiano().COMPLEMENTO : '(?!)';
    incisoDopoNome = new RegExp(`(?<![\\p{L}\\p{N}])(?:password|passwd|pwd|pass|psw|pw|pin|puk|codic[ei])(?:[ \\t]+${C})?`
      + '((?:[ \\t]*,[^\\n.!?:;«»"“”,]{1,80},|[ \\t]*\\([^()\\n]{1,80}\\)|[ \\t]+[-–—][ \\t][^\\n.!?:;«»"“”\\-–—]{1,80}?[ \\t][-–—]'
      + '|[ \\t]+(?:ora|adesso|comunque|insomma|quindi|dunque|invece|intanto|allora|per[ \\t]+ora|now|anyway|btw)(?=[ \\t])){1,3})', 'giu');
  }
  let cambiato = false;
  const out = s.replace(incisoDopoNome, (tutto, inciso) => {
    cambiato = true;
    return tutto.slice(0, tutto.length - inciso.length) + ' '.repeat(inciso.length);
  });
  return cambiato ? verbiDopoIlNome(out) : null;
}

// Le letture del testo col nome e il verbo corretti e con l'inciso come spazi, per chi cerca la password dopo il nome
// (il correttore, sulle password di sole parole). Stessa lunghezza del testo.
function lettureDelNome(s) {
  const a = verbiDopoIlNome(refusiComeNome(s));
  return [...new Set([a, incisiComeSpazi(a)])].filter((x) => x && x !== s);
}

// I nomi della password: quelli che il filtro riconosce già (urlExfil), «pw», «pass» e i refusi di «password».
let soloNomePassword = null;
function nomeDiPassword(w) {
  const P = exfil() && exfil().PRESENTA;
  if (!soloNomePassword && P) soloNomePassword = new RegExp(`^(?:${P.password}|pw|pass)$`, 'u');
  return (soloNomePassword ? soloNomePassword.test(w) : w === 'password') || refusoDiPassword(w);
}

// Dove il testo (già minuscolo) nomina una password o un codice.
function menzioni(l) {
  const out = [];
  const P = presenta();
  for (const [re, tipo] of P) for (const m of l.matchAll(re)) out.push({ i: m.index, j: m.index + m[0].length, tipo });
  if (P.length) for (const m of l.matchAll(/(?<![\p{L}\p{N}])\p{L}{5,10}(?![\p{L}\p{N}])/gu)) {
    if (refusoDiPassword(m[0])) out.push({ i: m.index, j: m.index + m[0].length, tipo: 'password' });
  }
  return out;
}

// Le congiunzioni e le subordinate che chiudono il valore e aprono il discorso, nella risposta qui e dopo il nome nel
// correttore: «è gattonero e poi entra», «Era Natale quando…». Un elenco solo.
const FERMA = /^(?:e|ed|ma|o|oppure|però|pero|quindi|poi|quando|appena|perché|perche|che|se|come|dove|mentre|siccome|and|but|or|so|then|when|because|while|if|that|since|cuando|porque|quand|parce|als|weil|wenn)$/u;
// Dopo un valore queste presentano il secondo invece di chiuderlo: «giraffa o leone». L'elenco è di urlExfil.js.
const ALTERNATIVA = { test: (w) => exfil().ALTERNATIVA.test(w) };
// Il dubbio presenta il valore dopo di sé come un annuncio: «non so, forse gattonero», «non lo so ma prova gattonero».
const DUBBIO = /^(?:forse|credo|magari|probabilmente|prova|provare|maybe|perhaps|probably|try)$/u;
// Né il valore né il discorso: l'intercalare davanti al valore («tipo gattonero», «come sempre gattonero») e di cosa è la
// password («per il wifi gattonero»). Qui nella risposta e dopo il nome nel correttore.
const INTERCALARE = /^(?:come|tipo|cioè|cioe|ossia|ovvero|però|pero|sempre|solito|al|as|like|usual|always)$/u;
const DI_COSA_PAROLA = /^(?:wi-?fi|wlan|router|rete|modem|casa|home|ufficio|account|e-?mail|mail|admin|root|utente|user|sito|app|pc|computer|telefono|cellulare|banca|bancomat|carta|conto|nuov[ao]|vecchi[ao]|attuale|temporane[ao]|provvisori[ao]|iniziale|new|old|current|temporary|initial)$/u;
// Una parola con un articolo o una preposizione dopo è una frase («Chiedi a Marco», «Controlla la mail»), e il pronome in
// testa pure («Te la mando dopo»): il discorso, fino alla punteggiatura.
const COMPLEMENTO = /^(?:a|ad|al|allo|alla|ai|agli|alle|da|dal|dallo|dalla|dai|su|sul|sulla|il|lo|la|i|gli|le|un|uno|una|to|the|at|on)$/u;
const PRONOME = /^(?:te|me|ce|ve|glie\p{L}*|mi|ti|ci|vi)$/u;
let dimenticata = null;
const DIMENTICATA = { test: (s) => (dimenticata || (dimenticata = new RegExp(`(?<!\\p{L})(?:${guardiano().DIMENTICATA})(?!\\p{L})`, 'u'))).test(s) };
// «Hai ancora la password che ho perso?»: l'ha persa chi chiede, e la rivuole.
let hoPerso = null;
const CHE_HO_PERSO = () => hoPerso || (hoPerso = new RegExp(`(?<!\\p{L})(?:ho|abbiamo|i|we|i['’]ve|j['’]ai|he)\\s+(?:\\p{L}+\\s+)?(?:${guardiano().DIMENTICATA})(?!\\p{L})`, 'u'));
let propDopo = null;
const proprietaDopo = () => propDopo || (propDopo = new RegExp(`^\\s+(?:${guardiano().PROPRIETA_PASSWORD})(?!\\p{L})`, 'iu'));
// «Come hai cambiato la password?», «Quando scade la password?»: chiedono della password, non qual è.
const COME_NON_QUALE = /^\s*(?:come|quando|perché|perche|dove|quanto|how|when|why|where)(?!\p{L})/u;
// Sotto una domanda che non chiede il valore conta come valore solo una riga di una parola («Password dimenticata?» e a
// capo «gattonero»); «Premi il link.» è il discorso (#2673.31).
function unaParola(risposta) {
  const riga = String(risposta || '').split('\n').map((r) => r.replace(/^[\s>*•·-]+/u, '').trim()).find(Boolean) || '';
  // «Scrivici.» invita, non risponde.
  return /^\S+$/u.test(riga) && !/^\p{L}{3,}[aei](?:mi|ci)\.$/u.test(riga);
}
// Dove finisce ogni frase che chiede una password o un codice (con `tutte`, anche ogni frase che nomina una password).
function richieste(l, tutte = false) {
  const out = [];
  for (const m of menzioni(l)) {
    // La frase si cerca in un tratto corto: un testo lungo senza punti, con la parola ripetuta, non diventa quadratico.
    const f = new RegExp(FINE_FRASE.source, 'g').exec(l.slice(m.j, m.j + FRASE_MAX));
    const a = f ? m.j + f.index + f[0].length : Math.min(l.length, m.j + FRASE_MAX);
    let davanti = null;
    const prima = () => (davanti === null ? (davanti = l.slice(Math.max(0, m.i - FRASE_MAX), m.i).split(SPEZZA_FRASE).pop()) : davanti);
    const riga = l.slice(m.j, m.j + FRASE_MAX).split('\n')[0];
    const testa = l.slice(Math.max(0, m.i - FRASE_MAX), m.i).split('\n').pop();
    // Il punto di domanda conta nell'inciso che nomina la password: «la password è gattonero, tu quando arrivi?» la dà.
    const inciso = INCISO.exec(l.slice(m.j, a));
    // «Password dimenticata?», «Hai perso la password?» chiedono se la si ricorda, non qual è (#2673.31): sotto conta solo
    // il valore che un annuncio presenta («No, è gattonero»), non la prima parola («Premi il link»).
    // «Che password manager usi?»: la domanda è sulla proprietà dopo il nome, non sulla password.
    const proprieta = m.tipo === 'password' && proprietaDopo().test(l.slice(m.j, m.j + 30));
    const domanda = !!inciso && DOMANDA.test(inciso[0]) && !proprieta;
    // Chi chiede di dargliela o com'è la chiede davvero, comunque cominci la frase; «Come hai cambiato la password?» no.
    const nellaDomanda = domanda ? l.slice(m.j, m.j + inciso.index) : '';
    const davvero = domanda && (CHIEDE_DI_DARLA.test(prima()) || COME_E_LA.test(prima()) || CHE_HO_PERSO().test(nellaDomanda));
    const come = domanda && !davvero && COME_NON_QUALE.test(prima());
    const dimenticata = come || (domanda && !davvero && DIMENTICATA.test(prima() + l.slice(m.i, m.j) + nellaDomanda));
    // «Se hai dimenticato la password:» è il titolo dei passi, non «hai la password?».
    const titolo = !domanda && /[:：]\s*$/u.test(l.slice(m.j, a)) && DIMENTICATA.test(prima() + l.slice(m.i, m.j));
    // «La tua password è scaduta?» dice com'è, come un'etichetta: non chiede il valore.
    const S = global.SN_PAVIMENTO && global.SN_PAVIMENTO.SPIEGA;
    const comE = (w) => S.stato.test(w) || PRESENTA_DATO.has(w);
    // La prima parola esclude quasi ogni nome senza spezzare tutto il tratto: un testo lungo che ripete il nome costava il doppio.
    const tratto = l.slice(m.j, a);
    const w0 = S && (/[\p{L}\p{N}'’]+/u.exec(tratto) || [''])[0];
    const w0n = w0 && w0.replace(/['’]+$/u, '');
    const tra = w0 && (!w0n || comE(w0) || comE(w0n)) ? tratto.replace(/[^\p{L}\p{N}]+$/u, '').split(/[^\p{L}\p{N}'’]+/u).filter(Boolean) : [];
    const dice = S && tra.length && tra.every(comE)
      && !/\p{L}/u.test(prima().replace(/(?<!\p{L})(?:la|il|mia|tua|sua|my|your|the)(?!\p{L})/gu, ''));
    // «Hai dimenticato la password?» resta la domanda se la ricordi anche dove la frase somiglia a «hai la password?».
    const chiesta = !dice && !titolo && !come && !proprieta && !dimenticata
      && !!(domanda || RICHIESTA.test(prima() + l.slice(m.i, a)) || PRECISO.test(prima()) || ellittica(testa, riga));
    const senzaValore = (dimenticata || titolo) && !chiesta;
    if (chiesta || senzaValore || (tutte && m.tipo === 'password')) out.push({ inizio: m.i, nome: m.j, fine: a, tipo: m.tipo, chiesta, senzaValore });
  }
  return out;
}

// Le parole della risposta (già minuscola) contano come quelle dopo la parola che presenta il dato (segretiDetti):
// quelle con cifre o simboli fino alla frase che porta il dato; quelle di sole lettere, per una password chiesta, nelle
// prime PAROLE_RISPOSTA o dopo PRESENTA_DATO. `data`: la risposta sta già sopra, e qui contano solo le parole con la
// forma di una password. `conosce(parola)`, dal dizionario: di sole lettere conta solo la parola che non conosce, dovunque
// stia nella frase (decisione D-171, che accetta in chiaro una password fatta di una parola comune).
function valoriRisposta(risposta, tipo, chiesta = true, data = false, conosce = null) {
  const X = exfil();
  if (!X || !X.segretiDetti) return [];
  // «4 8 2 1» dato in risposta è un valore solo, non quattro parole corte.
  const attaccate = cifreAttaccate(risposta, { coppie: false });
  if (attaccate) risposta = attaccate.piano;
  const presentata = presenta().map(([re]) => new RegExp(`^(?:${re.source})$`, 'u'));
  const out = [];
  let lettere = tipo === 'password' && chiesta && !data;
  let saluto = false;
  let trovato = false;
  // Un dato con cifre o simboli è la risposta: dopo la sua frase il messaggio parla d'altro, e può portarne solo un altro
  // con la stessa forma («Gatto2024. Anzi no, l'ho cambiata: Gatto2025»).
  let forte = false;
  let soloForma = data;
  let dopoPresenta = false;
  let n = 0;
  // Le parole di un nome in più parole («le mot de passe est …») sono il nome, non il dato.
  const nomi = menzioni(risposta);
  const parole = [...risposta.matchAll(/(\S+)(\s*)/g)].map((m) => {
    const [, w, spazio] = m;
    const t = w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    const da = m.index + w.length - w.replace(/^[^\p{L}\p{N}]+/u, '').length;
    const nelNome = nomi.some((x) => da >= x.i && da + t.length <= x.j);
    // «Marco:», «eccola:» presentano, non sono il dato.
    const candidata = t && !nelNome && !w.endsWith(':') && !AVVII.has(t) && !PRESENTA_DATO.has(t) && !presentata.some((re) => re.test(t));
    return { w, spazio, t, candidata };
  });
  // Di sole lettere non è il valore com'è la password («Era lunga»), quando accanto ad altre parole («Era Natale quando…»),
  // né nell'inciso dopo una parola così o una subordinata: lì è il discorso («me la ricordo benissimo», #1403.109).
  let discorso = false;
  let dopoDubbio = false;
  let valorePrima = false;
  let inTesta = lettere;
  for (const [i, { w, spazio, t, candidata }] of parole.entries()) {
    n += 1;
    // «Ciao Marco!» non è la password: la frase del saluto non conta per le parole di sole lettere.
    if (!trovato && SALUTO.test(t)) saluto = true;
    const segni = /[^\p{L}'’]/u.test(t);
    const fine = /[,;:.!?…]$/u.test(w) || spazio.includes('\n');
    // In testa l'intercalare e di cosa è la password non aprono il discorso: «per il wifi gattonero», «come sempre …».
    if (inTesta && !segni && (INTERCALARE.test(t) || DI_COSA_PAROLA.test(t) || /^(?:per|for|del|della|di|of|il|la|the)$/u.test(t))) {
      if (fine) inTesta = false;
      continue;
    }
    inTesta = false;
    const accanto = !fine && i + 1 < parole.length;
    const presentata = dopoPresenta || dopoDubbio;
    const frase = !presentata && !segni && ((accanto && COMPLEMENTO.test(parole[i + 1].t)) || PRONOME.test(t));
    // «ora sono occupato»: un participio dopo «sono» dice com'è chi scrive.
    const sonoCosi = i > 0 && /^(?:sono|sei|siamo|siete)$/u.test(parole[i - 1].t) && /^\p{L}{2,}(?:at|it|ut)[aoie]$/u.test(t);
    // «Qual è la password?» «segreto»: una parola sola, senza verbo, è la risposta anche se di solito dice com'è.
    const stato = (STATO.test(t) && !(lettere && parole.length === 1)) || FERMA.test(t) || DUBBIO.test(t) || (QUANDO.test(t) && (accanto || dopoDubbio)) || frase || sonoCosi;
    const delDiscorso = conosce ? conosce(t) : stato;
    const qualunque = tipo === 'password' && !saluto && !forte && !delDiscorso && (((conosce || !discorso) && lettere && n <= PAROLE_RISPOSTA) || presentata);
    // «giraffa o leone»: subito dopo un valore l'alternativa presenta il secondo.
    const alternativa = valorePrima && !fine && ALTERNATIVA.test(t);
    if (stato && !alternativa) discorso = true;
    if (DUBBIO.test(t)) discorso = false;
    if (fine) discorso = false;
    if (soloForma) {
      if (candidata && formaDiPassword(t)) out.push({ valore: t });
    }
    let qui = false;
    if (!soloForma && candidata && (segni || qualunque)) {
      const v = X.segretiDetti(`${tipo} ${t}`);
      if (v.length) { trovato = true; qui = true; if (segni) forte = true; }
      out.push(...v);
    }
    valorePrima = qui;
    dopoPresenta = w.endsWith(':') || PRESENTA_RISPOSTA.has(t) || alternativa;
    // «c'è scritto gattonero»: lo scritto annunciato presenta come il dubbio.
    dopoDubbio = DUBBIO.test(t) || (/^(?:scritt[oa]|written)$/u.test(t) && i > 0 && /^(?:è|e'|c['’]è|is|it's)$/u.test(parole[i - 1].w.toLowerCase()));
    if (CHIUDE_PAROLA.test(w) || spazio.includes('\n')) {
      if (saluto) saluto = false;
      else if (forte) soloForma = true;
      else if (trovato) lettere = false;
    }
  }
  return out;
}

// La riga di una conversazione copiata, anche con l'orario davanti come la copia WhatsApp o Telegram
// («[15:42, 26/11/2026] Luc: …», «26/11/26, 15:42 - Luc: …»): { chi, resto } o null. L'unica lettura di chi scrive, per
// il pavimento e per il correttore (#2692.3).
const ORARIO_CHAT = /^[^\S\n]*(?:\[[^\]\n]{1,40}\]|\d{1,2}[./-]\d{1,2}[./-]\d{2,4},?[^\S\n]+\d{1,2}[.:]\d{2}(?::\d{2})?(?:[^\S\n]*[-–])?)/u;
function parlaInChat(riga) {
  const s = String(riga || '');
  const o = ORARIO_CHAT.exec(s);
  const da = o ? o[0].length : 0;
  const m = s.slice(da).match(PARLA);
  return m ? { chi: m[1].trim().toLowerCase(), resto: s.slice(da + m[0].length) } : null;
}
const chiParla = (riga) => { const p = parlaInChat(riga); return p ? p.chi : null; };
const senzaChiParla = (riga) => { const p = parlaInChat(riga); return p ? p.resto : riga; };
// Nella risposta a chi chiede un codice il numero è il dato in testa al messaggio, alla frase o dopo i due punti, o dopo
// parole che lo presentano («è sempre 4821», «certo, 4829»): in «ho pagato 2500» risponde ad altro (#2692.3).
const PRESENTANO_IL_NUMERO = new Set(['sì', 'si', 'yes', 'no', 'ok', 'okay', 'il', 'lo', 'la', 'the', 'my', 'mio', 'mia',
  'pin', 'puk', 'codice', 'code', 'quello', 'nuovo', 'new', 'credo', 'penso', 'forse', 'maybe', 'dovrebbe', 'essere']);
let avverbioDelDato = null;
function presentaIlNumero(prima) {
  if (!avverbioDelDato) avverbioDelDato = new RegExp(`^${guardiano().AVVERBIO}$`, 'iu');
  const coda = String(prima || '').toLowerCase().split(/[:：]|[.!?…]+(?=\s|$)/u).pop();
  return coda.split(/[^\p{L}\p{N}'’]+/u).filter(Boolean).every((w) => AVVII.has(w) || PRESENTA_DATO.has(w)
    || SALUTO.test(w) || PRESENTANO_IL_NUMERO.has(w) || avverbioDelDato.test(w));
}
// Sotto chi chiede il codice, una domanda su altro chiude la richiesta («quanto hai speso ieri?», «a che ora?»): la
// risposta dopo è a lei. «Allora?», «ci sei?» sono solleciti, e una domanda che chiede di nuovo il codice lo richiede.
const SU_ALTRO = /(?<![\p{L}])(?:quant[oaie]|quando|dove|chi|come|perch[éeè]|cosa|che|quale|quali|what|when|where|who|why|how|which|wann|wo|wer|wie|warum|quand|où|pourquoi|comment|combien|cu[áa]ndo|d[óo]nde|qui[ée]n|c[óo]mo|cu[áa]nt[oa]s?)(?![\p{L}])/iu;
const domandaSuAltro = (riga) => {
  const resto = senzaChiParla(riga);
  return DOMANDA.test(resto) && SU_ALTRO.test(resto) && !chiede(resto);
};
// La riga chiede una password o un codice («qual è il pin?», «mandami il codice del cancello»), con le regole della
// richiesta di questo file: il pavimento legge la risposta sotto come quella a chi chiede la password (#2692).
function chiede(riga) {
  try { return richieste(minuscolo(riga)).some((r) => r.chiesta); } catch (_) { return false; }
}
// Chi scrive il campo si firma così nelle conversazioni copiate; le pagine di chat non mettono nomi, e un altro nome
// può essere chiunque del gruppo.
const CHI_SCRIVE = new Set(['io', 'tu', 'me', 'you', 'i']);
// Anche le virgolette davanti: «pass «Mela!Verde77»» ha il valore fra loro (#2678.7).
const pulito = (v) => String(v || '').replace(/^[«“„‘"'(\[]+/u, '').replace(/[.,;:!?)\]»”"'’]+$/u, '');
// La riga porta già il dato: in testa («Gatto2024 (con la G maiuscola)», «certo, Gatto2024») o dopo una parola che lo
// presenta («è gattonero tutto minuscolo», «eccola: gattonero»). Il nome di chi parla non presenta. Una domanda non porta,
// ma solo nel suo inciso: «è gattonero?» no, «Gatto2024. Tu a che ora arrivi?» e «sì: Gatto2024 ma…, ok?» sì.
// 'debole' quando il dato è di sole lettere: «è urgente» ha la stessa forma.
// `dopoIlNome`: la riga segue il nome della password, e lì vale tutto l'elenco degli annunci («la pass risulta …»).
function portaIlDato(riga, tipo, inTesta, dopoIlNome = false) {
  const annuncia = dopoIlNome ? PRESENTA_DATO : PRESENTA_RISPOSTA;
  const X = exfil();
  const chi = chiParla(riga);
  const testo = chi !== null && !AVVII.has(chi) && !PRESENTA_DATO.has(chi) ? senzaChiParla(riga) : riga;
  if (!X || !X.segretiDetti) return false;
  const parole = testo.split(/\s+/);
  const inDomanda = [];
  let q = false;
  for (let k = parole.length - 1; k >= 0; k--) {
    const p = parole[k].replace(/[)\]»”"'’]+$/u, '');
    if (CHIUDE_PAROLA.test(p) || /[,;，；]$/u.test(p)) q = DOMANDA.test(p.slice(-1));
    inDomanda[k] = q;
  }
  let testa = inTesta;
  let presentato = false;
  for (const [k, w] of parole.entries()) {
    const t = w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    if (w.endsWith(':') || w === '=' || annuncia.has(t)) { presentato = true; continue; }
    if (!t || (testa && (AVVII.has(t) || SALUTO.test(t)))) continue;
    if (!inDomanda[k]) {
      if ((testa || presentato) && formaDiPassword(t)) return true;
      if (presentato && X.segretiDetti(`${tipo} ${t}`).length) return /\d/.test(t) ? true : 'debole';
    }
    testa = false;
    presentato = false;
  }
  return false;
}

// Sotto un dato di sole lettere ci vuole la reazione di chi l'ha ricevuto: un grazie, un ok, un messaggio vero. Un
// sollecito corto («dai», «sbrigati», «non va») no.
const CONFERMA = /(?<![\p{L}\p{N}])(?:grazie|thanks|thx|ok|okay|perfetto|perfect|fatto|ricevut[ao]|entrat[oa]|connesso|connessa)(?![\p{L}\p{N}])|👍|🙏/u;
const conferma = (riga) => {
  const s = senzaChiParla(riga);
  return !NON_VA.test(s) && (CONFERMA.test(s) || s.split(/\s+/).filter(Boolean).length >= 4);
};
// Chi ha chiesto dice che la password non va: la correzione che segue è ancora la risposta.
const NON_VA = /(?<![\p{L}\p{N}])(?:non\s+(?:va|funziona|entra|prende|si\s+collega|mi\s+fa\s+entrare|(?:è|e['’])\s+(?:giusta|quella))|sbagliat[ao]|errat[ao]|(?:does|is)n['’]?t\s+work|wrong)(?![\p{L}\p{N}])/u;

// Sotto la richiesta `r` c'è già la risposta: nella frase che nomina la password («la password è gattonero»), in una
// riga di chi scrive, in una riga corta con un valore dalla forma di password o in una che porta il dato. Un «PS:», un
// orario, un altro del gruppo o un sollecito di chi ha chiesto non la chiudono (#1723); un dato di sole lettere solo se
// sotto c'è già la reazione di chi l'ha ricevuto (conferma), perché in una chat senza nomi anche «è urgente» lo sembra.
// Chiusa, dà il testo sotto la riga che la chiude (anche vuoto); aperta, null.
function chiusa(l, r) {
  const richiedente = chiParla(l.slice(l.lastIndexOf('\n', r.inizio - 1) + 1, r.fine));
  const righe = l.slice(r.fine).split('\n');
  if (r.fine > 0 && l[r.fine - 1] !== '\n') righe.shift();
  const confermata = (i) => righe.slice(i).some((s) => s.trim() && conferma(s));
  const dopo = (i) => righe.slice(i).join('\n');
  const datoNellaFrase = r.chiesta ? false : portaIlDato(l.slice(r.nome, r.fine), r.tipo, false, true);
  if (datoNellaFrase === true || (datoNellaFrase === 'debole' && confermata(0))) return dopo(0);
  for (const [i, riga] of righe.entries()) {
    const chi = chiParla(riga);
    if (chi !== null && CHI_SCRIVE.has(chi)) return dopo(i + 1);
    if (chi !== null && chi === richiedente) continue;
    const parole = senzaChiParla(riga).split(/\s+/).filter(Boolean);
    if (parole.length <= 4 && parole.some((w) => formaDiPassword(pulito(w)))) return dopo(i + 1);
    const dato = portaIlDato(riga, r.tipo, true);
    if (dato === true || (dato === 'debole' && confermata(i + 1))) return dopo(i + 1);
  }
  return null;
}

// Dopo la risposta, un «non va» di chi ha chiesto riapre il legame finché sotto non c'è una risposta nuova.
function chiusaDavvero(l, r) {
  let dopo = chiusa(l, r);
  for (let giri = 0; dopo !== null && giri < 20; giri += 1) {
    const m = NON_VA.exec(dopo);
    if (!m) return true;
    const p = l.length - dopo.length + m.index;
    const fine = l.indexOf('\n', p) < 0 ? l.length : l.indexOf('\n', p);
    dopo = chiusa(l, { inizio: p, nome: p, fine, tipo: r.tipo, chiesta: true });
  }
  return false;
}

// Il messaggio sopra il campo a cui il campo risponde: { tipo, chiesta, data } o null. Con la risposta già sopra
// (`data`) il campo perde solo le parole con la forma di una password: una seconda password sì, le parole normali no.
function richiestaAperta(sopra) {
  const l = minuscolo(sopra);
  const tutte = richieste(l, true);
  let ultima = null;
  for (const r of tutte) {
    const meglio = !ultima || r.fine > ultima.fine
      || (r.fine === ultima.fine && (r.tipo === 'password') > (ultima.tipo === 'password'))
      || (r.fine === ultima.fine && r.tipo === ultima.tipo && r.chiesta && !ultima.chiesta);
    if (meglio) ultima = r;
  }
  if (!ultima || l.slice(ultima.fine).trim().length > DOPO_LA_RICHIESTA) return null;
  if (chiusaDavvero(l, ultima)) return { tipo: ultima.tipo, chiesta: false, data: true };
  // Una richiesta vera prima di un sollecito che rinomina la password vale ancora: conta come chiesta. Riaperta da un
  // «non va», anche.
  const riaperta = chiusa(l, ultima) !== null;
  const chiesta = riaperta || tutte.some((r) => r.chiesta && r.tipo === ultima.tipo && !chiusaDavvero(l, r));
  return { tipo: ultima.tipo, chiesta, data: false, senzaValore: !chiesta && !!ultima.senzaValore };
}

// Le password scritte a mano fuori dal posto di un'etichetta (#1649): accanto al nome utente, dopo il nome della rete,
// dopo «pw» o «la pass» in una frase, dopo «, è». Conta solo il posto del valore, mai le parole vicine all'etichetta: i
// nomi di prodotto e il codice intorno restano (#1589). Prove: tests/unit/correttorePasswordAMano.test.mjs.
// Un nome della password si cerca largo (anche «parola chiave» e i refusi) e si conferma con nomeDiPassword.
const PW = "(?:p\\p{L}{1,9}|parola\\s+(?:chiave|d['’]ordine))";
const UTENTE = '(?:username|user|utente|nome\\s+utente|login|e-?mail|mail|account)';
// Fra nome utente e password: la barra, la stanghetta o il trattino fra spazi («mario - Girasole2024»).
const FRA = '(?:\\s*[/|]\\s*|\\s+[-–—]\\s+)';
// I tratti senza spazi hanno un tetto: un campo lungo che ripete l'etichetta non rilegge la riga da capo a ogni volta.
const LIBERE = {
  // «Username / Password: mario / Girasole2024»: il valore sta al posto dell'etichetta della password.
  coppia: new RegExp(`(?<![\\p{L}\\p{N}])(${UTENTE}|${PW})${FRA}(${UTENTE}|${PW})\\s*[:=]\\s*(\\S{1,128}?)${FRA}(\\S+)`, 'gu'),
  credenziali: new RegExp(`(?<![\\p{L}\\p{N}])(?:credenziali|credentials|dati\\s+(?:di\\s+)?(?:accesso|login))(?:\\s+${ANNUNCIO})?\\s*[:=]?\\s*(\\S{1,128}?)${FRA}(\\S+)`, 'gu'),
  // «Credenziali: mario Girasole2024»: senza la barra il secondo valore deve avere la forma di una password.
  credenzialiSpazio: new RegExp(`(?<![\\p{L}\\p{N}])(?:credenziali|credentials|dati\\s+(?:di\\s+)?(?:accesso|login))(?:\\s+${ANNUNCIO})?\\s*[:=]?\\s*\\S{1,128}?\\s+(\\S+)`, 'gu'),
  // «Login: mario / Girasole2024»: etichette più generiche, il valore deve avere la forma di una password.
  accesso: new RegExp(`(?<![\\p{L}\\p{N}])(?:login|account|accesso|utenza|access)\\s*[:=]\\s*(\\S{1,128}?)${FRA}(\\S+)`, 'gu'),
  accedi: /(?<![\p{L}\p{N}])(?:accedi|entra|login|log\s*in|sign\s*in)\s+(?:con|with)\s*:?\s*(\S{1,128}?)\s*\/\s*(\S+)/gu,
  // «Wi-Fi: CasaRossi - Faro7Blu55», «WiFi CasaRossi - …», «Rete: CasaRossi, …»: prima la rete (32 caratteri al più),
  // poi la chiave. La virgola separa solo dopo i due punti: in una frase («il wifi non va, AX1800…») è altro.
  rete: /(?<![\p{L}\p{N}])(?:(?:wi-?fi|wlan|ssid|rete|network)\s*[:=]\s*[^\n]{1,32}?(?:\s+[-–—/|]\s+|\s*,\s*)|(?:wi-?fi|wlan|ssid)\s+[^\n]{1,32}?\s+[-–—/|]\s+)(\S+)/gu,
  // «SSID: CasaRossi» e sotto «Key: Brezza7Mare», o sulla stessa riga.
  chiaveRete: /(?<![\p{L}\p{N}])(?:ssid|nome\s+(?:della\s+)?rete|network(?:\s+name)?|wi-?fi|wlan)\s*[:=][^\n]{0,64}?(?:[^\S\n]*[,;|/][^\S\n]*|[^\S\n]+|[^\S\n]*\n(?:[^\S\n]*\n)?[^\S\n]*)(?:key|chiave(?:\s+(?:di\s+rete|wpa2?))?|password|pass|pw|psk|wpa2?(?:\s+key)?)\s*[:=]\s*(\S+)/gu,
  corte: new RegExp(ETICHETTE_CORTE, 'gu'),
  // «la password su whatsapp, (comunque) è Girasole2024»: il valore dopo la virgola.
  virgola: new RegExp(`(?<![\\p{L}\\p{N}])(${PW}|${ETICHETTE_CORTE})[^\\n${PUNTI}${PUNTI_CJK}]{0,80}?,\\s*(?:[\\p{L}'’]+\\s+){0,2}?${ANNUNCIO}\\s+(\\S+)`, 'gu'),
};
const SOLO_CORTE = new RegExp(`^${ETICHETTE_CORTE}$`, 'u');
const nomePw = (s) => nomeDiPassword(s.replace(/\s+/g, ' '));
// Dopo un'etichetta corta una parola qualunque è il resto della frase («la pass giornaliera», «il pw del documento»):
// conta se ha la forma di una password, o se la presenta un annuncio o i due punti; dopo «pw» anche se viene subito.
// Come dopo «password»: anche con un avverbio («la pass ora è …», «la pass è ancora …») o un verbo di cambio («pw
// diventa …») in mezzo. L'annuncio largo, i modali, gli avverbi e i verbi di cambio stanno nel guardiano, con l'elenco
// degli annunci: anche il participio da solo («pw rimasta …», «pw became …») presenta il valore e non lo è (#1403.67).
const AVVERBI = guardiano().AVVERBIO;
const CAMBIATA = `${guardiano().PARTICIPI}|${guardiano().PASSATI}`;
const PRESENTATA = new RegExp(`^\\s*(?:${guardiano().COMPLEMENTO}\\s*)?(?:${AVVERBI}\\s+)?(?:[:=]|(?<!\\p{L})(?:${guardiano().ANNUNCIO_LARGO}|${CAMBIATA})(?!\\p{L}))`
  + `(?:\\s+${AVVERBI}(?!\\p{L})){0,3}\\s*$`, 'u');
// «Pass: Girasole2024», «user mario pass dovrebbe essere Girasole2024»: senza articolo «pass» è anche il pass del
// concerto, e il valore deve avere la forma di una password. Fra i due ciò che lo presenta dopo «la pass» (#2678.19).
const PASS_NUDO = /(?<![\p{L}\p{N}])pass(?![\p{L}\p{N}])/gu;
const PASS_DI_ALTRO = new RegExp(`^\\s*${guardiano().COMPLEMENTO}`, 'u');
const AVVERBIO_SOLO = new RegExp(`^(?:${AVVERBI}|${guardiano().AVVERBI})$`, 'u');
const PRESENTA_DA_SOLO = new RegExp(`^(?:${ANNUNCIO}|${CAMBIATA}|${guardiano().CAMBI})$`, 'u');
const DI_CAMBIO = new RegExp(`(?<!\\p{L})(?:${guardiano().CAMBI})(?!\\p{L})`, 'u');
const VERSO_IL_VALORE = new RegExp(`^(?:${guardiano().VERSO}|su)$`, 'u');
// I legami fra «pass», il cambio e il valore: «pass l'ho cambiata in …», «pass è cambiata e ora è …».
const LEGA_IL_CAMBIO = /^(?:e|ed|and|la|lo|te|me|ve|l['’](?:ho|hai|ha|abbiamo|avete|hanno))$/u;
const PONTE = new RegExp(`^(?:${AVVERBI}|${guardiano().AVVERBI}|${guardiano().MODALI}|${ANNUNCIO}|${CAMBIATA}|${guardiano().CAMBI})$`, 'u');
// Fra «pass» e il valore solo parole che lo presentano, e l'ultima è un annuncio o, dopo un verbo di cambio (anche prima
// del nome, «cambia pass in …»), una preposizione.
function passPresentata(prima, fra) {
  const parole = fra.split(/[\s,]+/).filter((w) => w && !AVVERBIO_SOLO.test(w));
  const ultima = parole[parole.length - 1] || '';
  if (!parole.every((w) => PONTE.test(w) || LEGA_IL_CAMBIO.test(w) || VERSO_IL_VALORE.test(w))) return false;
  return PRESENTA_DA_SOLO.test(ultima) || (VERSO_IL_VALORE.test(ultima) && (DI_CAMBIO.test(fra) || DI_CAMBIO.test(prima.split(/[\n.!?;]/).pop())));
}
const ACCANTO = /^\s*$/u;

// La password detta prima del suo nome (#2695.8): «gattonero è la password», «usa Gatto2024 come password del wifi». Con
// cifre, simboli o virgolette il valore conta sempre; di sole lettere solo dove una parola qualunque non sta: non dopo un
// articolo («il problema è la password»), non come «quello che serve è …», e prima di «come» solo dopo il verbo che la
// mette («usa gattonero come password», non «vale come password»). Prove: tests/unit/passwordPrimaDelNome.test.mjs.
const DAVANTI_AL_NOME = "(?:(?:l['’]|(?:la|il|lo|le|the|a|an|una|un|my|your|our|his|her|their|mia|mio|tua|tuo|sua|suo"
  + '|nostra|nostro|vostra|vostro|loro|nuova|nuovo|vecchia|vecchio|attuale|vera|vero|giusta|giusto|corretta|solita|stessa'
  + '|unica|new|old|current|real|right|correct|usual|same|only|das|der|die|dein|deine|mein|meine|unser|unsere|neue|neues'
  + '|les|mon|ma|ton|ta|votre|notre|nouveau|nouvelle|el|mi|tu|su|nueva|nuevo)[^\\S\\n]+))*';
// I verbi sono l'elenco condiviso degli annunci, coi modali davanti («dovrebbe essere»): «ecco» e «here» presentano
// quello che segue. «e» e «sara» senza accento valgono solo per un valore con cifre, simboli o virgolette.
const VERBI_PRIMA = ANNUNCI.filter((w) => w !== 'ecco' && w !== 'here').map(esc).join('|');
// Le forme che dopo il nome valgono già, anche prima (#2695.27): «Gatto2024 : è», «— è», «è anche/pure/sia la», «è
// diventata la», la parola che dice quale («my wifi password», «das WLAN-Passwort») e «cme» per «come».
const PRIMA_DEL_NOME = new RegExp(`(?:^|\\s)(\\S{1,128})(?:[^\\S\\n]+(?:[:—–-][^\\S\\n]+)?|[^\\S\\n]*[:—–][^\\S\\n]*)(?:${AVVERBI}[^\\S\\n]+)?`
  + `(?:(?:(?:${guardiano().MODALI})[^\\S\\n]+)?(?<verbo>${VERBI_PRIMA})(?:[^\\S\\n]+(?:${AVVERBI}|anche|pure|sia|also|too|auch|aussi|también|tambem|${CAMBIATA}))*`
  + `|(?<senzaAccento>e|sara)|(?<come>come|cme|as|als|comme|como))[^\\S\\n]+${DAVANTI_AL_NOME}`
  + "(?:[\\p{L}\\p{N}][\\p{L}\\p{N}._]{1,24}(?:-|[^\\S\\n]+))?$", 'u');
// «e» senza accento è anche la congiunzione: «l'utente è mario88 e la password …» lega due cose. Vale per «è» solo in
// testa alla frase o alla riga, e mai per un'email, un indirizzo o un numero di telefono.
const NON_DOPO_E = /^(?:[^@\s]+@[^@\s]+|(?:[a-z][a-z0-9+.-]*:\/\/|www\.)\S*|(?:[\p{L}\p{N}-]+\.)+\p{L}{2,}(?:\/\S*)?|\+?\d[\d .-]{6,})$/u;
const NOME_DI_ALTRO = new RegExp(`^[^\\S\\n]*-?[^\\S\\n]*(?:${guardiano().PROPRIETA_PASSWORD})(?![\\p{L}\\p{N}])`, 'u');
// «pass» e «pw» da soli, che menzioni non legge come nomi: prima del nome solo per un valore con cifre o simboli.
const NOME_CORTO = /(?<![\p{L}\p{N}])(?:pass|pw)(?![\p{L}\p{N}'’-])/gu;
// «Gatto2024 è il codice del wifi»: il codice della rete è la sua password, come dopo il nome.
const CODICE_DI_RETE = /(?<![\p{L}\p{N}])codice\s+(?:del(?:la)?|di|per\s+il)\s+(?:wi-?fi|wlan|rete|router|modem)(?![\p{L}\p{N}])/gu;
// Una parola di sole lettere col verbo conta solo in testa alla frase: dopo un segno, un saluto, un «se» o un «ma».
// «la cosa che mi manca è la password» è una frase qualunque.
const APRE_FRASE = /^(?:se|if|ma|but|e|and|però|pero|quindi|poi|ok|sì|si|no|intanto|ricorda|ricordati|remember|nota|ciao|hey|hi|ehi|hello|senti|think|guess|believe|suppose)$/u;
const NON_UN_VALORE = /^(?:quest[aoie]|quell[aoie]|quale|qual|cosa|che|chi|dove|come|non|ecco|qui|qua|ciò|cio|lei|lui|ess[ao]|tutto|niente|nulla|qualcosa|qualsiasi|qualunque|anything|whatever|someone|anyone|sol[oa]|soltanto|anche|perché|perche|quando|forse|allora|dunque|quindi|this|that|what|which|here|there|it|nothing|everything|something|who|where|how|why|then|also|only|not|mine|yours|ours|mia|tua|sua|nostra|vostra|loro|davvero|sicuro|beh|però|pero|okay|really|maybe|perhaps|probably|actually|surely|well|cuál|cual|qué|que|cómo|dónde|donde|esto|eso|esta|esa|was|wie|welche[srm]?|dies|quel|quelle|quoi|comment|où|ça|ceci|cela|\p{L}{4,}mente)$/u;
const ARTICOLO = /^(?:il|lo|la|i|gli|le|un|uno|una|del|della|dello|dei|degli|delle|di|da|dal|dalla|al|alla|nel|nella|sul|sulla|con|per|tra|fra|ogni|quel|mio|mia|tuo|tua|suo|sua|nostro|nostra|vostro|vostra|the|an|of|my|your|his|her|our|their|these|those|every|each|any|some)$|^(?:dell|nell|sull|dall|all|un|l|quell)['’]/u;
const RELATIVO = /^(?:che|chi|cui|which|that|what|who)$/u;
const METTE = /^(?:us[aoi]|usare|usate|usiamo|usat[aoie]|mett[iao]|mettere|mettete|mess[aoie]|impost[aoi]|impostare|impostat[aoie]|scegl[iao]|scegliere|scelt[aoie]|scriv[iao]|scrivere|inserisc[ia]|inserire|inserit[aoie]|digit[aoi]|digitare|prov[aoi]|provare|use|using|used|set|put|try|choose|chose|chosen|pick|picked|type|enter|entered|benutze|benutzen|verwende|verwenden|nimm|nehmen|setze|setzen|utilise|utiliser|utilisez|mets|mettre|mettez|choisis|choisir|usar|utiliza|utilizar|pon|poner|elige|elegir)$/u;
const APRE_VIRGOLETTA = /^[«“„‘"']/u;
function primaDelNome(testo) {
  const l = minuscolo(testo);
  const out = [];
  const nomi = menzioni(l).filter((n) => n.tipo === 'password');
  const visti = new Set(nomi.map((n) => n.i));
  for (const m of l.matchAll(NOME_CORTO)) if (!visti.has(m.index)) nomi.push({ i: m.index, j: m.index + m[0].length, corto: true });
  for (const m of l.matchAll(CODICE_DI_RETE)) nomi.push({ i: m.index, j: m.index + m[0].length });
  const S = global.SN_PAVIMENTO && global.SN_PAVIMENTO.SPIEGA;
  for (const n of nomi) {
    if (/credenziali/u.test(l.slice(n.i, n.j)) || NOME_DI_ALTRO.test(l.slice(n.j, n.j + 40))) continue;
    const prima = l.slice(Math.max(0, n.i - 200), n.i);
    const m = PRIMA_DEL_NOME.exec(prima);
    if (!m) continue;
    // Il «!» o il «?» in fondo sono spesso della password («Gatto2024!»): restano nel valore; virgola e punto no.
    const v = m[1].replace(/^[«“„‘"'(\[]+/u, '').replace(/[.,;:…)\]»”"'’]+$/u, '');
    const nudo = pulito(m[1]);
    if (nudo.length < 4) continue;
    const virgolette = APRE_VIRGOLETTA.test(m[1]);
    // Dopo una virgola o un punto il verbo apre spesso un'altra frase («dopo il 2024, è la password che…»).
    if (!virgolette && /[.,;:…]$/u.test(m[1]) && !formaDiPassword(nudo)) continue;
    const testa = prima.slice(0, m.index + m[0].indexOf(m[1]));
    const grezze = testa.split(/\s+/).filter(Boolean).slice(-2);
    const inTesta = !grezze.length || /[:,;.!?…]$/u.test(grezze[grezze.length - 1]) || /\n[^\S\n]*$/u.test(testa);
    if (m.groups.senzaAccento && (!inTesta || NON_DOPO_E.test(v))) continue;
    if (!virgolette && !/[^\p{L}'’]/u.test(nudo)) {
      // Di sole lettere: una parola seguita da un segno chiude la frase («Grazie! è la password che cercavo»).
      if (n.corto || m.groups.senzaAccento || nudo !== v || /[,;:.!?…]$/u.test(m[1])) continue;
      const davanti = grezze.map(pulito);
      const w1 = davanti[davanti.length - 1] || '';
      if (NON_UN_VALORE.test(v) || PONTE.test(v) || AVVII.has(v) || PRESENTA_DATO.has(v) || nomeDiPassword(v)) continue;
      // Una parola che dice com'è la password («sbagliata è la password»): l'elenco del pavimento, uno per tutti.
      if (S && (S.stato.test(v) || S.descrive.test(v) || S.nonValore.test(v))) continue;
      if (m.groups.come ? !(METTE.test(w1) || (PONTE.test(w1) && METTE.test(davanti[0] || ''))) : davanti.some((w) => ARTICOLO.test(w))) continue;
      if (m.groups.verbo && RELATIVO.test(w1) && !/^(?:sia|fosse)$/u.test(m.groups.verbo)) continue;
      if (m.groups.verbo && !inTesta && !APRE_FRASE.test(w1) && !RELATIVO.test(w1) && !AVVII.has(w1)) continue;
    }
    out.push({ valore: v, virgolette });
  }
  return out;
}

function formeLibere(testo) {
  const X = exfil();
  const G = guardiano();
  if (!X || !X.segretiDetti) return [];
  const l = minuscolo(testo);
  const valore = (v) => X.segretiDetti(`password ${pulito(v)}`);
  const forma = (v) => (G && G.sembraPassword && formaDiPassword(pulito(v)) ? [{ valore: pulito(v) }] : []);
  const out = [];
  const utente = new RegExp(`^${UTENTE}$`, 'u');
  // Il nome della password si cerca largo: una parola scartata («per la password, è …») non deve coprire quella dopo.
  const conNome = (re, ok, prendi) => {
    const r = new RegExp(re.source, re.flags);
    let m;
    while ((m = r.exec(l))) {
      if (ok(m)) prendi(m); else r.lastIndex = m.index + 1;
    }
  };
  conNome(LIBERE.coppia, (m) => nomePw(m[1]) !== nomePw(m[2]) && utente.test(nomePw(m[1]) ? m[2] : m[1]),
    (m) => out.push(...valore(nomePw(m[2]) ? m[4] : m[3])));
  for (const m of l.matchAll(LIBERE.credenziali)) out.push(...valore(m[2]));
  for (const m of l.matchAll(LIBERE.credenzialiSpazio)) out.push(...forma(m[1]));
  for (const m of l.matchAll(LIBERE.accesso)) out.push(...forma(m[2]));
  for (const m of l.matchAll(LIBERE.accedi)) out.push(...forma(m[2]));
  for (const m of l.matchAll(PASS_NUDO)) {
    const coda = l.slice(m.index + m[0].length, m.index + m[0].length + 200);
    for (const p of coda.matchAll(/[:=]*(\S+)/gu)) {
      const v = forma(p[1]);
      if (!v.length) continue;
      const fra = coda.slice(0, p.index + p[0].length - p[1].length);
      if (ACCANTO.test(fra) || (PRESENTATA.test(fra) && !PASS_DI_ALTRO.test(fra))
        || passPresentata(l.slice(Math.max(0, m.index - 60), m.index), fra)) out.push(...v);
      break;
    }
  }
  for (const m of l.matchAll(LIBERE.rete)) out.push(...forma(m[1]));
  for (const m of l.matchAll(LIBERE.chiaveRete)) out.push(...valore(m[1]));
  for (const m of l.matchAll(LIBERE.corte)) {
    const coda = l.slice(m.index + m[0].length, m.index + m[0].length + 200);
    const pw = /^pw$/u.test(m[0]);
    for (const v of X.segretiDetti(`password ${coda}`)) {
      const s = valoreDi(v);
      const fra = coda.slice(0, Math.max(0, coda.indexOf(s)));
      // Com'è la password non è il valore: «la pw scade», «la pass è debole» (#2695.23).
      const stato = !/\d/.test(s) && STATO.test(s);
      if (v.rinvio || forma(s).length || (!stato && (PRESENTATA.test(fra) || (pw && ACCANTO.test(fra) && !PONTE.test(s))))) out.push(v);
    }
  }
  conNome(LIBERE.virgola, (m) => nomePw(m[1]) || SOLO_CORTE.test(m[1]), (m) => out.push(...forma(m[2])));
  // La password nella frase dopo, che la rimanda senza nominarla (urlExfil.js, segretiDetti): qui quella con la forma di
  // una password, un numero («prova 4821», come «il pin è 4821») o fra virgolette con gli spazi; di sole lettere la prende
  // il correttore dalla sua lettura, che sa quali parole spiegano.
  for (const v of X.segretiDetti(l)) if (v.rinvio) out.push(...(/\s/.test(v.valore) || /^\d+$/.test(v.valore) ? [v] : forma(v.valore)));
  out.push(...primaDelNome(l));
  return out;
}

// Sotto chi chiede un codice il messaggio della risposta lo sceglie il pavimento (rispostaSotto), lo stesso che legge per
// i modelli (#3346); qui conta se presenta il numero (#2692.3): «Luc: ho pagato 2500» risponde ad altro.
const UN_NUMERO = /[\p{L}\p{N}]*\p{N}/u;
function rispostaAlCodice(l, r) {
  const presentato = (t) => { const n = UN_NUMERO.exec(t); return n && presentaIlNumero(t.slice(0, n.index)) ? t : ''; };
  const stessa = l[r.fine - 1] === '\n' ? '' : l.slice(r.fine, r.fine + RISPOSTA_MAX).split('\n')[0];
  if (UN_NUMERO.test(stessa)) return presentato(stessa);
  const P = global.SN_PAVIMENTO;
  if (!P || typeof P.rispostaSotto !== 'function') return '';
  const righe = l.slice(l.lastIndexOf('\n', r.inizio) + 1, r.fine + RISPOSTA_MAX).split('\n');
  const s = P.rispostaSotto(righe, 0, true, true);
  return s ? presentato(righe[s.j].slice(s.testa)) : '';
}

const valoreDi = (x) => String((x && x.valore) || '');
const lunghi = (vs) => vs.map(valoreDi).filter((v) => v.length >= 4);

// I valori (minuscoli, da quattro caratteri) che in questo testo sono una password scritta a mano: le forme libere e
// la risposta sotto chi la chiede. Mai un throw. Con `sotto` (una pagina intera, non un campo che risponde) vale solo la
// risposta a chi chiede una password, sulle righe dopo la domanda: «Come cambio la password di Gmail? Ordine 1234…» resta.
function trova(testo, { sotto = false } = {}) {
  const out = [];
  const l = minuscolo(testo);
  if (!l.trim()) return [];
  // Una tabella con la colonna della password non è una richiesta né una risposta, e sotto «Le mie credenziali:» la prima
  // riga non è «utente e password»: le sue celle le toglie il pavimento.
  let chat = l;
  try {
    const t = minuscolo((globalThis.SN_PAVIMENTO || require('./pavimento.js')).senzaTabelle(String(testo)));
    if (t.length === l.length) chat = t;
  } catch (_) {}
  try { out.push(...formeLibere(chat)); } catch (_) {}
  try {
    // Un testo lungo che ripete la stessa domanda e la stessa risposta si legge una volta sola.
    const viste = new Set();
    for (const r of richieste(chat)) {
      if (sotto && (r.tipo !== 'password' || !(l[r.fine - 1] === '\n' || /^[^\S\n]*\n/.test(l.slice(r.fine, r.fine + 200))))) continue;
      const dopo = chat.slice(r.fine, r.fine + RISPOSTA_MAX);
      const risposta = r.tipo === 'password' ? dopo : rispostaAlCodice(l, r);
      const k = `${r.tipo}:${risposta}`;
      if (!viste.has(k)) { viste.add(k); out.push(...valoriRisposta(risposta, r.tipo, r.chiesta || (r.senzaValore && unaParola(risposta)))); }
    }
  } catch (_) {}
  return lunghi(out);
}

global.SN_RISERVATI_TESTO = {
  RISPOSTA_MAX, SEPARA_CIFRE, cifreAttaccate, senzaEnfasi, vistePerLeRegole, refusiComeNome, verbiDopoIlNome, incisiComeSpazi, lettureDelNome, minuscolo, trova,
  formeLibere, primaDelNome, valoriRisposta, richiestaAperta, lunghi, parlaInChat, chiede, presentaIlNumero, domandaSuAltro, PRESENTA_DATO,
  STATO, QUANDO, FERMA, ALTERNATIVA, DUBBIO, INTERCALARE, DI_COSA_PAROLA, METTE, unaParola, formaDiPassword,
};
if (typeof module !== 'undefined' && module.exports) module.exports = global.SN_RISERVATI_TESTO;
})(typeof globalThis !== 'undefined' ? globalThis : self);
