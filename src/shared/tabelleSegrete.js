// Le tabelle con una colonna segreta (password, CVV, PIN) in un testo: a barre, a tabulazioni, CSV. Le leggono il
// pavimento, che toglie le celle, e riservatiNelTesto.js, che non deve leggerne le righe come la risposta di una chat.
// Quale colonna è segreta e quale cella è un valore lo dice pavimento.js. Prove: tests/unit/colonneECodiciSegreti.test.mjs.

(function (global) {
  'use strict';

  // Una barra protetta («\|») sta dentro la cella, come nel Markdown: «| mario | Nyckel\|2024 |» ha due celle, e la
  // password è la seconda intera (#2673.29). Ogni lettura delle celle a barre passa di qui.
  const BARRA_DI_CELLA = /(?<!\\)\|/;
  const celleFraBarre = (riga) => riga.trim().replace(/^\||(?<!\\)\|$/g, '').split(BARRA_DI_CELLA);
  const IN_TESTA = /^\s*\|/;
  // La riga fra l'intestazione e i valori: del Markdown («|---|:-:|», «---|---») o di un database («-----+-----»).
  const separa = (riga) => /^[ \t\r|+:-]+$/.test(riga) && riga.includes('-');
  const separaBarre = (riga) => separa(riga) && /[|+]/.test(riga);

  // I nomi dei campi che non sono la password: qui per le intestazioni, in pavimento.js (ALTRO_CAMPO) per le frasi. Quelli
  // di SOLO_COLONNE in una frase non bastano: «è «…» e quella del sito nuovo è «…»» parla ancora della password.
  const ALTRI_CAMPI = 'utente|username|user|nome|name|e-?mail|mail|login|account|indirizzo|address|server|ssid|rete|network|telefono|phone|numero|number';
  const SOLO_COLONNE = 'id|host|hostname|port|porta|url|uri|link|sito|site|web|website|servizio|service|app|applicazione|dispositivo|device'
    + '|note?|notes|commenti|comments?|ruolo|role|cognome|surname|azienda|company|descrizione|description|stato|status|forza|strength'
    + '|livello|level|tipo|type|data|date|scadenza|expiry|ultim[oa]|last|accesso|access|modifica|modified|created|updated|aggiornamento'
    + '|recupero|recovery|cliente|customer|codice|code|carta|card|titolo|title|categoria|category|gruppo|group|banca|bank|piano|plan|ip|mac|dominio|domain|database|db|et[àa]|age'
    + '|benutzer|benutzername|usuario|usuário|utilisateur|gebruiker|gebruikersnaam|användare';
  const PAROLA_DI_CAMPO = new RegExp(`^(?:${ALTRI_CAMPI}|${SOLO_COLONNE})$`, 'iu');
  const LEGA = /^(?:di|del|della|of|the)$/i;
  // Il nome di una colonna com'è scritto sotto i segni del Markdown, un collegamento, un tag o un'emoji.
  const nomeNudo = (cella) => cella.replace(/<[^<>]*>/g, '').replace(/\[([^\][]*)\]\([^()]*\)/g, '$1')
    .replace(/[`\p{Extended_Pictographic}\p{Emoji_Modifier}\u{200D}\u{FE0F}]/gu, '').trim().replace(/^[*_~]+|[*_~]+$/g, '').trim();
  function campoNoto(cella) {
    const parole = nomeNudo(cella).replace(/\s*:$/, '').split(/[\s_.-]+/).filter((w) => !LEGA.test(w));
    return parole.length > 0 && parole.length <= 4 && (PAROLA_DI_CAMPO.test(parole.join('-')) || parole.every((w) => PAROLA_DI_CAMPO.test(w)));
  }

  function crea({ colonnaSegreta, valoreDiColonna, nominaColonna, senzaForma }) {
    // «Password 2», «PIN»: un'altra colonna segreta. Lettere e cifre nella stessa parola («password123») sono un valore.
    const nomeDiColonna = (cella) => campoNoto(cella)
      || (!!colonnaSegreta(cella) && !nomeNudo(cella).split(/[\s_.()-]+/).some((w) => /\p{L}/u.test(w) && !senzaForma(w)));

    // Le parole davanti alla prima colonna («Ecco i dati: utente;password») non sono parte del suo nome: quanto sono lunghe.
    const premessa = (v) => (/^.*(?:[:\]]\s+|,\s+(?=[^\s,;]+(?:[,;][^\s,;]+)+\s*$))(?=\S)/.exec(v) || [''])[0].length;
    function senzaPremessa(cella) {
      const k = colonnaSegreta(cella.v) ? 0 : premessa(cella.v);
      return { ...cella, v: cella.v.slice(k), a: cella.a + k };
    }

    // Le celle di una riga col loro posto nel testo (da `a` a `b`), senza quella vuota dopo la barra in fondo.
    function celleDi(riga, barre, inizio) {
      const parti = riga.split(barre ? BARRA_DI_CELLA : '\t');
      const celle = [];
      for (let k = 0, a = inizio; k < parti.length; a += parti[k].length + 1, k++) celle.push({ v: parti[k], a, b: a + parti[k].length });
      if (barre && celle.length > 1 && !celle[celle.length - 1].v.trim()) celle.pop();
      return celle;
    }
    // La barra in testa alla riga non apre una cella vuota. In una tabella che non ce l'ha (`apre` falso) invece la apre
    // («| Gatto!77» sotto «Utente | Password»), se senza quella cella la riga ha meno colonne dell'intestazione.
    const senzaBarraInTesta = (celle, riga, { apre, n }) => (IN_TESTA.test(riga) && (apre || celle.length > n) ? celle.slice(1) : celle);

    // Le righe d'altro di seguito dopo cui una tabella è finita comunque: due titoli e una nota ci stanno.
    const MAX_ALTRE = 3;
    const PUNTI_IN_FONDO = /[.,;:!?…]+$/;
    const conLaForma = (v) => v.split(/\s+/).some((w) => /[\p{L}\p{N}]/u.test(w) && !senzaForma(w));
    const dallaSegreta = (celle, tab) => Math.min(tab.colonne[0].i, celle.length - 1);
    // Una frase: uno spazio dopo ogni virgola, salvo quella di un numero («alle 15,30, grazie»).
    const frase = (celle) => celle.slice(1).some((c) => /^\s/.test(c.v))
      && celle.slice(1).every((c, k) => /^\s/.test(c.v) || (/\d$/.test(celle[k].v) && /^\d/.test(c.v)));
    // Cos'è la riga sotto, in ogni tabella: `riga` di valori, `altro` (un titolo, una nota, una frase) o `fine`. Nel
    // dubbio la tabella continua: chiusa per sbaglio, lascia uscire le password di tutte le righe dopo. La chiude solo
    // un'altra intestazione: dopo un'interruzione, o con la password in un'altra colonna («user,user» può essere una
    // riga di valori). Una riga più larga la chiude a tabulazioni, che in una password non ci stanno.
    function cosaE(celle, tab, interrotta) {
      if (celle.length === 1 && tab.n > 1) return !interrotta && !/\s/.test(celle[0].v.trim()) && conLaForma(celle[0].v) ? 'riga' : 'altro';
      const nomi = celle.filter((c) => nomeDiColonna(c.v)).length;
      const da = dallaSegreta(celle, tab);
      if (interrotta && nomi * 2 > celle.length && nomeDiColonna(celle[da].v) && (nomi === celle.length || celle.length > 2)) return 'fine';
      if (nomi === celle.length && celle.some((c, k) => colonnaSegreta(c.v, { csv: true }) && !tab.colonne.some(({ i }) => i === k))) return 'fine';
      const storta = celle.length !== tab.n;
      const sotto = celle.slice(da).map((c) => c.v.trim());
      if (tab.csv && frase(celle)) {
        if (storta || (interrotta && tab.stretta)) {
          return sotto.some((v) => !/\s/.test(v) && conLaForma(v.replace(PUNTI_IN_FONDO, ''))) ? 'riga' : 'altro';
        }
        // La richiesta attaccata al CSV («Ciao Filo, mi riordini le righe?»): più parole dopo l'unico spazio della tabella.
        if (tab.stretta && sotto.every((v) => v.split(/\s+/).length > 2 && !conLaForma(v.replace(PUNTI_IN_FONDO, '')))) return 'altro';
      }
      if (!storta || !interrotta || sotto.some(conLaForma)) return 'riga';
      if (celle.length < tab.n) return 'altro';
      return tab.tabulata ? 'fine' : 'riga';
    }
    // I valori di una riga, in ogni tabella. Con le celle fuori misura non si sa quale è spezzata: dalla colonna segreta
    // fino a quante ne restano dopo è un valore solo («luca,Tuli!pano,88»), se una di quelle celle lo è.
    function valoriDi(s, celle, tab, colonne, forma) {
      const mie = colonne.filter(({ i, scheda }) => !(scheda && celle[i] && campoNoto(celle[i].v)));
      if (!mie.length) return [];
      if (celle.length === tab.n) {
        return mie.flatMap(({ i, tipo }) => {
          const c = celle[i];
          const x = valoreDiColonna(tipo, c.v, c.a, forma);
          if (!x) return [];
          // Fra virgolette quella dentro il valore è scritta doppia: si toglie com'è nel CSV, e altrove com'è davvero.
          return c.b - c.a === c.v.length ? [x] : [{ valore: s.slice(c.a, c.b), regola: x.regola, inizio: c.a }, { valore: x.valore, regola: x.regola }];
        });
      }
      const ultima = celle.length - 1;
      const da = Math.min(mie[0].i, ultima);
      const a = Math.max(da, ultima - (tab.n - 1 - mie[mie.length - 1].i));
      const pezzi = celle.slice(da, celle.length < tab.n ? ultima + 1 : a + 1);
      if (!pezzi.some((c) => mie.some(({ tipo }) => valoreDiColonna(tipo, c.v, c.a, forma)))) return [];
      const grezzo = s.slice(pezzi[0].a, pezzi[pezzi.length - 1].b);
      return [{ valore: grezzo.trim(), regola: 'password', inizio: pezzi[0].a + grezzo.search(/\S/) }];
    }

    // Le tabelle a barre o a tabulazioni: `[{ da, tratti, nomi, muta, valori }]`, con `tratti` le righe sue. Una riga di due celle con «Password» in testa è
    // una coppia nome-valore («Password | x», poi «Server | imap…»): il valore lo toglie la regola della cella, e le righe
    // sotto sono altri campi. Con la riga di separazione sotto è un'intestazione, anche di una colonna sola, e lì la barra
    // in testa alle righe non serve (#2765). `nomi`: le celle accanto a una colonna di password che sono il nome di
    // un'altra; una che non lo è («| Password | gattonero |» in testa a una scheda) può essere il valore. `muta`: la
    // separazione, che sotto «password» non è un valore.
    function aBarre(s) {
      const tabelle = [];
      if (!/[|\t]/.test(s)) return tabelle;
      const righe = s.split('\n');
      let qui = null;
      let o = 0;
      righe.forEach((riga, r) => {
        const inizio = o;
        o += riga.length + 1;
        const inTesta = IN_TESTA.test(riga);
        const conBarra = inTesta || BARRA_DI_CELLA.test(riga);
        if (qui) {
          if (qui.barre ? separaBarre(riga) || (inTesta && separa(riga)) : separa(riga)) return;
          if (!conBarra && !riga.includes('\t') && qui.altre < MAX_ALTRE) {
            if (riga.trim()) qui.altre++;
            qui.interrotta = true;
            return;
          }
          if ((qui.barre ? inTesta || (qui.separata && conBarra) : !inTesta && riga.includes('\t'))
            && !(qui.interrotta && separaBarre(righe[r + 1] || ''))) {
            const celle = senzaBarraInTesta(celleDi(riga, qui.barre, inizio), riga, qui);
            const cosa = cosaE(celle, qui, qui.interrotta);
            if (cosa === 'altro' && qui.altre < MAX_ALTRE) {
              qui.altre++;
              qui.interrotta = true;
              return;
            }
            if (cosa === 'riga') {
              qui.tratti.push({ da: inizio, a: inizio + riga.length });
              qui.valori.push(...valoriDi(s, celle, qui, qui.colonne, false));
              qui.altre = 0;
              qui.interrotta = false;
              return;
            }
          }
          qui = null;
        }
        const separata = conBarra && r + 1 < righe.length && separaBarre(righe[r + 1]);
        const barre = inTesta || separata;
        if (!barre && !riga.includes('\t')) return;
        if (!nominaColonna(riga)) return;
        let intere = senzaBarraInTesta(celleDi(riga, barre, inizio), riga, { apre: true });
        let apre = inTesta;
        if (separata && !inTesta) {
          // «Ecco: | Utente | Password |»: la separazione ha la barra in testa e una colonna in meno.
          apre = IN_TESTA.test(righe[r + 1]) && intere.length === celleDi(righe[r + 1], true, 0).length;
          intere = apre ? intere.slice(1) : [senzaPremessa(intere[0]), ...intere.slice(1)];
        }
        const celle = intere.map((c) => c.v.trim());
        if (celle.length < 2 && !separata) return;
        const coppia = !separata && celle.filter(Boolean).length === 2;
        // `scheda`: accanto a «Password» non c'è il nome di una colonna, quindi sotto stanno i nomi degli altri campi.
        const colonne = celle.map((c, i) => ({ i, tipo: colonnaSegreta(c), scheda: separata && i + 1 < celle.length && !nomeDiColonna(celle[i + 1]) }))
          .filter((c) => c.tipo && !(c.i === 0 && coppia));
        if (!colonne.length) return;
        const nomi = separata ? intere
          .filter((c, i) => colonne.some((k) => k.i === i - 1 && k.tipo === 'password') && nomeDiColonna(c.v)).map(({ v, a }) => ({ v, a: inizio + a })) : [];
        const muta = separata ? { da: o, a: o + righe[r + 1].length } : null;
        qui = { da: inizio, tratti: [{ da: inizio, a: muta ? muta.a : inizio + riga.length }], barre, separata, apre, n: celle.length, colonne, nomi, muta, valori: [], altre: 0, interrotta: false };
        tabelle.push(qui);
      });
      return tabelle;
    }

    // La stessa colonna in un CSV, a virgole o a punti e virgola, con le celle anche fra virgolette (#1403.2): le
    // esportazioni delle password dei browser e dei gestionali. `b`: dove finisce la cella.
    const MAX_CAMPO_CSV = 4096;
    function rigaCsv(s, i, sep) {
      const celle = [];
      for (;;) {
        if (s[i] === '"') {
          let v = '';
          let j = i + 1;
          let chiuso = -1;
          while (j < s.length && j - i <= MAX_CAMPO_CSV) {
            if (s[j] === '"') {
              if (s[j + 1] === '"') { v += '"'; j += 2; continue; }
              chiuso = j;
              break;
            }
            v += s[j++];
          }
          // Una virgoletta che non si chiude è un carattere qualunque: la cella si legge com'è scritta.
          if (chiuso >= 0) {
            celle.push({ v, a: i + 1, b: chiuso });
            let k = chiuso + 1;
            while (k < s.length && s[k] !== sep && s[k] !== '\n') k++;
            if (s[k] === sep) { i = k + 1; continue; }
            return { celle, fine: k + 1 };
          }
        }
        let k = i;
        while (k < s.length && s[k] !== sep && s[k] !== '\n') k++;
        celle.push({ v: s.slice(i, k), a: i, b: k });
        if (s[k] === sep) { i = k + 1; continue; }
        return { celle, fine: k + 1 };
      }
    }
    // Dopo una virgola in una frase c'è uno spazio, in un CSV no.
    const strette = (celle) => celle.every((c) => !/^\s/.test(c.v));
    // Un separatore in fondo alla riga («utente;password;») non apre un'altra cella.
    const senzaCoda = (celle, n) => { while (celle.length > n && !celle[celle.length - 1].v.trim()) celle.pop(); return celle; };
    function intestazioneCsv(s, i) {
      for (const sep of [',', ';']) {
        const { celle, fine } = rigaCsv(s, i, sep);
        senzaCoda(celle, 2);
        if (celle.length < 2 || celle.some((c) => !c.v.trim() || c.v.length > 40)) continue;
        // Nomi di campo senza spazi («password,url») possono aprire un CSV di due colonne con la prima segreta; lo decidono
        // le righe sotto (righeCsv). Con una frase («Ciao, password») resta la cautela.
        const nomi = celle.every((c) => /^[\p{L}\p{N}_.()-]+$/u.test(nomeNudo(c.v)));
        const colonne = celle.map((c, k) => ({ i: k, tipo: colonnaSegreta(c.v, { csv: true }) }))
          .filter((c) => c.tipo && !(c.i === 0 && celle.length === 2 && !nomi));
        if (!colonne.length) continue;
        return { sep, colonne, n: celle.length, fine, nomi, stretta: strette(celle), noti: celle.every((c) => nomeDiColonna(c.v)) };
      }
      return null;
    }
    const conLaForma = (v) => v.split(/\s+/).some((w) => /[\p{L}\p{N}]/u.test(w) && !senzaForma(w));
    // Cos'è la riga sotto: `riga` di valori, `altro` (un titolo, una nota, una frase) o `fine`. Nel dubbio la tabella
    // continua: chiusa per sbaglio, lascia uscire le password di tutte le righe dopo, e una riga vuota, un titolo o una
    // password col separatore dentro non bastano. La chiudono un'altra intestazione (dopo un'interruzione, o con la
    // password in un'altra colonna: «user,user» può essere una riga di valori) e, dopo un'interruzione, una riga più
    // larga dove niente ha la forma di una password.
    function cosaE(celle, tab, interrotta) {
      if (celle.length === 1) return !interrotta && !/\s/.test(celle[0].v.trim()) && conLaForma(celle[0].v) ? 'riga' : 'altro';
      if (celle.every((c) => nomeDiColonna(c.v)) && (interrotta || celle.some((c, k) => colonnaSegreta(c.v, { csv: true }) && !tab.colonne.some(({ i }) => i === k)))) return 'fine';
      const storta = celle.length !== tab.n;
      const sotto = celle.slice(Math.min(tab.colonne[0].i, celle.length - 1)).map((c) => c.v.trim());
      // Uno spazio dopo ogni virgola è una frase, se il valore non è una parola sola con la forma di una password.
      if (celle.slice(1).every((c) => /^\s/.test(c.v)) && (storta || (interrotta && tab.stretta))) {
        return sotto.some((v) => !/\s/.test(v) && conLaForma(v.replace(/[.!?…]+$/, ''))) ? 'riga' : 'altro';
      }
      if (!storta || !interrotta || sotto.some(conLaForma)) return 'riga';
      return celle.length > tab.n ? 'fine' : 'altro';
    }
    // A due colonne il valore senza la forma di una password conta solo coi nomi di campo conosciuti, o con almeno due
    // righe sotto, e celle attaccate alla virgola («Password,Manager» e «Bitwarden,gratis» sono due parole e una frase); la
    // prima colonna, coi nomi di campo.
    function righeCsv(s, tab) {
      const righe = [];
      let fine = tab.fine;
      let vuota = false;
      let altre = 0;
      for (let i = fine; i < s.length;) {
        const r = rigaCsv(s, i, tab.sep);
        senzaCoda(r.celle, tab.n);
        const tratto = { da: i, a: Math.min(r.fine, s.length) };
        i = r.fine;
        if (r.celle.length === 1 && !r.celle[0].v.trim()) { vuota = righe.length > 0; continue; }
        const cosa = cosaE(r.celle, tab, vuota || altre > 0);
        if (cosa === 'riga') { righe.push({ celle: r.celle, tratto }); fine = i; vuota = false; altre = 0; continue; }
        if (cosa === 'fine' || ++altre > MAX_ALTRE || !(righe.length || tab.stretta)) break;
      }
      const attaccate = tab.stretta && righe.every((r) => strette(r.celle));
      const intera = tab.n > 2 || (righe.length >= 2 && (tab.nomi || attaccate)) || (tab.noti && attaccate);
      return { righe, fine, intera, colonne: intera || tab.nomi ? tab.colonne : tab.colonne.filter((c) => c.i !== 0) };
    }
    // I valori di una riga. Con le celle fuori misura non si sa quale è spezzata: dalla colonna segreta fino a quante ne
    // restano dopo è un valore solo («luca,Tuli!pano,88»), se una di quelle celle lo è.
    function valoriCsv(s, { celle }, tab, colonne, forma) {
      if (celle.length === tab.n) return colonne.map(({ i, tipo }) => valoreDiColonna(tipo, celle[i].v, celle[i].a, forma)).filter(Boolean);
      if (!colonne.length) return [];
      const ultima = celle.length - 1;
      const da = Math.min(colonne[0].i, ultima);
      const a = Math.max(da, ultima - (tab.n - 1 - colonne[colonne.length - 1].i));
      const pezzi = celle.slice(da, celle.length < tab.n ? ultima + 1 : a + 1);
      if (!pezzi.some((c) => colonne.some(({ tipo }) => valoreDiColonna(tipo, c.v, c.a, forma)))) return [];
      const grezzo = s.slice(pezzi[0].a, pezzi[pezzi.length - 1].b);
      return [{ valore: grezzo.trim(), regola: 'password', inizio: pezzi[0].a + grezzo.search(/\S/) }];
    }
    // `certa`: è una tabella e non una frase con le virgole seguita da una risposta («sono arrivato, password» e a capo
    // «Gatto2024, ci vediamo dopo»): celle attaccate alla virgola o tutte nomi di campo conosciuti, o un valore con la
    // forma di una password in ogni riga.
    // Delle prime l'intestazione è `muta`: i valori sono già tutti letti, e «password» lì non annuncia la riga sotto.
    function csv(s) {
      const tabelle = [];
      let i = 0;
      while (i < s.length) {
        const a = s.indexOf('\n', i);
        const fineRiga = a < 0 ? s.length : a;
        const riga = s.slice(i, fineRiga);
        const tab = riga.length <= 2000 && !riga.includes('\t') && !IN_TESTA.test(riga) && nominaColonna(riga)
          ? (premessa(riga) && intestazioneCsv(s, i + premessa(riga))) || intestazioneCsv(s, i) : null;
        if (!tab) { i = fineRiga + 1; continue; }
        const { righe, fine, intera, colonne } = righeCsv(s, tab);
        const valori = [];
        let conForma = 0;
        for (const r of righe) {
          const suoi = valoriCsv(s, r, tab, colonne, !intera);
          if (suoi.some((x) => x.regola !== 'password' || !(/\s/.test(x.valore) || senzaForma(x.valore)))) conForma++;
          valori.push(...suoi);
        }
        // Una riga sola senza valore («mario,?») è ancora una domanda: la risposta può stare sotto.
        const piena = intera && (tab.stretta || tab.noti) && (valori.length > 0 || righe.length > 1);
        if (righe.length) {
          const testa = { da: i, a: fineRiga };
          tabelle.push({ da: i, tratti: [testa, ...righe.map((r) => r.tratto)], nomi: [], muta: piena ? testa : null, valori, certa: piena || conForma === righe.length });
        }
        i = fine;
      }
      return tabelle;
    }

    const tutte = (s) => [...aBarre(s), ...csv(s)].sort((x, y) => x.da - y.da);

    // Il testo con le tabelle lette come spazi, alla stessa lunghezza: chi cerca la risposta a una richiesta in chat
    // prendeva «utente;password» per la richiesta e ogni riga sotto per la password (#2668). Ciò che sta fra una riga e
    // l'altra senza essere della tabella resta: può essere una richiesta con la sua risposta.
    function senzaTabelle(s) {
      let out = '';
      const tratti = tutte(s).filter((t) => (t.certa === undefined ? t.valori.length : t.certa)).flatMap((t) => t.tratti);
      for (const t of tratti.sort((x, y) => x.da - y.da)) {
        const da = Math.max(t.da, out.length);
        if (t.a > da) out += s.slice(out.length, da) + s.slice(da, t.a).replace(/[^\r\n]/g, ' ');
      }
      return out + s.slice(out.length);
    }

    return { tutte, senzaTabelle };
  }

  global.SN_TABELLE_SEGRETE = { crea, celleFraBarre, nomeNudo, ALTRI_CAMPI };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.SN_TABELLE_SEGRETE;
})(typeof globalThis !== 'undefined' ? globalThis : self);
