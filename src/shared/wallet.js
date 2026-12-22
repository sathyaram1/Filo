// La chiave personale e quella propria, logica PURA condivisa fra main e pagine (#598, #3148): il 402, il ripiego
// fra le due chiavi, il codice d'invito. Il limite della settimana sta in limiteSettimanale.js.

(function (global) {
  'use strict';

  // 402 dal servizio AI = tetto della chiave raggiunto, e NON si ritenta: con la chiave personale vuol dire
  // «limite della settimana raggiunto» (#3148).
  function isTettoRaggiunto(err) {
    if (!err) return false;
    const st = Number(err.status);
    if (st === 402) return true;
    const raw = String((err && err.message) || err || '');
    return /^OpenRouter(?:\s+\S+)?\s+402\b/.test(raw) || /insufficient credits|key limit exceeded|openrouter_key_limit/i.test(raw);
  }

  // La frase di un 402 (#3148 § 3.3). Con la chiave personale è il limite della settimana, col giorno vero
  // dell'azzeramento; con la chiave dell'utente (`usingOwnKey`) è il SUO conto. `fallbackFailed`: rifiutata la chiave
  // propria, anche la personale ha risposto 402 (#629). `hasWallet`: c'è la chiave personale a cui tornare.
  function tettoRaggiuntoMessage({ usingOwnKey = false, fallbackFailed = false, hasWallet = null, ora = Date.now(), azzeraIl = null } = {}) {
    const L = global.SN_LIMITE_SETTIMANALE;
    // Senza il modulo della settimana il giorno resta quello dell'azzeramento di OpenRouter (lunedì, § 3.1).
    if (!L) return 'hai raggiunto il limite di questa settimana. Si riparte lunedì. Intanto puoi usare una tua chiave OpenRouter.';
    if (fallbackFailed) return L.fraseLimiteDopoChiavePropria({ ora, azzeraIl });
    if (usingOwnKey) {
      return hasWallet === false
        ? 'la tua chiave OpenRouter non ha più credito: ricarica il tuo conto OpenRouter.'
        : 'la tua chiave OpenRouter non ha più credito: ricarica il tuo conto OpenRouter, oppure toglila e Filo risponde senza.';
    }
    return L.fraseLimite({ ora, azzeraIl });
  }

  // ── Ripiego dalla chiave propria a quella di Filo (#629) ─────────────────
  // OpenRouter documenta i codici così: 401 chiave disattivata o non valida,
  // 402 credito finito, 403 permessi insufficienti, guardia sui contenuti o
  // moderazione. I primi due sono sempre la CHIAVE; il 403 lo è solo se la
  // risposta non parla di moderazione (secondo giro di verifica del ramo: un
  // testo segnalato dalla moderazione lo è con qualunque chiave, e rimandarlo
  // coi crediti di Filo lo fa bloccare di nuovo mentre Crediti segna un
  // rifiuto che non c'è stato). Solo per un rifiuto della chiave, se la
  // chiamata era partita con la chiave scritta dall'utente e c'è la chiave
  // personale del portafoglio, si ritenta la stessa richiesta con la
  // personale. Rete, 429, 5xx, errori di modello: no — non è la chiave.
  function isKeyRefusalStatus(status) {
    const st = Number(status);
    return st === 401 || st === 402 || st === 403;
  }

  // La risposta di OpenRouter dice che è la moderazione (o una guardia sui
  // contenuti) a bloccare il testo: il corpo porta `metadata.reasons` e
  // `flagged_input`, o lo dice a parole.
  function isModerationBlock(body) {
    const text = typeof body === 'string' ? body : (body ? JSON.stringify(body) : '');
    if (!text) return false;
    return /moderat|flagged|guardrail|content policy/i.test(text);
  }

  // Rifiuto della CHIAVE: status più, per il 403, il corpo della risposta.
  function isKeyRefusal(status, body) {
    const st = Number(status);
    if (st === 401 || st === 402) return true;
    if (st === 403) return !isModerationBlock(body);
    return false;
  }

  // Lo status di rifiuto della chiave dentro un errore del provider, o 0. Il
  // messaggio dell'errore porta il corpo della risposta («OpenRouter 403: …»):
  // un 403 di moderazione non è un rifiuto.
  function keyRefusalOf(err) {
    if (!err) return 0;
    const msg = String(err.message || err || '');
    let st = Number(err.status);
    if (!isKeyRefusalStatus(st)) {
      const m = /^OpenRouter(?:\s+\S+)?\s+(40[123])\b/.exec(msg);
      st = m ? Number(m[1]) : 0;
    }
    if (!st) return 0;
    return isKeyRefusal(st, msg) ? st : 0;
  }

  // Il perché, da incastonare dopo «OpenRouter ha rifiutato la chiave».
  function keyRefusalReason(status) {
    const st = Number(status);
    if (st === 401) return 'non la riconosce';
    if (st === 402) return 'il suo credito è finito';
    if (st === 403) return 'ha bloccato la richiesta';
    return 'senza dire perché';
  }

  // La riga discreta in chat, quando il ripiego è appena avvenuto.
  function ownKeyFallbackLine(status) {
    return `OpenRouter ha rifiutato la tua chiave (${keyRefusalReason(status)}): ho risposto con la chiave di Filo.`;
  }

  // Lo stato nella pagina dell'uso: l'ultimo rifiuto, e cosa succede finché la chiave resta lì. `at` è ISO.
  // `usedCredits === false`: il ripiego non ha risposto, niente è stato speso.
  function ownKeyRefusalNote({ at, status, usedCredits } = {}) {
    let quando = '';
    try {
      const d = new Date(at);
      if (!Number.isNaN(d.getTime())) {
        quando = ` l'ultima volta il ${d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })} alle ${d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}`;
      }
    } catch (_) { quando = ''; }
    if (usedCredits === false) {
      return `OpenRouter ha rifiutato la tua chiave${quando} (${keyRefusalReason(status)}). Finché resta qui, ogni chiamata prova prima lei; se la rifiuta, Filo usa la tua settimana.`;
    }
    return `OpenRouter ha rifiutato la tua chiave${quando} (${keyRefusalReason(status)}) e Filo ha usato la tua settimana. Finché resta qui, ogni chiamata prova prima lei.`;
  }

  // Gli ultimi sei caratteri della chiave, per riconoscerla senza mostrarla.
  function keyTail(key) {
    const k = String(key || '').trim();
    return k ? k.slice(-6) : '';
  }

  // Spesa e residuo della chiave propria, come li dice `GET /api/v1/auth/key`
  // di OpenRouter: { limit, usage, limit_remaining }. `limit` null = nessun
  // tetto sulla chiave: allora quello che resta è il credito dell'account
  // (`account`: { credits, usage } da `GET /api/v1/credits`), e senza nemmeno
  // quello resta la sola spesa.
  function ownKeyBalanceLine({ limit, usage, limit_remaining, account } = {}) {
    const usd = (n) => `${new Intl.NumberFormat('it-IT', { useGrouping: true, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n) || 0)} $`;
    const spesa = `Spesi ${usd(usage)}`;
    const conto = account && Number.isFinite(Number(account.credits))
      ? Math.max(0, Number(account.credits) - (Number(account.usage) || 0))
      : null;
    if (limit == null || !Number.isFinite(Number(limit))) {
      if (conto != null) return `${spesa} · restano ${usd(conto)} sul tuo conto OpenRouter`;
      return `${spesa} · nessun tetto`;
    }
    const resta = limit_remaining != null && Number.isFinite(Number(limit_remaining))
      ? Number(limit_remaining)
      : Number(limit) - (Number(usage) || 0);
    // Il tetto di una chiave è un limite, non un saldo: se il conto ha meno
    // del residuo del tetto, OpenRouter rifiuta quando finisce il conto
    // (secondo giro di verifica del ramo).
    if (conto != null && conto < Math.max(0, resta)) {
      return `${spesa} · restano ${usd(conto)} sul tuo conto OpenRouter, meno del tetto della chiave (${usd(limit)})`;
    }
    return `${spesa} · restano ${usd(Math.max(0, resta))} su ${usd(limit)}`;
  }

  // Gli esiti del riscatto, tradotti. `status` è quello del server.
  const REDEEM_MESSAGES = Object.freeze({
    ok: 'Invito riscattato: Filo è pronto.',
    bad_code: 'Questo non è un codice d’invito. Un invito è fatto di otto caratteri, come ABCD-EFGH, e qui va bene anche il link intero.',
    invalid_code: 'Questo codice non esiste. Controlla di averlo copiato tutto.',
    // Un invito vale per più persone (#651): «già usato» faceva credere che
    // chi l'ha mandato se lo fosse speso lui, e si andava a chiedergliene un
    // altro che non esiste. Quello che è finito sono i POSTI.
    code_used: 'Questo invito è pieno: i posti che aveva sono tutti occupati. Fatti mandare un altro link da chi ti ha invitato.',
    own_code: 'È un tuo codice: dallo a qualcun altro.',
    already_in: 'Filo è già attivo su questa installazione.',
    invites_exhausted: 'Per ora i posti sono finiti: riprova fra qualche giorno.',
    global_cap: 'Per ora Filo è al completo: riprova fra qualche giorno.',
    missing_exchange_rate: 'Il server non è ancora pronto (manca il cambio del giorno): riprova fra qualche minuto.',
    not_configured: 'Il server di Filo non è ancora pronto per dare accessi: riprova più tardi.',
    provider_error: 'Il servizio dei modelli non ha risposto: riprova fra poco.',
    // Le chiavi spente si rileggono per un mese (#1520): oltre trenta in quel mese il server dice di no.
    too_many_reissues: 'Hai chiesto troppe chiavi nuove nell’ultimo mese: riprova fra qualche giorno.',
    internal: 'Qualcosa è andato storto sul server: riprova.',
    not_reachable: 'Non riesco a raggiungere il server: controlla la connessione.',
    // Gli esiti degli inviti dati dagli utenti, che il server non dà più (#3148): restano perché le regole dei contatori li elencano.
    inviter_not_linked: 'Chi ti ha mandato questo invito non ha ancora collegato il suo account Google a Filo, e finché non lo fa il suo codice non fa entrare nessuno. Diglielo, o fatti mandare un invito da qualcun altro.',
    network_cap: 'Da questa connessione sono già entrate troppe persone di recente. Il tuo codice resta valido, riprova più tardi.',
  });

  // `info` è la risposta intera del server: il tetto per rete porta l'ora in cui riaprire.
  function redeemMessage(status, info) {
    if (status === 'network_cap' && info && info.reopensAt) return networkCapMessage(info);
    return REDEEM_MESSAGES[status] || REDEEM_MESSAGES.internal;
  }

  // Il tetto dei riscatti dalla stessa rete (#1120), coi numeri del server e l'ora locale in cui si libera un posto.
  // Un'ora che non si legge non diventa «adesso»: resta la frase senza ora.
  function networkCapMessage({ reopensAt, cap, hours } = {}, nowMs = Date.now()) {
    const t = Date.parse(String(reopensAt || ''));
    if (!Number.isFinite(t)) return REDEEM_MESSAGES.network_cap;
    const n = Math.floor(Number(cap) || 0);
    const h = Number(hours) || 0;
    const chi = n === 1 ? 'è già entrata una persona' : (n > 1 ? `sono già entrate ${fmtInt(n)} persone` : 'sono già entrate troppe persone');
    const finestra = h === 1 ? ' nell’ultima ora' : (h > 0 ? ` nelle ultime ${Number.isInteger(h) ? fmtInt(h) : String(h).replace('.', ',')} ore` : ' di recente');
    return `Da questa connessione ${chi}${finestra}. Il tuo codice resta valido, riprova ${quandoRiapre(t, nowMs)}.`;
  }

  function quandoRiapre(t, nowMs) {
    const d = new Date(t);
    const ora = d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
    const giorno = (x) => { const g = new Date(x); g.setHours(0, 0, 0, 0); return g.getTime(); };
    const giorni = Math.round((giorno(t) - giorno(nowMs)) / 86400000);
    if (giorni <= 0) return `dopo le ${ora}`;
    if (giorni === 1) return `domani dopo le ${ora}`;
    return `da ${d.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })} alle ${ora}`;
  }

  function fmtInt(n) {
    return String(Math.max(0, Math.floor(Number(n) || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }
  // Il riscatto riuscito dice che Filo è pronto, mai una cifra (#3148 § 4.4).
  function redeemOkMessage() {
    return REDEEM_MESSAGES.ok;
  }

  // Il codice si ricopia con la riga intorno («Codice: ABCD-EFGH»): se il testo ripulito non
  // è un codice si cerca un blocco di otto caratteri staccato; se non c'è, torna com'era.
  function extractCode(raw) {
    const s = String(raw || '').trim();
    const norm = s.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (norm.length === 8) return s;
    const m = s.toUpperCase().match(/(?<![A-Z0-9])([A-Z0-9]{4})[\s-]*([A-Z0-9]{4})(?![A-Z0-9])/);
    return m ? m[1] + m[2] : s;
  }

  // ── Il codice di un invito (#651) ────────────────────────────────────────
  // L'alfabeto dei codici non ha 0, 1, I, L, O: a leggerli da un messaggio si
  // scambiano. Le tre costanti e `normalizeCode` sono IDENTICHE al server
  // (functions/src/wallet/credits.js di filo-security): se cambiano lì,
  // cambiano anche qui, e gli unit test sono gli stessi dalle due parti.
  const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  const CODE_LEN = 8;
  const INVITE_LINK_BASE = 'https://filo.red/i/';

  // Il codice come lo scrive la gente: «ABCD-EFGH», «abcd efgh», o il link
  // intero («filo.red/i/ABCD-EFGH», «https://filo.red/i/abcdefgh/»). Se c'è un
  // percorso si prende l'ultimo pezzo non vuoto; poi restano solo lettere e
  // cifre, maiuscole. Torna il codice o `null`: tutto il resto non è un codice.
  function normalizeCode(raw) {
    let s = String(raw == null ? '' : raw).trim();
    if (s.includes('/')) {
      const parts = s.split('/').map((p) => p.trim()).filter(Boolean);
      s = parts.length ? parts[parts.length - 1] : '';
    }
    s = s.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (s.length !== CODE_LEN) return null;
    for (const ch of s) if (!CODE_ALPHABET.includes(ch)) return null;
    return s;
  }

  // Il codice come si mostra: ABCD-EFGH. Quello che non è un codice torna
  // com'era (non si inventa un trattino a metà di un testo qualsiasi).
  function formatCode(code) {
    const c = normalizeCode(code);
    return c ? `${c.slice(0, 4)}-${c.slice(4)}` : String(code == null ? '' : code);
  }

  // Il link da dare a qualcuno. Senza un codice valido torna '': un link
  // costruito attorno a un codice storto porterebbe a una pagina che non c'è.
  function inviteLink(code) {
    const c = normalizeCode(code);
    return c ? INVITE_LINK_BASE + c : '';
  }

  // Il link d'invito DENTRO un testo qualunque. Da un telefono un messaggio si
  // copia tenendolo premuto, e negli appunti finisce la frase intera: saluto
  // davanti, congedo dietro, il link in mezzo. In quel caso `normalizeCode` non
  // basta (l'ultimo pezzo del percorso si porta dietro le parole che seguono) e
  // il blocco di otto caratteri può cadere sul posto sbagliato: «Ciao Anna» è
  // quattro più quattro, e vince sul link perché viene prima (terzo giro di
  // verifica del #651). L'indirizzo è il segno più forte che ci sia, quindi si
  // cerca per primo. Senza il prefisso dello schema e dei sottodomini: non
  // cambiava il codice catturato, e su un incollaggio lungo faceva crescere la
  // ricerca col quadrato della lunghezza, nel main (#664).
  const LINK_NEL_TESTO = /filo\.red\/i\/([a-z0-9-]+)/i;
  const INVITO_NEL_TESTO = /filo:\/*invito\/([a-z0-9-]+)/i;
  function codeFromLinkInText(raw) {
    const s = String(raw == null ? '' : raw);
    for (const re of [LINK_NEL_TESTO, INVITO_NEL_TESTO]) {
      const m = re.exec(s);
      const c = m ? normalizeCode(m[1]) : null;
      if (c) return c;
    }
    return null;
  }

  // I blocchi di otto caratteri dentro una riga incollata («Codice:
  // ABCD-EFGH»), TUTTI, dal più simile a un codice: un messaggio comincia con
  // un saluto, e «Cara Sara» è otto lettere che un codice può avere (#664).
  // Pesano il trattino (un codice si mostra ABCD-EFGH), una cifra (le parole
  // non ne hanno) e le sole maiuscole; a pari peso vince chi viene prima.
  const BLOCCO_OTTO = /(?<![A-Za-z0-9])([A-Za-z0-9]{4})([\s-]*)([A-Za-z0-9]{4})(?![A-Za-z0-9])/g;
  function codeBlocksInText(raw) {
    const s = String(raw == null ? '' : raw);
    const re = new RegExp(BLOCCO_OTTO.source, 'g');
    const trovati = [];
    let m;
    while ((m = re.exec(s))) {
      const otto = m[1] + m[3];
      const c = normalizeCode(otto);
      if (c) {
        const lettere = otto.replace(/[^A-Za-z]/g, '');
        const peso = (m[2].includes('-') ? 4 : 0) + (/[0-9]/.test(otto) ? 2 : 0) + (lettere === lettere.toUpperCase() ? 1 : 0);
        trovati.push({ c, peso, ordine: trovati.length });
      }
      // Il blocco appena letto può aver mangiato metà di quello buono: «ecco
      // ABCD EFGH» si legge prima come «ECCO ABCD». Si riparte dal carattere dopo.
      re.lastIndex = m.index + 1;
    }
    return trovati.sort((a, b) => (b.peso - a.peso) || (a.ordine - b.ordine)).map((t) => t.c);
  }

  // Quello che l'utente ha messo nel campo dell'invito → i codici possibili,
  // dal più probabile: il testo com'è (codice o link), un link d'invito dentro
  // il testo, poi i blocchi di otto caratteri. Chi riscatta prova il secondo
  // quando il server dice che il primo non esiste.
  function codesFromInput(raw) {
    const visti = new Set();
    for (const c of [normalizeCode(raw), codeFromLinkInText(raw), ...codeBlocksInText(raw)]) {
      if (c) visti.add(c);
    }
    return [...visti];
  }

  function codeFromInput(raw) {
    return codesFromInput(raw)[0] || null;
  }

  // Quanti codici di una riga incollata si provano col server, al massimo. Un
  // messaggio vero ne ha uno o due (saluto, codice); il tetto ferma un testo
  // lungo incollato per sbaglio, e chi riscatta lo dice col numero.
  const CODE_TRIES = 5;
  function tooManyCodesMessage(found, tried) {
    return `Nel testo ci sono ${fmtInt(found)} blocchi che sembrano codici, e i primi ${fmtInt(tried)} non esistono. Incolla solo il codice, o il link.`;
  }

  // Un collegamento che porta un invito: il link di filo.red o `filo://invito/…`.
  // Torna il codice, o `null` se non è un invito o il codice è storto.
  function inviteCodeFromLink(raw) {
    const s = String(raw == null ? '' : raw).trim();
    if (isInviteDeepLink(s)) return inviteCodeFromDeepLink(s);
    let u;
    try { u = new URL(s); } catch (_) { return null; }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    const host = u.hostname.toLowerCase();
    if (host !== 'filo.red' && host !== 'www.filo.red') return null;
    const m = /^\/i\/([^/]+)\/?$/.exec(u.pathname);
    if (!m) return null;
    let pezzo = m[1];
    try { pezzo = decodeURIComponent(pezzo); } catch (_) { /* resta com'è */ }
    return normalizeCode(pezzo);
  }

  // `filo://invito/<codice>` — il collegamento che porta un invito dentro
  // Filo da fuori (la pagina del link, un messaggio). Registrando `filo://`
  // come protocollo di sistema, il sistema consegna all'app QUALUNQUE
  // `filo://…`: anche un `filo://credits/credits.html` messo in un link da un
  // sito qualsiasi. Si accetta il solo host `invito`; tutto il resto torna
  // `null` e chi chiama non apre niente.
  function deepLinkHost(raw) {
    const m = /^filo:\/*([^/?#]+)(?:\/([^?#]*))?/i.exec(String(raw == null ? '' : raw).trim());
    return m ? { host: m[1].toLowerCase(), rest: m[2] || '' } : null;
  }

  // È un collegamento d'invito? La domanda è separata da «qual è il codice»
  // apposta: un `filo://` che non è un invito si lascia cadere in silenzio
  // (non l'ha chiesto l'utente), ma un invito col codice storto va DETTO —
  // chi ha cliccato aspetta che succeda qualcosa.
  function isInviteDeepLink(raw) {
    const p = deepLinkHost(raw);
    return Boolean(p && p.host === 'invito');
  }

  function inviteCodeFromDeepLink(raw) {
    const p = deepLinkHost(raw);
    if (!p || p.host !== 'invito') return null;
    let rest = p.rest;
    try { rest = decodeURIComponent(rest); } catch (_) { /* resta com'è */ }
    return normalizeCode(rest);
  }

  // L'indirizzo arriva fra gli argomenti del processo (su Windows e Linux:
  // primo avvio e `second-instance`). La posizione NON è fissa — in sviluppo
  // il secondo argomento è `.`, nei test `.` è l'ultimo — quindi si cerca il
  // prefisso, scandendo tutto.
  function filoUrlFromArgv(argv) {
    for (const a of (Array.isArray(argv) ? argv : [])) {
      const s = String(a == null ? '' : a).trim();
      if (/^filo:\/\//i.test(s)) return s;
    }
    return null;
  }

  // Un invito come lo manda il server: { code, link, used, max, uses, revoked }.
  // `used` è QUANTI sono entrati, non «sì o no»: un invito da tre posti con un
  // ingresso è ancora da dare. Un invito scritto prima degli inviti a più usi
  // ha `used` booleano e vale un posto solo.
  function inviteView(inv) {
    const src = inv || {};
    const rawMax = Math.floor(Number(src.max));
    const legacy = !Number.isFinite(rawMax) || rawMax < 1;
    const max = legacy ? 1 : rawMax;
    const uses = (Array.isArray(src.uses) ? src.uses : []).filter(Boolean);
    const counted = src.used === true ? 1 : Math.max(0, Math.floor(Number(src.used) || 0));
    const used = Math.min(max, Math.max(uses.length, counted));
    const code = formatCode(src.code);
    return {
      code,
      link: String(src.link || inviteLink(src.code) || ''),
      used, max, uses,
      left: Math.max(0, max - used),
      exhausted: used >= max,
      revoked: src.revoked === true,
    };
  }

  // Quanti sono entrati con questo invito, in parole.
  function inviteStateLine(v) {
    const view = v && v.max ? v : inviteView(v);
    if (view.revoked) return 'annullato';
    return `entrati ${view.used} su ${view.max}`;
  }

  // Le pagine che si rileggono dal server quando l'uso cambia (#2059): fuori vista (`inVista()` falso) un
  // avviso segna solo la vista vecchia, e `mostrata()` la rilegge subito. In vista una lettura alla volta, e fra due
  // partite per un avviso almeno `ogniMs`: gli avvisi arrivati in mezzo fanno UNA lettura dopo, che vede l'ultimo stato.
  const VISTA_OWNER_OGNI_MS = 60 * 1000;
  function rilettoreVista({ leggi, inVista = () => true, ogniMs = 0, now = () => Date.now(), timer = null } = {}) {
    const T = timer || { set: (fn, ms) => setTimeout(fn, ms), clear: (t) => clearTimeout(t) };
    let passo = Math.max(0, Number(ogniMs) || 0);
    let vecchia = false;
    let inVolo = false;
    let partita = -Infinity;
    let attesa = null;
    function ferma() { if (attesa) { T.clear(attesa); attesa = null; } }
    function prova(subito) {
      if (!vecchia || inVolo || !inVista()) return;
      const resta = subito ? 0 : partita + passo - now();
      if (resta > 0) {
        if (!attesa) attesa = T.set(() => { attesa = null; prova(false); }, resta);
        return;
      }
      ferma();
      vecchia = false;
      inVolo = true;
      partita = now();
      let p;
      try { p = Promise.resolve(leggi()); } catch (e) { p = Promise.reject(e); }
      p.catch(() => {}).then(() => { inVolo = false; prova(false); });
    }
    return {
      cambiato() { vecchia = true; prova(false); },
      mostrata() { prova(true); },
      // Per gli spec, che non aspettano un minuto.
      tempi({ ogniMs: ms } = {}) {
        if (!Number.isFinite(Number(ms)) || Number(ms) < 0) return;
        passo = Number(ms);
        ferma();
        prova(false);
      },
      vecchia: () => vecchia,
    };
  }

  // Si è appena entrati con un invito: la frase che lo dice, in home e nella pagina dell'uso. Dice che Filo è pronto,
  // mai una cifra (#3148 § 4.4).
  function entryNoticeText() {
    return 'L’invito ha funzionato: Filo è pronto.';
  }

  global.SN_WALLET = {
    isTettoRaggiunto, tettoRaggiuntoMessage, redeemMessage, redeemOkMessage, networkCapMessage, extractCode, REDEEM_MESSAGES,
    isKeyRefusalStatus, isKeyRefusal, isModerationBlock, keyRefusalOf, keyRefusalReason, ownKeyFallbackLine, ownKeyRefusalNote, keyTail, ownKeyBalanceLine,
    // Inviti e link d'invito (#651)
    CODE_ALPHABET, CODE_LEN, INVITE_LINK_BASE,
    normalizeCode, formatCode, inviteLink, codeFromInput, codesFromInput, CODE_TRIES, tooManyCodesMessage, inviteCodeFromLink,
    isInviteDeepLink, inviteCodeFromDeepLink, filoUrlFromArgv,
    inviteView, inviteStateLine, entryNoticeText,
    // Movimenti (#652)
    GRANT_LABELS, grantLabel,
    // Le cifre dette fuori dalla pagina Crediti (#816)
    formatCredits, PREMIO_ATTESA_MS, resolutionReward, premioInvio, premioInvioEsauritoTesto,
    // Il saldo della chat senza attese, e il conteggio locale che il riscatto sostituisce (#1353)
    SALDO_CHAT_VALIDO_MS, saldoPerChat, rilettoreSaldo, conteggioLocaleInVista,
    // Le pagine che si rileggono dal server ai movimenti di crediti, solo in vista (#2059)
    VISTA_OWNER_OGNI_MS, rilettoreVista,
    // Chi usa Filo e se il conto OpenRouter regge (#820)
    creditiDaUsd, usdDaCrediti, euroDaCrediti, euroDaUsd, contoOwner, allarmiDaDire,
    // Gli avvisi all'owner nella home (#855)
    AVVISO_OWNER, PAGINA_OWNER, SOGLIE_TETTO, INVITI_POCHI, avvisiOwner, avvisiOwnerPiano, applicaAvvisiOwner,
    // La riconciliazione col consumo che il router dichiara per chiave (#1520)
    MOTIVI_SCARTO, VIOLAZIONI_USO, motiviScarto, usiFuoriPolitica, consumoRouter,
    // Chi ha servito le ultime richieste dei crediti (#542)
    SERVITO_ULTIME, SERVITO_CAMPI, contaServito, chiHaServito,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
