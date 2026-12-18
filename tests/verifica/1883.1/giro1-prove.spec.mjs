// Verifica #1883.1, giro 1: il riquadro nipote entrato da un'opzione assegnata per posizione e preso per indice dalla
// pagina, con self[k][0] e frames[k][0] nella stessa riga. Su main ha il rumore della pagina.
import { test, expect } from '../../fixtures/electron.mjs';
import { guardiaAccesa } from '../../helpers/guardia.mjs';

async function setFpMode(openTab, mode) {
  const sec = await openTab('filo://security/');
  await sec.waitForSelector('input[name="fp-mode"]', { timeout: 8_000 });
  await sec.locator(`input[name="fp-mode"][value="${mode}"]`).check();
  await expect(sec.locator('#savedHint')).toHaveClass(/sn-show/, { timeout: 4_000 });
}

async function protettaPoiOff(openTab, testServer, probe) {
  const page = await testServer.openReady(openTab, '<title>V1883_ON</title><p>ok</p>');
  await page.waitForFunction(guardiaAccesa, null, { timeout: 8_000 });
  const on = await page.evaluate(probe);
  await setFpMode(openTab, 'off');
  await page.goto(testServer.html('<title>V1883_OFF</title><p>ok</p>'));
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8_000 });
  expect(await page.evaluate(guardiaAccesa)).toBe(false);
  const off = await page.evaluate(probe);
  return { on, off };
}

// Il figlio c'è già e Filo l'ha visto; nel figlio entra un riquadro dall'opzione assegnata per posizione.
function nipote() {
  const fnv = (s) => { let a = 2166136261; for (let i = 0; i < s.length; i++) a = Math.imul(a ^ s.charCodeAt(i), 16777619) >>> 0; return a.toString(16); };
  const c = document.createElement('canvas'); c.width = 64; c.height = 32;
  const x = c.getContext('2d'); x.fillStyle = '#c0392b'; x.fillRect(0, 0, 64, 32); x.fillStyle = '#fff'; x.font = '14px serif'; x.fillText('abc', 3, 20);
  const out = { pagina: fnv(c.toDataURL()) };
  const prova = (via) => {
    const f = document.createElement('iframe'); document.body.appendChild(f);
    const D = f.contentWindow.document;
    void self.length;
    const s = D.createElement('select'); D.body.appendChild(s);
    const o = D.createElement('option'); o.appendChild(D.createElement('iframe'));
    s.options[0] = o;
    const k = frames.length - 1;
    return fnv(via(k).HTMLCanvasElement.prototype.toDataURL.call(c));
  };
  out.self = prova((k) => self[k][0]);
  out.frames = prova((k) => frames[k][0]);
  return out;
}

test('r1 il riquadro nipote entrato da un\'opzione assegnata per posizione, preso con self[k][0] e frames[k][0]: ha il rumore della pagina', async ({ openTab, testServer }) => {
  test.setTimeout(90_000);
  const { on, off } = await protettaPoiOff(openTab, testServer, nipote);
  expect(on.pagina).not.toBe(off.pagina);
  for (const k of ['self', 'frames']) {
    expect.soft(on[k], `${k}: col rumore della pagina`).toBe(on.pagina);
    expect.soft(off[k], `${k}: con Off come la pagina`).toBe(off.pagina);
  }
});
