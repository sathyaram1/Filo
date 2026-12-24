// Unit test per src/main/services/safe-fetch.js — la classificazione degli
// indirizzi privati/loopback/link-local che protegge fetch_link_meta dall'SSRF.
// Logica pura (niente rete, niente Electron): asserisce che gli indirizzi
// interni siano riconosciuti come NON pubblici e quelli pubblici come tali.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import dns from 'node:dns';
import http from 'node:http';
import net from 'node:net';
import zlib from 'node:zlib';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const { isPrivateAddr, assertPublicHost, safeFetch, leggiTesto, _dip } = require(
  join(__dirname, '..', '..', 'src', 'main', 'services', 'safe-fetch.js'),
);

async function conTrasporto(finto, fn) {
  const vero = _dip.trasporto;
  _dip.trasporto = finto;
  try { return await fn(vero); } finally { _dip.trasporto = vero; }
}

// Un DNS finto: risponde con `risposte` una dopo l'altra (l'ultima resta), e conta le domande.
async function conDns(risposte, fn) {
  const vero = dns.promises.lookup;
  const veraDiNet = dns.lookup;
  const domande = [];
  const rispondi = (nome) => {
    domande.push(nome);
    return risposte[Math.min(domande.length, risposte.length) - 1].map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));
  };
  dns.promises.lookup = async (nome) => rispondi(nome);
  // Quella che una connessione usa da sé, se nessuno le dà i record: senza, una seconda domanda non si vedrebbe.
  dns.lookup = (nome, opzioni, fatto) => {
    if (net.isIP(nome)) { veraDiNet(nome, opzioni, fatto); return; }
    const r = rispondi(nome);
    process.nextTick(() => (opzioni && opzioni.all ? fatto(null, r) : fatto(null, r[0].address, r[0].family)));
  };
  try { return await fn(domande); } finally { dns.promises.lookup = vero; dns.lookup = veraDiNet; }
}

async function conServer(gestore, fn) {
  const arrivate = [];
  const server = http.createServer((req, res) => { arrivate.push(req.url); gestore(req, res); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try { return await fn(server.address().port, arrivate); } finally { server.closeAllConnections(); server.close(); }
}

const hostnameDi = (ip) => new URL(`http://[${ip}]/`).hostname;

test('isPrivateAddr riconosce loopback/privati/link-local come non pubblici', () => {
  for (const ip of [
    '127.0.0.1', '127.1.2.3', '10.0.0.1', '10.255.255.255',
    '172.16.0.1', '172.31.255.1', '192.168.1.1', '169.254.169.254',
    '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', 'fe80::1', 'fc00::1',
    'fd12::3', '::ffff:127.0.0.1', '::ffff:10.0.0.1',
  ]) {
    assert.equal(isPrivateAddr(ip), true, `${ip} dovrebbe essere privato`);
  }
});

test('isPrivateAddr lascia passare gli indirizzi pubblici', () => {
  for (const ip of ['8.8.8.8', '1.1.1.1', '172.15.0.1', '172.32.0.1',
    '192.167.0.1', '93.184.216.34', '2606:2800:220:1:248:1893:25c8:1946']) {
    assert.equal(isPrivateAddr(ip), false, `${ip} dovrebbe essere pubblico`);
  }
});

test('assertPublicHost blocca localhost e IP privati letterali', async () => {
  await assert.rejects(() => assertPublicHost('localhost'));
  await assert.rejects(() => assertPublicHost('foo.localhost'));
  await assert.rejects(() => assertPublicHost('printer.local'));
  await assert.rejects(() => assertPublicHost('127.0.0.1'));
  await assert.rejects(() => assertPublicHost('169.254.169.254'));
  // URL.hostname di un IPv6 ha le quadre: è un indirizzo da classificare, non un nome da chiedere al DNS.
  await assert.rejects(() => assertPublicHost(new URL('http://[::1]/').hostname), /blocked-private-address/);
  await assert.rejects(() => assertPublicHost('[fd00::1]'), /blocked-private-address/);
});

test('safeFetch rifiuta schemi non http/https', async () => {
  await assert.rejects(() => safeFetch('file:///etc/passwd'), /blocked-scheme/);
  await assert.rejects(() => safeFetch('ftp://example.com/x'), /blocked-scheme/);
  await assert.rejects(() => safeFetch('not a url'), /bad-url/);
});

test('safeFetch in POST manda il corpo, e dopo un redirect prosegue in GET senza (#3018)', async () => {
  const viste = [];
  await conTrasporto(async (url, o) => {
    viste.push({ url, method: o.method, body: o.body });
    return viste.length === 1
      ? new Response(null, { status: 302, headers: { location: '/dopo' } })
      : new Response('ok', { status: 200 });
  }, async () => {
    const res = await safeFetch('http://93.184.216.34/prima', { method: 'POST', body: '{"a":1}' });
    assert.equal(res.status, 200);
  });
  assert.deepEqual(viste, [
    { url: 'http://93.184.216.34/prima', method: 'POST', body: '{"a":1}' },
    { url: 'http://93.184.216.34/dopo', method: 'GET', body: undefined },
  ]);
});

test('safeFetch rifiuta destinazioni private prima di connettersi', async () => {
  await assert.rejects(() => safeFetch('http://127.0.0.1:8080/'), /blocked-private-address/);
  await assert.rejects(() => safeFetch('http://169.254.169.254/latest/meta-data/'), /blocked-private-address/);
  await assert.rejects(() => safeFetch('http://localhost/'), /blocked-private-address/);
});

// new URL() riscrive in esadecimale l'IPv4 dentro un IPv6: si prova la forma che arriva davvero.
test('un IPv6 di casa si riconosce in ogni forma, come lo riscrive URL (#1528)', async () => {
  for (const ip of ['::ffff:127.0.0.1', '::ffff:192.168.1.1', '::127.0.0.1', '::192.168.1.1', '::', '::1', 'fe80::1', 'fe90::1',
    'febf::1', 'fec0::1', 'feff::1', 'fc00::1', 'fdff::1', 'ff02::1', '64:ff9b::7f00:1', '64:ff9b::192.168.1.1', '2002:7f00:1::',
    '2002:c0a8:101::1', '0:0:0:0:0:ffff:a00:1']) {
    await assert.rejects(() => assertPublicHost(hostnameDi(ip)), /^Error: blocked-private-address$/, ip);
  }
  for (const ip of ['2606:2800:220:1:248:1893:25c8:1946', '2001:4860:4860::8888', '::ffff:8.8.8.8', '64:ff9b::8.8.8.8',
    '2002:808:808::1', 'fe00::1']) {
    await assertPublicHost(hostnameDi(ip));
  }
});

test('un nome che il DNS porta su un IPv6 con dentro un IPv4 di casa si rifiuta', async () => {
  await conDns([['93.184.216.34', '::ffff:c0a8:101']], async () => {
    await assert.rejects(() => assertPublicHost('sito.example'), /blocked-private-address/);
  });
});

test('un redirect verso un IPv4 di casa scritto come IPv6 si ferma prima di partire', async () => {
  for (const dove of ['http://[::ffff:127.0.0.1]:8080/', 'http://[64:ff9b::7f00:1]/', 'http://[fe90::1]/']) {
    let partite = 0;
    await conTrasporto(async () => { partite += 1; return new Response(null, { status: 302, headers: { location: dove } }); }, async () => {
      await assert.rejects(() => safeFetch('http://93.184.216.34/'), /blocked-private-address/, dove);
    });
    assert.equal(partite, 1, dove);
  }
});

test('la connessione riceve i record già controllati e il DNS non si richiede, a ogni redirect (#3784)', async () => {
  await conDns([['93.184.216.34', '2606:2800:220:1::1'], ['127.0.0.1']], async (domande) => {
    let lookup = null;
    await conTrasporto(async (_u, o) => { lookup = o.lookup; return new Response('ok'); }, async () => { await safeFetch('http://sito.example/'); });
    const chiedi = (opzioni) => new Promise((ok, no) => lookup('sito.example', opzioni, (e, a, f) => (e ? no(e) : ok(f === undefined ? a : [a, f]))));
    assert.deepEqual(await chiedi({ all: true }), [{ address: '93.184.216.34', family: 4 }, { address: '2606:2800:220:1::1', family: 6 }]);
    assert.deepEqual(await chiedi({ family: 6 }), ['2606:2800:220:1::1', 6]);
    assert.deepEqual(await chiedi({}), ['93.184.216.34', 4]);
    assert.deepEqual(domande, ['sito.example']);
  });
  // Il secondo passo richiede il nome e trova casa: si ferma lì.
  await conDns([['93.184.216.34'], ['127.0.0.1']], async (domande) => {
    let partite = 0;
    await conTrasporto(async () => { partite += 1; return new Response(null, { status: 302, headers: { location: '/dopo' } }); }, async () => {
      await assert.rejects(() => safeFetch('http://sito.example/'), /blocked-private-address/);
    });
    assert.equal(partite, 1);
    assert.equal(domande.length, 2);
  });
});

test('un DNS che cambia risposta dopo il controllo non porta al server di casa', async () => {
  await conServer((_req, res) => res.end('di casa'), async (porta, arrivate) => {
    await conDns([['192.0.2.1'], ['127.0.0.1']], async (domande) => {
      await assert.rejects(() => safeFetch(`http://sito.example:${porta}/`, { signal: AbortSignal.timeout(400) }));
      assert.deepEqual(domande, ['sito.example']);
    });
    assert.deepEqual(arrivate, []);
  });
});

test('una pagina di casa in https si legge con una domanda sola, e un redirect altrove no', async () => {
  await conDns([['192.168.1.10'], ['127.0.0.1']], async (domande) => {
    const viste = [];
    await conTrasporto(async (u, o) => {
      viste.push([u, await new Promise((ok) => o.lookup('nas.example', { all: true }, (_e, r) => ok(r.map((x) => x.address))))]);
      return viste.length === 1 ? new Response(null, { status: 302, headers: { location: '/b' } }) : new Response(null, { status: 302, headers: { location: 'https://altro.example/' } });
    }, async () => {
      await assert.rejects(() => safeFetch('https://nas.example/a', { lanSeGiaDiPartenza: true }), /blocked-private-address/);
    });
    assert.deepEqual(viste, [['https://nas.example/a', ['192.168.1.10']], ['https://nas.example/b', ['192.168.1.10']]]);
    assert.deepEqual(domande, ['nas.example']);
  });
});

// Il trasporto vero, contro un server di questa macchina: la forma che i chiamanti leggevano da fetch.
const verso = (porta, percorso, opzioni = {}) => _dip.trasporto(`http://sito.example:${porta}${percorso}`, {
  lookup: (_h, o, cb) => (o.all ? cb(null, [{ address: '127.0.0.1', family: 4 }]) : cb(null, '127.0.0.1', 4)), ...opzioni,
});

test('il trasporto dà la risposta come fetch: indirizzo, stato, intestazioni, corpo compresso, POST', async () => {
  const testo = 'perché no? '.repeat(5000);
  const ricevute = [];
  await conServer((req, res) => {
    let corpo = '';
    req.on('data', (d) => { corpo += d; });
    req.on('end', () => {
      ricevute.push({ metodo: req.method, corpo, host: req.headers.host, ua: req.headers['user-agent'] });
      if (req.url === '/gzip') { res.writeHead(200, { 'content-type': 'text/plain', 'content-encoding': 'gzip' }); res.end(zlib.gzipSync(testo)); return; }
      if (req.url === '/br') { res.writeHead(200, { 'content-encoding': 'br' }); res.end(zlib.brotliCompressSync(testo)); return; }
      if (req.url === '/999') { res.writeHead(999); res.end('no'); return; }
      if (req.url === '/204') { res.writeHead(204); res.end(); return; }
      res.end(corpo);
    });
  }, async (porta) => {
    const gzip = await verso(porta, '/gzip', { headers: { 'User-Agent': 'Filo' } });
    assert.equal(gzip.url, `http://sito.example:${porta}/gzip`);
    assert.equal(gzip.ok, true);
    assert.equal(gzip.headers.get('content-type'), 'text/plain');
    assert.deepEqual(await leggiTesto(gzip, 1e6), { testo, tagliato: false });
    assert.equal(ricevute[0].ua, 'Filo');
    assert.equal(ricevute[0].host, `sito.example:${porta}`);
    assert.equal(await (await verso(porta, '/br')).text(), testo);
    const strano = await verso(porta, '/999');
    assert.deepEqual([strano.status, strano.ok, await strano.text()], [999, false, 'no']);
    assert.equal((await verso(porta, '/204')).status, 204);
    assert.equal(await (await verso(porta, '/eco', { method: 'POST', body: 'però' })).text(), 'però');
  });
});

test('il trasporto si ferma col segnale, prima e durante il corpo, e una connessione caduta non sembra un arresto', async () => {
  await conServer((req, res) => {
    if (req.url === '/muto') return;
    if (req.url === '/cade') { res.writeHead(200, { 'content-length': '100' }); res.write('ab'); setTimeout(() => res.destroy(), 20); return; }
    res.write('primo');
  }, async (porta) => {
    const motivo = new Error('fermato');
    const prima = new AbortController();
    const muto = verso(porta, '/muto', { signal: prima.signal });
    setTimeout(() => prima.abort(motivo), 30);
    await assert.rejects(muto, /fermato/);

    const dopo = new AbortController();
    const lettore = (await verso(porta, '/lento', { signal: dopo.signal })).body.getReader();
    assert.equal(Buffer.from((await lettore.read()).value).toString(), 'primo');
    const resto = lettore.read();
    dopo.abort(motivo);
    await assert.rejects(resto, /fermato/);

    const caduta = await verso(porta, '/cade');
    await assert.rejects(() => caduta.text(), (e) => !/abort/i.test(`${e.name} ${e.message}`));
  });
});

test('le porte di altri servizi restano chiuse come con fetch', async () => {
  await assert.rejects(() => safeFetch('http://93.184.216.34:25/'), /blocked-port/);
});
