// Dopo il riallineamento: le righe coi collegamenti seguono le regole nuove dell'incolla nell'Editor (#1697.4, #1697.5).
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const U = 'https://esempio.it/a?b=1&c=2';
const prepara = (page, html, imposta) => page.evaluate(({ html, imposta }) => {
  const d = document.getElementById('doc');
  d.innerHTML = html;
  d.focus();
  const r = document.createRange();
  const t = (sel) => document.createTreeWalker(d.querySelector(sel), NodeFilter.SHOW_TEXT).nextNode();
  new Function('d', 'r', 't', imposta)(d, r, t);
  getSelection().removeAllRanges();
  getSelection().addRange(r);
}, { html, imposta });
async function incolla(app, page, text, html) {
  await app.evaluate(({ clipboard, ClipboardItem }, x) => (x.html ? clipboard.write([new ClipboardItem({
    'text/plain': new Blob([x.text], { type: 'text/plain' }), 'text/html': new Blob([x.html], { type: 'text/html' }),
  })]) : clipboard.writeText(x.text)), { text, html });
  await page.keyboard.press('Control+V');
  await page.evaluate(() => new Promise((r) => setTimeout(r, 50)));
}
const stato = (page) => page.evaluate(() => {
  const c = document.getElementById('doc').cloneNode(true);
  c.querySelectorAll('.ed-collapse-toggle').forEach((b) => b.remove());
  return {
    html: c.innerHTML,
    blocchi: [...c.querySelectorAll('p, div, h1, h2, h3, li, blockquote, pre')].map((b) => `${b.tagName.toLowerCase()}:${b.textContent}`),
    link: [...c.querySelectorAll('a')].map((a) => `${a.textContent}|${a.getAttribute('href')}`),
  };
});
const apri = async (openTab) => {
  test.setTimeout(120_000);
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  return page;
};
const righeCodice = (n) => ['if (a < b) {', `  vedi <a href="${U.replace('&', '&amp;')}">la guida</a>  qui`, '\tx();', '}', ...Array.from({ length: n - 4 }, (_, i) => `R${i}`)];
const testoDi = (r) => r.map((x) => x.replace(/<[a/][^>]*>/g, '')).join('\n');
const preDi = (r) => `<pre>${r.map((x) => x.replace('a < b', 'a &lt; b')).join('\n')}</pre>`;

test('righe coi collegamenti in un blocco di codice: restano codice, coi rientri, e si ritrovano riaprendo', async ({ app, openTab }) => {
  const page = await apri(openTab);
  for (const n of [4, 60]) {
    for (const [dove, imposta, attesi] of [
      ['a metà', 'r.setStart(t("pre"), 6);', (x) => [`pre:codice${x} uno\ncodice due`, 'p:sotto']],
      ['in fondo', 'r.setStart(t("pre"), 21);', (x) => [`pre:codice uno\ncodice due${x}`, 'p:sotto']],
      ['fino al paragrafo sotto', 'r.setStart(t("pre"), 6); r.setEnd(t("p"), 2);', (x) => [`pre:codice${x}tto`]],
    ]) {
      await prepara(page, '<pre>codice uno\ncodice due</pre><p>sotto</p>', imposta);
      const prima = await stato(page);
      const r = righeCodice(n);
      await incolla(app, page, testoDi(r), preDi(r));
      const s = await stato(page);
      console.log(n, dove, JSON.stringify(s.html.slice(0, 300)));
      expect.soft(s.blocchi.map((b) => b.replace(/\t| {4}(?=x\(\))/g, '\t')), `${n} ${dove}`).toEqual(attesi(testoDi(r)));
      expect.soft(s.link).toEqual([`la guida|${U}`]);
      await page.keyboard.press('Control+Z');
      await expect.poll(async () => (await stato(page)).html).toBe(prima.html);
    }
  }
  await prepara(page, '<pre>codice uno\ncodice due</pre><p>sotto</p>', 'r.setStart(t("pre"), 0);');
  const r = righeCodice(60);
  await incolla(app, page, testoDi(r), preDi(r));
  const s = await stato(page);
  await page.keyboard.press('Control+s');
  await expect(page.locator('.ed-save-state')).toHaveText('Salvato');
  await page.reload();
  await expect.poll(async () => (await stato(page)).blocchi, { timeout: 15_000 }).toEqual(s.blocchi);
  expect((await stato(page)).link).toEqual([`la guida|${U}`]);
});

// Il testo semplice e quello coi collegamenti, incollati nello stesso punto del codice: stessi caratteri, stesso tipo.
test('r1 nel codice le righe coi collegamenti entrano come le altre: tab, spazi e carattere del codice', async ({ app, openTab }) => {
  const page = await apri(openTab);
  const visto = () => page.evaluate(() => {
    const pre = document.querySelector('#doc pre');
    const w = document.createTreeWalker(pre, NodeFilter.SHOW_TEXT);
    const tipi = new Set();
    for (let n = w.nextNode(); n; n = w.nextNode()) if (n.data.trim()) tipi.add(getComputedStyle(n.parentElement).fontFamily);
    return { testo: pre.innerText.trimEnd(), tipi: [...tipi], altrove: getComputedStyle(document.querySelector('#doc p')).fontFamily };
  });
  for (const [nome, righe] of [
    ['più righe', ['if (x) {', '\tvedi la guida', '}', '  fine']],
    ['una riga', ['\tvedi  la guida']],
  ]) {
    const ricco = `<pre>${righe.join('\n').replace('la guida', `<a href="${U.replace('&', '&amp;')}">la guida</a>`)}</pre>`;
    for (const off of [6, 10]) {
      const imposta = `r.setStart(t("pre"), ${off});`;
      await prepara(page, '<pre>codice uno</pre><p>sotto</p>', imposta);
      await incolla(app, page, righe.join('\n'), '');
      const nudo = await visto();
      await prepara(page, '<pre>codice uno</pre><p>sotto</p>', imposta);
      await incolla(app, page, righe.join('\n'), ricco);
      const link = await visto();
      if (off === 10 && righe.length > 1) await page.screenshot({ path: 'tests/.shots/2557-codice.png' });
      expect.soft(link.testo, `${nome} da ${off}`).toBe(nudo.testo);
      expect.soft(link.tipi, `${nome} da ${off}: carattere (fuori dal codice è ${nudo.altrove})`).toEqual(nudo.tipi);
    }
  }
});

test('Incolla dal menu che resta per la conferma: la forma del campo arriva, e una volta sola', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ menuIcone: { chiusura: 'conferma' } }));
  const page = await testServer.openReady(openTab, '<!doctype html><title>Campi</title><div id="ricco" contenteditable="true" style="border:1px solid;min-height:40px;margin:40px"></div><p><input id="indirizzo" type="url"></p><p><input id="semplice"></p>');
  await app.evaluate(({ BrowserWindow }) => {
    const s = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.strato;
    globalThis.__saluti = 0;
    const vera = s._saluta;
    s._saluta = function (...a) { globalThis.__saluti += 1; return vera.apply(this, a); };
  });
  await app.evaluate(({ clipboard, ClipboardItem }, u) => clipboard.write([new ClipboardItem({
    'text/plain': new Blob([u], { type: 'text/plain' }), 'text/html': new Blob([`<a href="${u.replace('&', '&amp;')}">leggi</a>`], { type: 'text/html' }),
  })]), U);
  for (const sel of ['#ricco', '#indirizzo', '#semplice']) {
    await page.locator(sel).click({ button: 'right' });
    await menuDi(page).incolla.click();
    await expect(menuDi(page).principale).toHaveCount(0);
  }
  await expect(page.locator('#ricco a')).toHaveText('leggi');
  await expect(page.locator('#ricco a')).toHaveAttribute('href', U);
  await expect(page.locator('#ricco a')).toHaveCount(1);
  await expect(page.locator('#indirizzo')).toHaveValue(U);
  await expect(page.locator('#semplice')).toHaveValue(U);
  expect(await app.evaluate(() => globalThis.__saluti)).toBe(3);
});

test('una riga sola col collegamento in un blocco di codice', async ({ app, openTab }) => {
  const page = await apri(openTab);
  await prepara(page, '<pre>codice uno</pre><p>sotto</p>', 'r.setStart(t("pre"), 6);');
  await incolla(app, page, '  vedi  la guida', `<pre>  vedi  <a href="${U}">la guida</a></pre>`);
  const s = await stato(page);
  console.log('una riga', JSON.stringify(s.html));
  expect(s.link).toEqual([`la guida|${U}`]);
  expect(s.blocchi.map((b) => b.replace(/\u00a0/g, ' '))).toEqual(['pre:codice  vedi  la guida uno', 'p:sotto']);
});

test('paragrafi coi collegamenti in un titolo, una citazione, un elenco, un paragrafo: stesso risultato del testo semplice', async ({ app, openTab }) => {
  const page = await apri(openTab);
  const casi = [
    ['titolo', '<h2>Testo uno</h2><p>sotto</p>', 'h2'],
    ['citazione', '<blockquote>Testo uno</blockquote><p>sotto</p>', 'blockquote'],
    ['paragrafo', '<p>Testo uno</p><p>sotto</p>', 'p'],
    ['elenco', '<ul><li>Testo uno</li></ul><p>sotto</p>', 'li'],
  ];
  const n = 60;
  const nudo = Array.from({ length: n }, (_, i) => `R${i}`);
  const ricco = nudo.map((x, i) => `<p>${i === 0 || i === 30 || i === n - 1 ? `<a href="${U.replace('&', '&amp;')}">${x}</a>` : x}</p>`).join('');
  for (const [nome, foglio, tag] of casi) {
    for (const off of [0, 5, 9]) {
      await prepara(page, foglio, `r.setStart(t('${tag}'), ${off});`);
      await incolla(app, page, nudo.join('\n'), '');
      const a = await stato(page);
      await prepara(page, foglio, `r.setStart(t('${tag}'), ${off});`);
      const prima = await stato(page);
      await incolla(app, page, nudo.join('\n'), ricco);
      const b = await stato(page);
      expect.soft(b.blocchi, `${nome} da ${off}`).toEqual(a.blocchi);
      expect.soft(b.link, `${nome} da ${off}`).toEqual([0, 30, n - 1].map((i) => `R${i}|${U}`));
      expect.soft((b.html.match(/style="[^"]*"/g) || []).join(), `${nome} da ${off}: stili fissi`).toBe('');
      await page.keyboard.press('Control+Z');
      await expect.poll(async () => (await stato(page)).html, { message: `${nome} da ${off} annullato` }).toBe(prima.html);
    }
  }
});
