// #2400 giro 2, r1: la pagina che Firefox usa per riconoscere una rete libera non risponde «success», ma un rimando
// fisso alla guida di Mozilla. Su una rete aperta senza pagina d'accesso Filo deve non aprire niente.
import { createRequire } from 'node:module';
import { test, expect } from '../../fixtures/electron.mjs';

const require = createRequire(import.meta.url);
const S = require('../../../src/main/services/wifiSistema.js');

// Il corpo vero di http://detectportal.firefox.com/canonical.html (la preferenza captivedetect.canonicalContent di
// Firefox), con la sua risposta 200 quando la rete esce libera.
const CORPO_VERO = '<meta http-equiv="refresh" content="0;url=https://support.mozilla.org/kb/captive-portal"/>';

test('r1 su una rete aperta e libera la prova della pagina d\'accesso non apre nessuna scheda', async () => {
  const net = { fetch: async (url) => {
    expect(url).toBe(S.PROVA_PORTALE);
    return { status: 200, headers: { get: () => null }, text: async () => CORPO_VERO };
  } };
  expect(await S.cercaPortale({ attesaMs: 0, net })).toBeNull();
});
