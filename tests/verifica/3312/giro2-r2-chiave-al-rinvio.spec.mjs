// #3312, giro 2: un servizio (o la rete aziendale al suo posto) rimanda a un altro indirizzo. La chiave spedita al servizio
// non va anche là, né sulla rete diretta né su quella del computer.

import { test, expect } from '../../fixtures/electron.mjs';
import { createServer as createHttps } from 'node:https';
import { createServer as createHttp } from 'node:http';
import { connect } from 'node:net';
import { certificato } from '../../helpers/immagineFirmata.mjs';

const ascolta = (s) => new Promise((ok) => s.listen(0, '127.0.0.1', () => ok(s.address().port)));

for (const strada of ['diretta', 'sistema']) {
  test(`r2 la chiave non segue il rinvio a un altro indirizzo (rete ${strada})`, async ({ app }) => {
    const { der, privateKey } = certificato({ organizzazione: 'X', nomeComune: '127.0.0.1', usi: [] });
    const cert = `-----BEGIN CERTIFICATE-----\n${der.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`;
    const opz = { key: privateKey.export({ type: 'pkcs8', format: 'pem' }), cert };
    const arrivi = [];
    const altrove = createHttps(opz, (req, res) => { arrivi.push(req.headers.authorization || ''); res.end('{}'); });
    const portaAltrove = await ascolta(altrove);
    let chiave = '';
    const servizio = createHttps(opz, (req, res) => { chiave = req.headers.authorization; res.writeHead(302, { location: `https://127.0.0.1:${portaAltrove}/avviso` }); res.end(); });
    const porta = await ascolta(servizio);
    const proxy = createHttp();
    proxy.on('connect', (req, sock) => {
      const fuori = connect(Number(req.url.split(':')[1]), '127.0.0.1', () => { sock.write('HTTP/1.1 200 OK\r\n\r\n'); fuori.pipe(sock); sock.pipe(fuori); });
      for (const s of [fuori, sock]) s.on('error', () => { fuori.destroy(); sock.destroy(); });
    });
    const portaProxy = await ascolta(proxy);
    try {
      await app.evaluate(async ({ session }, { strada, portaProxy, url }) => {
        if (strada === 'sistema') {
          session.defaultSession.setCertificateVerifyProc((_, cb) => cb(0));
          await session.defaultSession.setProxy({ proxyRules: `https=127.0.0.1:${portaProxy}`, proxyBypassRules: '<-loopback>' });
        } else process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
        await fetch(url, { headers: { Authorization: 'Bearer chiave' } }).catch(() => {});
      }, { strada, portaProxy, url: `https://127.0.0.1:${porta}/` });
      expect(chiave).toBe('Bearer chiave');
      expect(arrivi.filter(Boolean)).toEqual([]);
    } finally { for (const s of [altrove, servizio, proxy]) { s.closeAllConnections(); s.close(); } }
  });
}
