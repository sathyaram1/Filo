// Le password annotate in elenco sotto un titolo («Le password:», poi «wifi: gattonero», #2776.5), e i PIN allo stesso
// modo. Le legge pavimento.js, e da lì il correttore: qui il titolo e la riga, il valore lo giudicano le regole sue.
// Prove: tests/unit/passwordInElenco.test.mjs.

(function (global) {
  'use strict';

  if (!global.SN_SPIEGA_PASSWORD && typeof require === 'function') require('./spiegaPassword.js');
  if (!global.SN_RISERVATI_TESTO && typeof require === 'function') require('./riservatiNelTesto.js');
  const { diRequisito, INIZIO_SPIEGAZIONE } = global.SN_SPIEGA_PASSWORD;
  const { DECORO_IN_TESTA } = global.SN_RISERVATI_TESTO;

  const TITOLO_MAX = 80;
  const VUOTE = 3;
  const intera = (s) => `(?<![\\p{L}\\p{N}])(?:${s})(?![\\p{L}\\p{N}])`;
  const NOMI_PIN = 'pins?|puk|codic[ei]\\s+pin';
  const NOMI_PLURALI = 'passwords|passcodes|passw[öo]rter|kennw[öo]rter|mots\\s+de\\s+passe|mdps|credenziali|credentials|credenciales|identifiants'
    + '|contrase[ñn]as|contrasenyes|claves|senhas|palavras-passe|wachtwoorden|l[öo]senorden|has[łl]a|hesla|пароли|паролі|şifreler(?:im)?';
  // Un titolo che ne annuncia più d'una: sotto, ogni «nome: valore» è una di loro. Col solo «Password:» può venire il
  // resto di una scheda («Email: …»), e lì conta la riga che nomina una cosa con la password (COSE).
  const PIU_DI_UNA = new RegExp(intera(`${NOMI_PLURALI}|pins|le|i|mie|miei|tue|tuoi|sue|suoi|nostre|vostre|loro|queste|questi|tutt[ei]|vari[ei]|altr[ei]|nuove|vecchie`
    + '|importanti|salvat[ei]|personali|utili|elenco|lista|list|my|our|these|all|mis|tus|las|los|mes|tes|nos|les|meine|deine|unsere|die|minhas|as'), 'iu');
  const DAVANTI = new RegExp(`^(?:(?:${[
    'l[ae]|il|i|gli|the|my|our|your|these|all|m(?:io|ia|ie|iei)|tu[aoe]|tuoi|su[aoe]|suoi|nostr[aeoi]|vostr[aeoi]|loro|quest[aeio]|tutt[ei]|vari[ei]|altr[ei]',
    'nuov[aeoi]|vecchi[aeo]?|elenco|lista|list|appunti|note|dell[ae]|dei|di|of|ecco(?:ti|vi|le)?|qui|ci|sono|here|are|is|with',
    '(?:ti|vi|te|ve|le)|mando|giro|passo|invio|scrivo|lascio|segno|ricordo|metto|copio|incollo|have|sending',
    'mis?|tus?|las?|los|el|mes|mon|tes|ton|nos|vos|les?|voici|meine?|deine?|unsere|das|die|hier|sind|as|os|minhas?|e|and',
  ].join('|')})\\s+)*$`, 'iu');
  const LUOGO = "(?:del(?:l[ae]|lo)?|dei|degli|di|per|of|for|de|du|des|von|für|da|do|em|en|a|al)\\s+(?:(?:il|lo|la|i|gli|le|the|my|mia|mie|mio|miei|nostr[aeoi])\\s+)?|(?:dell|d|all|l)['’]\\s*";
  const DIETRO = new RegExp(`^(?:\\s*(?:\\([^()]*\\)|(?:e|ed|and|y|et|und|&)\\s+(?:(?:i|gli|le|the)\\s+)?|(?:${LUOGO})?[\\p{L}\\p{N}._-]+(?=\\s|$)|(?=\\())){0,6}\\s*$`, 'iu');
  const PRIMA_DIETRO = new RegExp(`^\\s*(?:$|\\(|(?:e|ed|and|y|et|und|&)\\s+(?:(?:i|gli|le)\\s+)?(?:${NOMI_PIN}|codici|password|utenti|user\\p{L}*|account)|${LUOGO}`
    + '|(?:vari[ei]|importanti|salvat[ei]|personali|utili|nuov[aei]|vecchi[ae]?|attual[ei]|mi[ae]|di\\s|cas[ae]|lavoro|ufficio|social|sit[oi]|app|account|famiglia|wi-?fi|list|saved|important)(?![\\p{L}\\p{N}]))', 'iu');
  // Ciò che ha una password sua: basta a dire che la riga è dell'elenco anche senza un titolo al plurale.
  const COSE = new RegExp(`${intera('wi-?fi|wlan|router|modem|rete|network|pc|computer|laptop|notebook|portatile|mac(?:book)?|i?pad|iphone|tablet|nas|casa|home|ufficio|office|lavoro'
    + '|allarme|cancello|alarm|gate|cassaforte|safe|bancomat|carta|card|banca|bank|sim|spid|inps|cie|netflix|spotify|amazon|prime|google|gmail|facebook|fb|instagram|ig|insta|twitter|tik\\s?tok|whatsapp'
    + '|telegram|linkedin|paypal|ebay|apple|icloud|microsoft|outlook|hotmail|windows|steam|playstation|psn|xbox|nintendo|epic|disney\\+?|sky|dazn|now|github|gitlab|dropbox|zoom|discord|slack|reddit'
    + '|pinterest|snapchat|youtube|yahoo|libero|aruba|poste|postepay|unicredit|intesa|revolut|n26|fineco|vodafone|tim|iliad|fastweb|enel|wordpress|openai|chatgpt|canva|adobe|vinted|booking|airbnb|trenitalia|ryanair')}`
    + '|[\\p{L}\\p{N}-]+\\.(?:com|it|net|org|eu|io|fr|de|es|uk|ch|app|dev|gov|edu)(?![\\p{L}\\p{N}])', 'iu');
  const TELEFONO = new RegExp(intera('telefono|cellulare|phone|smartphone|cell'), 'iu');
  // Le righe che accompagnano la password senza esserlo.
  const ALTRO = new RegExp(`^(?:${['utent[ei]|user(?:name)?s?|nome(?:\\s+utente)?|names?|cognome|login|id|indirizzo|address|url|link|sito|website|server|host|porta|port|ssid|numero|number|tel',
    'nota|note|n\\.?b\\.?|p\\.?s\\.?|attenzione|importante|consiglio|consigli|warning|tip|data|date|scadenza|aggiornat[aeo]|ultim[aoe].*|esempi[oi]?|example|tipo|type|livello|totale|come|dove|quando|perché'].join('|')})$`, 'iu');
  const POSTA = /^(?:e-?mail|mail|account|posta)$/iu;
  // Com'è il servizio o la voce, non la sua password: oltre alle parole di STATO del pavimento.
  const COM_E = /^(?:gratuit[aoi]|gratis|free|paid|premium|s[iì]|ok|acces[aoi]|spent[aoi]|apert[aoi]|chius[aoi]|scur[ao]|chiar[ao]|italian[ao]|inglese|vuot[ao]|idem|uguale|boh|manca|persa|vari[ae]|sicuro|alt[ao]|bass[ao]|medi[ao]|accedi|entra|login|collega|apri|unknown|n\/?d)$/iu;
  // «Le password sono:», «le password sono queste:»: il titolo è quello prima del verbo.
  const SONO = /(?<=\S)[ \t]+(?:sono|are|son|sont|sind)(?:[ \t]+(?:quest[ei]|le|i|seguenti|the|these|following|estas|las|siguientes|les|suivants|die|folgende))*[ \t]*$/iu;
  const VOCE = /^([^\n:：=|\t]{1,40}?)[ \t]*(?:([:：=|\t]+)|(?<=\s)[-–—](?=\s)|-{1,2}>|=>|[→⇒➔➜])[ \t|]*(.*)$/u;
  const NUDA = /^([\p{L}\p{N}][\p{L}\p{N}._-]{1,24})[ \t]+(\S{3,64})$/u;
  const PEZZI = /[ \t]*\|[ \t]*|[ \t]+\/[ \t]+|,[ \t]+/;
  const RIGA_VUOTA = /^[\s|:-]*$/;

  // `nome`: i nomi della password (pavimento.js). `password(grezzo)`: il valore, o vuoto se la spiega; `cifre(grezzo)`:
  // il PIN; `forte`: ha la forma di una password.
  function crea({ nome, password, cifre, forte }) {
    const NOME = new RegExp(`${nome}|${intera(NOMI_PLURALI)}`, 'iu');
    const PIN = new RegExp(intera(NOMI_PIN), 'iu');
    const CE_UN_TITOLO = new RegExp(`${NOME.source}|${PIN.source}`, 'iu');

    // Cosa annuncia la riga, o null: `resto` è quello che segue i due punti sulla stessa riga.
    function titolo(riga) {
      const due = riga.search(/[:：]/);
      const testa = (due < 0 ? riga : riga.slice(0, due)).replace(DECORO_IN_TESTA, '');
      if (testa.length > TITOLO_MAX || !CE_UN_TITOLO.test(testa)) return null;
      // «ciao, ti mando le password:»: il titolo è l'ultima frase.
      const frase = testa.split(/[,;.!]\s+/).pop().replace(SONO, '').trim();
      const m = NOME.exec(frase) || PIN.exec(frase);
      if (!m) return null;
      const dopo = frase.slice(m.index + m[0].length);
      if (!DAVANTI.test(frase.slice(0, m.index)) || !PRIMA_DIETRO.test(dopo) || !DIETRO.test(dopo)) return null;
      if (dopo.split(/[\s()]+/).some((w) => diRequisito(w))) return null;
      return {
        password: NOME.test(frase), pin: PIN.test(frase), tante: PIU_DI_UNA.test(frase), chiuso: due >= 0,
        resto: due < 0 ? '' : riga.slice(due + 1), da: due + 1,
      };
    }

    const nota = (chiave, t) => COSE.test(chiave) || (t.pin && TELEFONO.test(chiave));
    // Una riga dell'elenco: `chiave` e dove comincia il valore; null se è altro.
    function voce(riga, t) {
      const testa = (DECORO_IN_TESTA.exec(riga) || /^[ \t|]*/.exec(riga))[0].length;
      const corpo = riga.slice(testa).replace(/^[ \t|]+/, '');
      const da = riga.length - corpo.length;
      const m = VOCE.exec(corpo);
      if (m) {
        const chiave = m[1].replace(/^\d{1,2}[.)]\s*/, '').trim();
        const parole = chiave.split(/\s+/);
        if (!/[\p{L}\p{N}]/u.test(chiave) || parole.length > 4) return null;
        const valore = m[3].replace(/[ \t|]+$/, '');
        return { chiave, valore, da: da + m[0].length - m[3].length, primo: parole[0] };
      }
      const n = NUDA.exec(corpo.trimEnd());
      return n && nota(n[1], t) ? { chiave: n[1], valore: n[2], da: da + corpo.trimEnd().length - n[2].length, primo: n[1] } : null;
    }

    function valori(v, t) {
      if (diRequisito(v.primo) || ALTRO.test(v.chiave)) return [];
      if (NOME.test(v.chiave) || (!t.tante && !nota(v.chiave, t) && !(t.password && forte(v.valore)))) return [];
      const out = [];
      const prendi = (grezzo, inizio) => {
        const pulito = grezzo.trim().replace(/[.,;:!?]+$/, '');
        if (!pulito || COM_E.test(pulito.split(/\s+/)[0])) return;
        // «NATO: 1949» sotto «I pin:» può essere un anno.
        const pin = t.pin && (nota(v.chiave, t) || !/^(?:19|20)\d\d$/.test(pulito)) && cifre(grezzo);
        const x = pin || (t.password && password(grezzo));
        if (x) out.push({ valore: x, inizio: inizio + grezzo.indexOf(x), tipo: pin ? 'codice' : 'password' });
      };
      // «netflix: mario / Gattonero77»: il primo è chi entra. Dopo una virgola non si sa, e si tolgono tutti e due.
      const pezzi = v.valore.split(PEZZI).filter(Boolean);
      if (pezzi.length < 2) prendi(v.valore, v.da);
      else {
        let k = 0;
        pezzi.forEach((p, i) => {
          k = v.valore.indexOf(p, k);
          if (i || forte(p) || v.valore[k + p.length] === ',') prendi(p, v.da + k);
          k += p.length;
        });
      }
      return out;
    }

    // «wifi: gattonero, pc: micetto» sulla stessa riga sono due voci, se ogni pezzo ne è una; se no è una voce sola.
    function piuVoci(riga, t) {
      const pezzi = riga.split(/[,;]\s+/);
      const out = [];
      let k = 0;
      for (const p of pezzi.length > 1 ? pezzi : []) {
        const da = riga.indexOf(p, k);
        k = da + p.length;
        const v = voce(p, t);
        if (!v || !v.valore) { out.length = 0; break; }
        out.push({ ...v, da: da + v.da });
      }
      if (out.length) return out;
      const una = voce(riga, t);
      return una ? [una] : [];
    }

    // «Le password: wifi gattonero, pc micetto».
    function sullaRiga(t, inizio) {
      const voci = piuVoci(t.resto, t);
      return voci.every((v) => v.valore && (nota(v.chiave, t) || t.tante))
        ? voci.flatMap((v) => valori(v, t)).map((x) => ({ ...x, inizio: inizio + t.da + x.inizio })) : [];
    }

    return function trova(s) {
      if (!CE_UN_TITOLO.test(s)) return [];
      const righe = s.split('\n');
      const inizi = [];
      for (let i = 0, o = 0; i < righe.length; o += righe[i].length + 1, i++) inizi.push(o);
      const out = [];
      for (let i = 0; i < righe.length; i++) {
        const t = titolo(righe[i]);
        if (!t) continue;
        if (t.resto.trim()) { if (t.resto.length <= 2000) out.push(...sullaRiga(t, inizi[i])); continue; }
        const presi = [];
        const sole = [];
        let scheda = false;
        let voci = 0;
        let attesa = null;
        for (let j = i + 1, vuote = 0, prosa = 0; j < righe.length; j++) {
          const riga = righe[j];
          if (RIGA_VUOTA.test(riga)) { if (++vuote > VUOTE) break; continue; }
          const staccata = vuote > 0;
          vuote = 0;
          const altro = riga.length > 400 ? { tante: true } : titolo(riga);
          // «password: x» dentro una scheda la leggono le regole dell'etichetta; un altro titolo apre un altro elenco.
          if (altro) {
            if (altro.tante || !altro.resto.trim()) break;
            scheda = true;
            attesa = null;
            i = j;
            continue;
          }
          const elenco = piuVoci(riga, t);
          const v = elenco[0];
          // «wifi:» e la password sulla riga sotto. Staccata, col suo «nome: valore» sotto, è il titolo di un altro elenco
          // («La spesa:»), se non nomina una cosa con la password.
          if (attesa && !(v && v.valore)) {
            const x = { ...attesa, valore: riga.trim(), da: riga.length - riga.trimStart().length };
            attesa = v ? { ...v, staccata } : null;
            if (attesa) continue;
            for (const y of valori(x, t)) presi.push({ ...y, inizio: inizi[j] + y.inizio });
            i = j;
            continue;
          }
          if (attesa && attesa.staccata && voci > 1 && !nota(attesa.chiave, t)) break;
          if (!v) {
            if (voci || !t.tante || INIZIO_SPIEGAZIONE.test(riga.trim().split(/\s+/)[0])) break;
            const sola = riga.trim();
            // Una riga di spiegazione fra il titolo e l'elenco non lo chiude, se il titolo ne annuncia più d'una.
            if (!t.chiuso || /\s/.test(sola)) { if (++prosa > 1) break; } else sole.push({ valore: sola, da: riga.indexOf(sola), chiave: '', primo: '', j });
            continue;
          }
          voci++;
          i = j;
          if (!v.valore) { attesa = { ...v, staccata }; continue; }
          attesa = null;
          for (const x of elenco) for (const y of valori(x, t)) presi.push({ ...y, inizio: inizi[j] + y.inizio, posta: POSTA.test(x.chiave) });
        }
        // Solo parole, una per riga: sono loro. Con le voci sotto, sono i nomi dei siti.
        if (!voci && !scheda) for (const x of sole) for (const y of valori(x, t)) presi.push({ ...y, inizio: inizi[x.j] + y.inizio });
        // In una scheda che nomina la password accanto, «email: mario» è chi entra.
        out.push(...presi.filter((x) => !(x.posta && scheda)));
      }
      return out;
    };
  }

  global.SN_PASSWORD_IN_ELENCO = { crea };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.SN_PASSWORD_IN_ELENCO;
})(typeof globalThis !== 'undefined' ? globalThis : this);
