// GET "SSRF-safe" per le richieste che il main fa verso indirizzi scelti da una pagina: solo http/https, niente
// loopback, link-local, reti private o multicast, a ogni redirect. Il nome si risolve una volta sola e la connessione va
// all'indirizzo controllato: perciò node:http e non fetch, che richiederebbe al DNS. Prove: tests/unit/safeFetch.test.mjs.

const dns = require('node:dns').promises;
const net = require('node:net');
const http = require('node:http');
const https = require('node:https');
const zlib = require('node:zlib');
const { Readable, pipeline } = require('node:stream');
const IndirizziIp = globalThis.SN_INDIRIZZI_IP || (require('../../shared/indirizziIp.js'), globalThis.SN_INDIRIZZI_IP);

function isPrivateIPv4(ip) {
  const p = ip.split('.').map(Number);
  if (p.length !== 4 || p.some((n) => Number.isNaN(n))) return true; // ignoto → tratta come non sicuro
  const [a, b] = p;
  if (a === 0) return true;                     // "this host"
  if (a === 10) return true;                    // 10/8 privata
  if (a === 127) return true;                   // loopback
  if (a === 169 && b === 254) return true;      // link-local
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16/12 privata
  if (a === 192 && b === 168) return true;      // 192.168/16 privata
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64/10 CGNAT
  if (a >= 224) return true;                    // multicast/riservati
  return false;
}

function isPrivateIPv6(ip) {
  const g = IndirizziIp.gruppiIpv6(ip);
  if (!g) return true; // ignoto → tratta come non sicuro
  const v4 = IndirizziIp.ipv4Dentro(g);
  return v4 ? isPrivateIPv4(v4.ip) : IndirizziIp.reteIpv6(g) !== '';
}

function isPrivateAddr(ip) {
  if (net.isIPv4(ip)) return isPrivateIPv4(ip);
  if (net.isIPv6(ip)) return isPrivateIPv6(ip);
  return true; // non riconosciuto → non sicuro
}

// Gli indirizzi di un host, chiesti al DNS una volta sola, e se è di casa. Senza `lan` un host di casa lancia.
async function risolviHost(hostname, { lan = false } = {}) {
  // URL.hostname tiene le quadre di un IPv6: senza toglierle finirebbe al DNS invece che alla classificazione.
  const nudo = String(hostname || '').replace(/^\[(.*)\]$/, '$1').toLowerCase();
  if (!nudo) throw new Error('bad-url');
  const famiglia = net.isIP(nudo);
  const nomeDiCasa = !famiglia && (nudo === 'localhost' || nudo.endsWith('.localhost') || nudo.endsWith('.local'));
  if (nomeDiCasa && !lan) throw new Error('blocked-private-address');
  const records = famiglia ? [{ address: nudo, family: famiglia }] : await dns.lookup(nudo, { all: true });
  if (!records.length) throw new Error('dns-empty');
  const diCasa = nomeDiCasa || records.some((r) => isPrivateAddr(r.address));
  if (diCasa && !lan) throw new Error('blocked-private-address');
  return { records, diCasa };
}

// Per chi poi non si collega da qui: le richieste nella sessione di una scheda (perContoDellaScheda.js) e la vista
// nascosta (paginaResa.js) fanno risolvere il nome di nuovo a Chromium, e lì fra il controllo e la connessione il DNS può
// cambiare risposta. Il limite resta.
async function assertPublicHost(hostname) {
  await risolviHost(hostname);
}

// La `lookup` di una connessione: risponde coi record già controllati e non richiede niente al DNS.
function lookupLegata(records) {
  return (_host, opzioni, fatto) => {
    const cb = typeof opzioni === 'function' ? opzioni : fatto;
    const o = typeof opzioni === 'function' ? {} : (typeof opzioni === 'number' ? { family: opzioni } : opzioni || {});
    const famiglia = Number(String(o.family || 0).replace('IPv', ''));
    const buoni = records.filter((r) => !famiglia || r.family === famiglia).map(({ address, family }) => ({ address, family }));
    process.nextTick(() => {
      if (!buoni.length) cb(Object.assign(new Error('getaddrinfo ENOTFOUND'), { code: 'ENOTFOUND' }));
      else if (o.all) cb(null, buoni);
      else cb(null, buoni[0].address, buoni[0].family);
    });
  };
}

// Le porte di altri servizi (posta, ssh, stampa…) che fetch rifiuta per norma e node:http no: una pagina sceglie
// l'indirizzo, e con lui la porta. Elenco: fetch.spec.whatwg.org/#port-blocking.
const PORTE_VIETATE = new Set([1, 7, 9, 11, 13, 15, 17, 19, 20, 21, 22, 23, 25, 37, 42, 43, 53, 69, 77, 79, 87, 95, 101, 102,
  103, 104, 109, 110, 111, 113, 115, 117, 119, 123, 135, 137, 139, 143, 161, 179, 389, 427, 465, 512, 513, 514, 515, 526, 530,
  531, 532, 540, 548, 554, 556, 563, 587, 601, 636, 989, 990, 993, 995, 1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061,
  6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080]);
// Un socket muto si chiude da sé, anche quando chi ha chiesto non ne legge il corpo.
const SILENZIO_MS = 300_000;

const interruzione = (signal) => signal.reason || new DOMException('This operation was aborted', 'AbortError');

function conSegnale(promessa, signal) {
  if (!signal) return promessa;
  if (signal.aborted) { promessa.catch(() => {}); return Promise.reject(interruzione(signal)); }
  return new Promise((ok, no) => {
    const via = () => no(interruzione(signal));
    signal.addEventListener('abort', via, { once: true });
    promessa.then(ok, no).finally(() => signal.removeEventListener('abort', via));
  });
}

// Un sito compresso a metà o senza chiusura si legge fin dove arriva, come fa fetch.
function decompressori(codifica) {
  const out = [];
  const morbido = { flush: zlib.constants.Z_SYNC_FLUSH, finishFlush: zlib.constants.Z_SYNC_FLUSH };
  for (const c of String(codifica || '').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean).reverse()) {
    if (c === 'gzip' || c === 'x-gzip') out.push(zlib.createGunzip(morbido));
    else if (c === 'deflate') out.push(zlib.createInflate(morbido));
    else if (c === 'br') {
      const f = zlib.constants.BROTLI_OPERATION_FLUSH;
      out.push(zlib.createBrotliDecompress({ flush: f, finishFlush: f }));
    } else if (c !== 'identity') return [];
  }
  return out;
}

// La risposta di node:http nella forma che i chiamanti leggono da fetch.
function comeResponse(msg, url, metodo) {
  const headers = new Headers();
  for (let i = 0; i < msg.rawHeaders.length; i += 2) {
    try { headers.append(msg.rawHeaders[i], msg.rawHeaders[i + 1]); } catch (_) {}
  }
  const stato = msg.statusCode;
  let corpo = null;
  if (metodo === 'HEAD' || [204, 205, 304].includes(stato)) msg.resume();
  else {
    // «aborted» di Node è una connessione caduta: letto da chi classifica gli errori sembrerebbe un arresto dell'utente.
    msg.on('error', (e) => { if (e && e.message === 'aborted') e.message = 'terminated'; });
    const passi = decompressori(headers.get('content-encoding'));
    const ultimo = passi.length ? pipeline([msg, ...passi], () => {}) : msg;
    corpo = Readable.toWeb(ultimo, { strategy: new ByteLengthQueuingStrategy({ highWaterMark: 65536 }) });
  }
  // Response rifiuta gli stati fuori da 200-599, e un sito può rispondere 999.
  const valido = stato >= 200 && stato <= 599;
  const res = new Response(corpo, { status: valido ? stato : 200, headers });
  if (!valido) {
    Object.defineProperty(res, 'status', { value: stato });
    Object.defineProperty(res, 'ok', { value: false });
  }
  Object.defineProperty(res, 'url', { value: url });
  return res;
}

// Una richiesta sola, senza seguire i redirect, verso i record di `lookup`. Niente agente: un socket riusato porterebbe
// a un indirizzo che questa richiesta non ha controllato.
function trasporto(url, { method = 'GET', body, headers, signal, lookup } = {}) {
  return new Promise((ok, no) => {
    if (signal && signal.aborted) { no(interruzione(signal)); return; }
    const u = new URL(url);
    if (PORTE_VIETATE.has(Number(u.port))) { no(new Error('blocked-port')); return; }
    u.username = '';
    u.password = '';
    u.hash = '';
    const h = new Headers(headers || {});
    for (const [nome, valore] of [['accept', '*/*'], ['accept-language', '*'], ['user-agent', 'node'], ['accept-encoding', 'gzip, br']]) {
      if (!h.has(nome)) h.set(nome, valore);
    }
    const dati = body == null ? null : Buffer.from(body);
    if (dati) {
      h.set('content-length', String(dati.length));
      if (typeof body === 'string' && !h.has('content-type')) h.set('content-type', 'text/plain;charset=UTF-8');
    }
    const req = (u.protocol === 'https:' ? https : http).request(u, { method, headers: Object.fromEntries(h), lookup, agent: false });
    let risposta = null; // chiudendo la richiesta, a chi legge il corpo il motivo non arriverebbe
    const chiudi = (motivo) => (risposta || req).destroy(motivo);
    const ferma = () => chiudi(interruzione(signal));
    if (signal) signal.addEventListener('abort', ferma, { once: true });
    req.setTimeout(SILENZIO_MS, () => chiudi(Object.assign(new Error('connection timeout'), { code: 'ETIMEDOUT' })));
    req.on('error', no);
    req.on('close', () => {
      if (signal) signal.removeEventListener('abort', ferma);
      no(Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' }));
    });
    req.on('response', (msg) => {
      risposta = msg;
      try { ok(comeResponse(msg, u.href, method)); } catch (e) { req.destroy(); no(e); }
    });
    req.end(dati || undefined);
  });
}

// Le prove sostituiscono il trasporto; chi apre Filo per una prova gli chiude la rete (test-servizi-chiusi.js).
const _dip = { trasporto };

// GET con validazione anti-SSRF; ritorna la Response come fetch e lancia su schema, host privato o troppi redirect.
// `redirectAmmesso(partenza, prossimo)` (due URL) può rifiutare un redirect: 'blocked-redirect'.
// `lanSeGiaDiPartenza`: un host di partenza GIÀ privato (l'utente è su una pagina della sua rete) si legge, ma solo in
// https e restando sulla sua origine: il certificato lega il nome al servizio, così un nome pubblico che il DNS di un
// sito ostile punta sul router non passa, e un redirect non porta altrove nella rete di casa.
// `method`/`body`: un POST (#3018, il lettore per app di YouTube); dopo un redirect si prosegue in GET, come il browser.
async function safeFetch(rawUrl, { signal, maxRedirects = 5, headers, redirectAmmesso, lanSeGiaDiPartenza = false, method = 'GET', body } = {}) {
  let current = String(rawUrl || '');
  let metodo = method === 'POST' ? 'POST' : 'GET';
  let partenza = null;
  let origineLan = null;
  let records = null;
  for (let i = 0; i <= maxRedirects; i++) {
    let u;
    try { u = new URL(current); } catch (_) { throw new Error('bad-url'); }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('blocked-scheme');
    if (!partenza) partenza = u;
    if (origineLan) {
      if (u.origin !== origineLan) throw new Error('blocked-private-address');
    } else {
      const lan = i === 0 && lanSeGiaDiPartenza && u.protocol === 'https:';
      const host = await conSegnale(risolviHost(u.hostname, { lan }), signal);
      records = host.records;
      if (host.diCasa) origineLan = u.origin;
    }
    const res = await _dip.trasporto(u.href, { method: metodo, ...(metodo === 'POST' ? { body } : {}), signal, headers, lookup: lookupLegata(records) });
    const loc = (res.status >= 300 && res.status < 400) ? res.headers.get('location') : null;
    if (loc) {
      try { res.body?.cancel?.(); } catch (_) {}
      let prossimo;
      try { prossimo = new URL(loc, current); } catch (_) { throw new Error('bad-url'); }
      if (typeof redirectAmmesso === 'function' && !redirectAmmesso(partenza, prossimo)) throw new Error('blocked-redirect');
      current = prossimo.href; // rivalidato al giro dopo
      metodo = 'GET';
      continue;
    }
    return res;
  }
  throw new Error('too-many-redirects');
}

// Il corpo come testo, fermandosi a `maxByte`: r.text() leggerebbe tutto quello che il sito decide di mandare.
// `sorveglianza` (scaricoSorvegliato.js): la lettura si ferma col suo segnale anche se il corpo tace.
async function leggiTesto(res, maxByte, { sorveglianza = null } = {}) {
  const reader = res && res.body && typeof res.body.getReader === 'function' ? res.body.getReader() : null;
  if (!reader) return { testo: '', tagliato: false };
  const dec = new TextDecoder('utf-8', { fatal: false });
  let testo = '';
  let letti = 0;
  let tagliato = false;
  try {
    for (;;) {
      const { done, value } = await (sorveglianza ? sorveglianza.entro(reader.read()) : reader.read());
      if (sorveglianza) sorveglianza.vivo();
      if (done) break;
      const resto = maxByte - letti;
      if (value.byteLength > resto) {
        testo += dec.decode(value.subarray(0, resto), { stream: true });
        tagliato = true;
        break;
      }
      letti += value.byteLength;
      testo += dec.decode(value, { stream: true });
    }
    // Tagliato, un carattere a metà del taglio si lascia cadere invece di diventare un simbolo sostitutivo.
    if (!tagliato) testo += dec.decode();
  } finally {
    Promise.resolve().then(() => reader.cancel()).catch(() => {});
  }
  return { testo, tagliato };
}

module.exports = { safeFetch, leggiTesto, conSegnale, isPrivateAddr, assertPublicHost, _dip };
