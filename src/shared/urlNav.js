// SORGENTE UNICA della navigazione «testo → indirizzo» (#398).
// `looksLikeAddress` resta più severa di `normalizeUrl`: nel campo comando `git log v1.2`
// non è un indirizzo, mentre sulla barra l'ambiguità coi comandi non esiste.

(function (global) {
  'use strict';

  // #433 — suffissi che esistono solo nella rete di casa (router, mDNS): http come localhost, niente DNS pubblico.
  // box è un gTLD vero, tenuto per fritz.box (un sito .box pubblico si apre in http); ip è di speedport.ip.
  const LOCAL_NET_TLDS = new Set([
    'local', 'lan', 'home', 'internal', 'intranet', 'private', 'box',
    'homenet', 'localdomain', 'corp', 'ip',
  ]);

  // Un'etichetta sola senza punto («lan») NON è un nome di rete locale: è un token qualsiasi.
  function isLocalNetworkName(host) {
    const h = String(host || '').toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
    if (!h || !h.includes('.')) return false;
    if (h === 'home.arpa' || h.endsWith('.home.arpa')) return true;
    return LOCAL_NET_TLDS.has(h.slice(h.lastIndexOf('.') + 1));
  }

  // Nelle pagine lo carica prima un <script>; altrove lo porta require.
  if (!global.SN_INDIRIZZI_IP) require('./indirizziIp.js');
  const Ip = global.SN_INDIRIZZI_IP;

  // Il computer stesso, in ogni grafia (anche l'IPv4 dentro l'IPv6, come la scrive un comando o come la riscrive URL):
  // la sola regola per i link e per i comandi che escono (#1840). Solo l'IPv4 mappato: quello di NAT64 o 6to4 passa da
  // un altro apparecchio.
  function questoComputer(host) {
    const h = String(host || '').toLowerCase().replace(/^\[|\]$/g, '');
    if (h === 'localhost' || h.endsWith('.localhost') || h === '0.0.0.0' || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
    const g = Ip.gruppiIpv6(h);
    if (!g) return false;
    const v4 = Ip.ipv4Dentro(g);
    return v4 ? v4.forma === 'mappato' && questoComputer(v4.ip) : ['loopback', 'nessuno'].includes(Ip.reteIpv6(g));
  }

  // Un indirizzo del computer stesso non porta fuori niente (#2255), salvo che nel resto ne nomini un altro, anche
  // codificato: un rimando del server locale (`/r?to=https%3A%2F%2Fsito`) lo porterebbe fuori. Vale per link e comandi.
  function restaSulComputer(url) {
    let u;
    try { u = new URL(String(url || '').trim()); } catch (_) { return false; }
    if (!questoComputer(u.hostname)) return false;
    let resto = `${u.pathname}${u.search}${u.hash}`;
    for (let i = 0; i < 8; i++) {
      const d = resto.replace(/%([0-9a-f]{2})/gi, (_m, h) => String.fromCharCode(parseInt(h, 16)));
      if (d === resto) break;
      resto = d;
    }
    // Per i browser `/\sito` vale `//sito`; un host che non si legge vale fuori.
    for (const m of resto.matchAll(/[/\\]{2,}([^/\\?#\s]*)/g)) {
      let host = null;
      try { host = new URL('//' + m[1], u.href).hostname; } catch (_) { host = null; }
      if (host == null || !questoComputer(host)) return false;
    }
    return true;
  }

  // Host che parlano quasi sempre in chiaro (dev, router/IoT su IP privato, rete di casa):
  // per loro lo schema di default è http. Accetta anche la forma IPv6 fra parentesi ([::1]).
  function isLocalHost(host) {
    const h = String(host || '').toLowerCase().replace(/^\[|\]$/g, '');
    if (questoComputer(h)) return true;
    if (isLocalNetworkName(h)) return true;
    if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h)) return true;         // privato /8
    if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(h)) return true;           // privato /16
    if (/^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/.test(h)) return true; // privato /12
    if (/^169\.254\.\d{1,3}\.\d{1,3}$/.test(h)) return true;           // link-local
    const g = Ip.gruppiIpv6(h);
    if (!g) return false;
    const v4 = Ip.ipv4Dentro(g);
    return v4 ? isLocalHost(v4.ip) : ['collegamento', 'privata'].includes(Ip.reteIpv6(g));
  }

  // La rete di casa dei lavori che Filo fa da solo (#591): un nome conta per dove ha risposto la pagina (tplinkwifi.net
  // intercettato dal router, un NAS per nome), e per la sua forma solo finché non lo si sa. Lo annota noteHostAddress.
  const answeredFrom = new Map();

  // Un indirizzo della rete di casa: privato, link-local, CGNAT (Tailscale). Il loopback no: per nome è la macchina
  // stessa, cioè sviluppo locale, e localhost o 127.x restano di casa per la loro forma.
  function isLanAddress(ip) {
    const intero = String(ip || '').toLowerCase().replace(/^\[|\]$/g, '');
    const a = (Ip.ipv4Dentro(intero) || { ip: intero }).ip;
    if (!a || /^127\./.test(a) || a === '::1') return false;
    if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}$/.test(a)) return true;
    return (isIpv4(a) || a.includes(':')) && isLocalHost(a);
  }

  const hostKey = (host) => String(host || '').toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');

  function noteHostAddress(host, ip) {
    const h = hostKey(host);
    if (!h || !ip) return;
    answeredFrom.set(h, isLanAddress(ip));
    // Tetto largo e senza perdita di sicurezza: un nome dimenticato torna a valere per la sua forma.
    if (answeredFrom.size > 5000) answeredFrom.delete(answeredFrom.keys().next().value);
  }

  // Una pagina arrivata da un proxy ha risposto dal proxy: il suo indirizzo non dice niente, e il nome torna alla sua forma.
  function forgetHostAddress(host) {
    answeredFrom.delete(hostKey(host));
  }

  // Mentre si accerta se l'indirizzo che ha risposto conta (proxy o no), chi deve decidere se far uscire la pagina aspetta.
  const pendingFrom = new Map();
  function noteHostPending(host, until) {
    const h = hostKey(host);
    if (!h) return Promise.resolve();
    const p = Promise.resolve(until).catch(() => {}).then(() => { if (pendingFrom.get(h) === p) pendingFrom.delete(h); });
    pendingFrom.set(h, p);
    return p;
  }
  function homeNetworkPending(host) {
    return pendingFrom.get(hostKey(host)) || null;
  }

  function isHomeNetworkHost(host) {
    const h = hostKey(host);
    if (!h) return false;
    if (!h.includes('.') && !h.includes(':')) return true; // un nome senza punto su internet non esiste
    if (/^localhost$|\.localhost$|^127\.|^::1$/.test(h)) return true;
    if (answeredFrom.has(h)) return answeredFrom.get(h);
    // .box è un dominio pubblico vero: fritz.box è di casa perché risponde da casa, non per come si scrive.
    return isLocalHost(h) && !h.endsWith('.box');
  }

  function isHomeNetworkUrl(url) {
    try { return isHomeNetworkHost(new URL(String(url)).hostname); } catch (_) { return false; }
  }

  function isIpv4(host) {
    const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(host || ''));
    if (!m) return false;
    return m.slice(1, 5).every((o) => Number(o) <= 255);
  }

  // «host:porta» è un indirizzo (#233), non una ricerca. Indirizzi completi anche senza «//» (#482): diventati ricerca, la posta finiva su Google invece che al programma di
  // posta, e un data:/javascript: sfuggiva all'avviso di chi lo ferma. Un altro «parola:» resta testo («ricetta: pasta»).
  const SCHEMI_SENZA_BARRE = /^(?:mailto|tel|sms|data|javascript|file):/i;

  // Un percorso del computer scritto com'è (\\nas\cartella, C:\…, /home/…, ~/…) è un file, non una ricerca (#482 giro 2):
  // diventato ricerca, il percorso finiva su Google invece di essere fermato e detto come ogni file. Le radici sono
  // quelle dove sta un file dell'utente, anche la chiavetta di Linux sotto /run/media (#1318); «/wiki/Roma» resta testo.
  const RADICI_DEL_COMPUTER = /^\/(?:home|Users|tmp|private|var|etc|opt|mnt|media|run|Volumes|Network|root|srv|usr|bin|sbin|lib|lib64|boot|dev|proc|sys|snap|nix|net|afs|cygdrive|sdcard|storage|Library|Applications|System)(?:\/|$)/;
  // Fuori da quelle radici (un secondo disco montato in /data) vale la forma: tre pezzi, o due col nome di un file.
  const PERCORSO_PER_FORMA = /^\/[^/\s][^/]*(?:\/[^/\s][^/]*){2,}\/?$|^\/[^/\s][^/]*\/[^/\s][^/]*\.[a-z0-9]{1,8}$/i;
  const pezzi = (s) => s.replace(/\\/g, '/').split('/').map((p) => encodeURIComponent(p)).join('/');
  function percorsoDelComputer(raw) {
    let m = /^\\\\([^\\/\s?#]+)(?:[\\/](.*))?$/.exec(raw);
    if (m) return `file://${m[1]}/${pezzi(m[2] || '')}`;
    m = /^([a-z]):[\\/](.*)$/i.exec(raw);
    if (m) return `file:///${m[1]}:/${pezzi(m[2])}`;
    if (RADICI_DEL_COMPUTER.test(raw) || PERCORSO_PER_FORMA.test(raw)) return `file://${pezzi(raw)}`;
    if (/^~(?:[\\/]|$)/.test(raw)) return `file:///${pezzi(raw)}`;
    return null;
  }

  // Le coppie con cui un percorso arriva incartato: «Copia come percorso» di Windows, il Markdown di un modello (grassetto
  // e corsivo in tutte le forme, #1317), le virgolette tipografiche di un testo incollato. Coi trattini bassi e
  // l'asterisco solo se dentro c'è la forma di un percorso: «__pycache__» è un nome.
  const INCARTI = [['**', '**'], ['__', '__', true], ['*', '*', true], ['_', '_', true], ['"', '"'], ['\'', '\''], ['`', '`'],
    ['«', '»'], ['“', '”'], ['‘', '’'], ['„', '“'], ['<', '>']];
  const calza = (t, [a, b, soloPercorso]) => t.length > a.length + b.length && t.startsWith(a) && t.endsWith(b)
    && (!soloPercorso || /[\\/.]/.test(t.slice(a.length, t.length - b.length)));
  const incartato = (t) => INCARTI.some((c) => calza(t, c));
  // Il segno con cui un modello chiude la frase («apri conto.pdf.») non è dell'indirizzo (#1318.3): un elenco solo.
  const FINE_FRASE = /[.,;:!?]+$/;
  function senzaIncarti(s) {
    let t = String(s == null ? '' : s).trim();
    const senzaPunto = t.replace(FINE_FRASE, '');
    if (senzaPunto !== t && incartato(senzaPunto)) t = senzaPunto;
    for (let giro = 0; giro < 4; giro++) {
      const c = INCARTI.find((x) => calza(t, x));
      if (!c) break;
      t = t.slice(c[0].length, t.length - c[1].length).trim();
    }
    return t;
  }

  function percorsoDiFile(indirizzo) {
    let u;
    try { u = new URL(indirizzo); } catch (_) { return indirizzo; }
    if (u.protocol !== 'file:') return indirizzo;
    let p = u.pathname;
    try { p = decodeURIComponent(p); } catch (_) {}
    // file:///C:/x arriva come «/C:/x», e normalizeUrl scrive ~/x come file:///~/x.
    if (/^\/(?:[a-z]:|~(?:\/|$))/i.test(p)) p = p.slice(1);
    return u.hostname && u.hostname !== 'localhost' ? `\\\\${u.hostname}${p.replace(/\//g, '\\')}` : p;
  }

  // Il percorso nudo, comunque sia stato incollato: fra virgolette o apici inversi, con un segno di citazione spaiato in
  // testa o in coda (#1499), come indirizzo file://, col prefisso \\?\ dei percorsi lunghi di Windows. Una funzione sola
  // per la barra, per chi misura il perimetro e per chi legge il disco (#1318): ognuno vedrebbe un altro file.
  function pulisciPercorso(input) {
    let s = senzaIncarti(input).replace(/^["'«“‘‹]+|["'»”’›]+$/g, '').trim();
    if (/^file:/i.test(s)) s = percorsoDiFile(s);
    return s.replace(/^\\\\[?.]\\UNC\\/i, '\\\\').replace(/^\\\\[?.]\\(?=[a-z]:)/i, '');
  }

  function normalizeUrl(input) {
    const raw = String(input || '').trim();
    if (!raw) return 'filo://newtab/';
    // Un file:// fra virgolette resta l'indirizzo che è; un percorso incartato è il file che c'è dentro.
    const nudo = senzaIncarti(raw);
    if (/^file:/i.test(nudo)) return nudo;
    const file = percorsoDelComputer(pulisciPercorso(nudo));
    if (file) return file;
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) || raw.startsWith('filo://') || SCHEMI_SENZA_BARRE.test(raw)) return raw;

    // Uno spazio interno significa «non è un indirizzo» → ricerca.
    const hostPart = raw.split(/[/?#]/, 1)[0];
    const m = /^([a-z0-9.-]+|\[[0-9a-f:]+\])(?::(\d{1,5}))?$/i.exec(hostPart);
    if (m) {
      const host = m[1];
      const port = m[2] ? Number(m[2]) : null;
      const bracketed = host.startsWith('[');
      const hasDot = !bracketed && host.includes('.');
      const local = isLocalHost(host);
      const validPort = port === null || (port >= 1 && port <= 65535);
      // La porta esplicita è un segnale forte di indirizzo; fuori range (>65535) non è valida
      // e resta ricerca.
      if (validPort && (hasDot || local || port !== null)) {
        // http anche per gli host a etichetta singola (intranet/dev, che parlano in chiaro);
        // https per i domini pubblici e gli IP letterali.
        const scheme = (local || (!hasDot && !bracketed)) ? 'http://' : 'https://';
        return scheme + raw;
      }
    }
    return RICERCA + encodeURIComponent(raw);
  }
  const RICERCA = 'https://www.google.com/search?q=';

  // Quello che l'assistente chiede di aprire non diventa mai una ricerca (per cercare ha la sua azione, #1318 giro 1):
  // un indirizzo di posta senza «mailto:» va al programma di posta, il resto è '' e l'assistente lo sa.
  // Una lettura sola per l'apertura e per il bottone in chat (#1318 giro 2 e 3): un percorso o un nome di file è un file
  // anche dove la barra vedrebbe un sito («./conto.pdf», «conto.pdf»), mai un sito inventato dato per aperto.
  const POSTA_NUDA = /^[^\s@<>()"'`,;:\\/]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/i;
  function indirizzoChiesto(input) {
    const scritto = String(input == null ? '' : input).trim();
    const s = senzaPuntoFinale(scritto);
    if (!s) return '';
    // Il segno in fondo di uno schema vero può essere suo (?subject=Ciao!); quello di «localhost:3000.» no.
    if (schemaVero(scritto) && schemaVero(s)) return scritto;
    if (sembraPercorso(s)) {
      const file = normalizeUrl(s);
      return /^file:/i.test(file) ? file : '';
    }
    const url = normalizeUrl(s);
    if (url !== RICERCA + encodeURIComponent(s)) return url;
    const posta = senzaIncarti(s);
    return POSTA_NUDA.test(posta) ? `mailto:${posta}` : '';
  }
  // Un nome da solo è un sito se finisce con un dominio di primo livello vero (obsidian.md, bun.sh, docs.rs) o è un nome
  // della rete di casa; altrimenti è un file (index.html, app.js, conto.pdf) (#1318.3). Elenco dei domini: la Public
  // Suffix List di stessoSito.js, non un elenco di estensioni. zip e mov sono domini veri ma quasi sempre file.
  const TLD_DA_FILE = new Set(['zip', 'mov']);
  const NOME_CON_ESTENSIONE = /^[^/\\:?#@<>"|*\r\n]+\.([a-z][a-z0-9-]{0,62})$/i;
  function primoLivelloVero(etichetta) {
    let S = global.SN_STESSO_SITO;
    if (!S && typeof require === 'function') { try { S = require('./stessoSito.js'); } catch (_) { S = null; } }
    return !!(S && S.dominioDiPrimoLivello && S.dominioDiPrimoLivello(etichetta));
  }
  function nomeDiFile(s) {
    const m = NOME_CON_ESTENSIONE.exec(s);
    if (!m || isLocalHost(s)) return false;
    const fine = m[1].toLowerCase();
    return TLD_DA_FILE.has(fine) || !primoLivelloVero(fine);
  }
  // «Documenti/conto.pdf», la forma di Mac e Linux: un file se finisce col nome di un file e la testa non è un sito
  // («esempio.com/report.pdf» resta un sito).
  function relativoConBarra(s) {
    const m = /^([^/\\:?#@<>"|*\s][^/\\:?#@<>"|*]*)\/(?:[^/\\:?#@<>"|*]+\/)*([^/\\:?#@<>"|*]+)$/.exec(s);
    return !!m && !isLocalHost(m[1]) && (!m[1].includes('.') || nomeDiFile(m[1])) && nomeDiFile(m[2]);
  }
  // Ha la forma di un percorso anche dove Filo non sa dove porta: relativo, con una variabile, con le barre di Windows,
  // o un nome di file da solo.
  function sembraPercorso(input) {
    const s = pulisciPercorso(input);
    return /\\/.test(s) || /^(?:\.{1,2}[\\/]|[/~]|%[^%\s]+%|\$[a-z_]+)/i.test(s) || nomeDiFile(s) || relativoConBarra(s);
  }
  function senzaPuntoFinale(s) {
    return String(s == null ? '' : s).trim().replace(FINE_FRASE, '');
  }
  // Il percorso pulito di ciò che l'assistente chiede di aprire, se è un percorso; '' per tutto il resto.
  function percorsoChiesto(input) {
    const s = senzaPuntoFinale(input);
    return sembraPercorso(s) ? pulisciPercorso(s) : '';
  }

  // Quello che diventa un indirizzo scritto da un modello o dall'interfaccia di Filo: con uno schema vero si carica com'è,
  // il resto come lo legge la barra. «localhost:3000» e «nas.lan:5000» sembrano uno schema ma sono host e porta, e un
  // percorso fra virgolette è un file: presi per schemi venivano fermati come indirizzi ignoti (#1318).
  // La regola di «nome e porta» è questa sola: la lettura delle pagine e il doppio tocco la chiedono qui.
  const HOST_E_PORTA = /^[a-z0-9.-]+:\d{1,5}(?:[/?#]|$)/i;
  const hostEPorta = (s) => HOST_E_PORTA.test(String(s == null ? '' : s).trim());
  function schemaVero(s) {
    return /^[a-z][a-z0-9+.-]*:/i.test(s) && !/^[a-z]:[\\/]/i.test(s) && !HOST_E_PORTA.test(s);
  }
  function indirizzoDaCaricare(input) {
    const s = String(input == null ? '' : input).trim();
    return schemaVero(s) ? s : normalizeUrl(s);
  }

  // Un file di QUESTO computer (indirizzo file: o percorso scritto com'è), come indirizzo file:; '' per tutto il resto,
  // compresa una cartella di rete (file://nas/…, \\nas\…), che aprendosi consegna l'hash NTLM (#1905).
  // Fra virgolette o apici inversi è lo stesso file che scritto nudo, come nella barra (#1318).
  function fileDiQuestoComputer(input) {
    const raw = senzaIncarti(input);
    if (!raw) return '';
    const url = /^[a-z][a-z0-9+.-]*:/i.test(raw) && !/^[a-z]:[\\/]/i.test(raw) ? raw : (percorsoDelComputer(pulisciPercorso(raw)) || '');
    let u;
    try { u = new URL(url); } catch (_) { return ''; }
    if (u.protocol !== 'file:' || (u.hostname && u.hostname.toLowerCase() !== 'localhost')) return '';
    // «file:////nas/x» ha l'host vuoto ma il percorso è di rete lo stesso.
    let p = u.pathname;
    try { p = decodeURIComponent(p); } catch (_) {}
    if (/^[\\/]{2}/.test(p) || p.includes('\u0000')) return '';
    return u.href.replace(/^file:\/\/localhost\//i, 'file:///');
  }

  // Stretta di proposito: deve distinguere un indirizzo da un comando shell. Niente spazi,
  // i path locali li esegue la shell, e un host a etichetta singola senza porta è un comando.
  function looksLikeAddress(raw) {
    const s = String(raw || '');
    if (!s || /\s/.test(s)) return false;
    if (/^https?:\/\//i.test(s)) return true;
    if (/^[.\\/~]/.test(s)) return false; // ./script, .\script, ~/x, /usr
    const hostPart = s.split(/[/?#]/, 1)[0];
    const m = /^([a-z0-9.-]+|\[[0-9a-f:]+\])(?::(\d{1,5}))?$/i.exec(hostPart);
    if (!m) return false;
    const host = m[1];
    const port = m[2] ? Number(m[2]) : null;
    if (port !== null) return port >= 1 && port <= 65535; // host:porta valida
    if (host.startsWith('[')) return true;                // IPv6 letterale [::1]
    if (isLocalHost(host)) return true;                   // localhost / *.localhost / IP privato
    if (isIpv4(host)) return true;                        // IP pubblico letterale
    return /\.[a-z]{2,}$/i.test(host);                    // dominio con TLD alfabetico
  }

  // Quello che si scrive nel campo del collegamento della fila del tasto destro (#1434): un indirizzo del web o della
  // posta, mai uno schema che esegue (javascript:) o legge (file:, data:). '' se non è un indirizzo.
  function collegamentoScritto(input) {
    const raw = String(input || '').trim();
    if (!raw || /\s/.test(raw) || raw.length > 4096) return '';
    if (/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(raw)) return raw;
    if (/^[^\s@/:]+@[^\s@/:]+\.[a-z]{2,}$/i.test(raw)) return `mailto:${raw}`;
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) {
      try { const u = new URL(raw); return (u.protocol === 'http:' || u.protocol === 'https:') && u.hostname ? u.href : ''; } catch (_) { return ''; }
    }
    if (!looksLikeAddress(raw)) return '';
    const n = normalizeUrl(raw);
    return /^https?:\/\//i.test(n) ? n : '';
  }

  // #437 — schemi che NON sono indirizzi: non puntano fuori dal documento in cui sono nati,
  // quindi copiarli dà una stringa che altrove non apre niente.
  const NON_ADDRESS_SCHEMES = new Set([
    'javascript:', 'vbscript:', 'data:', 'blob:', 'filesystem:', 'about:',
  ]);

  // Serve a «Copia URL» e «Condividi» (#437): la sorgente di un'immagine può essere qualsiasi
  // cosa. Gli href del DOM sono assoluti: ciò che qui non si analizza non era un indirizzo.
  function isShareableAddress(raw) {
    const s = String(raw || '').trim();
    if (!s) return false;
    let proto = '';
    try { proto = new URL(s).protocol.toLowerCase(); } catch (_) { return false; }
    if (!proto) return false;
    return !NON_ADDRESS_SCHEMES.has(proto);
  }

  // Perché una pagina non si salva per dopo: '' se si salva, 'interna' per quelle di Filo, 'non_web' per il resto (un file
  // del computer, una pagina vuota), che la lista non saprebbe riaprire. Una regola sola per menu, barra, Alt+S, Aiuto
  // e chat (#2371.1); sulla pagina «sito non raggiungibile» chi chiede passa l'indirizzo del sito.
  function nonSiSalvaPerDopo(url) {
    const s = String(url || '').trim();
    if (/^https?:\/\//i.test(s)) return '';
    return /^filo:/i.test(s) ? 'interna' : 'non_web';
  }

  // #252 — indirizzo canonico di una pagina interna: la forma lunga e quella corta sono
  // servite entrambe, e la stessa pagina si apriva con due URL. Query e hash restano.
  function canonicalizeFiloUrl(input) {
    const raw = String(input || '');
    if (!raw.startsWith('filo://')) return raw;
    let u;
    try { u = new URL(raw); } catch (_) { return raw; }
    if (u.hostname === 'src') {
      const m = /^\/pages\/([^/]+)\/(.*)$/.exec(u.pathname);
      if (m) return `filo://${m[1]}/${m[2]}${u.search}${u.hash}`;
    }
    return raw;
  }

  // Lo stesso indirizzo web scritto in due modi (http o https, www, barra in fondo, lettere codificate) ha la stessa
  // chiave; '' fuori dal web. Il frammento conta solo con `frammento`: una pagina salvata con #/posta non è #/agenda.
  function chiaveIndirizzo(url, { frammento = false } = {}) {
    try {
      const u = new URL(String(url == null ? '' : url).trim());
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
      let p = u.pathname;
      try { p = decodeURIComponent(p); } catch (_) {}
      return `${u.host.toLowerCase().replace(/^www\./, '')}${p.replace(/\/+$/, '')}${u.search}${frammento ? u.hash : ''}`;
    } catch (_) { return ''; }
  }

  // Le ricerche che apre il menu di Filo, costruite solo qui: chi le riconosce (eRicercaDi) usa lo stesso taglio (#1840).
  const TAGLIO_RICERCA = 500;
  function indirizzoRicerca(testo) {
    return `https://www.google.com/search?q=${encodeURIComponent(String(testo == null ? '' : testo).slice(0, TAGLIO_RICERCA))}`;
  }
  function indirizzoRicercaImmagine(src) {
    return src ? `https://lens.google.com/uploadbyurl?url=${encodeURIComponent(src)}` : '';
  }
  // Un'immagine senza indirizzo (mandata in chat) va caricata: il modulo che usa Chrome per «Cerca con Google Lens».
  // Torna { url, data, contentType, boundary } per l'`invio` di openTab, o null se non è un'immagine in data URL.
  const LENS_CARICA = 'https://lens.google.com/v3/upload';
  function invioRicercaImmagine(dataUrl) {
    const m = /^data:(image\/[a-z0-9.+-]+);base64,([a-z0-9+/=\s]+)$/i.exec(String(dataUrl || ''));
    if (!m || typeof Buffer === 'undefined') return null;
    const byte = Buffer.from(m[2], 'base64');
    if (!byte.length) return null;
    const ext = m[1].split('/')[1].replace(/[^a-z0-9]/gi, '') || 'png';
    const boundary = `----filo${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`;
    const testa = Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="encoded_image"; filename="immagine.${ext}"\r\n`
      + `Content-Type: ${m[1]}\r\n\r\n`);
    const coda = Buffer.from(`\r\n--${boundary}--\r\n`);
    return {
      url: `${LENS_CARICA}?ep=ccm&s=&st=${Date.now()}`, contentType: 'multipart/form-data', boundary,
      data: [{ type: 'rawData', bytes: Buffer.concat([testa, byte, coda]) }],
    };
  }

  // Le parole che l'indirizzo cerca davvero, se è una ricerca di testo o d'immagine come le costruisce Filo
  // (qui sopra): null per qualunque altro indirizzo, anche con un parametro in più (#1312).
  function ricercaDi(url) {
    let u;
    try { u = new URL(String(url || '')); } catch (_) { return null; }
    if (u.protocol !== 'https:' || u.username || u.password || u.port || u.hash) return null;
    const chiavi = [...u.searchParams.keys()];
    if (chiavi.length !== 1) return null;
    if (/^(?:www\.)?google\.com$/i.test(u.hostname) && u.pathname === '/search' && chiavi[0] === 'q') return u.searchParams.get('q');
    if (/^lens\.google\.com$/i.test(u.hostname) && u.pathname === '/uploadbyurl' && chiavi[0] === 'url') return u.searchParams.get('url');
    return null;
  }
  // L'indirizzo è la ricerca di quelle parole, intere o come le taglia il costruttore?
  function eRicercaDi(url, parole) {
    const cercato = ricercaDi(url);
    if (cercato == null) return false;
    const norma = (t) => String(t == null ? '' : t).replace(/\s+/g, ' ').trim();
    const detto = String(parole == null ? '' : parole);
    return !!norma(cercato) && (norma(cercato) === norma(detto) || norma(cercato) === norma(ricercaDi(indirizzoRicerca(detto))));
  }

  global.SN_URL_NAV = {
    isLocalHost, questoComputer, restaSulComputer, isHomeNetworkUrl, isHomeNetworkHost, isLanAddress, noteHostAddress, forgetHostAddress,
    noteHostPending, homeNetworkPending, isLocalNetworkName, isIpv4,
    normalizeUrl, indirizzoDaCaricare, indirizzoChiesto, schemaVero, hostEPorta, percorsoChiesto, sembraPercorso, pulisciPercorso, looksLikeAddress, canonicalizeFiloUrl,
    fileDiQuestoComputer, isShareableAddress, nonSiSalvaPerDopo, collegamentoScritto, chiaveIndirizzo, ricercaDi, eRicercaDi,
    indirizzoRicerca, indirizzoRicercaImmagine, invioRicercaImmagine, LENS_CARICA,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
