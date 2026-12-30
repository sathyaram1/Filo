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
  const separa = (riga) => /^[ \t|+:-]+$/.test(riga) && riga.includes('-');
  const separaBarre = (riga) => separa(riga) && /[|+]/.test(riga);

  // I nomi che stanno nella prima cella di una scheda («Server | …», «Utente | …»), non sotto una colonna di password.
  const NOME_DI_CAMPO = /^(?:(?:nome|user|e-?mail|indirizzo|numero)[ _-]?)?(?:utente|username|user|nome|name|e-?mail|mail|login|account|indirizzo|address|server|host|port|porta|ssid|rete|network|telefono|phone|numero|number|url|sito|site|note|notes|pin|cvv|ruolo|role)\s*:?$/i;

  function crea({ colonnaSegreta, valoreDiColonna, nominaColonna, senzaForma }) {
    // Le celle di una riga col loro posto nella riga. La barra in testa non apre una cella vuota.
    function celleDi(riga, barre) {
      const parti = riga.split(barre ? BARRA_DI_CELLA : '\t');
      const celle = [];
      for (let k = 0, a = 0; k < parti.length; a += parti[k].length + 1, k++) celle.push({ v: parti[k], a });
      return barre && IN_TESTA.test(riga) ? celle.slice(1) : celle;
    }

    // Le tabelle a barre o a tabulazioni: `[{ da, a, testa, valori }]`. Una riga di due celle con «Password» in testa è una
    // coppia nome-valore («Password | x», poi «Server | imap…»): il valore lo toglie la regola della cella, e le righe sotto
    // sono altri campi. Con la riga di separazione sotto è un'intestazione, anche di una colonna sola, e lì la barra in
    // testa alle righe non serve (#2765). `testa.scheda`: chi scrive una scheda in Markdown mette la prima coppia al posto
    // dell'intestazione («| Password | x |», «|---|---|», «| Server | … |»): la cella accanto può essere il valore.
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
          const sua = qui.barre ? inTesta || (qui.separata && conBarra) : !inTesta && riga.includes('\t');
          if (!sua) { qui = null; return; }
          const celle = celleDi(riga, qui.barre);
          qui.a = inizio + riga.length;
          if (celle[0] && !NOME_DI_CAMPO.test(celle[0].v.trim())) qui.testa.nomi = false;
          for (const { i, tipo } of qui.colonne) {
            const x = celle[i] && valoreDiColonna(tipo, celle[i].v, inizio + celle[i].a, false);
            if (x) qui.valori.push(x);
          }
          return;
        }
        const separata = conBarra && r + 1 < righe.length && separaBarre(righe[r + 1]);
        const barre = inTesta || separata;
        if (!barre && !riga.includes('\t')) return;
        const intere = celleDi(riga, barre);
        const celle = intere.map((c) => c.v.trim());
        if (barre && celle.length > 1 && !celle[celle.length - 1]) celle.pop();
        if ((celle.length < 2 && !separata) || !nominaColonna(riga)) return;
        const coppia = !separata && celle.filter(Boolean).length === 2;
        const colonne = celle.map((c, i) => ({ i, tipo: colonnaSegreta(c) })).filter((c) => c.tipo && !(c.i === 0 && coppia));
        if (!colonne.length) return;
        // `accanto`: le celle dopo una colonna di password; `fine`: dove finisce la riga di separazione.
        const accanto = separata ? intere.slice(0, celle.length).filter((c, i) => i > 0 && colonne.some((k) => k.i === i - 1 && k.tipo === 'password'))
          .map(({ v, a }) => ({ v, a: inizio + a })) : [];
        const testa = { a: inizio + riga.length, fine: separata ? o + righe[r + 1].length : 0, accanto, nomi: true, due: celle.length === 2 && !NOME_DI_CAMPO.test(celle[1]) };
        qui = { da: inizio, a: inizio + riga.length, barre, separata, colonne, testa, valori: [] };
        tabelle.push(qui);
      });
      for (const t of tabelle) t.testa.scheda = t.testa.due && t.testa.nomi;
      return tabelle;
    }

    // La stessa colonna in un CSV, a virgole o a punti e virgola, con le celle anche fra virgolette (#1403.2): le
    // esportazioni delle password dei browser e dei gestionali. Le righe sotto contano finché hanno tante celle quante
    // l'intestazione; con due colonne sole il valore deve avere la forma di una password, come in una frase.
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
            celle.push({ v, a: i + 1 });
            let k = chiuso + 1;
            while (k < s.length && s[k] !== sep && s[k] !== '\n') k++;
            if (s[k] === sep) { i = k + 1; continue; }
            return { celle, fine: k + 1 };
          }
        }
        let k = i;
        while (k < s.length && s[k] !== sep && s[k] !== '\n') k++;
        celle.push({ v: s.slice(i, k), a: i });
        if (s[k] === sep) { i = k + 1; continue; }
        return { celle, fine: k + 1 };
      }
    }
    // Dopo una virgola in una frase c'è uno spazio, in un CSV no.
    const strette = (celle) => celle.every((c) => !/^\s/.test(c.v));
    function intestazioneCsv(s, i) {
      for (const sep of [',', ';']) {
        const { celle, fine } = rigaCsv(s, i, sep);
        if (celle.length < 2 || celle.some((c) => !c.v.trim() || c.v.length > 40)) continue;
        // Nomi di campo senza spazi («password,url») possono aprire un CSV di due colonne con la prima segreta; lo decidono
        // le righe sotto (righeCsv). Con una frase («Ciao, password») resta la cautela.
        const nomi = celle.every((c) => /^[\p{L}\p{N}_.()-]+\s*$/u.test(c.v));
        const colonne = celle.map((c, k) => ({ i: k, tipo: colonnaSegreta(c.v, { csv: true }) }))
          .filter((c) => c.tipo && !(c.i === 0 && celle.length === 2 && !nomi));
        if (!colonne.length) continue;
        return { sep, colonne, n: celle.length, fine, nomi, stretta: strette(celle) };
      }
      return null;
    }
    // A due colonne il valore senza la forma di una password conta solo con almeno due righe sotto e celle attaccate alla
    // virgola («Password,Manager» e «Bitwarden,gratis» sono due parole e una frase); la prima colonna, coi nomi di campo.
    function righeCsv(s, tab) {
      const righe = [];
      let i = tab.fine;
      while (i < s.length) {
        const r = rigaCsv(s, i, tab.sep);
        if (r.celle.length === 1 && !r.celle[0].v.trim()) { i = r.fine; continue; }
        if (r.celle.length !== tab.n) break;
        righe.push(r);
        i = r.fine;
      }
      const intera = tab.n > 2 || (righe.length >= 2 && (tab.nomi || (tab.stretta && righe.every((r) => strette(r.celle)))));
      return { righe, fine: i, intera, colonne: intera || tab.nomi ? tab.colonne : tab.colonne.filter((c) => c.i !== 0) };
    }
    // `certa`: è una tabella e non una frase con le virgole seguita da una risposta («sono arrivato, password» e a capo
    // «Gatto2024, ci vediamo dopo»): celle attaccate alla virgola, o un valore con la forma di una password in ogni riga.
    function csv(s) {
      const tabelle = [];
      let i = 0;
      while (i < s.length) {
        const a = s.indexOf('\n', i);
        const fineRiga = a < 0 ? s.length : a;
        const riga = s.slice(i, fineRiga);
        const tab = riga.length <= 2000 && !riga.includes('\t') && !IN_TESTA.test(riga) && nominaColonna(riga) ? intestazioneCsv(s, i) : null;
        if (!tab) { i = fineRiga + 1; continue; }
        const { righe, fine, intera, colonne } = righeCsv(s, tab);
        const valori = [];
        let conForma = 0;
        for (const r of righe) {
          const suoi = colonne.map(({ i: k, tipo }) => valoreDiColonna(tipo, r.celle[k].v, r.celle[k].a, !intera)).filter(Boolean);
          if (suoi.some((x) => x.regola !== 'password' || !(/\s/.test(x.valore) || senzaForma(x.valore)))) conForma++;
          valori.push(...suoi);
        }
        if (righe.length) tabelle.push({ da: i, a: Math.min(fine, s.length), valori, certa: (intera && tab.stretta) || conForma === righe.length });
        i = fine;
      }
      return tabelle;
    }

    // Il testo con le tabelle lette come spazi, alla stessa lunghezza: chi cerca la risposta a una richiesta in chat
    // prendeva «utente;password» per la richiesta e ogni riga sotto per la password (#2668).
    function senzaTabelle(s) {
      const tolte = [...aBarre(s).filter((x) => x.valori.length), ...csv(s).filter((x) => x.certa)].sort((x, y) => x.da - y.da);
      let out = '';
      for (const t of tolte) {
        const da = Math.max(t.da, out.length);
        if (t.a > da) out += s.slice(out.length, da) + s.slice(da, t.a).replace(/[^\r\n]/g, ' ');
      }
      return out + s.slice(out.length);
    }

    return { aBarre, csv, senzaTabelle };
  }

  global.SN_TABELLE_SEGRETE = { crea, celleFraBarre };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.SN_TABELLE_SEGRETE;
})(typeof globalThis !== 'undefined' ? globalThis : self);
