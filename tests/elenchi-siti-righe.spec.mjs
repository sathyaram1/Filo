// #1275 A, #718.5 — negli elenchi di siti di Sicurezza e Altro ogni sito scritto viene letto, in ogni formato, o ha un
// avviso che compare restando nella casella; una riga lunga senza spazi va a capo invece di allargare la pagina; un
// elenco incollato nella casella dei siti fidati non fonde i nomi.

import { test, expect } from './fixtures/electron.mjs';

const impostazioni = async (app) => app.evaluate(async () => globalThis.SN_STORAGE.getSettings());

async function sicurezza(openTab) {
  const sec = await openTab('filo://security/security.html');
  await expect(sec.locator('#sec-siteblock-blacklist')).toBeVisible({ timeout: 8_000 });
  return sec;
}

const nonScorreDiLato = (page) => page.evaluate(() => document.scrollingElement.scrollWidth <= document.scrollingElement.clientWidth + 1);

test('Sicurezza: «facebook», più siti per riga, hosts, adblock e jolly bloccano i siti giusti', async ({ app, openTab }) => {
  const sec = await sicurezza(openTab);
  const casella = sec.locator('#sec-siteblock-blacklist');
  await casella.click();
  await sec.keyboard.insertText([
    'facebook',
    'docs.google.com, figma.com',
    'notion.so\ttrello.com',
    'https://www.reddit.com/r/italy instagram.com',
    '0.0.0.0 tiktok.com',
    '||youtube.com^$third-party',
    '*.twitch.tv',
  ].join('\n'));
  await expect.poll(async () => (await impostazioni(app)).security.siteBlock.blacklist, { timeout: 5_000 }).toEqual([
    'facebook.com', 'docs.google.com', 'figma.com', 'notion.so', 'trello.com', 'reddit.com', 'instagram.com', 'tiktok.com', 'youtube.com', 'twitch.tv',
  ]);
  await sec.waitForTimeout(1_600);
  await expect(sec.locator('#sec-siteblock-blacklist-error')).toBeHidden();
});

test('Sicurezza: l\'avviso di una riga non valida compare restando nella casella, e una riga di 300 lettere va a capo', async ({ openTab }) => {
  const sec = await sicurezza(openTab);
  const casella = sec.locator('#sec-siteblock-blacklist');
  await casella.click();
  await sec.keyboard.type('faceb');
  const avviso = sec.locator('#sec-siteblock-blacklist-error');
  await expect(avviso).toBeVisible({ timeout: 3_000 });
  await expect(avviso).toContainText('faceb');
  expect(await casella.evaluate((el) => document.activeElement === el)).toBe(true);

  await sec.keyboard.press('Control+A');
  await sec.keyboard.insertText('a'.repeat(300));
  await expect(avviso).toContainText('aaaa', { timeout: 3_000 });
  await avviso.scrollIntoViewIfNeeded();
  expect(await nonScorreDiLato(sec)).toBe(true);
  const largo = await avviso.evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
  expect(largo).toBe(true);
  await sec.screenshot({ path: 'tests/.shots/elenchi-siti-avviso-lungo.png' });
});

test('#718.5 — siti delicati: «https://banca.it/login studio rossi» salva banca.it e dice «studio rossi» restando nella casella', async ({ app, openTab }) => {
  const sec = await sicurezza(openTab);
  const casella = sec.locator('#sec-delicate-sites');
  await casella.scrollIntoViewIfNeeded();
  await casella.click();
  await sec.keyboard.press('Control+End');
  await sec.keyboard.insertText('https://banca.it/login studio rossi');
  await expect.poll(async () => (await impostazioni(app)).security.pagineDelicate.siti, { timeout: 5_000 }).toContain('banca.it');
  const avviso = sec.locator('#sec-delicate-sites-error');
  await expect(avviso).toContainText('studio rossi', { timeout: 3_000 });
  expect(await casella.evaluate((el) => document.activeElement === el)).toBe(true);
  await expect(casella).toHaveValue(/studio rossi/);
});

test('Sicurezza: un elenco di siti incollato nella casella dei fidati entra intero, senza nomi fusi', async ({ app, openTab }) => {
  const sec = await sicurezza(openTab);
  const fidato = sec.locator('#cookie-wl-input');
  await fidato.scrollIntoViewIfNeeded();
  await fidato.click();
  await app.evaluate(({ clipboard }) => clipboard.writeText('docs.google.com\nfigma.com\r\nfaceb'));
  await sec.keyboard.press('Control+V');
  await sec.keyboard.press('Enter');
  await expect.poll(async () => (await impostazioni(app)).security.cookies.trustedSites, { timeout: 5_000 }).toEqual(expect.arrayContaining(['google.com', 'figma.com']));
  const fidati = (await impostazioni(app)).security.cookies.trustedSites;
  expect(fidati.some((s) => s.includes('comfigma'))).toBe(false);
  await expect(fidato).toHaveValue('faceb');
  await expect(sec.locator('#cookie-wl-error')).toBeVisible();
});

test('Altro: un dominio non valido ha l\'avviso restando nella casella, e una riga lunga non allarga la pagina', async ({ app, openTab }) => {
  const altro = await openTab('filo://options/altro.html');
  const casella = altro.locator('#blocklist');
  await expect(casella).toBeVisible({ timeout: 8_000 });
  await casella.click();
  await altro.keyboard.insertText('facebook, https://banca.it/login studio rossi\n' + 'b'.repeat(300));
  await expect.poll(async () => (await impostazioni(app)).blocklist, { timeout: 5_000 }).toEqual(['facebook.com', 'banca.it']);
  const avviso = altro.locator('#blocklistError');
  await expect(avviso).toContainText('studio rossi', { timeout: 3_000 });
  expect(await casella.evaluate((el) => document.activeElement === el)).toBe(true);
  expect(await nonScorreDiLato(altro)).toBe(true);
  await altro.screenshot({ path: 'tests/.shots/elenchi-siti-altro.png' });
});
