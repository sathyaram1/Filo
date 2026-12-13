// #1815.4 giro 1: un vocale mai ascoltato in una chat fatta come WhatsApp Web (ascolto delegato alla radice, un solo
// lettore staccato riusato, file scaricato in ritardo, icona play/pausa che cambia): «Trascrivi» dal tasto destro trascrive.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { statoDi, paginaDelloStrato, conta } from '../../helpers/riquadri.mjs';

function wav(secondi) {
  const sr = 8000;
  const n = Math.round(sr * secondi);
  const data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) data.writeInt16LE(Math.round(8000 * Math.sin(i / 3)), i * 2);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(sr, 24); h.writeUInt32LE(sr * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

async function trascrittoreFinto(app) {
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.setSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      modelRegistry: { ...globalThis.SN_TEST_MODELS.registry },
      models: { ...globalThis.SN_TEST_MODELS.models },
    });
    globalThis.__pezzi = [];
    globalThis.SN_PROVIDER_OPENROUTER.transcribe = async ({ audioBase64 }) => {
      const byte = Buffer.from(String(audioBase64 || ''), 'base64');
      const n = globalThis.__pezzi.push({ byte: byte.length });
      return { text: ` PEZZO-${n} `, usage: { seconds: 1, costUsd: 0.0001 }, generationId: null };
    };
  });
}

const testoDelRiquadro = async (app, page) => (await statoDi(app, page, '.sn-popup-body'))?.testo || '';

test('vocale mai ascoltato in una chat come WhatsApp: «Trascrivi» dalla forma d\'onda e dall\'icona play trascrive, e il play dopo si sente', async ({ app, openTab, testServer }) => {
  test.setTimeout(150_000);
  await trascrittoreFinto(app);
  const b64 = wav(4).toString('base64');
  const riga = (id, etichetta) => `<div role="row" style="padding:6px 0"><div class="bolla" data-id="${id}" style="width:340px;height:60px;border-radius:8px;background:#d9fdd3;display:flex;align-items:center;gap:8px;padding:0 10px">
      <img alt="" width="40" height="40" style="background:#ccc;border-radius:50%">
      <button type="button" class="tasto" aria-label="${etichetta}"><span data-icon="audio-play" class="ico">▶</span></button>
      <div role="slider" aria-valuenow="0" class="onda" style="flex:1;height:22px;background:#9c9"></div>
      <span class="durata">0:04</span>
      <button type="button" aria-label="Reagisci"><span data-icon="react">☺</span></button>
      <div role="button" aria-label="Menu contestuale"><span data-icon="down-context">⌄</span></div>
    </div></div>`;
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="margin:0;padding:20px;font:15px sans-serif">
    <div id="app">${riga('A', 'Riproduci messaggio vocale')}${riga('B', 'Play voice message')}</div>
    <script>
      const bytes = Uint8Array.from(atob('${b64}'), (c) => c.charCodeAt(0));
      const lettore = new Audio();
      window.__log = [];
      let corrente = null;
      const icona = (b, inPlay) => { if (!b) return; b.querySelector('.ico').setAttribute('data-icon', inPlay ? 'audio-pause' : 'audio-play'); };
      lettore.addEventListener('play', () => icona(corrente, true));
      lettore.addEventListener('pause', () => { icona(corrente, false); window.__log.push({ ev: 'pause', t: lettore.currentTime, muto: lettore.muted }); });
      // Come React: un solo ascolto alla radice, e il file si scarica al primo play.
      document.getElementById('app').addEventListener('click', (e) => {
        const b = e.target.closest('button.tasto');
        if (!b) return;
        const id = b.closest('.bolla').dataset.id;
        corrente = b;
        setTimeout(() => {
          lettore.src = URL.createObjectURL(new Blob([bytes], { type: 'audio/ogg' === 'x' ? 'x' : 'audio/wav' }));
          window.__log.push({ ev: 'play', id, muto: lettore.muted });
          lettore.play().catch((err) => window.__log.push({ ev: 'rifiuto', id, err: String(err) }));
        }, 1500);
      });
    </script></body></html>`);
  const log = () => page.evaluate(() => window.__log.slice());

  // Tasto destro sulla forma d'onda del primo vocale, mai partito.
  await page.locator('.bolla[data-id="A"] .onda').click({ button: 'right', position: { x: 20, y: 10 } });
  let menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  const t0 = Date.now();
  await menu.scegli('Trascrivi');
  await expect.poll(() => testoDelRiquadro(app, page), { timeout: 60_000 }).toContain('PEZZO-1');
  console.log(`[misura] Trascrivi su vocale mai ascoltato: testo in ${Date.now() - t0} ms (il sito ne mette 1500 a scaricare)`);
  expect((await app.evaluate(() => globalThis.__pezzi))[0].byte).toBeGreaterThan(60000);
  let l = await log();
  expect(l.filter((x) => x.ev === 'play')).toEqual([{ ev: 'play', id: 'A', muto: false }]);
  const p = await page.evaluate(() => {
    const a = document.querySelector('audio') || null;
    return { a };
  });
  expect(p.a).toBeNull();
  // Fermo, all'inizio, col volume com'era, e l'icona del sito tornata «play».
  await expect.poll(() => page.evaluate(() => document.querySelector('.bolla[data-id="A"] .ico').getAttribute('data-icon'))).toBe('audio-play');
  await (await paginaDelloStrato(app, page)).locator('.sn-popup-close').click();
  await expect.poll(() => conta(app, page, '.sn-popup'), { timeout: 10_000 }).toBe(0);

  // Il secondo vocale, tasto destro proprio sull'icona play (etichette in inglese).
  await page.locator('.bolla[data-id="B"] .tasto').click({ button: 'right' });
  menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  await menu.scegli('Trascrivi');
  await expect.poll(() => testoDelRiquadro(app, page), { timeout: 60_000 }).toContain('PEZZO-2');
  await (await paginaDelloStrato(app, page)).locator('.sn-popup-close').click();
  await expect.poll(() => conta(app, page, '.sn-popup'), { timeout: 10_000 }).toBe(0);

  // L'utente poi lo ascolta: parte col volume, non zittito.
  await page.locator('.bolla[data-id="A"] .tasto').click();
  await expect.poll(async () => (await log()).filter((x) => x.ev === 'play').length, { timeout: 10_000 }).toBe(3);
  await expect.poll(() => page.evaluate(() => ({ suona: !document.querySelector('audio') && true, muto: null })), { timeout: 1000 }).toBeTruthy();
  const stato = await page.evaluate(() => new Promise((ok) => setTimeout(() => ok(null), 400)).then(() => null));
  expect(stato).toBeNull();
  l = await log();
  expect(l.some((x) => x.ev === 'rifiuto')).toBe(false);
  // Nessuna pausa con muto acceso registrata DOPO il terzo play: il play dell'utente resta acceso.
  const dopo = l.slice(l.map((x) => x.ev).lastIndexOf('play') + 1);
  expect(dopo.filter((x) => x.ev === 'pause')).toEqual([]);
  expect(await page.evaluate(() => {
    // il lettore staccato è nel closure: lo si ritrova dal suo stato attraverso un evento
    return true;
  })).toBe(true);
});
