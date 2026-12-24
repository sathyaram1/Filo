// Esplorazione del giro 1: le stesse pagine interne sul ramo e su main (globali, errori, menu, schermata).
import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync, writeFileSync, existsSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RADICE = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const LATO = existsSync(join(RADICE, 'src/preload/codice-compilato.js')) ? 'ramo' : 'main';
const FUORI = `/tmp/verifica-3183/${LATO}`;
mkdirSync(FUORI, { recursive: true });
mkdirSync(join(RADICE, 'tests/.shots'), { recursive: true });

const PAGINE = ['newtab', 'downloads', 'history', 'preferences', 'options', 'manage', 'editor', 'board', 'credits', 'security', 'transparency', 'spellcheck', 'archive', 'quaderno', 'tastiera', 'novita', 'chatpura', 'decks', 'redteam', 'error'];
const montata = (page) => page.waitForFunction(() => document.documentElement.dataset.filoContentScripts === '1', null, { timeout: 20_000 });

test('le pagine interne: globali, errori e schermata', async ({ app, openTab }) => {
  test.setTimeout(240_000);
  const esito = {};
  for (const giro of [1, 2]) {
    for (const p of PAGINE) {
      const errori = [];
      let page;
      try {
        page = await openTab(`filo://${p}/${p}.html`);
        page.on('console', (m) => { if (m.type() === 'error') errori.push(m.text()); });
        page.on('pageerror', (e) => errori.push('PE ' + e.message));
        await montata(page);
        await page.waitForTimeout(giro === 1 ? 2800 : 600);
        const g = await page.evaluate(() => ({
          chiavi: Object.getOwnPropertyNames(window).sort().map((k) => { let t = '?'; try { t = typeof window[k]; } catch (_) {} return `${k}:${t}`; }),
          sn: Object.fromEntries(Object.getOwnPropertyNames(window).filter((k) => /^SN_/.test(k)).sort().map((k) => [k, window[k] && typeof window[k] === 'object' ? Object.keys(window[k]).length : typeof window[k]])),
          charset: document.characterSet, titolo: document.title, testo: document.body.innerText.slice(0, 400),
        }));
        esito[`${p}#${giro}`] = { ...g, errori };
        if (giro === 2) await page.screenshot({ path: join(RADICE, `tests/.shots/3183-${p}.png`) });
      } catch (e) { esito[`${p}#${giro}`] = { errore: String(e.message).slice(0, 200), errori }; }
    }
  }
  const pacco = join(await app.evaluate(({ app: a }) => a.getPath('userData')), 'codice-compilato', 'pagine.bin');
  esito.pacco = existsSync(pacco) ? statSync(pacco).size : 0;
  writeFileSync(join(FUORI, 'pagine.json'), JSON.stringify(esito, null, 1));
});

test('un indirizzo filo:// che non c\'è, un file accentato, un salto fuori', async ({ openTab }) => {
  const page = await openTab('filo://downloads/downloads.html');
  await montata(page);
  const r = await page.evaluate(async () => {
    const out = {};
    for (const u of ['filo://downloads/nonce.js', 'filo://shared/%2e%2e/%2e%2e/package.json', 'filo://shared/constants.js', 'filo://style/theme.css', 'filo://downloads/', 'filo://downloads/downloads.html?x=1#y',
      'filo://shared/CONSTANTS.JS', 'filo://shared/', 'filo://src/shared', 'filo://asset/', 'filo://shared/constants.js?v=2']) {
      try {
        const x = await fetch(u); const t = await x.text();
        out[u] = [x.status, x.headers.get('content-type'), x.headers.get('content-security-policy')?.length || 0, t.length, x.status >= 400 ? t.slice(0, 160) : ''];
      } catch (e) { out[u] = 'ECC ' + e.message; }
    }
    return out;
  });
  writeFileSync(join(FUORI, 'richieste.json'), JSON.stringify(r, null, 1));
});

test('pacco rovinato, o una cartella al suo posto: la pagina si apre e il menu c\'è', async ({ app, openTab }) => {
  test.skip(LATO === 'main', 'su main il pacco non c\'è');
  const pacco = join(await app.evaluate(({ app: a }) => a.getPath('userData')), 'codice-compilato', 'pagine.bin');
  await montata(await openTab('filo://downloads/downloads.html'));
  await expect.poll(() => existsSync(pacco), { timeout: 20_000 }).toBe(true);
  const buono = readFileSync(pacco);
  const prove = {
    vuoto: () => writeFileSync(pacco, ''),
    mozzo: () => writeFileSync(pacco, buono.subarray(0, buono.length >> 1)),
    graffiato: () => { const b = Buffer.from(buono); for (let i = 4000; i < b.length; i += 997) b[i] ^= 0x5a; writeFileSync(pacco, b); },
    cartella: () => { rmSync(pacco); mkdirSync(join(pacco, 'dentro'), { recursive: true }); },
  };
  const note = {};
  const page = await openTab('filo://history/history.html');
  await montata(page);
  await page.waitForTimeout(3500);
  const errori = [];
  page.on('console', (m) => { if (m.type() === 'error') errori.push(m.text()); });
  page.on('crash', () => errori.push('CRASH'));
  for (const [nome, fai] of Object.entries(prove)) {
    fai();
    errori.length = 0;
    console.log(nome);
    await page.reload();
    await montata(page);
    note[nome] = { errori: [...errori], sn: await page.evaluate(() => Object.getOwnPropertyNames(window).filter((k) => /^SN_/.test(k)).length) };
    await page.waitForTimeout(3500);
    note[nome].dopo = existsSync(pacco) ? [statSync(pacco).isFile(), statSync(pacco).size, buono.length] : null;
    await page.close().catch(() => {});
  }
  writeFileSync(join(FUORI, 'pacco.json'), JSON.stringify(note, null, 1));
  const conte = Object.values(note).map((n) => n.sn);
  expect(new Set(conte).size, JSON.stringify(note)).toBe(1);
});
