// Quando le parole dopo il nome della password la spiegano invece di esserla: dove trovarla, come sceglierla, quando
// scade, un avviso del modulo. Le usa pavimento.js (e da lì il correttore); non cerca valori da sé.
// Prove: tests/unit/pavimento.test.mjs.

(function (global) {
  'use strict';

  // Un interruttore («password: off», «password_sync: yes», la cella «off» sotto «db_password») non è una password: un
  // elenco solo per riga, cella, colonna e chiavi dei file di configurazione.
  const INTERRUTTORI = 'true|false|yes|no|on|off';
  // Le parole che una pagina mette accanto all'etichetta senza che siano la password.
  const NON_VALORE = new RegExp('^(?:' + /obbligatori[ao]|richiest[ao]|required|optional|facoltativ[ao]|dimenticat[ao]|forgot(?:ten)?|забыл[аио]?|забыт[аоы]?|ξέχασα|نسيت|שכחתי|almeno|minimo|mostra|nascondi|show|hide|non|not|errat[ao]|sbagliat[ao]|incorrect|wrong|invalid[ao]?|nuova|new|attuale|current|conferma|confirm|ripeti|repeat|inserisci|enter|digita|type|scegli|choose|cambia|change|imposta|set|chiedi|chiedila|ask|la|il|lo|una|un|the|an?|your|tu[aoe]|del|della|di|per|for|e|and|o|or|не|нет|неверн(?:ый|ая|о)|неправильн(?:ый|ая|о)|обязательн(?:ый|ая|о)|изменён|изменен|скрыт|нов(?:ый|ая)|текущ(?:ий|ая)|введите|подтвердите|λάθος|λανθασμένος|υποχρεωτικός|νέος|错误|錯誤|不正确|不正確|必填|已修改|已更改|必須|필수/.source + ')$', 'i');
  const INIZIO_SPIEGAZIONE = /^(?:a|al|allo|alla|ai|agli|alle|da|dal|dallo|dalla|dai|dagli|dalle|in|nel|nello|nella|nei|negli|nelle|su|sul|sullo|sulla|sui|sugli|sulle|presso|tra|fra|con|senza|dentro|sotto|sopra|dietro|at|on|from|under|behind|inside|with|see|ask|check|contact|available|provided|sent|printed|same|usual|vedi|vedere|guarda|chiedere|richiedi|richiedila|contatta|rivolgiti|disponibile|disponibili|fornita|fornito|inviata|inviato|stampata|scritta|indicata|riportata|deve|devono|può|must|should|can|minimo|min|massimo|max|stessa|stesso|quella|quello|uguale|identica|solit[aoie]|come|vuota|nessuna|nessuno|scegli|sceglila|usa|use|cambiata|cambiato|modificata|modificato|aggiornata|aggiornato|scaduta|scaduto|scade|scadrà|changed|updated|expired|expires|не|нет|должен|должна|должно|см|смотрите|спросите|минимум|максимум|от|из|на|в|у|при|без|πρέπει|δείτε)$/i;
  const MISURA = /^(?:caratter[ei]|characters?|chars?|cifre|digits?|lettere|letters?|simboli|symbols?|символ(?:а|ов)?|знак(?:а|ов)?|цифр(?:а|ы)?|букв(?:а|ы)?|χαρακτήρες)[.,;:]?$/i;
  // Quando è cambiata o scade («12 mar 2024», «2 mesi fa», «tra 30 giorni»): la data di una password non è la password.
  const TEMPO = /^(?:gen(?:naio)?|feb(?:braio)?|mar(?:zo)?|apr(?:ile)?|mag(?:gio)?|giu(?:gno)?|lug(?:lio)?|ago(?:sto)?|set(?:tembre)?|ott(?:obre)?|nov(?:embre)?|dic(?:embre)?|jan(?:uary)?|february|march|april|may|june?|july?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|dec(?:ember)?|fa|ago|giorn[oi]|settiman[ae]|mes[ei]|ann[oi]|or[ae]|minut[oi]|days?|weeks?|months?|years?|hours?|minutes?|ieri|oggi|yesterday|today)[.,;:]?$/i;
  // Misura o data solo se, oltre al numero e alla parola di tempo o di misura, ogni parola parla della password
  // («bloccata per 30 minuti», «la devo cambiare tra due giorni», «between 8 and 64 characters»): una parola d'altro
  // («tre anni al mare», «ci vediamo tra due giorni», «il mio cane ha tre anni») la fa frase-password (#2678.14).
  const NUMERO = /^(?:\d+(?:[.,:/-]\d+)*(?:°|º|st|nd|rd|th|gg|\+)?|due|tre|quattro|cinque|sei|sette|otto|nove|dieci|undici|dodici|quindici|venti|trenta|sessanta|novanta|two|three|four|five|six|seven|eight|nine|ten|twelve|sixteen|twenty|thirty|sixty|ninety)$/i;
  const DELLA_PASSWORD = /^(?:scad\w*|cambi\w*|modific\w*|aggiorn\w*|rinnov\w*|impost\w*|reimpost\w*|resett\w*|blocc\w*|sblocc\w*|creat[aoie]|generat[aoie]|ricevut[aoie]|inviat[aoie]|mandat[aoie]|mand[aoi]|manderò|invio|invierò|dico|dirò|diciamo|chied\w*|serv[eo]|servono|dur[ao]|durano|durata|val[eo]|valgono|valid\w*|lung[aoh]\w*|cort[ao]|dev[eio]|devono|dovrà|avere|essere|è|sono|sarà|ha|ho|hai|ultim[aoie]|nuov[aoie]|vecchi[aoe]|quell[aoie]|solit[aoie]|stess[aoie]|sempre|ancora|già|almeno|circa|minimo|massimo|min|max|oltre|meno|più|fino|entro|ogni|tra|fra|da|dal|dalla|dai|dopo|prima|per|di|del|della|il|lo|la|le|gli|l|me|te|ti|mi|ve|si|ne|non|attiv[ao]|scors[ao]|prossim[aoie]|lavorativi|esatti|password|parola|chiave|codice|pin|expir\w*|chang\w*|updat\w*|modif\w*|reset\w*|creat\w*|set|renew\w*|lock\w*|unlock\w*|block\w*|valid|lasts?|long|short|must|should|needs?|required|have|has|be|been|is|are|it|will|you|i|we|send|sent|tell|told|ask\w*|in|within|every|at|least|most|minimum|maximum|between|up|ago|last|next|since|from|on|for|after|before|of|new|old|same|than|less|only|about|around|over|lunghezza|validità|scadenza|aggiornamento|o|or|e|and|a|to|-|–)$/i;
  const ARTICOLO = /^(?:la|il|lo|i|le|gli|una?|the|an?|el|der|die|das|de|het)$/i;
  const misuraODate = (parole) => {
    const p = parole.flatMap((x) => x.replace(/[.,;:!]+$/, '').split(/['’]/)).filter(Boolean);
    return p.some((x) => NUMERO.test(x)) && p.some((x) => MISURA.test(x) || TEMPO.test(x))
      && p.every((x) => NUMERO.test(x) || MISURA.test(x) || TEMPO.test(x) || ARTICOLO.test(x) || DELLA_PASSWORD.test(x));
  };
  // «da tre anni vivo a Milano», «tra due giorni parto»: la preposizione col numero dopo apre un tempo, e decide la frase.
  const APRE_TEMPO = /^(?:da|dal|dai|dalle|tra|fra|in|entro|dopo|for|within|since|after)$/i;
  // Davanti a un verbo «la», «lo», «le» sono un pronome, e la frase dice dove trovarla: «Password: la trovi sul modem».
  const DOPO_PRONOME = /^(?:trov[aio]|trovate|troverai|troverete|ricevi|riceve|ricevete|riceverai|riceverete|mando|mandiamo|manderò|manderemo|invio|inviamo|invierò|invieremo|chiedi|chiedete|sai|sa|sanno|conosci|conosce|ha|hai|hanno|abbiamo|avete|cambi|cambia|cambierai|scegli|sceglierai|imposti|imposterai|scrivo|scriverò|dico|dirò|diamo|daremo|do|darò|one|ones)$/i;
  // L'avviso del modulo nomina il campo o lo giudica («la password inserita non è corretta», «the field is required»,
  // «campo obbligatorio», #2678.11). La negazione conta solo davanti a un giudizio («non è valida», «doesn't match»):
  // «una rondine non fa primavera», «il mio cane non è mai stanco» sono password.
  const NOMINA_CAMPO = /^(?:password|passwords|passwort|campo|campi|field|fields)$/i;
  const GIUDIZIO = /^(?:obbligatori[ao]|richiest[ao]|required|errat[ao]|sbagliat[ao]|incorrect[ao]?|scorrett[ao]|wrong|invalid[ao]?)$/i;
  const NEGA = /^(?:non|not|isn['’]t|wasn['’]t|doesn['’]t|don['’]t)$/i;
  const ESSERE = /^(?:è|e['’]|era|sono|is|was|are|be)$/i;
  const GIUSTA = /^(?:valid[aoei]?|corrett[aoei]|correct|accettat[aoei]|accepted|riconosciut[aoei]|recognized|match(?:es)?|coincid\w*|corrispond\w*)$/i;
  const avviso = (p) => p.some((x, i) => NOMINA_CAMPO.test(x) || GIUDIZIO.test(x)
    || (NEGA.test(x) && (GIUSTA.test(p[i + 1] || '') || (ESSERE.test(p[i + 1] || '') && GIUSTA.test(p[i + 2] || '')))));
  // L'indicazione dice quale dato fa da password («il codice sul retro della scheda», «la data di nascita del titolare»,
  // «the name of your first pet»): il nome di un dato seguito da una preposizione.
  const DATO = /^(?:codice|code|data|date|nome|name|cognome|surname|numero|number|anno|year|giorno|day|compleanno|birthday|targa|matricola|indirizzo|address|telefono|phone|e-?mail)$/i;
  const PREPOSIZIONE = /^(?:di|d['’]\S*|del|dello|della|dei|degli|delle|su|sul|sullo|sulla|sui|sugli|sulle|nel|nello|nella|of|on|from|in)$/i;

  // Avviso e indicazione sono parole e basta: con cifre o simboli la frase è una password che ne contiene una
  // («Campo Santo 88!», «Field of Dreams 1989», #3344).
  const SEGNO_DI_PASSWORD = /[0-9!@#$%^&*+=?~_]/;
  // La prima parola che conta: un articolo in testa non dice niente («Password: la casa al mare», #2678.5).
  const spiegazione = (parole) => {
    const p = parole.map((x) => x.replace(/[.,;:]+$/, ''));
    const articolo = ARTICOLO.test(p[0]) && p.length > 1;
    const k = articolo ? 1 : 0;
    const prima = p[k];
    if (APRE_TEMPO.test(prima) && NUMERO.test(p[k + 1] || '')) return misuraODate(parole);
    const soloParole = !p.some((x) => SEGNO_DI_PASSWORD.test(x.replace(/[!?]+$/, '')));
    return NON_VALORE.test(prima) || INIZIO_SPIEGAZIONE.test(prima) || (articolo && DOPO_PRONOME.test(prima)) || misuraODate(parole)
      || (soloParole && (avviso(p) || titoloDiRequisito(p.slice(k)) || (DATO.test(prima) && PREPOSIZIONE.test(p[k + 1] || ''))));
  };
  // I requisiti di una password e com'è un requisito: un elenco solo per la tabella («| Password: tentativi | 5 |»,
  // pavimento.js) e per il titolo fuori dalla tabella («Password: tentativi massimi»), due parole e basta.
  const REQUISITO = /^(?:(?:mai|min)uscol[aeio]|letter[ae]|cifr[ae]|numer[oi]|simbol[oi]|caratter[ei]|segn[oi]|spazi[o]?|accent[oi]|tentativ[oi]|error[ei]|blocc[oi]|sblocco|lunghezza|durata|scadenza|validità|complessità|robustezza|cronologia|storico|riutilizzo|cambio|rinnovo|uppercase|lowercase|letters?|digits?|numbers?|symbols?|characters?|spaces?|attempts?|lockout|length|expiry|expiration|history|reuse|complexity|strength|age)$/iu;
  const MISURATO = /^(?:massim[aoei]|minim[aoei]|medi[aoe]?|obbligatori[aoe]?|richiest[aoei]|consentit[aoei]|ammess[aoei]|special[ei]?|maximum|minimum|required|allowed)$/iu;
  const diRequisito = (w) => REQUISITO.test(w) || MISURATO.test(w);
  const titoloDiRequisito = (parole) => parole.length === 2
    && ((REQUISITO.test(parole[0]) && MISURATO.test(parole[1])) || (MISURATO.test(parole[0]) && REQUISITO.test(parole[1])));

  // Fra virgolette dopo i due punti o il verbo la descrive solo chi dice com'è («la stessa di prima», «vedi email»).
  const DESCRIVE = /^(?:stess[aoie]|quell[aoie]|ugual[ei]|identic[aoie]|solit[aoie]|usual|vedi|vedere|guarda|same|see|disponibil[ei]|available|scritt[ao]|indicat[ao]|riportat[ao]|fornit[ao]|inviat[ao]|stampat[ao]|vuot[ao]|nessun[ao]?|deve|devono|può|must|should|almeno|minimo|min|massimo|max)$/i;
  const descrive = (parole) => {
    const p = parole.map((x) => x.replace(/[.,;:]+$/, ''));
    const i = ARTICOLO.test(p[0]) && p.length > 1 ? 1 : 0;
    return DESCRIVE.test(p[i]) || misuraODate(p);
  };

  global.SN_SPIEGA_PASSWORD = { INTERRUTTORI, NON_VALORE, INIZIO_SPIEGAZIONE, MISURA, TEMPO, NUMERO, ARTICOLO, DESCRIVE, misuraODate, spiegazione, descrive, diRequisito, titoloDiRequisito };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.SN_SPIEGA_PASSWORD;
})(typeof globalThis !== 'undefined' ? globalThis : this);
