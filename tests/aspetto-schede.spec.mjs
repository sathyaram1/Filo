// #4472 — ogni scheda si riconosce dalla sola icona: le pagine di Filo e i file hanno la loro e il colore della famiglia,
// una Home porta il titolo della sua conversazione, l'icona di un sito si stacca sempre dal fondo, e chi un'icona non
// ce l'ha mostra l'iniziale. Le schermate delle dieci schede restano in tests/.shots/aspetto-schede/.

import { test, expect } from './fixtures/electron.mjs';
import { mkdirSync, writeFileSync, copyFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { home, modelloFinto, chiedi } from './helpers/chatFinta.mjs';
import { chiudiLaRete } from './helpers/copione.mjs';

const SHOTS = join('tests', '.shots', 'aspetto-schede');
const VERDE = '#25d366';
const svg = (dentro) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${dentro}</svg>`;
const FUMETTO = svg(`<path fill="${VERDE}" d="M16 2a14 14 0 0 0-12 21l-2 7 7-2A14 14 0 1 0 16 2z"/>`);
const pagina = (titolo, { icona = '', cima = '#fff' } = {}) => `<!doctype html><meta charset="utf-8"><title>${titolo}</title>`
  + `${icona ? `<link rel="icon" href="${icona}">` : ''}<body style="margin:0"><div style="height:120px;background:${cima}"></div><p>${titolo}</p>`;

const apri = (shell, url) => shell.evaluate((u) => window.filoShell.tabs.open(u), url);
const apriFile = (app, file) => app.evaluate(({ BrowserWindow }, url) => {
  BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(url, { fileDelComputer: true });
}, pathToFileURL(file).href);
const imposta = (app, cosa) => app.evaluate((_e, c) => globalThis.__filoHandlers.applySettingsUpdate(c), cosa);

// Ciò che si vede di ogni scheda: nome, icona, e quanto il nome e il fondo sono distanti.
const schede = (shell) => shell.evaluate(() => {
  const TC = window.SN_TAB_COLOR;
  const rgb = (c) => TC.resolveCssColor(document, c);
  return [...document.querySelectorAll('#tabs .tab')].map((t) => {
    const ico = t.querySelector('.favicon, .spinner');
    const cs = getComputedStyle(t);
    const sfondo = rgb(cs.backgroundColor);
    return {
      nome: t.querySelector('.title').textContent,
      attiva: t.classList.contains('active'),
      carica: ico.className.includes('spinner'),
      icona: (/url\("(.*)"\)/.exec(ico.style.backgroundImage) || ['', ''])[1],
      largaIcona: ico.getBoundingClientRect().width,
      sfondo,
      titolo: TC.contrastRatio(rgb(getComputedStyle(t.querySelector('.title')).color), sfondo),
    };
  });
});
const contrasto = (shell, a, b) => shell.evaluate(([x, y]) => window.SN_TAB_COLOR.contrastRatio(window.SN_TAB_COLOR.resolveCssColor(document, x), y), [a, b]);
const tema = async (app, shell, quale) => {
  await imposta(app, { theme: quale });
  await shell.emulateMedia({ colorScheme: quale });
  await expect.poll(() => shell.evaluate(() => window.SN_TAB_COLOR.relativeLuminance(window.SN_TAB_COLOR.resolveCssColor(document, 'var(--tab-bg)')) < 0.2)).toBe(quale === 'dark');
};
const tratto = (dato) => (/color="(#[0-9a-f]{6})"/.exec(Buffer.from(dato.split(',')[1] || '', 'base64').toString()) || [])[1];

test('con dieci schede aperte ognuna ha la sua icona, leggibile in chiaro e in scuro, anche quando la fila è stretta', async ({ app, shell, testServer }) => {
  const dir = cartellaTemporanea('filo-schede-');
  writeFileSync(join(dir, 'appunti.md'), '# Appunti\n\nLezione di oggi.');
  copyFileSync(resolve('tests', 'fixtures', 'marchi', 'foto-gatto.jpg'), join(dir, 'lavagna.jpg'));
  const fumetto = testServer.asset(Buffer.from(FUMETTO), 'image/svg+xml');
  await apri(shell, testServer.html(pagina('Messaggi', { icona: fumetto, cima: VERDE })));
  await apri(shell, testServer.html(pagina('Ferramenta')));
  for (const u of ['filo://editor/editor.html', 'filo://quaderno/quaderno.html', 'filo://ricorrenti/ricorrenti.html', 'filo://preferences/preferences.html']) await apri(shell, u);
  for (const f of ['appunti.md', 'lavagna.jpg']) await apriFile(app, join(dir, f));
  await expect.poll(async () => { const s = await schede(shell); return [s.length, s.filter((t) => t.carica || !t.icona).map((t) => t.nome)]; },
    { timeout: 40_000, message: 'ogni scheda doveva finire di caricare con un’icona' }).toEqual([9, []]);

  mkdirSync(SHOTS, { recursive: true });
  for (const quale of ['light', 'dark']) {
    await tema(app, shell, quale);
    await expect.poll(async () => {
      const s = await schede(shell);
      const male = [];
      for (const t of s) {
        if (t.titolo < 4.5) male.push(`${t.nome}: titolo ${t.titolo.toFixed(2)}`);
        const colore = t.nome === 'Messaggi' ? VERDE : tratto(t.icona);
        if (colore && await contrasto(shell, colore, t.sfondo) < (t.nome === 'Messaggi' ? 1.95 : 2.95)) male.push(`${t.nome}: icona ${colore} su ${t.sfondo}`);
      }
      return male;
    }, { timeout: 10_000, message: `tema ${quale}` }).toEqual([]);
    await shell.locator('.tab-row').screenshot({ path: join(SHOTS, `dieci-${quale}.png`) });
  }
  const larghe = await schede(shell);
  expect(new Set(larghe.map((t) => t.icona)).size, 'due schede diverse hanno la stessa icona').toBe(9);
  expect(larghe.filter((t) => !t.attiva && /Editor|Memorie|Ricorrenti/.test(t.nome)).map((t) => t.sfondo.join()).filter((x, i, a) => a.indexOf(x) === i),
    'tre famiglie, tre fondi').toHaveLength(3);

  // Strette: il nome può sparire, l'icona no.
  for (let i = 0; i < 16; i++) await apri(shell, testServer.html(pagina(`Bottega ${i}`)));
  await expect.poll(async () => (await schede(shell)).filter((t) => !t.carica && t.icona && t.largaIcona >= 14).length, { timeout: 40_000 }).toBe(25);
  await shell.locator('.tab-row').screenshot({ path: join(SHOTS, 'strette-dark.png') });
  await tema(app, shell, 'light');
  await shell.locator('.tab-row').screenshot({ path: join(SHOTS, 'strette-light.png') });
  rmSync(dir, { recursive: true, force: true });
});

test('una Home prende il nome della sua conversazione, lo tiene dopo una ricarica e lo lascia se la conversazione va via', async ({ app, shell }) => {
  await chiudiLaRete(app);
  await modelloFinto(app, [{ text: 'Si paga entro il 16.' }]);
  await apri(shell, 'filo://newtab/');
  const nomi = async () => (await schede(shell)).map((t) => t.nome);
  await expect.poll(nomi).toEqual(['Home', 'Home']);
  const p = await home(app);
  await chiedi(p, 'IVA Bianchi: quando si paga?');
  await expect.poll(nomi, { timeout: 15_000 }).toEqual(['Home', expect.stringMatching(/^IVA Bianchi/)]);
  await expect(p.locator('#bubbles')).toContainText('Si paga entro il 16', { timeout: 15_000 });

  await p.reload();
  await expect.poll(nomi, { timeout: 15_000 }).toEqual(['Home', expect.stringMatching(/^IVA Bianchi/)]);
  // Le due Home hanno lo stesso logo: le distingue il nome.
  expect(new Set((await schede(shell)).map((t) => t.icona)).size).toBe(1);

  // Una Home nuova continua la conversazione dell'altra: scritto qui di tutt'altro, non ne prende il nome.
  await apri(shell, 'filo://newtab/');
  await expect.poll(nomi).toEqual(['Home', expect.stringMatching(/^IVA Bianchi/), 'Home']);
  const altra = await home(app);
  await expect(altra.locator('#bubbles')).toContainText('Si paga entro il 16', { timeout: 15_000 });
  await chiedi(altra, 'Ricetta del ragù');
  const distinte = ['Home', expect.stringMatching(/^IVA Bianchi/), 'Ricetta del ragù'];
  await expect.poll(nomi, { timeout: 15_000 }).toEqual(distinte);
  // Il titolo che la conversazione riceve dopo va alla Home dove è cominciata.
  await app.evaluate(async () => {
    const [c] = await globalThis.SN_FILO_CHATS.list();
    await globalThis.SN_FILO_CHATS.setTitle(c.id, 'IVA Bianchi e Rossi');
    await globalThis.SN_TITOLO_HOME.cambiata(c.id);
  });
  await expect.poll(nomi, { timeout: 15_000 }).toEqual(['Home', 'IVA Bianchi e Rossi', 'Ricetta del ragù']);

  await app.evaluate(async () => { for (const c of await globalThis.SN_FILO_CHATS.list()) await globalThis.SN_FILO_CHATS.remove(c.id); });
  await expect.poll(nomi, { timeout: 10_000, message: 'la conversazione cancellata doveva lasciare «Home»' }).toEqual(['Home', 'Home', 'Home']);
});

test('un sito senza icona mostra la sua iniziale, mai uno che ce l’ha; spenta l’opzione torna il globo', async ({ app, shell, testServer }) => {
  const fumetto = testServer.asset(Buffer.from(FUMETTO), 'image/svg+xml');
  await apri(shell, testServer.html(pagina('Con icona', { icona: fumetto })));
  await apri(shell, testServer.html(pagina('Senza icona'), { pubblico: true }));
  const di = async (nome) => (await schede(shell)).find((t) => t.nome === nome) || {};
  const dentro = (t) => Buffer.from((t.icona || '').split(',')[1] || '', 'base64').toString();
  await expect.poll(async () => dentro(await di('Senza icona')), { timeout: 20_000 }).toContain('>S</text>');
  await expect.poll(async () => dentro(await di('Con icona')), { timeout: 20_000 }).toContain(VERDE);

  await imposta(app, { themeTokens: { 'schede.iniziale': 'spento' } });
  await expect.poll(async () => (await di('Senza icona')).icona, { timeout: 10_000 }).toBe('');
});
