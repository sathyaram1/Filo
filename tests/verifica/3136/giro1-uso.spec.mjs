// #3136, giro 1 — le icone si muovono coi passi dell'utente fuori dai casi già provati: download vero, traduzione vera,
// Bluetooth della home (collegamento e interruttore), copia in chat.

import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';
import { barraPage, comandaBarra, pannelloFermo, mettiNellaBarra } from '../../helpers/barra.mjs';
import { home, ripristina, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';

const chiavi = (loc) => loc.evaluate((b) => [...b.querySelectorAll('svg[data-ic]')].map((s) => s.getAttribute('data-ic')));
const mosse = (loc) => loc.evaluate((b) => [...b.querySelectorAll('svg[data-ic]')].reduce((n, s) => n + s.getAnimations({ subtree: true }).length, 0));
const spia = (page) => page.evaluate(() => {
  window.__moti = [];
  const vera = Element.prototype.animate;
  Element.prototype.animate = function (...a) {
    const svg = this.closest('svg[data-ic]');
    if (svg) window.__moti.push(svg.getAttribute('data-ic'));
    return vera.apply(this, a);
  };
});
const visti = (page) => page.evaluate(() => [...new Set(window.__moti.splice(0))]);

test('la freccia del download scende finché il file scarica, poi si ferma', async ({ openTab, testServer }) => {
  let risposta = null;
  const server = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': 200000, 'Content-Disposition': 'attachment; filename="lento.pdf"' });
    res.write(Buffer.alloc(100000, 'x'));
    risposta = res;
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const page = await testServer.openReady(openTab, `<a id="dl" href="http://127.0.0.1:${server.address().port}/lento.pdf">Scarica</a>`);
    await page.locator('#dl').click();
    const dl = await openTab('filo://downloads/downloads.html');
    const voce = dl.locator('.dl-item', { hasText: 'lento.pdf' });
    await expect(voce).toBeVisible({ timeout: 15000 });
    await expect.poll(() => mosse(voce)).toBeGreaterThan(0);
    await new Promise((r) => setTimeout(r, 2500));
    expect(await mosse(voce), 'dopo più giri continua').toBeGreaterThan(0);
    risposta.end(Buffer.alloc(100000, 'x'));
    await expect(voce).toHaveAttribute('data-state', 'completed', { timeout: 15000 });
    await expect.poll(() => mosse(voce)).toBe(0);
  } finally { server.closeAllConnections?.(); await new Promise((r) => server.close(r)); }
});

test('Traduci si muove mentre traduce e finisce su «Originale», nella barra', async ({ app, openTab, testServer }) => {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, models: { [C.ACTIONS.TRANSLATE_PAGE]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const P = globalThis.SN_PROVIDERS;
    const vera = P.completeWithFallback;
    P.completeWithFallback = async (args) => {
      const last = [...args.messages].reverse().find((m) => typeof m.content === 'string');
      const prompt = (last && last.content) || '';
      if (prompt.indexOf('@@@SN_SEP@@@') < 0) return vera(args);
      await new Promise((r) => { globalThis.__finisci = r; });
      const A = '<<<TESTO_IN_PAGINA>>>\n';
      const i = prompt.indexOf(A);
      const chunk = prompt.slice(i + A.length, prompt.lastIndexOf('\n<<<FINE_TESTO_IN_PAGINA>>>'));
      return { text: chunk.split(/\n?@@@SN_SEP@@@\n?/).map((p) => `IT ${p}`).join('\n@@@SN_SEP@@@\n'), provider: 'test', model: 't', usage: {} };
    };
  });
  const page = await testServer.openReady(openTab, '<!doctype html><html lang="en"><body><h1 id="t">The end of an era in football</h1><p id="p1">First paragraph of the body text, long enough to be picked up.</p></body></html>');
  await mettiNellaBarra(app, ['translate']);
  const barra = await barraPage(app);
  await comandaBarra(app, 'clic');
  await pannelloFermo(barra);
  const ico = barra.locator('#nav .ico[data-id="translate"]');
  expect(await chiavi(ico)).toEqual(['translate']);
  await ico.click();
  await expect(ico).toHaveAttribute('data-moto', 'corso');
  await expect.poll(() => app.evaluate(() => typeof globalThis.__finisci)).toBe('function');
  await new Promise((r) => setTimeout(r, 2500));
  expect(await mosse(ico)).toBeGreaterThan(0);
  await app.evaluate(() => globalThis.__finisci());
  await expect(page.locator('#t')).toContainText('IT ');
  await expect.poll(() => chiavi(ico)).toEqual(['showOriginal']);
  await expect(ico).not.toHaveAttribute('data-moto', 'corso');
  await expect.poll(() => mosse(ico)).toBe(0);
  // Dopo l'azione la barra si chiude da sé, come prima di questo lavoro.
  await comandaBarra(app, 'clic');
  await pannelloFermo(barra);
  await ico.click();
  await expect(page.locator('#t')).not.toContainText('IT ');
  await expect.poll(() => chiavi(ico)).toEqual(['translate']);
  await expect.poll(() => mosse(ico)).toBe(0);
});

test('chat della home: Copia mostra la spunta e copia subito, il microfono pulsa mentre ascolta', async ({ app }) => {
  await modelloFinto(app, [{ text: 'Una risposta da copiare.' }]);
  const page = await home(app);
  await chiedi(page, 'Dimmi qualcosa');
  const r = page.locator('.dash-bubble-filo', { hasText: 'Una risposta da copiare.' });
  await expect(r).toBeVisible({ timeout: 10000 });
  await spia(page);
  await r.hover();
  await app.evaluate(({ clipboard }) => clipboard.writeText(''));
  const copia = page.getByRole('button', { name: 'Copia', exact: true }).last();
  await expect(copia).toBeVisible();
  await copia.click();
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toContain('Una risposta da copiare.');
  const m = await visti(page);
  expect(m.length, JSON.stringify(m)).toBeGreaterThan(0);

  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const ac = new AudioContext(); const osc = ac.createOscillator(); const g = ac.createGain(); g.gain.value = 0.4;
      const dest = ac.createMediaStreamDestination(); osc.connect(g); g.connect(dest); osc.start(); try { await ac.resume(); } catch (_) {}
      return dest.stream;
    };
  });
  const mic = page.locator('.dash-input-wrap .sn-voce-btn');
  await mic.click();
  await expect(mic).toHaveAttribute('data-stato', 'ascolta');
  await expect(mic).toHaveAttribute('data-moto', 'corso');
  await new Promise((x) => setTimeout(x, 2000));
  expect(await mosse(mic)).toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  await expect(mic).not.toHaveAttribute('data-stato', 'ascolta');
  await expect.poll(() => mosse(mic)).toBe(0);
  await ripristina(app);
});

test('Bluetooth della home: il dispositivo respira mentre si collega, la runa si barra spegnendo', async ({ app }) => {
  await app.evaluate(async () => {
    globalThis.__pc = { batteria: { livello: 70, inCarica: false, collegata: false }, rete: { online: true, tipo: 'wifi', nome: 'Casa' }, bluetooth: { acceso: true, dispositivi: [] }, volume: { livello: 25, muto: false }, wifi: { acceso: true } };
    const d = { indirizzo: '00:11:22:33:44:01', nome: 'MX Master 3', collegato: false, classe: 0x002580, visto: new Date().toISOString() };
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async radio(p) { globalThis.__pc.bluetooth = { acceso: p.acceso, dispositivi: [] }; return { ok: true, acceso: p.acceso }; },
      async btElenco() { return { ok: true, acceso: globalThis.__pc.bluetooth.acceso, dispositivi: globalThis.__pc.bluetooth.acceso ? [{ ...d }] : [] }; },
      async btCerca() { return { ok: true, acceso: true, dispositivi: [] }; },
      async btCollega(p) { await new Promise((r) => { globalThis.__collega = r; }); d.collegato = p.collega; return { ok: true, collegato: p.collega }; },
      async btAbbina() { return { ok: true }; },
      async btDimentica() { return { ok: true }; },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
  });
  const page = await home(app);
  const voce = page.locator('#altro .dash-sis-voce[data-voce="bluetooth"]');
  await expect(voce).toBeVisible({ timeout: 8000 });
  await voce.click();
  const appBt = page.locator('#bluetoothApp');
  const riga = appBt.locator('.dash-sis-disp', { hasText: 'MX Master 3' });
  await expect(riga).toBeVisible();
  await spia(page);
  await riga.click();
  await expect.poll(() => app.evaluate(() => typeof globalThis.__collega)).toBe('function');
  await expect.poll(() => mosse(riga)).toBeGreaterThan(0);
  await page.screenshot({ path: '/tmp/claude-0/-home-user-Filo/5725d47b-6b4d-574a-9877-25e46f9aa489/scratchpad/bt.png' });
  await app.evaluate(() => globalThis.__collega());
  await expect.poll(() => mosse(riga)).toBe(0);
  await appBt.locator('.dash-bt-x').click();
  await expect(voce).toBeVisible();
  expect(await chiavi(voce)).toContain('bluetooth');
  await visti(page);
  await app.evaluate(() => globalThis.SN_COMANDI_SISTEMA && (globalThis.__pc.bluetooth = { acceso: false, dispositivi: [] }));
  await expect.poll(() => chiavi(voce), { timeout: 20000 }).toContain('bluetoothOff');
  await expect.poll(() => visti(page)).toContain('bluetoothOff');
  await expect.poll(() => mosse(voce)).toBe(0);
  await app.evaluate(() => { globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer(null); globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(null); });
  await ripristina(app).catch(() => {});
});
