// Verifica #3018 giro 1: lo Short che dà la traccia web vuota e non ha il pannello. Nella scheda i sottotitoli arrivano dal
// lettore per app; chiesti alla chat col solo indirizzo (lettura dalla rete, senza scheda) devono arrivare lo stesso.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const T = require(join(ROOT, 'src', 'main', 'services', 'trascrizioneYoutube.js'));

const lettore = (tracce) => ({ playabilityStatus: { status: 'OK' }, captions: { playerCaptionsTracklistRenderer: { captionTracks: tracce } } });
const pagina = (r) => `<html><body><script>var ytInitialPlayerResponse = ${JSON.stringify(r)};</script>`
  + '<script>ytcfg.set({"INNERTUBE_API_KEY":"KEY123"});</script></body></html>';

test('r2 uno Short chiesto alla chat col solo indirizzo: i sottotitoli che la scheda ottiene arrivano anche dalla rete', async () => {
  const web = lettore([{ baseUrl: '/api/timedtext?v=x&lang=it&kind=asr&exp=xpe', languageCode: 'it', kind: 'asr' }]);
  const app = lettore([{ baseUrl: 'https://www.youtube.com/api/timedtext?v=x&lang=it&kind=asr&app=1', languageCode: 'it', kind: 'asr' }]);
  // La rete vera risponde a qualunque metodo: qui conta solo che la richiesta parta.
  const scaricaGet = async (url) => {
    if (url.includes('/watch?v=')) return { ok: true, stato: 200, testo: pagina(web) };
    if (url.includes('/youtubei/v1/player')) return { ok: true, stato: 200, testo: JSON.stringify(app) };
    if (url.includes('app=1')) return { ok: true, stato: 200, testo: '<transcript><text start="0.5">ciao dallo short</text></transcript>' };
    if (url.includes('/api/timedtext')) return { ok: true, stato: 200, testo: '' };
    return { ok: false, stato: 404, testo: '' };
  };
  const e = await T.dallaRete('https://www.youtube.com/shorts/r2shortABCD', scaricaGet);
  expect(e && e.stato).toBe('ok');
  expect(e.testo).toContain('ciao dallo short');
});
