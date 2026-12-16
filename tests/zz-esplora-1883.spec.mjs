// Esplorazione temporanea #1883: si toglie prima della consegna.
import { test, expect } from './fixtures/electron.mjs';

async function setFpMode(openTab, mode) {
  const sec = await openTab('filo://security/');
  await sec.waitForSelector('input[name="fp-mode"]', { timeout: 8_000 });
  await sec.locator(`input[name="fp-mode"][value="${mode}"]`).check();
  await expect(sec.locator('#savedHint')).toHaveClass(/sn-show/, { timeout: 4_000 });
}

function pileTutte() {
  const out = {};
  const prova = (k, f) => { try { f(); out[k] = 'nessuno'; } catch (e) { out[k] = String(e && e.stack); } };
  const giro = (W, pre) => {
    const nomi = ['HTMLCanvasElement', 'OffscreenCanvas', 'CanvasRenderingContext2D', 'OffscreenCanvasRenderingContext2D',
      'WebGLRenderingContext', 'WebGL2RenderingContext', 'OfflineAudioContext', 'OfflineAudioCompletionEvent',
      'HTMLIFrameElement', 'HTMLFrameElement', 'HTMLObjectElement', 'HTMLEmbedElement', 'Node', 'Element', 'Document',
      'DocumentFragment', 'CharacterData', 'DocumentType', 'ShadowRoot', 'Range', 'Navigator', 'HTMLSelectElement',
      'HTMLOptionsCollection', 'EventTarget', 'DocumentPictureInPicture'];
    for (const n of nomi) {
      const C = W[n]; if (!C) continue;
      const P = C.prototype;
      for (const k of Object.getOwnPropertyNames(P)) {
        if (k === 'constructor') continue;
        const d = Object.getOwnPropertyDescriptor(P, k);
        if (typeof d.value === 'function') prova(`${pre}${n}.${k}()`, () => d.value.call({}, 1, 2));
        if (d.get) prova(`${pre}${n}.get ${k}`, () => d.get.call({}));
        if (d.set) prova(`${pre}${n}.set ${k}`, () => d.set.call({}, 1));
      }
    }
    prova(pre + 'toString', () => W.Function.prototype.toString.call(1));
    for (const k of ['length', 'frames', 'self', 'parent', 'open', 'createImageBitmap']) {
      const d = Object.getOwnPropertyDescriptor(W, k);
      if (d && d.get) prova(`${pre}window.get ${k}`, () => d.get.call({}));
    }
    prova(pre + 'VideoFrame()', () => W.VideoFrame());
    prova(pre + 'new VideoFrame({})', () => new W.VideoFrame({}));
    prova(pre + 'appendChild(null)', () => W.document.body.appendChild(null));
  };
  giro(window, '');
  const f = document.createElement('iframe'); document.body.appendChild(f);
  giro(f.contentWindow, 'riq:');
  return out;
}

test('esplora', async ({ openTab, testServer }) => {
  test.setTimeout(120_000);
  const url = testServer.html('<!doctype html><title>ESPLORA</title><body><p>ok</p></body>');
  const page = await openTab(url);
  await page.waitForFunction(() => document.readyState === 'complete');
  const on = await page.evaluate(pileTutte);
  await setFpMode(openTab, 'privacy');
  await page.goto(url + '?p');
  await page.waitForFunction(() => document.readyState === 'complete');
  const pr = await page.evaluate(pileTutte);
  await setFpMode(openTab, 'off');
  await page.goto(url + '?o');
  await page.waitForFunction(() => document.readyState === 'complete');
  const off = await page.evaluate(pileTutte);
  const diff = {};
  for (const k of Object.keys(off)) {
    if (on[k] !== off[k]) diff['on ' + k] = [on[k], off[k]];
    if (pr[k] !== off[k]) diff['pr ' + k] = [pr[k], off[k]];
  }
  console.log('ESPLORA chiavi ' + Object.keys(off).length + ' ' + JSON.stringify(diff, null, 1));
});
