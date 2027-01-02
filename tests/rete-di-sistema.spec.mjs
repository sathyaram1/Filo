// #3312 — le chiamate di Filo passano dove passa il browser: un certificato che conosce solo il sistema (antivirus), un
// proxy del computer come sola uscita (rete aziendale). Regola in src/main/services/reteDiSistema.js.

import { test, expect } from './fixtures/electron.mjs';
import { createServer as createHttps } from 'node:https';
import { createServer as createHttp } from 'node:http';
import { connect } from 'node:net';
import { certificato } from './helpers/immagineFirmata.mjs';

const ascolta = (s) => new Promise((ok) => s.listen(0, '127.0.0.1', () => ok(s.address().port)));

// Il server dietro la rete che ispeziona, e il proxy che ci porta qualunque nome.
async function reteAziendale() {
  const { der, privateKey } = certificato({ organizzazione: 'Antivirus di prova', nomeComune: '127.0.0.1', usi: [] });
  const cert = `-----BEGIN CERTIFICATE-----\n${der.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`;
  const richieste = [];
  const server = createHttps({ key: privateKey.export({ type: 'pkcs8', format: 'pem' }), cert }, (req, res) => {
    let corpo = '';
    req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      const r = { metodo: req.method, via: req.url, corpo, auth: req.headers.authorization || '', cookie: req.headers.cookie || '', chiusa: false };
      richieste.push(r);
      res.on('close', () => { r.chiusa = !res.writableEnded; });
      if (req.url === '/appesa') { res.writeHead(200); res.write('inizio'); return; }
      if (req.url === '/rotta') { res.writeHead(200); res.write('inizio'); setTimeout(() => req.socket.destroy(), 300); return; }
      if (!req.url.endsWith('/chat/completions')) { res.end(JSON.stringify({ data: [{ id: 'alfa/uno', name: 'Uno' }] })); return; }
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const pezzo = (t) => res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: t } }] })}\n\n`);
      pezzo('Ciao ');
      setTimeout(() => { pezzo('mondo'); res.end('data: [DONE]\n\n'); }, 600);
    });
  });
  const porta = await ascolta(server);
  const passati = [];
  const proxy = createHttp((_, res) => { res.writeHead(502); res.end(); });
  proxy.on('connect', (req, sock) => {
    passati.push(req.url);
    const fuori = connect(porta, '127.0.0.1', () => { sock.write('HTTP/1.1 200 OK\r\n\r\n'); fuori.pipe(sock); sock.pipe(fuori); });
    for (const s of [fuori, sock]) s.on('error', () => { fuori.destroy(); sock.destroy(); });
  });
  const portaProxy = await ascolta(proxy);
  return {
    url: (p) => `https://127.0.0.1:${porta}${p}`, richieste, passati, portaProxy,
    chiudi: () => { server.closeAllConnections(); server.close(); proxy.closeAllConnections(); proxy.close(); },
  };
}

// Il certificato è fra quelli del computer: il browser lo accetta, Node non lo sa.
const fidatoDalSistema = (app) => app.evaluate(({ session }) => session.defaultSession.setCertificateVerifyProc((_, cb) => cb(0)));

test('un certificato che conosce solo il computer: la chiamata arriva, una volta, senza i cookie del browser', async ({ app }) => {
  const rete = await reteAziendale();
  try {
    await fidatoDalSistema(app);
    const esito = await app.evaluate(async ({ session }, { scrivi, appesa, rotta }) => {
      await session.defaultSession.cookies.set({ url: scrivi, name: 'sessione', value: 'del-browser', secure: true });
      const r = await fetch(scrivi, { method: 'POST', headers: { Authorization: 'Bearer chiave', 'Content-Type': 'application/json' }, body: '{"a":1}' });
      const testo = await r.text();
      const scaduta = await fetch(appesa, { signal: AbortSignal.timeout(1500) }).then((x) => x.text()).then(() => 'finita', (e) => e.name);
      const caduta = await fetch(rotta).then((x) => x.text())
        .then(() => 'finita', (e) => (globalThis.SN_CHAT_ERRORS.isTransientNetwork(e) ? 'rete' : String(e && e.message)));
      return { stato: r.status, testo, scaduta, caduta };
    }, { scrivi: rete.url('/scrivi'), appesa: rete.url('/appesa'), rotta: rete.url('/rotta') });
    expect(esito).toMatchObject({ stato: 200, testo: expect.stringContaining('alfa/uno') });
    expect(rete.richieste.filter((r) => r.via === '/scrivi')).toEqual([
      expect.objectContaining({ metodo: 'POST', corpo: '{"a":1}', auth: 'Bearer chiave', cookie: '' }),
    ]);
    expect(esito.scaduta).toBe('TimeoutError');
    expect(esito.caduta).toBe('rete');
    await expect.poll(() => rete.richieste.find((r) => r.via === '/appesa')?.chiusa).toBe(true);
  } finally { rete.chiudi(); }
});

test('il proxy del computer è la sola uscita: la risposta del modello arriva a pezzi, e la strada diretta non si aspetta', async ({ app }) => {
  const rete = await reteAziendale();
  try {
    await fidatoDalSistema(app);
    const esito = await app.evaluate(async ({ session }, porta) => {
      await session.defaultSession.setProxy({ proxyRules: `https=127.0.0.1:${porta}` });
      const P = globalThis.SN_PROVIDER_OPENROUTER;
      const inizio = Date.now();
      const pezzi = [];
      const r = await P.streamComplete({
        apiKey: 'sk-finta', model: 'deepseek/deepseek-v4-flash', messages: [{ role: 'user', content: 'ciao' }],
        onDelta: (t) => pezzi.push({ t, ms: Date.now() - inizio }),
      });
      return { testo: r.text, pezzi, modelli: (await P.listModels('sk-finta')).map((m) => m.id) };
    }, rete.portaProxy);
    expect(esito.testo).toBe('Ciao mondo');
    expect(esito.modelli).toEqual(['alfa/uno']);
    expect(esito.pezzi[1].ms - esito.pezzi[0].ms).toBeGreaterThan(300);
    expect(esito.pezzi[0].ms).toBeLessThan(5000);
    expect(rete.passati).toContain('openrouter.ai:443');
    expect(rete.richieste.filter((r) => r.metodo === 'POST')).toHaveLength(1);
  } finally {
    await app.evaluate(({ session }) => session.defaultSession.setProxy({ mode: 'system' })).catch(() => {});
    rete.chiudi();
  }
});
