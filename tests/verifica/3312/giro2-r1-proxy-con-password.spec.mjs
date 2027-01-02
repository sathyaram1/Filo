// #3312, giro 2: un proxy del computer che vuole una password risponde 407 al posto del servizio. Non è la risposta del
// modello: dove la rete diretta va la chat risponde, dove non va dice che è la rete.

import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

const ascolta = (s) => new Promise((ok) => s.listen(0, '127.0.0.1', () => ok(s.address().port)));

async function router() {
  const server = createServer((req, res) => {
    let corpo = '';
    req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      const json = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
      if (/\/endpoints$/.test(req.url)) return json({ data: { endpoints: [{ provider_name: 'DeepInfra', tag: 'deepinfra', supported_parameters: ['tools', 'reasoning', 'max_tokens'] }] } });
      if (!req.url.endsWith('/chat/completions')) return json({ data: [] });
      if (!JSON.parse(corpo).stream) return json({ provider: 'DeepInfra', choices: [{ message: { content: '{}' } }], usage: {} });
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write(`data: ${JSON.stringify({ provider: 'DeepInfra', choices: [{ delta: { content: 'Ecco fatto.' } }] })}\n\n`);
      return res.end('data: [DONE]\n\n');
    });
  });
  const proxy = createServer((_, res) => { res.writeHead(502); res.end(); });
  let chiesti = 0;
  proxy.on('connect', (_req, sock) => {
    chiesti += 1;
    sock.on('error', () => {});
    sock.end('HTTP/1.1 407 Proxy Authentication Required\r\nProxy-Authenticate: Basic realm="ufficio"\r\nContent-Length: 0\r\n\r\n');
  });
  return {
    base: `http://127.0.0.1:${await ascolta(server)}`, portaProxy: await ascolta(proxy), chiesti: () => chiesti,
    chiudi: () => { for (const s of [server, proxy]) { s.closeAllConnections(); s.close(); } },
  };
}

for (const diretta of [true, false]) {
  test(`r1 il proxy vuole una password e la rete diretta ${diretta ? 'va: la chat risponde' : 'non va: la chat dice che è la rete'}`, async ({ app, openTab }) => {
    const r = await router();
    try {
      await app.evaluate(async ({ session }, { portaProxy, base, diretta }) => {
        const C = globalThis.SN_CONST;
        const { conLeDueReti } = process.mainModule.require(`${process.cwd()}/src/main/services/reteDiSistema`);
        const vero = globalThis.fetch;
        globalThis.fetch = conLeDueReti((url, init) => (diretta
          ? vero(String(url).replace(/^https:\/\/openrouter\.ai/, base), init)
          : Promise.reject(new TypeError('fetch failed', { cause: Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }) }))));
        await session.defaultSession.setProxy({ proxyRules: `https=127.0.0.1:${portaProxy}` });
        await globalThis.SN_STORAGE.updateSettings({
          useDefaultModels: false, openWeightsOnly: false, apiKeys: { openrouter: 'k-test' },
          modelRegistry: globalThis.SN_TEST_MODELS.registry,
          models: { ...globalThis.SN_TEST_MODELS.models, [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
        });
        globalThis.SN_PROVIDER_OPENROUTER.forgetModelHosts();
      }, { portaProxy: r.portaProxy, base: r.base, diretta });
      const home = await openTab('filo://newtab/');
      await home.locator('#input').fill('ciao');
      await home.locator('#sendBtn').click();
      await expect(home.locator('.dash-bubble-filo').last()).toContainText(diretta ? 'Ecco fatto.' : /rete|connessione|internet|proxy/i, { timeout: 30_000 });
      expect(r.chiesti()).toBeGreaterThan(0);
    } finally { r.chiudi(); }
  });
}
