// #3312, giro 1: dal proxy del computer una caduta di rete si tratta come sulla rete diretta: la chat riprova da sola, e
// se cade ancora dice che è la rete.

import { test, expect } from '../../fixtures/electron.mjs';
import { createServer as createHttps } from 'node:https';
import { createServer as createHttp } from 'node:http';
import { connect } from 'node:net';
import { certificato } from '../../helpers/immagineFirmata.mjs';

const ascolta = (s) => new Promise((ok) => s.listen(0, '127.0.0.1', () => ok(s.address().port)));

// Un OpenRouter finto che lascia cadere le prime `cadute` risposte della chat (o tutte dopo il primo pezzo, `aMeta`).
async function router({ tls, cadute = 0, aMeta = false }) {
  const { der, privateKey } = certificato({ organizzazione: 'X', nomeComune: '127.0.0.1', usi: [] });
  const cert = `-----BEGIN CERTIFICATE-----\n${der.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`;
  const st = { turni: 0 };
  const gestisci = (req, res) => {
    let corpo = '';
    req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      const json = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
      if (/\/endpoints$/.test(req.url)) return json({ data: { endpoints: [{ provider_name: 'DeepInfra', tag: 'deepinfra', supported_parameters: ['tools', 'reasoning', 'max_tokens'] }] } });
      if (!req.url.endsWith('/chat/completions')) return json({ data: [] });
      const b = JSON.parse(corpo);
      if (!b.stream) return json({ provider: 'DeepInfra', choices: [{ message: { content: '{}' } }], usage: {} });
      st.turni += 1;
      if (st.turni <= cadute) { req.socket.destroy(); return undefined; }
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const pezzo = (t) => res.write(`data: ${JSON.stringify({ provider: 'DeepInfra', choices: [{ delta: { content: t } }] })}\n\n`);
      pezzo('Ecco fatto.');
      if (aMeta) { setTimeout(() => req.socket.destroy(), 400); return undefined; }
      return res.end('data: [DONE]\n\n');
    });
  };
  const server = tls ? createHttps({ key: privateKey.export({ type: 'pkcs8', format: 'pem' }), cert }, gestisci) : createHttp(gestisci);
  const porta = await ascolta(server);
  const proxy = createHttp((_, res) => { res.writeHead(502); res.end(); });
  proxy.on('connect', (req, sock) => {
    const fuori = connect(porta, '127.0.0.1', () => { sock.write('HTTP/1.1 200 OK\r\n\r\n'); fuori.pipe(sock); sock.pipe(fuori); });
    for (const s of [fuori, sock]) s.on('error', () => { fuori.destroy(); sock.destroy(); });
  });
  const portaProxy = await ascolta(proxy);
  return { st, portaProxy, base: `http://127.0.0.1:${porta}`, chiudi: () => { server.closeAllConnections(); server.close(); proxy.closeAllConnections(); proxy.close(); } };
}

async function prepara(app, r, strada) {
  await app.evaluate(async ({ session }, { strada, portaProxy, base }) => {
    const C = globalThis.SN_CONST;
    if (strada === 'proxy') {
      session.defaultSession.setCertificateVerifyProc((_, cb) => cb(0));
      await session.defaultSession.setProxy({ proxyRules: `https=127.0.0.1:${portaProxy}` });
    } else {
      const vero = globalThis.fetch;
      globalThis.fetch = (url, init) => vero(String(url).replace(/^https:\/\/openrouter\.ai/, base), init);
    }
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, openWeightsOnly: false, apiKeys: { openrouter: 'k-test' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      models: { ...globalThis.SN_TEST_MODELS.models, [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
    });
    globalThis.SN_PROVIDER_OPENROUTER.forgetModelHosts();
  }, { strada, portaProxy: r.portaProxy, base: r.base });
}

async function chiedi(openTab) {
  const home = await openTab('filo://newtab/');
  await expect(home.locator('#input')).toBeVisible({ timeout: 10_000 });
  await home.locator('#input').fill('ciao');
  await home.locator('#sendBtn').click();
  return home;
}

for (const strada of ['diretta', 'proxy']) {
  test(`r1 la prima risposta cade prima di cominciare: la chat riprova e risponde (strada ${strada})`, async ({ app, openTab }) => {
    const r = await router({ tls: strada === 'proxy', cadute: 1 });
    try {
      await prepara(app, r, strada);
      const home = await chiedi(openTab);
      await expect(home.locator('.dash-bubble-filo', { hasText: 'Ecco fatto.' })).toBeVisible({ timeout: 20_000 });
    } finally { r.chiudi(); }
  });

  test(`r1 la rete cade sempre: la chat dice che è la rete (strada ${strada})`, async ({ app, openTab }) => {
    const r = await router({ tls: strada === 'proxy', cadute: 99 });
    try {
      await prepara(app, r, strada);
      const home = await chiedi(openTab);
      await expect(home.locator('.dash-bubble-filo').last()).toContainText(/rete|connessione|internet/i, { timeout: 20_000 });
    } finally { await shot(app); r.chiudi(); }
  });
}
const shot = async () => {};
