// #2394 — il riquadro Bluetooth della home: lo stato di prima di una pausa del lettore non si dice spento, un errore
// dice cosa è successo, l'elenco è già lì al clic, un dispositivo senza nome ha un nome e si collega, niente «Copia».
// Il computer è finto nel main (lettore ed esecutore dei comandi); sopra c'è la strada vera, home, riquadro e main.

import { test, expect } from './fixtures/electron.mjs';
import { home, ripristina, modelloFinto, chiedi } from './helpers/chatFinta.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { clickConfirm, confirmText } from './helpers/confirm.mjs';

const PARTENZA = {
  batteria: { livello: 70, inCarica: false, collegata: false },
  rete: { online: true, tipo: 'wifi', nome: 'Casa' },
  bluetooth: { acceso: true, dispositivi: [] },
  volume: { livello: 25, muto: false },
  wifi: { acceso: true },
};

// `ritardo`: quanto ci mette il sistema a dare l'elenco; `elenco`: una risposta fissa dell'elenco (errore, a metà).
async function computerFinto(app, { stato = PARTENZA, dispositivi = [], ritardo = 0, elenco = null, reti = [] } = {}) {
  await app.evaluate(async (_, a) => {
    globalThis.__pc = JSON.parse(JSON.stringify(a.stato));
    globalThis.__pcChiamate = [];
    const pc = globalThis.__pc;
    const disp = a.dispositivi;
    const traccia = (nome, p) => globalThis.__pcChiamate.push([nome, p || {}, Date.now()]);
    const attesa = () => new Promise((r) => setTimeout(r, a.ritardo));
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async radio(p) {
        traccia('radio', p);
        pc.bluetooth = { acceso: p.acceso, dispositivi: [] };
        return { ok: true, acceso: p.acceso };
      },
      async btElenco() {
        traccia('btElenco');
        await attesa();
        if (a.elenco) return JSON.parse(JSON.stringify(a.elenco));
        return { ok: true, acceso: pc.bluetooth.acceso, dispositivi: disp.map((d) => ({ ...d })) };
      },
      async btCollega(p) {
        traccia('btCollega', p);
        // Un collegamento che la prova tiene in volo finché vuole.
        if (globalThis.__attesaCollega) await globalThis.__attesaCollega;
        const d = disp.find((x) => x.indirizzo === p.indirizzo);
        if (!d) return { ok: false, errore: 'nessun-dispositivo' };
        d.collegato = p.collega;
        return { ok: true, collegato: p.collega };
      },
      async btDimentica(p) { traccia('btDimentica', p); return { ok: true }; },
      async wifiElenco() {
        traccia('wifiElenco');
        const attiva = a.reti.find((r) => r.attiva);
        return { ok: true, acceso: true, reti: a.reti.map((r) => ({ ...r })), attuale: attiva ? attiva.nome : null };
      },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
  }, { stato, dispositivi, ritardo, elenco, reti });
}

const chiamate = (app) => app.evaluate(() => globalThis.__pcChiamate);
const voce = (page, v) => page.locator(`#altro .dash-sis-voce[data-voce="${v}"]`);
const riquadro = (page) => page.locator('.dash-sis-box');
const opzione = (page, testo) => riquadro(page).locator('.sn-select-option', { hasText: testo });
// #2395 — la riga è il dispositivo: collegato o no lo dice il suo aspetto (data-collegato), non un verbo.
const dispositivo = (page, nome, collegato) => riquadro(page)
  .locator(`.dash-sis-disp${collegato == null ? '' : `[data-collegato="${collegato ? 1 : 0}"]`}`, { hasText: nome });

test.afterEach(async ({ app }) => {
  await app.evaluate(() => {
    globalThis.__attesaCollega = null;
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer(null);
    globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(null);
    globalThis.SN_DISPOSITIVI_VICINI._perProve.ripristina();
  }).catch(() => {});
  await ripristina(app).catch(() => {});
});

test('Bluetooth spento, il lettore dorme, lo si accende da fuori: riaperta la home la voce dice «leggo», mai «spento», poi acceso', async ({ app }) => {
  const RITARDO = 4000;
  await computerFinto(app, { ritardo: RITARDO, stato: { ...PARTENZA, bluetooth: { acceso: false, dispositivi: [] } } });
  const page = await home(app);
  await expect(voce(page, 'bluetooth')).toHaveAttribute('data-stato', 'spento', { timeout: 8_000 });
  // L'elenco letto all'apertura della home è finito.
  await expect.poll(async () => (await chiamate(app)).filter((c) => c[0] === 'btElenco').length, { timeout: 8_000 }).toBeGreaterThan(0);
  await page.waitForTimeout(RITARDO + 300);
  // Il lettore dorme da minuti; intanto il Bluetooth si accende dal sistema. La lettura che riparte tarda (PC lento).
  await app.evaluate(() => {
    globalThis.__pc.bluetooth = { acceso: true, dispositivi: [] };
    globalThis.__libera = null;
    // Non si aspetta: la lettura resta in volo finché la prova non la libera.
    globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(() => new Promise((r) => { globalThis.__libera = () => r(globalThis.__pc); }));
    globalThis.SN_SISTEMA_MAIN._perProve.invecchia(5 * 60 * 1000);
  });
  // La home si riapre: il main ha solo lo stato di prima della pausa, e la voce non lo dà per vero.
  await page.reload();
  await expect(voce(page, 'bluetooth')).toHaveAttribute('data-stato', 'leggendo', { timeout: 5_000 });
  await page.evaluate(() => {
    window.__visti = [];
    const el = document.querySelector('#altro .dash-sis-voce[data-voce="bluetooth"]');
    let ultimo = el.dataset.stato;
    new MutationObserver(() => { if (el.dataset.stato !== ultimo) window.__visti.push((ultimo = el.dataset.stato)); })
      .observe(el, { attributes: true, attributeFilter: ['data-stato'] });
  });
  await voce(page, 'bluetooth').click({ button: 'right' });
  await expect(riquadro(page).locator('.dash-sis-info')).toHaveText('Leggo lo stato del Bluetooth…');
  // Finché non si sa, nessun interruttore che direbbe il contrario del vero.
  await expect(riquadro(page).locator('.dash-sis-comandi > .sn-select-option')).toBeHidden();
  await page.screenshot({ path: 'tests/.shots/2394-bluetooth-leggo.png' }).catch(() => {});
  // L'elenco dei dispositivi legge anche la radio: basta lui, senza aspettare il lettore che tarda.
  // (Il title lo toglie il fumetto di Filo al passaggio del mouse: lo stato si legge da aria-label.)
  await expect(voce(page, 'bluetooth')).toHaveAttribute('aria-label', /^Bluetooth acceso/, { timeout: 8_000 });
  await expect(opzione(page, 'Spegni il Bluetooth')).toBeVisible();
  await expect(riquadro(page).locator('.dash-sis-info')).toHaveText('Bluetooth acceso');
  await page.keyboard.press('Escape');
  await app.evaluate(() => globalThis.__libera());
  await page.waitForTimeout(500);
  await expect(voce(page, 'bluetooth')).toHaveAttribute('aria-label', /^Bluetooth acceso/);
  await expect(voce(page, 'bluetooth')).toHaveAttribute('data-stato', '');
  // Da «leggo» si passa ad acceso, senza un «spento» in mezzo.
  expect(await page.evaluate(() => window.__visti)).toEqual(['']);
});

test('un dispositivo che Windows lascia senza nome ha il nome di Windows, si collega dal riquadro e dal tasto destro', async ({ app }) => {
  await computerFinto(app, { dispositivi: [{ indirizzo: '00:11:22:33:44:55', nome: '', collegato: false, le: true }] });
  const page = await home(app);
  await expect(voce(page, 'bluetooth')).toHaveAttribute('title', 'Bluetooth acceso', { timeout: 8_000 });
  await voce(page, 'bluetooth').click({ button: 'right' });
  const riga = dispositivo(page, 'Dispositivo Bluetooth LE 00:11:22:33:44:55', false);
  await expect(riga).toBeVisible({ timeout: 8_000 });
  await expect(riquadro(page).locator('.sn-select-option', { hasText: /^Collega\s*$/ })).toHaveCount(0);
  await riga.click();
  await expect(dispositivo(page, 'Dispositivo Bluetooth LE 00:11:22:33:44:55', true)).toBeVisible({ timeout: 8_000 });
  await expect(riquadro(page).locator('.dash-sis-errore:not([hidden])')).toHaveCount(0);
  const collegati = (await chiamate(app)).filter((c) => c[0] === 'btCollega').map((c) => c[1]);
  expect(collegati).toEqual([{ indirizzo: '00:11:22:33:44:55', collega: true }]);
  // Un comando dal riquadro senza nome né indirizzo non mostra la frase tecnica scritta per il modello.
  const r = await page.evaluate(() => new Promise((ok) => chrome.runtime.sendMessage(
    { type: globalThis.SN_MSG.MSG.SISTEMA_COMANDA, richiesta: { cosa: 'bluetooth', dispositivo: '', collega: true } }, ok)));
  expect(r.ok).toBe(false);
  expect(r.frase).not.toMatch(/passa acceso/);
  expect(r.frase).toMatch(/riaprilo e riprova/);
});

test('il riquadro di sistema non ha più «Copia»: restano Nascondi e, sulla riga, «Copia il nome»', async ({ app }) => {
  await computerFinto(app, { dispositivi: [{ indirizzo: '00:11:22:33:44:55', nome: 'Cuffie', collegato: false }] });
  const page = await home(app);
  for (const v of ['batteria', 'rete', 'bluetooth', 'volume']) {
    await expect(voce(page, v)).toBeVisible({ timeout: 8_000 });
    // Il riquadro di Bluetooth e rete sta al tasto destro: il clic apre la loro app (#2396, #2400).
    await voce(page, v).click(v === 'bluetooth' || v === 'rete' ? { button: 'right' } : {});
    await expect(riquadro(page).locator('.dash-sis-altre .sn-select-option').first()).toBeVisible();
    await expect(riquadro(page).locator('.sn-select-option', { hasText: /^Copia$/ })).toHaveCount(0);
    await page.keyboard.press('Escape');
  }
});

test('un elenco che il sistema non finisce in tempo dice cosa è successo; uno arrivato a metà lo dice e si rilegge', async ({ app }) => {
  await computerFinto(app, { elenco: { ok: false, errore: 'tempo-comando' } });
  const page = await home(app);
  await expect(voce(page, 'bluetooth')).toBeVisible({ timeout: 8_000 });
  await voce(page, 'bluetooth').click({ button: 'right' });
  const errore = riquadro(page).locator('.dash-sis-elenco .dash-sis-errore');
  await expect(errore).toContainText('Il sistema non ha finito di leggere i dispositivi abbinati in tempo.', { timeout: 8_000 });
  await expect(errore).not.toContainText('Il sistema non ha eseguito il comando.');
  await riquadro(page).screenshot({ path: 'tests/.shots/2394-bluetooth-errore.png' }).catch(() => {});
  // Riprovare è a un clic, nel riquadro.
  const letture = async () => (await chiamate(app)).filter((c) => c[0] === 'btElenco').length;
  const fatte = await letture();
  await opzione(page, 'Rileggi l\'elenco').click();
  await expect.poll(letture).toBe(fatte + 1);
  await page.keyboard.press('Escape');

  await computerFinto(app, { elenco: { ok: true, acceso: true, parziale: true, dispositivi: [{ indirizzo: '00:11:22:33:44:55', nome: 'Cuffie', collegato: false }] } });
  await voce(page, 'bluetooth').click({ button: 'right' });
  await expect(dispositivo(page, 'Cuffie', false)).toBeVisible({ timeout: 8_000 });
  await expect(riquadro(page).locator('.dash-sis-parziale')).toHaveText(/ne può mancare qualcuno/);
  await riquadro(page).screenshot({ path: 'tests/.shots/2394-bluetooth-parziale.png' }).catch(() => {});
  const prima = (await chiamate(app)).filter((c) => c[0] === 'btElenco').length;
  await opzione(page, 'Rileggi l\'elenco').click();
  await expect.poll(async () => (await chiamate(app)).filter((c) => c[0] === 'btElenco').length).toBe(prima + 1);
});

test('l\'elenco si legge quando la home si apre: al clic sul riquadro i dispositivi ci sono già, poi si aggiorna', async ({ app }) => {
  const RITARDO = 1500;
  await computerFinto(app, { ritardo: RITARDO, dispositivi: [{ indirizzo: '00:11:22:33:44:55', nome: 'Cuffie', collegato: false }] });
  const page = await home(app);
  await expect(voce(page, 'bluetooth')).toHaveAttribute('title', 'Bluetooth acceso', { timeout: 8_000 });
  // La lettura parte da sola, senza clic.
  await expect.poll(async () => (await chiamate(app)).filter((c) => c[0] === 'btElenco').length, { timeout: 8_000 }).toBeGreaterThan(0);
  await page.waitForTimeout(RITARDO + 300);
  const t0 = Date.now();
  await voce(page, 'bluetooth').click({ button: 'right' });
  await expect(dispositivo(page, 'Cuffie', false)).toBeVisible();
  const dalClic = Date.now() - t0;
  console.log(`[#2394] clic → elenco: ${dalClic} ms (la lettura del sistema finto ne prende ${RITARDO})`);
  expect(dalClic).toBeLessThan(RITARDO);
  // Mostrato quello di prima, il riquadro dice che sta aggiornando e poi lo toglie.
  await expect(riquadro(page).locator('.dash-sis-aggiorno')).toBeVisible();
  await riquadro(page).screenshot({ path: 'tests/.shots/2394-bluetooth-aggiorno.png' }).catch(() => {});
  await expect(riquadro(page).locator('.dash-sis-aggiorno')).toBeHidden({ timeout: RITARDO + 5_000 });
  await page.screenshot({ path: 'tests/.shots/2394-bluetooth-elenco.png' }).catch(() => {});
});

// ── #2395 — solo chi è in vista, nell'ordine giusto, con un'icona e un nome che si capiscono ──

// Il modello dei dispositivi finto: risponde dal nome vero che gli arriva, e ricorda a chi ha risposto.
async function modelloDeiDispositivi(app, risposte) {
  await app.evaluate(async (_e, risposte) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.BT_DISPOSITIVO]: 'gemma' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__nomiChiesti = [];
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => {
      const u = String((messages.find((m) => m.role === 'user') || {}).content || '');
      const vero = (/Nome vero: ([^\n]+)/.exec(u) || [])[1];
      // Le altre funzioni della home che chiamano un modello non contano.
      if (vero == null) return { text: '', model: attempts[0].model, provider: attempts[0].provider, usage: {} };
      globalThis.__nomiChiesti.push(vero);
      const r = Object.entries(risposte).find(([k]) => vero.includes(k));
      return { text: r ? JSON.stringify(r[1]) : 'non so', model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
  }, risposte);
}

const RISPOSTE = {
  TREVI: { icona: 'cassaPiccola', nome: 'Cassa Trevi', nomeNuovo: 'Cassa Trevi nuova' },
  'LG CM1560': { icona: 'hifi', nome: 'Impianto LG', nomeNuovo: 'Impianto LG nuovo' },
  i17: { icona: 'inEar', nome: 'Cuffiette', nomeNuovo: 'Cuffiette nuove' },
};
const fa = (ms) => new Date(Date.now() - ms).toISOString();
const MINUTO = 60 * 1000;

test('#2395 i lontani stanno chiusi sotto «Non in vista», oltre i primi 5 c\'è «Altri», ogni riga ha icona e nome scelti dal modello', async ({ app }) => {
  await modelloDeiDispositivi(app, RISPOSTE);
  await computerFinto(app, { dispositivi: [
    // La cassa si dichiara cuffie (classe audio, cuffie): l'icona la decide il modello dal nome.
    { indirizzo: '00:11:22:33:44:01', nome: 'TREVI XF 480 KB', collegato: false, classe: 0x240418, visto: fa(MINUTO) },
    { indirizzo: '00:11:22:33:44:02', nome: 'LG CM1560(0E)', collegato: false, classe: 0x240428, visto: fa(2 * MINUTO) },
    { indirizzo: '00:11:22:33:44:03', nome: 'i17', collegato: false },
    { indirizzo: '00:11:22:33:44:04', nome: 'i17', collegato: false },
    { indirizzo: '00:11:22:33:44:05', nome: 'MX Master', collegato: false, classe: 0x2580 },
    { indirizzo: '00:11:22:33:44:06', nome: 'K380', collegato: false, classe: 0x2540 },
    { indirizzo: '00:11:22:33:44:07', nome: 'Pixel 8', collegato: false, classe: 0x5a020c },
    // Visto dal sistema tre giorni fa e mai sondato: non è in vista.
    { indirizzo: '00:11:22:33:44:08', nome: 'Vecchie cuffie', collegato: false, classe: 0x240404, visto: fa(3 * 24 * 60 * MINUTO), collegatoIl: fa(5 * 24 * 60 * MINUTO) },
  ] });
  const page = await home(app);
  await expect(voce(page, 'bluetooth')).toHaveAttribute('title', 'Bluetooth acceso', { timeout: 8_000 });
  // I nomi arrivano col precarico della home, prima del clic.
  await expect.poll(() => app.evaluate(() => globalThis.__nomiChiesti.length), { timeout: 10_000 }).toBe(8);
  const t0 = Date.now();
  await voce(page, 'bluetooth').click({ button: 'right' });
  const cassa = dispositivo(page, 'Cassa Trevi', false);
  await expect(cassa).toBeVisible({ timeout: 8_000 });
  console.log(`[#2395] clic → righe coi nomi: ${Date.now() - t0} ms`);
  await expect(cassa).toHaveAttribute('data-icona', 'cassaPiccola');
  await expect(cassa.locator('.dash-sis-disp-vero')).toHaveText('TREVI XF 480 KB');
  await expect(cassa.locator('svg')).toHaveCount(1);
  await expect(dispositivo(page, 'Impianto LG')).toHaveAttribute('data-icona', 'hifi');
  // Due i17: l'indirizzo li distingue, e senza sapere chi è arrivato dopo la seconda prende una lettera.
  await expect(dispositivo(page, 'Cuffiette')).toHaveCount(2);
  const nomi = await riquadro(page).locator('.dash-sis-disp .dash-sis-disp-nome').allTextContents();
  expect(nomi.filter((n) => n.startsWith('Cuffiette')).sort()).toEqual(['Cuffiette', 'Cuffiette B']);
  // Senza scelta del modello vale la classe dichiarata, e il nome vero.
  await expect(dispositivo(page, 'MX Master')).toHaveAttribute('data-icona', 'mouse');
  await expect(dispositivo(page, 'MX Master').locator('.dash-sis-disp-vero')).toHaveCount(0);
  // Sette in vista: cinque righe, poi «Altri» col numero, chiuso; il lontano sotto «Non in vista», chiuso.
  await expect(riquadro(page).locator('.dash-sis-disp:visible')).toHaveCount(5);
  const altri = riquadro(page).locator('.dash-sis-gruppo[data-gruppo="altri"]');
  const lontani = riquadro(page).locator('.dash-sis-gruppo[data-gruppo="lontani"]');
  await expect(altri).toContainText('Altri');
  await expect(altri.locator('.dash-sis-quanti')).toHaveText('2');
  await expect(lontani).toContainText('Non in vista');
  await expect(lontani.locator('.dash-sis-quanti')).toHaveText('1');
  await expect(dispositivo(page, 'Vecchie cuffie')).toBeHidden();
  await riquadro(page).screenshot({ path: 'tests/.shots/2395-bluetooth-riquadro.png' });
  await lontani.click();
  await expect(dispositivo(page, 'Vecchie cuffie')).toBeVisible();
  await expect(lontani).toHaveAttribute('aria-expanded', 'true');
  await altri.click();
  await expect(riquadro(page).locator('.dash-sis-disp:visible')).toHaveCount(8);
  await riquadro(page).screenshot({ path: 'tests/.shots/2395-bluetooth-aperto.png' });
  // Il nome del modello si chiede una volta per indirizzo: riaperto il riquadro, nessuna chiamata in più.
  await page.keyboard.press('Escape');
  await voce(page, 'bluetooth').click({ button: 'right' });
  await expect(dispositivo(page, 'Cassa Trevi')).toBeVisible({ timeout: 8_000 });
  await page.waitForTimeout(500);
  expect((await app.evaluate(() => globalThis.__nomiChiesti)).length).toBe(8);
});

test('#2395 il clic sulla riga collega e scollega; l\'hover dice cosa fa; il collegato sale in cima e si riconosce dall\'aspetto', async ({ app }) => {
  await modelloDeiDispositivi(app, RISPOSTE);
  await computerFinto(app, { dispositivi: [
    { indirizzo: '00:11:22:33:44:01', nome: 'Pixel 8', collegato: false },
    { indirizzo: '00:11:22:33:44:02', nome: 'TREVI XF 480 KB', collegato: false, classe: 0x240418 },
  ] });
  const page = await home(app);
  await expect(voce(page, 'bluetooth')).toBeVisible({ timeout: 8_000 });
  await voce(page, 'bluetooth').click({ button: 'right' });
  const cassa = dispositivo(page, 'Cassa Trevi', false);
  await expect(cassa).toBeVisible({ timeout: 8_000 });
  await expect(cassa).toHaveAttribute('title', /^Collega «Cassa Trevi»\nTREVI XF 480 KB$/);
  await cassa.click();
  const collegata = dispositivo(page, 'Cassa Trevi', true);
  await expect(collegata).toBeVisible({ timeout: 8_000 });
  await expect(collegata).toHaveAttribute('title', /^Scollega «Cassa Trevi»/);
  await expect(collegata).toHaveClass(/dash-sis-attuale/);
  await expect(riquadro(page).locator('.dash-sis-disp').first()).toContainText('Cassa Trevi');
  expect((await chiamate(app)).filter((c) => c[0] === 'btCollega').map((c) => c[1])).toEqual([{ indirizzo: '00:11:22:33:44:02', collega: true }]);
  await riquadro(page).screenshot({ path: 'tests/.shots/2395-bluetooth-collegata.png' });
  await collegata.click();
  await expect(dispositivo(page, 'Cassa Trevi', false)).toBeVisible({ timeout: 8_000 });
  expect((await chiamate(app)).filter((c) => c[0] === 'btCollega').map((c) => c[1].collega)).toEqual([true, false]);
  // Collega e Scollega restano anche nel tasto destro.
  await dispositivo(page, 'Cassa Trevi').click({ button: 'right' });
  await menuDi(page).voce('Collega').first().click();
  await expect.poll(async () => (await chiamate(app)).filter((c) => c[0] === 'btCollega').map((c) => c[1].collega)).toEqual([true, false, true]);
});

test('#2395 Rinomina dal tasto destro: il nome dell\'utente vince, il vero resta sotto; Esc lascia com\'era, «Togli il nome dato» lo toglie; lo stesso dalla chat', async ({ app }) => {
  test.setTimeout(90_000);
  await modelloDeiDispositivi(app, RISPOSTE);
  await computerFinto(app, { dispositivi: [
    { indirizzo: '00:11:22:33:44:03', nome: 'i17', collegato: false },
    { indirizzo: '00:11:22:33:44:04', nome: 'i17', collegato: false },
  ] });
  const page = await home(app);
  await expect(voce(page, 'bluetooth')).toBeVisible({ timeout: 8_000 });
  await expect.poll(() => app.evaluate(() => globalThis.__nomiChiesti.length), { timeout: 10_000 }).toBe(2);
  await voce(page, 'bluetooth').click({ button: 'right' });
  const seconda = dispositivo(page, 'Cuffiette B');
  await expect(seconda).toBeVisible({ timeout: 8_000 });
  const nomiDati = () => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).bluetoothNomi);

  // Esc: niente cambia, e il riquadro resta aperto.
  await seconda.click({ button: 'right' });
  await menuDi(page).voce('Rinomina…').first().click();
  const campo = riquadro(page).locator('.dash-sis-rinomina');
  await expect(campo).toBeFocused();
  await expect(campo).toHaveValue('Cuffiette B');
  await page.keyboard.type('Altro');
  await page.keyboard.press('Escape');
  await expect(campo).toHaveCount(0);
  await expect(riquadro(page)).toBeVisible();
  await expect(seconda).toBeVisible();
  expect(await nomiDati()).toEqual({});
  expect((await chiamate(app)).filter((c) => c[0] === 'btCollega')).toEqual([]);

  // Invio: il nome nuovo, col vero sotto; un nome con dentro del markup resta testo.
  await seconda.click({ button: 'right' });
  await menuDi(page).voce('Rinomina…').first().click();
  await page.keyboard.type('Cuffie di mamma <img src=x>');
  await page.keyboard.press('Enter');
  const mamma = dispositivo(page, 'Cuffie di mamma');
  await expect(mamma).toBeVisible({ timeout: 8_000 });
  await expect(mamma.locator('.dash-sis-disp-nome')).toHaveText('Cuffie di mamma <img src=x>');
  await expect(mamma.locator('.dash-sis-disp-vero')).toHaveText('i17');
  await expect(riquadro(page).locator('img')).toHaveCount(0);
  // L'altra non porta più la lettera: il nome dato la distingue già.
  await expect(dispositivo(page, 'Cuffiette')).toHaveCount(1);
  await expect(riquadro(page).locator('.dash-sis-disp-nome', { hasText: /^Cuffiette$/ })).toHaveCount(1);
  const [indirizzo] = Object.keys(await nomiDati());
  expect(await nomiDati()).toEqual({ [indirizzo]: 'Cuffie di mamma <img src=x>' });
  expect((await chiamate(app)).filter((c) => c[0] === 'btCollega')).toEqual([]);
  await riquadro(page).screenshot({ path: 'tests/.shots/2395-bluetooth-rinominata.png' });

  // Riaperta la home il nome resta.
  await page.reload();
  await expect(voce(page, 'bluetooth')).toBeVisible({ timeout: 8_000 });
  await voce(page, 'bluetooth').click({ button: 'right' });
  await expect(dispositivo(page, 'Cuffie di mamma')).toBeVisible({ timeout: 8_000 });

  // «Togli il nome dato» toglie il nome dato.
  await dispositivo(page, 'Cuffie di mamma').click({ button: 'right' });
  await menuDi(page).voce('Togli il nome dato').first().click();
  await expect(dispositivo(page, 'Cuffiette B')).toBeVisible({ timeout: 8_000 });
  expect(await nomiDati()).toEqual({});
  await page.keyboard.press('Escape');

  // Dalla chat, col nome che la home mostra: stessa porta, stesso risultato.
  await modelloFinto(app, [
    { toolCalls: [{ id: 'r1', name: 'BLUETOOTH', arguments: JSON.stringify({ dispositivo: 'Cuffiette B', rinomina: 'Cuffie di papà' }) }] },
    { text: 'Fatto.' },
  ]);
  await chiedi(page, 'chiama le altre i17 cuffie di papà');
  await expect.poll(nomiDati, { timeout: 20_000 }).toEqual({ [indirizzo]: 'Cuffie di papà' });
  await voce(page, 'bluetooth').click({ button: 'right' });
  await expect(dispositivo(page, 'Cuffie di papà')).toBeVisible({ timeout: 8_000 });
});

test('#2395 la conferma di Dimentica nomina il dispositivo come la riga: con due i17 si sa quale', async ({ app }) => {
  await modelloDeiDispositivi(app, RISPOSTE);
  await computerFinto(app, { dispositivi: [
    { indirizzo: '00:11:22:33:44:03', nome: 'i17', collegato: false },
    { indirizzo: '00:11:22:33:44:04', nome: 'i17', collegato: false },
  ] });
  const page = await home(app);
  await expect(voce(page, 'bluetooth')).toBeVisible({ timeout: 8_000 });
  await voce(page, 'bluetooth').click({ button: 'right' });
  const seconda = dispositivo(page, 'Cuffiette B');
  await expect(seconda).toBeVisible({ timeout: 10_000 });
  await seconda.click({ button: 'right' });
  await menuDi(page).voce('Dimentica…').first().click();
  const testo = await confirmText(page);
  expect(testo).toContain('Cuffiette B');
  expect(testo).toContain('i17');
  await clickConfirm(page, 'ok');
  await expect.poll(async () => (await chiamate(app)).filter((c) => c[0] === 'btDimentica').map((c) => c[1].indirizzo)).toEqual(['00:11:22:33:44:04']);
});

// Una ricerca dei vicini finta: presente chi sta in __vicini. `giro` fa un passo del giro e aspetta l'avviso alla home.
async function sondaFinta(app) {
  await app.evaluate(() => {
    globalThis.__vicini = new Set();
    globalThis.SN_DISPOSITIVI_VICINI.usaSonda(async (ind) => ({ presente: globalThis.__vicini.has(ind) }), { homeInVista: () => true });
  });
}
const sondati = (app, indirizzi) => app.evaluate(async (_e, ind) => {
  const V = globalThis.SN_DISPOSITIVI_VICINI;
  for (let i = 0; i < ind.length; i += 1) await V._perProve.giroSonda();
  const a = V._perProve.archivio();
  return ind.every((x) => a && a.bt[x] && a.bt[x].sonda);
}, indirizzi);
const presente = (app, ind) => app.evaluate((_e, c) => globalThis.SN_DISPOSITIVI_VICINI._perProve.archivio().bt[c].sonda.presente, ind);
const vicino = (app, ind, si) => app.evaluate((_e, { ind, si }) => { if (si) globalThis.__vicini.add(ind); else globalThis.__vicini.delete(ind); }, { ind, si });

test('#2395 Wi-Fi: le reti salvate che il computer non vede stanno chiuse sotto «Non in vista»', async ({ app }) => {
  await computerFinto(app, { reti: [
    { nome: 'Casa', attiva: true, inVista: true },
    { nome: 'Albergo Roma', attiva: false, inVista: false },
    { nome: 'Ufficio', attiva: false, inVista: true },
  ] });
  const page = await home(app);
  const rete = page.locator('#altro .dash-sis-voce[data-voce="rete"], #altro .dash-sis-voce[data-voce="wifi"]').first();
  await expect(rete).toBeVisible({ timeout: 8_000 });
  // #2400 — il clic apre l'app Wi-Fi: il riquadro rapido è al tasto destro.
  await rete.click({ button: 'right' });
  await expect(opzione(page, 'Ufficio')).toBeVisible({ timeout: 8_000 });
  const lontane = riquadro(page).locator('.dash-sis-gruppo[data-gruppo="lontani"]');
  await expect(lontane).toContainText('Non in vista');
  await expect(lontane.locator('.dash-sis-quanti')).toHaveText('1');
  await expect(opzione(page, 'Albergo Roma')).toBeHidden();
  await lontane.click();
  await expect(opzione(page, 'Albergo Roma')).toBeVisible();
  await riquadro(page).screenshot({ path: 'tests/.shots/2395-wifi-non-in-vista.png' });
});

test('#2395 il riquadro aperto si ridisegna da sé: il nome scelto dal modello e chi una ricerca ritrova arrivano senza riaprirlo', async ({ app }) => {
  test.setTimeout(90_000);
  await modelloDeiDispositivi(app, RISPOSTE);
  // Il modello risponde solo quando la prova lo libera.
  await app.evaluate(() => {
    const vero = globalThis.SN_PROVIDERS.completeWithFallback;
    const attesa = new Promise((r) => { globalThis.__liberaModello = r; });
    globalThis.SN_PROVIDERS.completeWithFallback = async (o) => { await attesa; return vero(o); };
  });
  await sondaFinta(app);
  const CASSA = '00:11:22:33:55:01';
  await computerFinto(app, { dispositivi: [
    { indirizzo: CASSA, nome: 'TREVI XF 480 KB 2', collegato: false, classe: 0x240418 },
    { indirizzo: '00:11:22:33:55:02', nome: 'Pixel 7', collegato: false, classe: 0x5a020c },
  ] });
  const page = await home(app);
  await expect(voce(page, 'bluetooth')).toBeVisible({ timeout: 8_000 });
  await expect.poll(() => sondati(app, [CASSA, '00:11:22:33:55:02']), { timeout: 20_000 }).toBe(true);
  await voce(page, 'bluetooth').click({ button: 'right' });
  // Lontana e senza il nome del modello: il nome vero, sotto «Non in vista».
  await expect(dispositivo(page, 'TREVI XF 480 KB 2')).toHaveCount(1, { timeout: 8_000 });
  await expect(dispositivo(page, 'TREVI XF 480 KB 2')).toBeHidden();
  await app.evaluate(() => globalThis.__liberaModello());
  await expect(dispositivo(page, 'Cassa Trevi')).toHaveCount(1, { timeout: 10_000 });
  // La cassa si accende: il giro la ritrova e la riga sale fra i primi, a riquadro aperto.
  await vicino(app, CASSA, true);
  await expect.poll(async () => { await sondati(app, [CASSA, '00:11:22:33:55:02']); return dispositivo(page, 'Cassa Trevi').isVisible(); }, { timeout: 15_000 }).toBe(true);
});

test('#2395 un ridisegno da solo non interrompe una rinomina né la riga di un comando in corso', async ({ app }) => {
  test.setTimeout(90_000);
  await modelloDeiDispositivi(app, RISPOSTE);
  await sondaFinta(app);
  const CASSA = '00:11:22:33:66:01';
  const TELEFONO = '00:11:22:33:66:02';
  await vicino(app, CASSA, true);
  await vicino(app, TELEFONO, true);
  await computerFinto(app, { dispositivi: [
    { indirizzo: CASSA, nome: 'TREVI XF 480 KB 3', collegato: false, classe: 0x240418 },
    { indirizzo: TELEFONO, nome: 'Pixel 6', collegato: false, classe: 0x5a020c },
  ] });
  const page = await home(app);
  await expect(voce(page, 'bluetooth')).toBeVisible({ timeout: 8_000 });
  await expect.poll(() => sondati(app, [CASSA, TELEFONO]), { timeout: 20_000 }).toBe(true);
  await voce(page, 'bluetooth').click({ button: 'right' });
  const telefono = dispositivo(page, 'Pixel 6');
  await expect(telefono).toBeVisible({ timeout: 8_000 });
  await expect(dispositivo(page, 'Cassa Trevi')).toBeVisible({ timeout: 10_000 });

  // Durante una rinomina la cassa sparisce: il campo resta col testo scritto, e il ridisegno arriva dopo l'Invio.
  await telefono.click({ button: 'right' });
  await menuDi(page).voce('Rinomina…').first().click();
  const campo = riquadro(page).locator('.dash-sis-rinomina');
  await expect(campo).toBeFocused();
  await page.keyboard.type('Telefono di Ale');
  await vicino(app, CASSA, false);
  await expect.poll(async () => { await sondati(app, [CASSA]); return presente(app, CASSA); }, { timeout: 15_000 }).toBe(false);
  await page.waitForTimeout(800);
  await expect(campo).toBeFocused();
  await expect(campo).toHaveValue(/Telefono di Ale$/);
  await page.keyboard.press('Enter');
  await expect(dispositivo(page, 'Telefono di Ale')).toBeVisible({ timeout: 8_000 });
  await expect(dispositivo(page, 'Cassa Trevi')).toBeHidden({ timeout: 8_000 });

  // Durante un collegamento la riga del comando non si rifà sotto il clic.
  await app.evaluate(() => { globalThis.__attesaCollega = new Promise((r) => { globalThis.__liberaCollega = r; }); });
  const riga = await dispositivo(page, 'Telefono di Ale').elementHandle();
  await dispositivo(page, 'Telefono di Ale').click();
  await expect.poll(async () => (await chiamate(app)).filter((c) => c[0] === 'btCollega').length).toBe(1);
  await vicino(app, CASSA, true);
  await expect.poll(async () => { await sondati(app, [CASSA]); return presente(app, CASSA); }, { timeout: 15_000 }).toBe(true);
  await page.waitForTimeout(800);
  expect(await riga.evaluate((el) => el.isConnected)).toBe(true);
  await app.evaluate(() => globalThis.__liberaCollega());
  await expect(dispositivo(page, 'Telefono di Ale', true)).toBeVisible({ timeout: 8_000 });
  await expect(dispositivo(page, 'Cassa Trevi')).toBeVisible({ timeout: 8_000 });
});
