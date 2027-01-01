// Il CSV delle password esportato da Chrome e dagli altri browser (#1762), letto in voci { url, utente, password, note }. PURO.
// Le righe che non si possono salvare escono contate col loro motivo, mai in silenzio.

(function (global) {
  'use strict';

  const COLONNE = {
    url: ['url', 'login_uri', 'website', 'web site', 'origin', 'hostname'],
    utente: ['username', 'login_username', 'user name', 'login', 'utente', 'nome utente'],
    password: ['password', 'login_password'],
    note: ['note', 'notes', 'extra', 'comments'],
  };

  // Virgolette, a capo dentro una cella e CRLF secondo RFC 4180.
  function celle(testo, sep) {
    const righe = [];
    let riga = []; let cella = ''; let dentro = false; let aperta = false;
    const chiudi = () => { riga.push(cella); cella = ''; aperta = false; };
    for (let i = 0; i < testo.length; i++) {
      const c = testo[i];
      if (dentro) {
        if (c !== '"') cella += c;
        else if (testo[i + 1] === '"') { cella += '"'; i++; } else dentro = false;
      } else if (c === '"' && !cella && !aperta) { dentro = true; aperta = true; } else if (c === sep) chiudi();
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && testo[i + 1] === '\n') i++;
        chiudi(); righe.push(riga); riga = [];
      } else cella += c;
    }
    if (cella || riga.length || aperta) { chiudi(); righe.push(riga); }
    return righe.filter((r) => r.some((x) => x !== ''));
  }

  /** { ok, voci, scartate: { senzaSito, senzaPassword } } o { ok:false, code:'forma' } se non è un elenco di password. */
  function leggi(testo) {
    const t = String(testo || '').replace(/^\uFEFF/, '');
    const prima = t.slice(0, t.search(/[\r\n]|$/));
    const sep = [',', ';', '\t'].sort((a, b) => prima.split(b).length - prima.split(a).length)[0];
    const [testa, ...righe] = celle(t, sep);
    if (!testa) return { ok: false, code: 'forma' };
    const nomi = testa.map((x) => x.trim().toLowerCase());
    const pos = {};
    for (const [k, alias] of Object.entries(COLONNE)) pos[k] = nomi.findIndex((n) => alias.includes(n));
    if (pos.url < 0 || pos.password < 0) return { ok: false, code: 'forma' };
    const voci = [];
    const scartate = { senzaSito: 0, senzaPassword: 0 };
    for (const r of righe) {
      const v = (k) => (pos[k] >= 0 ? String(r[pos[k]] ?? '') : '');
      if (!v('password')) { scartate.senzaPassword++; continue; }
      const origine = origineDi(v('url'));
      if (!origine) { scartate.senzaSito++; continue; }
      voci.push({ origine, utente: v('utente').trim(), password: v('password'), note: v('note') });
    }
    return { ok: true, voci, scartate };
  }

  // Schema, host e porta di un indirizzo web, '' per tutto il resto (le app di Android nel CSV di Chrome). «example.com»
  // scritto a mano vale https; «facebook» e basta non è un sito, un computer di casa si scrive con http:// davanti.
  function origineDi(url) {
    const s = String(url || '').trim();
    if (!s || /\s/.test(s)) return '';
    const intero = /^[a-z][a-z0-9+.-]*:\/\//i.test(s);
    try {
      const u = new URL(intero ? s : `https://${s}`);
      if (!/^https?:$/.test(u.protocol) || !u.hostname) return '';
      const nome = u.hostname.replace(/\.$/, '');
      return intero || u.port || nome.includes('.') || nome === 'localhost' || nome.startsWith('[') ? u.origin : '';
    } catch (_) { return ''; }
  }

  // L'intestazione esatta con cui Chrome e i suoi parenti esportano: chi la trova sa che il file è pieno di password in
  // chiaro, e non lo scambia per una tabella qualunque con una colonna che si chiama così.
  const esportazione = (testo) => /^\uFEFF?name,url,username,password(,note)?[ \t]*(\r?\n|$)/i.test(String(testo || ''));

  // Decine di migliaia di righe ci stanno larghe; oltre non è un elenco di password.
  const PESO_MAX = 20 * 1024 * 1024;
  const troppoPesante = (byte) => (byte > PESO_MAX ? `Il file pesa ${Math.round(byte / 1048576)} MB, il massimo è ${PESO_MAX / 1048576}.` : '');

  // Un sito come lo legge l'utente, ovunque: il «www» e un «http://» restano, perché la voce vale solo per quell'indirizzo.
  const nomeDelSito = (origine) => String(origine || '').replace(/^https:\/\//, '');

  global.SN_CSV_PASSWORD = { leggi, origineDi, nomeDelSito, esportazione, troppoPesante };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.SN_CSV_PASSWORD;
})(typeof globalThis !== 'undefined' ? globalThis : self);
