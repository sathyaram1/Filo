// Parte di cmdClassify.js (#2401): una riga di sh o bash letta secondo la grammatica della shell. Dà l'albero dei comandi, o
// solleva ciò che non sa leggere: chi misura (cmdAlbero.js) allora chiede. Non decide niente sui comandi.
// Prove: tests/unit/cmdGrammatica.test.mjs.
(function (global) {
  'use strict';
  const P = global.SN_CMD_PARTI;
  const { MOTIVI, SEGNAPOSTO } = P;

  const PROF_MAX = 20;
  class NonSiLegge extends Error {
    constructor(motivo) { super(motivo); this.motivo = motivo; }
  }
  const no = (motivo = MOTIVI.forma) => { throw new NonSiLegge(motivo); };
  // Le virgolette non si chiudono: su una riga sola la shell la rifiuta intera, e non parte niente.
  const aperte = (l) => { const e = new NonSiLegge(MOTIVI.forma); e.nonParte = l.prof === 0 && !l.s.includes('\n'); throw e; };

  const FINE_PAROLA = /[ \t\n;&|<>()]/;
  const DI_CONTROLLO = /[\u0000-\u0008\u000b-\u001f\u007f]/;
  // Uno spazio che non è della shell (U+00A0) sta in mezzo alle parole senza dividerle: chi le rilegge dopo le dividerebbe lì.
  // Fra virgolette è testo come uno spazio qualunque (i nomi delle schermate del Mac hanno U+202F).
  const SPAZIO_STRANO = /[^\S \t\n]/;
  // Parole che la shell riconosce solo dove comincia un comando, scritte senza virgolette.
  const CHIUDONO = new Set(['then', 'elif', 'else', 'fi', 'do', 'done', 'esac', '}']);
  // Definiscono funzioni, menu e processi con nome: non si misurano.
  const NON_LETTE = new Set(['select', 'function', 'coproc', 'foreach', 'repeat', 'end']);
  const NEL_CALCOLO = /[\d \t\n+\-*/%()]/;
  // Un conto che riesce in ogni shell: niente divisioni per zero o per una parentesi, numeri in base otto sbagliati (`08`), `**` o `--`.
  const NUMERO = String.raw`\s*[-+]?\s*(?:0|[1-9]\d{0,14})\s*`;
  const CONTO = new RegExp(String.raw`^${NUMERO}(?:(?:[-+*]|[/%](?![-+\s]*0))${NUMERO})*$`);
  function contoSicuro(testo) {
    let t = testo;
    for (let prima = ''; t !== prima;) { prima = t; t = t.replace(/\(([^()]*)\)/g, (m, x) => (CONTO.test(x) ? ' 0 ' : m)); }
    return CONTO.test(t) && !/--|\+\+/.test(testo);
  }

  // `dash`: /bin/sh di Debian e Ubuntu, che di bash non conosce `$'…'`, `[[`, `&>`, `<<<`, `<(…)`. `sostituito`: il testo sta
  // dentro `$(…)`, `<(…)` o fra accenti.
  class Lettore {
    constructor(testo, { dash = false, prof = 0, commenti = [], sostituito = false } = {}) {
      if (prof > PROF_MAX) no();
      this.s = testo;
      this.i = 0;
      this.dash = dash;
      this.sostituito = sostituito;
      this.prof = prof;
      this.aperti = 0;
      this.documenti = [];
      this.commenti = commenti; // [da, a] nella riga scritta; quelli di un testo ricostruito (fra accenti) si perdono
    }

    interno(testo, sostituito = this.sostituito) {
      return new Lettore(testo, { dash: this.dash, prof: this.prof + 1, commenti: testo === this.s ? this.commenti : [], sostituito });
    }

    vede(t) { return this.s.startsWith(t, this.i); }

    // Ciò che `re` (col segno `y`) trova proprio qui, per intero.
    qui(re) { re.lastIndex = this.i; return re.exec(this.s); }

    prende(t) { if (!this.vede(t)) return false; this.i += t.length; return true; }

    // Spazi, righe continuate e commenti; l'a capo resta, perché separa i comandi.
    spazi() {
      for (;;) {
        if (this.s[this.i] === ' ' || this.s[this.i] === '\t') this.i += 1;
        else if (this.vede('\\\n')) this.i += 2;
        else if (this.s[this.i] === '#') {
          const f = this.s.indexOf('\n', this.i);
          this.commenti.push([this.i, f < 0 ? this.s.length : f]);
          this.i = f < 0 ? this.s.length : f;
        } else return;
      }
    }

    aCapo() {
      this.i += 1;
      for (const d of this.documenti.splice(0)) this.documento(d);
    }

    spaziEAcapo() {
      for (this.spazi(); this.s[this.i] === '\n'; this.spazi()) this.aCapo();
    }

    documento(d) {
      let testo = '';
      while (this.i < this.s.length) {
        const f = this.s.indexOf('\n', this.i);
        const riga = this.s.slice(this.i, f < 0 ? this.s.length : f);
        this.i = f < 0 ? this.s.length : f + 1;
        if ((d.tab ? riga.replace(/^\t+/, '') : riga) === d.fine) break;
        // Con le espansioni accese la barra in fondo unisce le righe, e la fine del documento può non essere questa.
        if (!d.crudo && /\\$/.test(riga)) no();
        testo += `${riga}\n`;
      }
      d.rimando.documento = testo;
      if (d.crudo) return;
      const dentro = this.interno(testo);
      d.rimando.parola = dentro.doppie('');
    }

    // Il nome della parola riservata che comincia qui, '' se non ce n'è una.
    riservata() {
      const m = /^(?:[a-z]+|\{|\}|!|\[\[)(?=[ \t\n;&|<>()]|$)/.exec(this.s.slice(this.i, this.i + 12));
      return m ? m[0] : '';
    }

    // ── parole ──────────────────────────────────────────────────────────────
    // { scritta, pezzi }: `scritta` è la parola com'è nella riga, con SEGNAPOSTO al posto di ciò che si sa solo eseguendolo.
    // Ogni pezzo è un testo, una variabile o una sostituzione, e dice se sta fra virgolette.
    parola() {
      const daQui = this.i;
      const p = this.parolaIntera();
      // Fra `<<FINE` e il suo testo un a capo dentro una parola sposterebbe dove il documento comincia.
      if (this.documenti.length && this.s.slice(daQui, this.i).includes('\n')) no();
      return p;
    }

    parolaIntera() {
      const p = { scritta: '', pezzi: [] };
      const testo = (v, citato, scritta) => { p.pezzi.push({ tipo: 'testo', v, citato }); p.scritta += scritta; };
      while (this.i < this.s.length) {
        const ch = this.s[this.i];
        if (!this.dash && ch === '<' && this.s[this.i + 1] === '(' && !p.pezzi.length) {
          this.i += 2;
          p.pezzi.push({ tipo: 'sostituzione', lista: this.finoAllaParentesi(true), citato: true, file: true });
          p.scritta += SEGNAPOSTO;
          continue;
        }
        if (FINE_PAROLA.test(ch)) break;
        if (SPAZIO_STRANO.test(ch)) no();
        if (ch === '\\') {
          const dopo = this.s[this.i + 1];
          if (SPAZIO_STRANO.test(dopo || '')) no();
          this.i += 2;
          // In fondo alla riga la barra è testo.
          if (dopo === undefined) { if (this.prof) no(); this.i -= 1; testo('\\', true, '\\'); } else if (dopo !== '\n') testo(dopo, true, `\\${dopo}`);
        } else if (ch === '\'') {
          const f = this.s.indexOf('\'', this.i + 1);
          if (f < 0) aperte(this);
          testo(this.s.slice(this.i + 1, f), true, this.s.slice(this.i, f + 1));
          this.i = f + 1;
        } else if (ch === '"') {
          this.i += 1;
          this.unisci(p, this.doppie('"'), '"');
        } else if (ch === '$' && this.s[this.i + 1] === '\'') {
          if (this.dash) testo('$', false, '$');
          else {
            let f = this.i + 2;
            while (f < this.s.length && this.s[f] !== '\'') f += this.s[f] === '\\' ? 2 : 1;
            if (f >= this.s.length) aperte(this);
            const scritta = this.s.slice(this.i, f + 1);
            const letta = P.argomenti(scritta, { shell: 'bash', win: false })[0];
            // Un codice che non si decodifica (`$'\0'` tronca la parola) è una variabile senza nome, dal valore ignoto.
            if (!letta || letta.ignoto) { p.pezzi.push({ tipo: 'variabile', nome: '', citato: true }); p.scritta += scritta; } else testo(letta.testo, true, scritta);
            this.i = f;
          }
          this.i += 1;
        } else if (ch === '$' && this.s[this.i + 1] === '"') {
          // Bash cerca la traduzione del testo in un file che sceglie chi scrive la riga, e la esegue. Per dash il `$` è testo.
          if (!this.dash) no();
          testo('$', true, '\\$');
          this.i += 2;
          this.unisci(p, this.doppie('"'), '"');
        } else if (ch === '$' || ch === '`') this.espansione(p, false);
        else {
          testo(ch, false, ch);
          this.i += 1;
        }
      }
      return p;
    }

    unisci(p, dentro, q) {
      if (!dentro.pezzi.length) p.pezzi.push({ tipo: 'testo', v: '', citato: true });
      p.pezzi.push(...dentro.pezzi);
      p.scritta += q + dentro.scritta + q;
    }

    // Il testo fra virgolette doppie fino a `chiude`, o un documento intero (`chiude` vuoto), dove le virgolette sono testo.
    doppie(chiude) {
      const p = { scritta: '', pezzi: [] };
      const testo = (v, scritta) => {
        const ultimo = p.pezzi[p.pezzi.length - 1];
        if (ultimo && ultimo.tipo === 'testo') ultimo.v += v;
        else p.pezzi.push({ tipo: 'testo', v, citato: true });
        p.scritta += scritta;
      };
      while (this.i < this.s.length) {
        const ch = this.s[this.i];
        if (chiude && ch === chiude) { this.i += 1; return p; }
        if (ch === '\\') {
          const dopo = this.s[this.i + 1];
          if (dopo === undefined) no();
          this.i += 2;
          if (dopo === '\n') continue;
          if (/[$`\\]/.test(dopo) || (chiude && dopo === '"')) testo(dopo, `\\${dopo}`);
          else testo(`\\${dopo}`, `\\${dopo}`);
        } else if (ch === '$' || ch === '`') this.espansione(p, true, testo, !chiude);
        else {
          testo(ch, ch);
          this.i += 1;
        }
      }
      return chiude ? aperte(this) : p;
    }

    // Un `$…` o un comando fra accenti, dal carattere che lo apre.
    espansione(p, citato, testo = (v, scritta) => { p.pezzi.push({ tipo: 'testo', v, citato }); p.scritta += scritta; }, documento = false) {
      const s = this.s;
      const sostituzione = (lista) => { p.pezzi.push({ tipo: 'sostituzione', lista, citato }); p.scritta += SEGNAPOSTO; };
      if (s[this.i] === '`') {
        let f = this.i + 1;
        while (f < s.length && s[f] !== '`') f += s[f] === '\\' ? 2 : 1;
        if (f >= s.length) no(MOTIVI.accento);
        // In un documento bash tiene la barra davanti a una virgoletta, dash la toglie.
        const dentro = s.slice(this.i + 1, f).replace(citato ? /\\([\\$`"])/g : /\\([\\$`])/g, (_, ch) => (ch === '"' && documento ? no(MOTIVI.accento) : ch));
        this.i = f + 1;
        sostituzione(tutto(this.interno(dentro, true)));
        return;
      }
      if (this.vede('$((')) {
        // In un calcolo il valore di un nome si calcola a sua volta, e può eseguire comandi: si leggono solo i numeri.
        // È un calcolo solo se le due parentesi finali chiudono le due iniziali: `$(((1)) && rm x)` è un comando.
        let f = this.i + 3;
        for (let dentro = 0; NEL_CALCOLO.test(s[f] || '') && (dentro || s[f] !== ')'); f += 1) dentro += (s[f] === '(') - (s[f] === ')');
        if (!s.startsWith('))', f)) no(MOTIVI.calcolo);
        // Se il conto fallisce bash salta il resto della riga, assegnazioni comprese, e passa a quella dopo.
        if (s.includes('\n') && !contoSicuro(s.slice(this.i + 3, f))) no(MOTIVI.calcolo);
        this.i = f + 2;
        testo('0', '0');
        return;
      }
      if (this.vede('$(')) {
        this.i += 2;
        sostituzione(this.finoAllaParentesi(true));
        return;
      }
      if (this.vede('$[')) no(MOTIVI.calcolo);
      const graffa = this.qui(/\$\{([A-Za-z_]\w*)\}/y);
      if (this.vede('${') && !graffa) no(MOTIVI.graffe);
      const m = graffa || this.qui(/\$([A-Za-z_]\w*|[0-9@*#?!$-])/y);
      // Una riga continuata dentro il nome: la shell lo legge unito a ciò che segue.
      if (!graffa && s.startsWith('\\\n', this.i + (m ? m[0].length : 1))) no();
      if (!m) { this.i += 1; testo('$', '$'); return; }
      this.i += m[0].length;
      p.pezzi.push({ tipo: 'variabile', nome: m[1], citato });
      // Senza graffe il nome si allungherebbe con le lettere dopo: le virgolette vuote lo chiudono.
      p.scritta += `$${m[1]}${graffa && /\w/.test(s[this.i] || '') ? '""' : ''}`;
    }

    finoAllaParentesi(sostituito) {
      // Con un documento in sospeso un a capo qui dentro ne sposterebbe l'inizio.
      if (this.documenti.length) no();
      const dentro = this.interno(this.s, sostituito);
      dentro.i = this.i;
      const lista = dentro.lista((l) => l.s[l.i] === ')');
      if (dentro.s[dentro.i] !== ')' || dentro.documenti.length) no();
      this.i = dentro.i + 1;
      return lista;
    }

    // ── redirezioni ─────────────────────────────────────────────────────────
    // `<`, `>` e compagni, col numero del canale davanti: aggiunge a `rimandi` e dice se ce n'era uno.
    rimando(rimandi) {
      const m = /^(\d*)(<<-|<<<|<<|<>|<&|<|>>|>\||>&|>)|^(&>>?)/.exec(this.s.slice(this.i, this.i + 40));
      if (!m || (m[3] && this.dash)) return false;
      const op = m[2] || m[3];
      if (!m[1] && (op === '<' || op === '>') && this.s[this.i + 1] === '(') return op === '>' ? no() : false;
      if (this.dash && op === '<<<') no();
      this.i += m[0].length;
      this.spazi();
      const daQui = this.i;
      const parola = this.parola();
      if (this.i === daQui) no();
      // Il nome dopo `>&` bash lo espande due volte, anche fra apici.
      if (op.endsWith('&') && parola.pezzi.some((x) => x.citato)) no();
      const r = { op, parola, testo: this.s.slice(daQui, this.i) };
      rimandi.push(r);
      if (op === '<<' || op === '<<-') {
        // Dove finisce un documento le shell lo decidono ognuna a modo suo, se la parola che lo chiude non è semplice (`'E'`, `E`)
        // o se sta in una sostituzione: lì si chiede.
        const fine = /^(['"]?)([A-Za-z0-9_]+)\1$/.exec(this.s.slice(daQui, this.i));
        if (!fine || this.sostituito) no();
        this.documenti.push({ fine: fine[2], tab: op === '<<-', crudo: !!fine[1], rimando: r });
        r.parola = null;
      }
      return true;
    }

    rimandi(lista = []) {
      for (this.spazi(); this.rimando(lista); this.spazi());
      return lista;
    }

    // ── comandi ─────────────────────────────────────────────────────────────
    // Una lista fino a `fine` (non consumato): [{ op, tubo, sfondo }], `op` è ciò che la lega al tubo prima.
    lista(fine, puoEssereVuota = false) {
      const out = [];
      let op = ';';
      for (;;) {
        this.spaziEAcapo();
        if (this.i >= this.s.length || fine(this)) {
          if (op === '&&' || op === '||' || (!out.length && !puoEssereVuota)) no();
          return out;
        }
        const voce = { op, tubo: this.tubo(), sfondo: false };
        out.push(voce);
        this.spazi();
        if (this.prende('&&')) op = '&&';
        else if (this.prende('||')) op = '||';
        else if (this.vede(';;')) return fine(this) ? out : no();
        else if (this.prende(';')) op = ';';
        else if (this.prende('&')) {
          op = ';';
          // Va in sottofondo tutta la catena di `&&` e `||`, in una shell sola.
          for (let k = out.length - 1; ; k -= 1) { out[k].sfondo = true; if (out[k].op === ';') break; }
        } else if (this.s[this.i] === '\n') op = ';';
        else if (this.i >= this.s.length || fine(this)) return out;
        else no();
      }
    }

    // `nega`: con un `!` davanti riesce quando i suoi comandi non riescono.
    tubo() {
      const out = [];
      let nega = false;
      do {
        this.spaziEAcapo();
        while (this.riservata() === '!') { this.i += 1; this.spazi(); if (!out.length) nega = !nega; }
        out.push(this.comando());
        this.spazi();
        if (this.vede('||')) break;
        if (this.vede('|&')) { if (this.dash) no(); this.i += 2; } else if (!this.prende('|')) break;
      } while (this.i <= this.s.length);
      return Object.assign(out, { nega });
    }

    // La parola riservata `parola`, che deve stare qui.
    vuole(parola) {
      this.spaziEAcapo();
      if (this.riservata() !== parola) no();
      this.i += parola.length;
    }

    fino(...parole) { return this.lista((l) => parole.includes(l.riservata())); }

    comando() {
      if (this.aperti >= PROF_MAX) no();
      this.aperti += 1;
      const n = this.unComando();
      this.aperti -= 1;
      return n;
    }

    unComando() {
      if (this.s[this.i] === '(') {
        if (this.s[this.i + 1] === '(') no(MOTIVI.calcolo);
        this.i += 1;
        return { tipo: 'gruppo', sotto: true, lista: this.finoAllaParentesi(), rimandi: this.rimandi() };
      }
      const r = this.riservata();
      if (CHIUDONO.has(r) || NON_LETTE.has(r)) no();
      if (r === '{') {
        this.i += 1;
        const lista = this.fino('}');
        this.vuole('}');
        return { tipo: 'gruppo', sotto: false, lista, rimandi: this.rimandi() };
      }
      if (r === 'if') return this.se();
      if (r === 'while' || r === 'until') {
        this.i += r.length;
        const prima = this.fino('do');
        return { tipo: 'finche', fuori: r === 'until', prima, corpo: this.corpo(), rimandi: this.rimandi() };
      }
      if (r === 'for') return this.per();
      if (r === 'case') return this.caso();
      if (r === '[[' && !this.dash) return this.prova();
      return this.semplice();
    }

    corpo() {
      this.vuole('do');
      const lista = this.fino('done');
      this.vuole('done');
      return lista;
    }

    se() {
      this.i += 2;
      const rami = [];
      for (;;) {
        const prima = this.fino('then');
        this.vuole('then');
        rami.push({ prima, corpo: this.fino('elif', 'else', 'fi') });
        const r = this.riservata();
        if (r === 'elif') { this.i += 4; continue; }
        let altro = null;
        if (r === 'else') { this.i += 4; altro = this.fino('fi'); }
        this.vuole('fi');
        return { tipo: 'se', rami, altro, rimandi: this.rimandi() };
      }
    }

    per() {
      this.i += 3;
      this.spazi();
      const m = this.qui(/([A-Za-z_]\w*)(?=[ \t\n;])/y);
      if (!m) no();
      this.i += m[0].length;
      this.spaziEAcapo();
      let valori = null;
      if (this.riservata() === 'in') {
        this.i += 2;
        valori = [];
        for (this.spazi(); this.i < this.s.length && !/[;\n]/.test(this.s[this.i]); this.spazi()) {
          const daQui = this.i;
          valori.push(this.parola());
          if (this.i === daQui) no();
        }
      }
      if (this.s[this.i] === ';') this.i += 1;
      return { tipo: 'per', nome: m[1], valori, corpo: this.corpo(), rimandi: this.rimandi() };
    }

    caso() {
      this.i += 4;
      this.spazi();
      const parole = [this.parola()];
      this.vuole('in');
      const rami = [];
      for (;;) {
        this.spaziEAcapo();
        if (this.riservata() === 'esac') break;
        this.prende('(');
        do { this.spazi(); const daQui = this.i; parole.push(this.parola()); if (this.i === daQui) no(); this.spazi(); } while (this.prende('|'));
        if (!this.prende(')')) no();
        rami.push(this.lista((l) => l.vede(';;') || l.riservata() === 'esac', true));
        if (!this.prende(';;')) break;
        if (/[&;]/.test(this.s[this.i] || '')) no();
      }
      this.vuole('esac');
      return { tipo: 'caso', parole, rami, rimandi: this.rimandi() };
    }

    // `[[ … ]]`: le parole senza gli operatori che la shell legge da sé (`&&`, `||`, `<`, `>`, `(`, `)`).
    prova() {
      this.i += 2;
      const parole = [];
      for (;;) {
        this.spaziEAcapo();
        if (this.i >= this.s.length) no();
        if (this.riservata() === '' && /^\]\](?=[ \t\n;&|<>()]|$)/.test(this.s.slice(this.i, this.i + 3))) { this.i += 2; break; }
        if (this.prende('&&') || this.prende('||') || /^[<>()] /.test(this.s.slice(this.i, this.i + 2)) && (this.i += 1)) continue;
        const daQui = this.i;
        parole.push(this.parola());
        if (this.i === daQui) no();
      }
      return { tipo: 'prova', parole, rimandi: this.rimandi() };
    }

    semplice() {
      const n = { tipo: 'semplice', assegna: [], parole: [], rimandi: [], testo: '', comando: '', netto: '' };
      const inizio = this.i;
      const netto = [];
      let programma = -1;
      for (this.spazi(); this.i < this.s.length; this.spazi()) {
        if (this.rimando(n.rimandi)) continue;
        const ch = this.s[this.i];
        if (/[\n;&|)]/.test(ch)) break;
        if (ch === '(') no();
        const qui = this.i;
        const m = n.parole.length ? null : this.qui(/([A-Za-z_]\w*)(\+?)=/y);
        if (m) {
          this.i += m[0].length;
          if (this.s[this.i] === '(') no();
          n.assegna.push({ nome: m[1], aggiunge: !!m[2], parola: this.parola() });
        } else {
          if (!n.parole.length && this.qui(/[A-Za-z_]\w*\[/y)) no();
          if (programma < 0) programma = qui;
          n.parole.push(this.parola());
          if (this.i === qui) no();
        }
        netto.push(this.s.slice(qui, this.i));
      }
      if (!n.parole.length && !n.assegna.length && !n.rimandi.length) no();
      // Com'è nella riga: senza redirezioni, intero, e dal programma in poi.
      n.netto = netto.join(' ');
      n.testo = this.s.slice(inizio, this.i);
      n.comando = programma < 0 ? '' : this.s.slice(programma, this.i);
      return n;
    }
  }

  // Il testo di una parola di soli testi, come lo riceve il programma; null se una parte si sa solo eseguendo.
  function testoDi(parola) {
    return parola.pezzi.every((x) => x.tipo === 'testo') ? parola.pezzi.map((x) => x.v).join('') : null;
  }

  // L'albero di una riga intera; solleva NonSiLegge, col perché, davanti a ciò che non sa leggere.
  function leggi(testo, come = {}) {
    if (DI_CONTROLLO.test(testo)) no(/\r/.test(testo) ? MOTIVI.righe : MOTIVI.forma);
    return tutto(new Lettore(testo, come));
  }

  function tutto(l) {
    const lista = l.lista(() => false);
    if (l.documenti.length) no();
    return lista;
  }

  Object.assign(P, { leggiPosix: leggi, NonSiLegge, testoDellaParola: testoDi });
})(typeof globalThis !== 'undefined' ? globalThis : self);
