// #1264: una scorciatoia dell'Editor fa quello che fa il clic, una cosa sola, e se costa un carattere o non può partire
// lo si sa scegliendola. Tastiere e sistemi sono simulati (tests/helpers/strumentiEditor.mjs): nessun Mac o Linux vero.
// Ctrl+Z col fuoco fuori dal foglio sta in tests/audit-editor-module-shortcut.spec.mjs.
import { test, expect } from './fixtures/electron.mjs';
import { EDITOR, IT, US, apriAiuto, apriDocConStrumenti, apriImpostazioni, apriPannello, premi, sistema, strumentiSalvati, strumento, tastiera } from './helpers/strumentiEditor.mjs';

const WC = 'word-count';
const statistiche = (page) => page.locator('#overlay h3', { hasText: 'Statistiche' });
const ALTGR_E = { key: '€', code: 'KeyE', modifiers: 1 | 2 };

async function apri(app, openTab, { layout = US, plat = '', strumenti = [WC, 'comment'], config = {} } = {}) {
  const page = await openTab(EDITOR);
  await page.waitForLoadState('domcontentloaded');
  await tastiera(page, layout);
  if (plat) await sistema(page, plat);
  await apriDocConStrumenti(app, page, strumenti, config);
  return page;
}

const configDi = async (app, id) => ((await strumentiSalvati(app)) || { config: {} }).config[id] || {};

test('Windows con AltGr: dare Ctrl+Alt+E avvisa che «€» non si scrive più, ne propone una libera, e salva lo stesso', async ({ app, openTab }) => {
  const page = await apri(app, openTab, { layout: IT, plat: 'win32' });
  const nota = page.locator('#cfgShortcutNota');

  // Scritta a mano, prima ancora di averla mai premuta.
  await apriImpostazioni(page, WC);
  await page.fill('#cfgShortcut', 'Ctrl+Alt+E');
  await expect(nota).toContainText('non scrivi più € nell\'Editor');
  await page.fill('#cfgShortcut', '');
  await expect(nota).toBeHidden();
  // Premuta.
  await page.locator('#cfgShortcut').click();
  await premi(page, ALTGR_E);
  await expect(page.locator('#cfgShortcut')).toHaveValue('Ctrl+Alt+E');
  await expect(nota).toContainText('non scrivi più € nell\'Editor');
  await expect(page.locator('#cfgShortcutTaken')).toBeHidden();
  await page.screenshot({ path: 'tests/.shots/editor-1264-carattere.png' });
  await page.click('#cfgSave');
  await expect(page.locator('#overlay')).toBeHidden();
  await expect.poll(async () => (await configDi(app, WC)).tasto).toBe('ca|KeyE');

  // Finché resta, le regolazioni lo dicono; la proposta entra nel campo con un clic, e lì non c'è niente da perdere.
  await apriImpostazioni(page, WC);
  await expect(nota).toContainText('non scrivi più €');
  const libera = await nota.locator('.ed-libera').innerText();
  await nota.locator('.ed-libera').click();
  await expect(page.locator('#cfgShortcut')).toHaveValue(libera);
  await expect(nota).toBeHidden();
  await page.click('#cfgSave');
  await expect.poll(async () => (await configDi(app, WC)).shortcut).toBe(libera);
});

test('Mac: Opzione con un tasto che scrive avvisa del carattere, o dell\'accento, che si perde', async ({ app, openTab }) => {
  const page = await apri(app, openTab, { plat: 'darwin' });
  await apriImpostazioni(page, WC);
  await page.locator('#cfgShortcut').click();
  for (const [tasto, dice] of [[{ key: '™', code: 'Digit2', modifiers: 1 }, 'non scrivi più ™'], [{ key: 'Dead', code: 'KeyE', modifiers: 1 }, 'non scrivi più l\'accento ´']]) {
    await premi(page, tasto);
    await expect(page.locator('#cfgShortcutNota')).toContainText(dice);
    await expect(page.locator('#cfgShortcutTaken')).toBeHidden();
  }
});

test('un nome di tasto lunghissimo resta dentro il riquadro', async ({ app, openTab }) => {
  const page = await apri(app, openTab);
  await apriImpostazioni(page, WC);
  for (const lungo of [`Ctrl+${'supercalifragili'.repeat(25)}`, `Ctrl+${'W'.repeat(70)}`, `${'W'.repeat(70)}+K`]) {
    await page.fill('#cfgShortcut', lungo);
    await page.click('#cfgSave');
    const avviso = page.locator('#cfgShortcutTaken');
    await expect(avviso).toContainText('Non riconosco');
    await expect(avviso).toHaveAttribute('title', lungo);
    const { fuori, righe } = await page.evaluate(() => {
      const [b, a] = [document.getElementById('overlayBox'), document.getElementById('cfgShortcutTaken')];
      return { fuori: b.scrollWidth - b.clientWidth, righe: a.getBoundingClientRect().height / parseFloat(getComputedStyle(a).lineHeight) };
    });
    expect(fuori).toBeLessThanOrEqual(0);
    expect(righe).toBeLessThan(6);
  }
  await page.screenshot({ path: 'tests/.shots/editor-1264-nome-lungo.png' });
});

for (const [plat, casi] of [
  ['win32', [['Ctrl+Alt+Tab', 'mostra le finestre aperte']]],
  ['darwin', [['Cmd+`', 'cambia finestra'], ['Cmd+Alt+D', 'il Dock'], ['Cmd+F5', 'VoiceOver']]],
  ['linux', [['Ctrl+Alt+T', 'apre il terminale'], ['Alt+F2', 'apre la finestra dei comandi']]],
]) {
  test(`le combinazioni che ${plat} tiene per sé si rifiutano dicendo cosa fanno`, async ({ app, openTab }) => {
    const page = await apri(app, openTab, { plat });
    await apriImpostazioni(page, WC);
    for (const [sc, cosa] of casi) {
      await page.fill('#cfgShortcut', sc);
      await page.click('#cfgSave');
      await expect(page.locator('#cfgShortcutTaken'), sc).toContainText('se la prende il sistema operativo');
      await expect(page.locator('#cfgShortcutTaken'), sc).toContainText(cosa);
    }
    // Quelle degli altri sistemi restano libere.
    if (plat === 'win32') {
      await page.fill('#cfgShortcut', 'Ctrl+Alt+T');
      await page.click('#cfgSave');
      await expect(page.locator('#overlay')).toBeHidden();
    }
  });
}

test('Commenta da tastiera: usa la frase selezionata, ne aspetta una fatta coi tasti, e coi commenti apre l\'elenco', async ({ app, openTab }) => {
  const page = await apri(app, openTab, { config: { comment: { shortcut: 'Ctrl+Shift+3', tasto: 'cs|Digit3' } } });
  const scorciatoia = () => page.keyboard.press('Control+Shift+Digit3');
  const seleziona = async (n) => { for (let i = 0; i < n; i++) await page.keyboard.press('Shift+ArrowRight'); };

  // Prima la scorciatoia, poi la selezione coi tasti: il commento si apre da sé, senza mouse.
  await page.click('#doc');
  await page.keyboard.press('Home');
  await scorciatoia();
  const invito = page.locator('.ed-toast', { hasText: 'Seleziona il testo da commentare' });
  await expect(invito).toBeVisible();
  await page.screenshot({ path: 'tests/.shots/editor-1264-invito.png' });
  await page.keyboard.down('Shift');
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
  await page.keyboard.up('Shift');
  await expect(page.locator('#cmText')).toBeFocused();
  await expect(page.locator('#overlay')).toContainText('ciao');
  await expect(invito).toHaveCount(0);
  await page.keyboard.type('saluto');
  await page.click('#cmSave');
  await expect(page.locator('#doc .ed-commented')).toHaveText('ciao');

  // Con un commento e niente di selezionato: l'elenco, da cui Esc riporta nel foglio.
  await page.keyboard.press('End');
  await scorciatoia();
  await expect(page.locator('#overlay h3')).toHaveText('Commenti');
  await expect(page.locator('#overlay')).toContainText('saluto');
  await page.keyboard.press('Escape');
  await expect(page.locator('#doc')).toBeFocused();

  // Con una frase già selezionata: il commento su quella.
  await page.keyboard.press('Home');
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
  await seleziona(5);
  await scorciatoia();
  await expect(page.locator('#cmText')).toBeFocused();
  await expect(page.locator('#overlay')).toContainText('mondo');
  await page.keyboard.press('Escape');

  // Il clic fa lo stesso.
  await page.keyboard.press('End');
  await apriPannello(page);
  await strumento(page, 'comment').locator('.ed-cm-nuovo').click();
  await expect(page.locator('#overlay h3')).toHaveText('Commenti');
});

test('una scorciatoia con Invio premuta in un campo fa partire solo lo strumento', async ({ app, openTab }) => {
  const page = await apri(app, openTab, { strumenti: [WC, 'search-replace'], config: { [WC]: { shortcut: 'Ctrl+Alt+Invio', tasto: 'ca|Enter' } } });

  // In Cerca il risultato resta quello di prima.
  await page.click('#doc');
  await page.keyboard.press('End');
  await page.keyboard.type(' ciao ciao');
  await page.keyboard.press('Control+KeyF');
  await page.keyboard.type('ciao');
  const quale = page.locator('.pd-elemento[data-elemento="search-replace"]');
  await expect(quale).toContainText('1 di 3');
  await page.keyboard.press('Control+Alt+Enter');
  await expect(statistiche(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#overlay')).toBeHidden();
  await expect(quale).toContainText('1 di 3');

  // Nell'Aiuto la domanda a metà resta nel campo, e niente parte verso il modello.
  await apriAiuto(app, page);
  const domanda = page.locator('.sn-sidebar-input textarea');
  await domanda.click();
  await page.keyboard.type('domanda a metà');
  for (let i = 0; i < 2; i++) await page.keyboard.press('Control+Alt+Enter');
  await expect(statistiche(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#overlay')).toBeHidden();
  await expect(domanda).toBeFocused();
  await page.keyboard.type('!');
  await expect(domanda).toHaveValue('domanda a metà!');
});

test('«Ctrl+!» salvato prima è il tasto Ctrl+Shift+1: un secondo strumento non lo prende, e si lega quando parte', async ({ app, openTab }) => {
  // Una tastiera che Filo non conosce: il simbolo lo impara dalla prima pressione.
  const strana = { ...US, Digit5: 'x', Digit6: 'y' };
  const page = await apri(app, openTab, { layout: strana, config: { comment: { shortcut: 'Ctrl+!' } } });
  await page.click('#doc');
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Control+Shift+Digit1');
  await expect(page.locator('#cmText')).toBeVisible();
  await expect.poll(() => configDi(app, 'comment')).toMatchObject({ shortcut: 'Ctrl+Shift+1', tasto: 'cs|Digit1' });
  await page.keyboard.press('Escape');

  await apriImpostazioni(page, WC);
  for (const scritta of ['Ctrl+Shift+1', 'Ctrl+!']) {
    await page.fill('#cfgShortcut', scritta);
    await page.click('#cfgSave');
    await expect(page.locator('#cfgShortcutTaken'), scritta).toContainText('è già la scorciatoia di «Commenta»');
  }
});

test('due strumenti con lo stesso tasto scoperto premendolo: parte quello legato, e un avviso porta all\'altro', async ({ app, openTab }) => {
  const strana = { ...US, Digit5: 'x', Digit6: 'y' };
  const page = await apri(app, openTab, { layout: strana, config: { [WC]: { shortcut: 'Ctrl+Shift+1' }, comment: { shortcut: 'Ctrl+!' } } });
  await page.click('#doc');
  await page.keyboard.press('Control+Shift+Digit1');
  await expect(statistiche(page)).toBeVisible();
  await page.keyboard.press('Escape');
  const avviso = page.locator('.ed-toast', { hasText: 'sia di «Conteggio» sia di «Commenta»' });
  await expect(avviso).toBeVisible();
  await page.screenshot({ path: 'tests/.shots/editor-1264-doppione.png' });
  await avviso.locator('button', { hasText: 'Cambia «Commenta»' }).click();
  await expect(page.locator('#overlay h3')).toHaveText('Commenta');
  await expect(page.locator('#cfgShortcutTaken')).toContainText('Questo tasto è di «Conteggio», quindi qui non parte');
  await page.keyboard.press('Escape');
  await page.click('#doc');
  await page.keyboard.press('Control+Shift+Digit1');
  await expect(statistiche(page)).toBeVisible();
  await expect(avviso).toHaveCount(0);
});
