// Password e chiavi dentro un file di testo o di codice (#3493): dove stanno, per coprirle sullo schermo e per non
// mandarle a un modello, e come rimettere al suo posto ciò che il modello ha visto oscurato. Logica pura.
// Quali nomi e quali forme sono un segreto lo dicono nomiDiChiave.js e guardianoStatico.js, come per pavimento.js.
// Sentinella: tests/unit/segretiFile.test.mjs.

(function (global) {
  'use strict';

  if (!global.SN_NOMI_DI_CHIAVE && typeof require === 'function') require('./nomiDiChiave.js');
  if (!global.SN_FORME_FILE && typeof require === 'function') require('./formeFile.js');
  const N = global.SN_NOMI_DI_CHIAVE;
  const { FORME_CHIAVE, SEGNAPOSTO } = global.SN_GUARDIANO_STATICO;

  // ── il nome ───────────────────────────────────────────────────────────────
  const NOCCIOLO = /pass|pwd|psw|secret|segret|token|key|chiav|credential|bearer|salt|cvv|cvc|csc|pin|otp/gi;
  // Col nome che finisce così il valore è un segreto qualunque forma abbia; con gli altri nomi di una chiave serve la
  // forma di una credenziale, perché «sort_key: nome» è un campo come tanti.
  const CERTO = /(?:passw(?:or)?d|passwort|passphrase|pwd|psw|secret|segreto|token|bearer|(?:api|access|private|auth|secret)[_-]?key|chiave[_-]?(?:api|segreta|privata|(?:di[_-]?)?accesso))\d*$|^(?:secure_auth|logged_in|nonce|auth)_(?:key|salt)$/i;
  const tipi = new Map();
  function tipoDi(nome) {
    let t = tipi.get(nome);
    if (t === undefined) {
      t = CERTO.test(nome) ? 'password' : N.tipoDiNome(nome);
      if (tipi.size > 5000) tipi.clear();
      tipi.set(nome, t);
    }
    return t;
  }

  // ── il valore ─────────────────────────────────────────────────────────────
  // Un valore che non è un segreto: vuoto, un interruttore, un tipo, una variabile, un percorso, o uno già tolto.
  const NON_SEGRETO = { test: (v) => v === SEGNAPOSTO || QUALUNQUE.test(v) };
  const QUALUNQUE = /^(?:|true|false|null|none|nil|undefined|yes|no|on|off|string|str|int|bool|boolean|number|any|bytes|text|password|required|optional|\*+|•+|\.+|\$\{?[\w.]+\}?|\$\{.*\}|%\w+%|\{\{.*\}\}|<.*>|\[dato riservato\]|process\.env.*|os\.environ.*|getenv.*|(?:~|\.{0,2})\/[\w.-]+(?:\/.*)?|[A-Za-z]:\\.*)$/i;
  // Fuori dalle virgolette anche una chiamata o il campo di un'altra cosa: «getPassword()», «form.password».
  const ESPRESSIONE = /^(?:[A-Za-z_$][\w$]*\.)+[A-Za-z_$][\w$]*[A-Za-z_$][?!]?$|^[A-Za-z_$][\w$.]*(?:\(|\[["'\w])|^(?:new|await|function|typeof)\b/;
  const MAIUSCOLO = /^[A-Z][A-Z0-9_]*$/;
  const forte = (v) => v.length >= 6 && /[A-Za-z]/.test(v) && /[\d!@#$%&*?]/.test(v);
  const credenziale = (v) => v.length >= 12 && !/\s/.test(v) && /[A-Za-z]/.test(v) && /\d/.test(v) && !/^[a-z]+:\/\/|^[\w.+-]+@[\w-]+\.\w+$/i.test(v);
  const piatto = (s) => s.replace(/[^a-z0-9]/gi, '').toLowerCase();
  function vale(tipo, nome, grezzo, fraVirgolette) {
    const v = grezzo.trim();
    if (NON_SEGRETO.test(v) || (!fraVirgolette && !MAIUSCOLO.test(nome) && ESPRESSIONE.test(v))) return false;
    if (tipo === 'cvv') return /^\d{3,4}$/.test(v);
    if (tipo === 'codice') return /^\d{4,8}$/.test(v);
    if (tipo === 'segreto') return credenziale(v);
    // Il nome di un'altra voce («WIFI_PASSWORD: 'wifi_password'»), un numero di pezzi o di prove, una frase che ne parla.
    if (piatto(v) === piatto(nome) || (/^(?:[a-z]+(?:_[a-z]+)+|[A-Z]+(?:_[A-Z]+)+)$/.test(v) && tipoDi(v))) return false;
    if (!fraVirgolette && /^\d+$/.test(v) && /(?:token|key)$/i.test(nome)) return false;
    if (/(?:^|[^a-z])pass$/i.test(nome) && /^\d{1,3}%?$/.test(v)) return false;
    return !(/\s/.test(v) && !/\d/.test(v) && /password|token|secret|chiave/i.test(v));
  }

  // ── «nome = valore» ───────────────────────────────────────────────────────
  const FINESTRA = 4000;
  const NOME_MAX = 80;
  const lettera = (c) => (c >= 97 && c <= 122) || (c >= 65 && c <= 90) || (c >= 48 && c <= 57) || c === 95 || c === 46 || c === 45;
  // In testa alla riga, anche in un elenco, una citazione o un commento.
  const IN_TESTA = /^[\s>*•+#\d.)/-]*(?:(?:export|set|setx|env|arg)\s+)?["'`*_]*$/i;
  // Fra il nome e il segno può stare di che cosa è la password: «Password del router: …».
  const SEGNO = /^(\\?["'`]?\]?)[*_]{0,3}((?:[ \t]+[\p{L}'’-]+){0,4})[ \t]*[*_]{0,3}[ \t]*(=>|:=|=(?![=>~])|:(?!:)|,)[*_]{0,3}([ \t]*)/u;
  const DI_CHE_COSA = /^\s*(?:d[ei]l?\b|dell|per\b|of\b|for\b|wi-?fi\b|router\b|admin\b|root\b)/i;
  const TIPO_SCRITTO = /^[\w<>|[\]. ?]{1,40}=(?!=)[ \t]*(?=["'`])/;
  const A_GRUPPI = /^[a-z0-9]{3,6}(?: [a-z0-9]{3,6}){2,}$/i;
  const altroDopo = /\s+(?:#|;|\/\/|&&|\|\|?|--\s)|(?:\s+|[&;]\s*)["']?[A-Za-z_][\w. -]{0,40}=(?!=)/;

  // Dove sta il valore della voce che si chiama t[da…a]: [inizio, fine] o null.
  function valoreDi(t, nome, tipo, da, a) {
    const dietro = t.slice(Math.max(0, da - 200), da);
    const capo = dietro.lastIndexOf('\n');
    const prima = dietro.slice(capo + 1);
    const inTesta = (capo >= 0 || da <= 200) && IN_TESTA.test(prima);
    let resto = t.slice(a, a + FINESTRA);
    const fine = resto.search(/\r?\n/);
    if (fine >= 0) resto = resto.slice(0, fine);
    const m = SEGNO.exec(resto);
    if (!m) return null;
    const [tutto, chiuso, parole, segno, spazio] = m;
    if (segno === ',' && !(chiuso && /\(\s*["'`]$/.test(prima))) return null;
    let i = tutto.length;
    if (segno !== ',') { const tipoScritto = TIPO_SCRITTO.exec(resto.slice(i)); if (tipoScritto) i += tipoScritto[0].length; }
    const lettere = /^(?:[rbfu]{1,2}|[@$L])(?=["'])/i.exec(resto.slice(i));
    if (lettere) i += lettere[0].length;
    let r = resto.slice(i);
    if (parole && N.descrive(`${nome}${parole}`)) return null;

    const esito = (v, k, fraVirgolette) => (vale(tipo, nome, v, fraVirgolette) ? [a + k, a + k + v.length] : null);
    const q = /^\\?["'`]/.exec(r);
    if (q) {
      let j = q[0].length;
      if (q[0].length === 2) { const f = r.indexOf(q[0], j); j = f < 0 ? r.length : f; }
      else while (j < r.length && r[j] !== q[0]) j += r[j] === '\\' ? 2 : 1;
      return esito(r.slice(q[0].length, j), i + q[0].length, true);
    }
    if (segno === ',' || /^(?:$|[;,)\]}<>{([|#]|\/\/|\$\()/.test(r)) return null;
    const primo = /^\S+/.exec(r)[0];
    const senzaCoda = (v) => v.replace(/["'`]*[,;]?$/, '');

    if (parole) {
      const v = senzaCoda(primo);
      return forte(v) || (r.trim() === primo && v.length >= 4 && DI_CHE_COSA.test(parole)) ? esito(v, i, false) : null;
    }
    const attaccato = segno === '=' && !spazio && /^[^ \t]*=$/.test(tutto);
    if (inTesta) {
      const altro = altroDopo.exec(r);
      if (altro) r = r.slice(0, altro.index);
      r = r.trimEnd();
      if (/\s/.test(r) && !(segno === '=' && (attaccato || !/[()+*{}|"'`]/.test(r))) && !MAIUSCOLO.test(nome)
        && !/passphrase$/i.test(nome) && !A_GRUPPI.test(r)) {
        // Una nota accanto al valore, o una frase che comincia così.
        if (!forte(primo) && !/^[([,;—–-]/.test(r.slice(primo.length).trim())) return null;
        r = primo;
      }
      return esito(attaccato && MAIUSCOLO.test(nome) ? r : senzaCoda(r), i, false);
    }
    const nudo = /^[^\s;&"'`<>,)\]}|]*/.exec(r)[0];
    const poi = r[nudo.length] || '';
    if (attaccato && /(?:^|[;&?\s"'`,({[])-{0,2}$/.test(prima)) {
      // In una stringa di connessione il valore arriva al punto e virgola, spazi compresi.
      const fino = /;\s*$/.test(prima) ? /^[^;"'`]*(?=;|["'`]|$)/.exec(r)[0].trimEnd() : nudo;
      if (/^[A-Za-z_$][A-Za-z_$]*$/.test(nudo) && /[,)]/.test(poi)) return null;
      return esito(fino, i, false);
    }
    if (chiuso) return esito(nudo, i, false);
    return forte(nudo) && !/[(.]/.test(poi) ? esito(nudo, i, false) : null;
  }

  function perNome(t, metti) {
    let fatto = 0;
    NOCCIOLO.lastIndex = 0;
    for (let m = NOCCIOLO.exec(t); m; m = NOCCIOLO.exec(t)) {
      let da = m.index;
      let a = m.index + m[0].length;
      while (da > fatto && m.index - da < NOME_MAX && lettera(t.charCodeAt(da - 1))) da--;
      while (a < t.length && a - m.index < NOME_MAX && lettera(t.charCodeAt(a))) a++;
      NOCCIOLO.lastIndex = a;
      fatto = a;
      if (m.index - da >= NOME_MAX || a - m.index >= NOME_MAX) continue;
      while (da < a && /[-.]/.test(t[da])) da++;
      while (a > da && /[-.]/.test(t[a - 1])) a--;
      // «**__Password__**»: i segni del grassetto non sono il nome.
      const nome = t.slice(da, a).replace(/^_+|_+$/g, '');
      const tipo = tipoDi(nome) || (/^chiave$/i.test(nome) && /^\s+(?:api|segreta|privata|di\s+accesso)\b/i.test(t.slice(a, a + 20)) ? 'password' : '');
      if (!tipo) continue;
      const dove = valoreDi(t, nome, tipo, da, a);
      if (dove) metti(dove[0], dove[1]);
    }
  }

  // ── le altre forme di un file ─────────────────────────────────────────────
  const ELEMENTO = /<([A-Za-z_][\w.:-]{0,60})(?:\s[^<>\n]{0,200})?>([^<\n]{1,2000})<\/\1>/g;
  const COPPIA_XML = /\b(?:key|name)\s*=\s*"([^"\n]{1,60})"\s+value\s*=\s*"([^"\n]{1,2000})"/gi;
  const NEL_LINK = /:\/\/[^\s:/@"']{0,200}:([^\s/@"']{1,400})@/g;
  const AUTORIZZAZIONE = /\bauthorization\b[^\n]{0,20}?\b(?:bearer|basic|token|apikey)\s+([^\s"'`,;<>]{3,8192})/gi;
  const PORTATORE = /\bBearer\s+([A-Za-z0-9._~+/-]{12,8192}=*)/g;
  const NETRC = /\blogin\s+\S{1,200}\s+password\s+(\S{1,400})/g;
  const SQL = /\bidentified\s+(?:with\s+\w+\s+)?by\s+(?:password\s+)?(['"])([^'"\n]{1,400})\1/gi;
  const PEM = /-----BEGIN [A-Z ]{0,64}PRIVATE KEY-----([\s\S]*?)-----END [A-Z ]{0,64}PRIVATE KEY-----/g;
  // La testa di un PEM non è un segreto: il suo corpo lo prende PEM, e se è rimasto a metà CORPO_PEM.
  const CHIAVI = FORME_CHIAVE.filter((re) => !/BEGIN/.test(re.source)).map((re) => new RegExp(re.source, 'g'));

  function perForma(t, metti) {
    const uno = (re, g, buono = () => true) => { for (const m of t.matchAll(re)) { const v = m[g]; if (v && buono(m, v)) { const k = m.index + m[0].lastIndexOf(v); metti(k, k + v.length); } } };
    const nome = (m, v) => { const tipo = tipoDi(m[1]); return !!tipo && vale(tipo, m[1], v, true); };
    if (t.includes('</')) uno(ELEMENTO, 2, nome);
    if (/value\s*=/i.test(t)) uno(COPPIA_XML, 2, nome);
    if (t.includes('://')) uno(NEL_LINK, 1, (_m, v) => !NON_SEGRETO.test(v));
    uno(AUTORIZZAZIONE, 1, (_m, v) => !NON_SEGRETO.test(v) && (v.length >= 16 || /[^a-z]/.test(v)) && !/^[({[$%]/.test(v));
    uno(PORTATORE, 1, (_m, v) => /\d/.test(v));
    uno(NETRC, 1, (_m, v) => !NON_SEGRETO.test(v));
    uno(SQL, 2, (_m, v) => !NON_SEGRETO.test(v));
    for (const m of t.matchAll(PEM)) { const da = m.index + m[0].indexOf(m[1]); metti(da, da + m[1].length); }
    for (const re of [N.CORPO_PEM, N.CORPO_PUTTY]) uno(re, 1);
    uno(N.TOKEN_TELEGRAM, 0);
    for (const re of CHIAVI) {
      for (const m of t.matchAll(re)) {
        let a = m.index + m[0].length;
        if (m[1]) while (a < t.length && /[\w+/=.-]/.test(t[a])) a++;
        metti(m.index, a);
      }
    }
    // Le password dentro un comando («docker login -u marta -p …»).
    if (!/\s-/.test(t)) return;
    uno(N.COPPIA_UTENTE, 1, (_m, v) => /[A-Za-z]/.test(v) && !NON_SEGRETO.test(v));
    for (const m of t.matchAll(N.RIGA_DI_COMANDO)) { const v = m.slice(1).find(Boolean); if (v && !NON_SEGRETO.test(v)) { const k = m.index + m[0].lastIndexOf(v); metti(k, k + v.length); } }
    let o = 0;
    for (const riga of t.split('\n')) {
      if (riga.includes(' -') && N.CON_UTENTE.test(riga)) {
        for (const x of riga.matchAll(N.OPZIONE_PASSWORD)) if (forte(x[2])) { const k = o + x.index + x[0].lastIndexOf(x[2]); metti(k, k + x[2].length); }
      }
      o += riga.length + 1;
    }
    for (const m of t.matchAll(N.SOLO_REDIS)) { const k = m.index + m[0].lastIndexOf(m[2]); metti(k, k + m[2].length); }
  }

  // La colonna delle password di una tabella: un CSV dalla prima riga, o una tabella scritta in un Markdown.
  function perColonna(t, metti) {
    const F = global.SN_FORME_FILE;
    if (!F) return;
    const colonne = (testa) => testa.map((c, i) => [i, tipoDi(c.v.trim()), c.v.trim()]).filter(([, tipo, n]) => tipo && n.length <= 60 && !N.descrive(n));
    const riga = (r, sep, quante, col) => {
      const c = F.celle(t, r, sep);
      if (c.length !== quante) return;
      for (const [i, tipo, n] of col) {
        const grezzo = t.slice(c[i].da, c[i].a);
        const v = grezzo.trim().replace(/^(["'`])([\s\S]*)\1$/, '$2');
        // «token» in testa a una colonna è anche una parola di un testo: lì serve la forma.
        if (vale(/^tokens?$/i.test(n) ? 'segreto' : tipo, n, v, true)) { const k = c[i].da + grezzo.indexOf(v); metti(k, k + v.length); }
      }
    };
    const SOTTO_LA_TESTA = /^(?=[^\n]*\|)(?=[^\n]*--)[ \t|:-]+$/;
    const [testa, seconda = ''] = t.slice(0, 4000).split(/\r?\n/, 2);
    if (NOCCIOLO_IN.test(testa) && /[;,\t|]/.test(testa) && !/[(){}=]/.test(testa) && !SOTTO_LA_TESTA.test(seconda)) {
      const sep = F.separatore(t);
      const righe = sep ? F.righeTabella(t) : [];
      const prima = righe.length > 1 ? F.celle(t, righe[0], sep) : [];
      const col = colonne(prima);
      if (prima.length > 1 && col.length) for (const r of righe.slice(1)) riga(r, sep, prima.length, col);
    }
    if (!t.includes('--') || !t.includes('|')) return;
    let sopra = '';
    let da = 0;
    let aperta = null;
    for (const intera of t.split('\n')) {
      const r = intera.replace(/\r$/, '');
      if (aperta && r.includes('|')) riga([da, da + r.length], '|', aperta.quante, aperta.col);
      else {
        aperta = null;
        if (sopra.includes('|') && NOCCIOLO_IN.test(sopra) && SOTTO_LA_TESTA.test(r)) {
          const inizio = t.lastIndexOf('\n', da - 2) + 1;
          const prima = F.celle(t, [inizio, inizio + sopra.length], '|');
          const col = colonne(prima);
          if (col.length) aperta = { quante: prima.length, col };
        }
      }
      sopra = r;
      da += intera.length + 1;
    }
  }
  const NOCCIOLO_IN = new RegExp(NOCCIOLO.source, 'i');

  // ── tutti ─────────────────────────────────────────────────────────────────
  // In ordine, senza sovrapposizioni.
  function unisci(presi) {
    const out = [];
    for (const p of [...presi].sort((x, y) => x.da - y.da || y.a - x.a)) {
      const u = out[out.length - 1];
      if (u && p.da < u.a) u.a = Math.max(u.a, p.a);
      else out.push({ da: p.da, a: p.a });
    }
    return out;
  }

  function trova(testo) {
    const t = String(testo == null ? '' : testo);
    const presi = [];
    // Un tratto per riga: gli a capo restano fuori, sullo schermo e nel testo per il modello.
    const metti = (da, a) => {
      let o = da;
      for (const r of t.slice(da, a).split('\n')) {
        const v = r.trim();
        if (v) { const k = o + r.indexOf(v); presi.push({ da: k, a: k + v.length }); }
        o += r.length + 1;
      }
    };
    perNome(t, metti);
    perForma(t, metti);
    perColonna(t, metti);
    return unisci(presi);
  }

  // Il testo che può leggere un modello.
  function oscura(testo, trovati = trova(testo)) {
    const t = String(testo == null ? '' : testo);
    let out = '';
    let da = 0;
    for (const p of trovati) { out += t.slice(da, p.da) + SEGNAPOSTO; da = p.a; }
    return out + t.slice(da);
  }

  // I tratti letti sul testo oscurato, riportati sul testo vero.
  function sulVero(trovati, tratti) {
    return tratti.map(({ da, a }) => {
      let scarto = 0;
      for (const p of trovati) {
        if (p.da - scarto >= da) break;
        scarto += SEGNAPOSTO.length - (p.a - p.da);
      }
      return { da: da - scarto, a: a - scarto };
    });
  }

  // Il pezzo che un modello ha citato dal testo oscurato, nel testo vero: { da, a, segreti: [valori] }, o null se non c'è
  // o c'è più volte. Un solo giro sul testo oscurato: le posizioni si riportano con gli scarti dei segnaposti.
  function posto(testo, citato, trovati = trova(testo)) {
    const t = String(testo == null ? '' : testo);
    const c = String(citato == null ? '' : citato);
    if (!c) return null;
    const unico = (dove) => { const i = dove.indexOf(c); return i >= 0 && dove.indexOf(c, i + 1) < 0 ? i : -1; };
    const vero = unico(t);
    if (vero >= 0) return { da: vero, a: vero + c.length, segreti: [] };
    if (!c.includes(SEGNAPOSTO)) return null;
    const i = unico(oscura(t, trovati));
    if (i < 0) return null;
    const dentro = [];
    let scarto = 0;
    let da = -1;
    let a = -1;
    for (const p of trovati) {
      const qui = p.da - scarto;
      if (da < 0 && qui >= i) da = i + scarto;
      if (a < 0 && qui >= i + c.length) a = i + c.length + scarto;
      if (qui >= i && qui < i + c.length) dentro.push(t.slice(p.da, p.a));
      scarto += (p.a - p.da) - SEGNAPOSTO.length;
    }
    if (da < 0) da = i + scarto;
    if (a < 0) a = i + c.length + scarto;
    return { da, a, segreti: dentro };
  }

  // Il testo nuovo del modello coi valori veri: quelli appena scritti dall'utente vincono, se no tornano quelli che
  // c'erano. null quando un segnaposto non ha un valore certo: scriverlo nel file cancellerebbe la password.
  function rimetti(nuovo, { detti = [], cerano = [] } = {}) {
    const n = String(nuovo == null ? '' : nuovo);
    const quanti = n.split(SEGNAPOSTO).length - 1;
    if (!quanti) return n;
    const valori = detti.length === quanti ? detti
      : detti.length === 1 && cerano.length <= 1 ? new Array(quanti).fill(detti[0])
        : !detti.length && cerano.length === quanti ? cerano : null;
    if (!valori) return null;
    let k = 0;
    return n.split(SEGNAPOSTO).reduce((out, pezzo) => out + valori[k++] + pezzo);
  }

  global.SN_SEGRETI_FILE = Object.freeze({ SEGNAPOSTO, trova, unisci, oscura, sulVero, posto, rimetti });
  if (typeof module !== 'undefined' && module.exports) module.exports = global.SN_SEGRETI_FILE;
})(typeof globalThis !== 'undefined' ? globalThis : this);
