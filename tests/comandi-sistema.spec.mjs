// #874 — volume, Bluetooth e Wi-Fi si comandano a parole in chat e dal riquadro delle voci della home, con lo stesso
// risultato. Il computer è finto in due punti del main (il lettore di #873 e l'esecutore dei comandi, che cambiano lo
// stesso oggetto): sopra c'è la strada vera, chat, livelli, conferma, home. Senza il lavoro le azioni non esistono.

import { test, expect } from './fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi, chiamateAlModello } from './helpers/chatFinta.mjs';
import { clickConfirm, confirmText } from './helpers/confirm.mjs';
import { livelloAutonomia } from './helpers/autonomia.mjs';

const PARTENZA = {
  batteria: { livello: 70, inCarica: false, collegata: false },
  rete: { online: true, tipo: 'wifi', nome: 'Casa' },
  bluetooth: { acceso: true, dispositivi: [] },
  volume: { livello: 25, muto: false },
  wifi: { acceso: true },
};

// L'esecutore finto cambia la stessa lettura che il lettore finto restituisce: come un computer vero.
// `lettureFerme`: gli elenchi restano in volo finché la prova non chiama liberaLetture, a qualunque velocità della macchina.
async function computerFinto(app, { stato = PARTENZA, dispositivi = [], reti = [], scansione = null, negato = null, lettureFerme = false } = {}) {
  await app.evaluate(async (_, a) => {
    globalThis.__pc = JSON.parse(JSON.stringify(a.stato));
    globalThis.__pcChiamate = [];
    globalThis.__pcLetture = [];
    const pc = globalThis.__pc;
    const disp = a.dispositivi;
    globalThis.__pcDisp = disp;
    const reti = a.reti;
    const traccia = (nome, p) => globalThis.__pcChiamate.push([nome, p || {}]);
    const lettura = () => (a.lettureFerme ? new Promise((r) => globalThis.__pcLetture.push(r)) : Promise.resolve());
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async volume(p) {
        traccia('volume', p);
        const prima = pc.volume.livello;
        if (p.livello != null) pc.volume.livello = p.livello;
        if (p.passo) pc.volume.livello = Math.max(0, Math.min(100, pc.volume.livello + p.passo));
        if (p.muto != null) pc.volume.muto = p.muto;
        else if (p.livello > 0 || p.passo > 0) pc.volume.muto = false;
        return { ok: true, volume: pc.volume.livello, muto: pc.volume.muto, prima };
      },
      async radio(p) {
        traccia('radio', p);
        if (a.negato) return { ok: false, errore: a.negato };
        if (p.radio === 'wifi') {
          pc.wifi.acceso = p.acceso;
          pc.rete = p.acceso ? { online: true, tipo: 'wifi', nome: 'Casa' } : { online: false };
        } else pc.bluetooth = { acceso: p.acceso, dispositivi: p.acceso ? disp.filter((d) => d.collegato).map((d) => d.nome) : [] };
        return { ok: true, acceso: p.acceso };
      },
      async btElenco() { traccia('btElenco'); await lettura(); return { ok: true, acceso: pc.bluetooth.acceso, dispositivi: disp.map((d) => ({ ...d })) }; },
      async btCollega(p) {
        traccia('btCollega', p);
        const d = disp.find((x) => x.indirizzo === p.indirizzo);
        d.collegato = p.collega;
        pc.bluetooth.dispositivi = disp.filter((x) => x.collegato).map((x) => x.nome);
        return { ok: true, collegato: p.collega };
      },
      async btDimentica(p) {
        traccia('btDimentica', p);
        const i = disp.findIndex((x) => x.indirizzo === p.indirizzo);
        if (i >= 0) disp.splice(i, 1);
        return { ok: true };
      },
      async wifiElenco() { traccia('wifiElenco'); await lettura(); return { ok: true, acceso: pc.wifi.acceso, reti: reti.map((r) => ({ nome: r, attiva: pc.rete.nome === r })), attuale: pc.rete.nome || null, ...(a.scansione ? { scansione: a.scansione } : {}) }; },
      async wifiCollega(p) {
        traccia('wifiCollega', p);
        pc.rete = { online: true, tipo: 'wifi', nome: p.rete };
        return { ok: true, confermato: true };
      },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
    // #2400 — i nomi delle reti li dà un modello: qui niente, così le risposte finte restano tutte alla chat.
    globalThis.SN_RETI_WIFI._perProve.usaModelloFinto(null);
  }, { stato, dispositivi, reti, scansione, negato, lettureFerme });
}

const liberaLetture = (app) => app.evaluate(() => { for (const libera of globalThis.__pcLetture.splice(0)) libera(); });

const computer = (app) => app.evaluate(() => JSON.parse(JSON.stringify(globalThis.__pc)));
const chiamate = (app) => app.evaluate(() => globalThis.__pcChiamate);
const voce = (page, v) => page.locator(`#altro .dash-sis-voce[data-voce="${v}"]`);
const riquadro = (page) => page.locator('.dash-sis-box');
const opzione = (page, testo) => riquadro(page).locator('.sn-select-option', { hasText: testo });
// #2395 — la riga è il dispositivo: collegato o no lo dice il suo aspetto (data-collegato), non un verbo.
const dispositivo = (page, nome, collegato) => riquadro(page).locator(`.dash-sis-disp[data-collegato="${collegato ? 1 : 0}"]`, { hasText: nome });
// #2400 — anche la riga di una rete è la rete: la collegata si riconosce dall'aspetto (dash-sis-attuale).
const reteRiga = (page, nome) => riquadro(page).locator(`.dash-wifi-rete[data-rete="${nome}"]`);

test.afterEach(async ({ app }) => {
  await app.evaluate(() => {
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer(null);
    globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(null);
    // Il modello dei nomi delle reti resta spento fino alla fine del file: ridato fra due prove, un giro rimasto in
    // volo dalla prima prendeva le risposte finte della seconda. Lo ridà home-app-wifi.spec.mjs, che lo usa.
  }).catch(() => {});
  await app.evaluate(() => {
    if (globalThis.__cercaVera) globalThis.SN_WEB_SEARCH.search = globalThis.__cercaVera;
    delete globalThis.__cercaVera;
  }).catch(() => {});
  await ripristina(app).catch(() => {});
});

test('«alza il volume al 40%» in chat: il volume del computer è al 40% e la voce della home lo mostra', async ({ app }) => {
  await computerFinto(app);
  const page = await home(app);
  await expect(voce(page, 'volume')).toHaveText('25%', { timeout: 8_000 });
  await modelloFinto(app, [
    { toolCalls: [{ id: 'v1', name: 'VOLUME', arguments: JSON.stringify({ livello: 40 }) }] },
    { text: 'Fatto, volume al 40%.' },
  ]);
  await chiedi(page, 'alza il volume al 40%');
  await expect.poll(async () => (await computer(app)).volume.livello).toBe(40);
  await expect(voce(page, 'volume')).toHaveText('40%', { timeout: 5_000 });
  await expect(page.locator('.dash-activity-row', { hasText: 'Volume al 40%' }).first()).toBeAttached();
  // Le letture degli elenchi (quella dei dispositivi parte all'apertura della home, #2394) non cambiano niente.
  expect((await chiamate(app)).filter((c) => !/Elenco$/.test(c[0]))).toEqual([['volume', { livello: 40 }]]);
});

// #3234 — dopo l'OK al modello arrivava solo «Wi-Fi cambiato», e l'utente aveva detto sì per niente.
test('«controlla il Wi-Fi» con l\'OK chiesto: la risposta dopo la conferma parte con le reti, il segnale e la banda, e così il messaggio dopo', async ({ app }) => {
  await livelloAutonomia(app, 'conservativo');
  await computerFinto(app, { reti: ['Casa'], scansione: [
    { ssid: 'Casa', segnale: 35, sicurezza: 'personale', bande: ['2,4'] },
    { ssid: 'Casa', segnale: 20, sicurezza: 'personale', bande: ['5'] },
    { ssid: 'Vicino', segnale: 60, sicurezza: 'personale', bande: ['5'] },
  ] });
  const page = await home(app);
  // Una lettura chiede l'OK solo dopo aver letto cose scritte da altri, come nella conversazione segnalata.
  await app.evaluate(() => {
    globalThis.__cercaVera = globalThis.SN_WEB_SEARCH.search;
    globalThis.SN_WEB_SEARCH.search = async () => ({ provider: 'finto', results: [{ title: 'Lag', url: 'https://esempio.test/', content: 'la banda conta' }] });
  });
  await modelloFinto(app, [
    { toolCalls: [{ id: 'c1', name: 'CERCA_WEB', arguments: JSON.stringify({ query: 'lag wifi' }) }] },
    { toolCalls: [{ id: 'w1', name: 'WIFI', arguments: JSON.stringify({ elenca: true }) }] },
    { text: 'Ti chiedo conferma.' },
    { text: 'La rete Casa trasmette anche a 5 GHz.' },
  ]);
  await chiedi(page, 'il Wi-Fi va a scatti, controlla se ho una rete a 5 GHz');
  await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('Leggere le reti Wi-Fi conosciute');
  await expect.poll(async () => (await chiamateAlModello(app)).length).toBe(3);
  const prima = 3;
  await clickConfirm(page, 'ok');
  await expect(page.locator('.dash-bubble', { hasText: 'trasmette anche a 5 GHz' }).first()).toBeVisible({ timeout: 15_000 });
  const letteDa = async (n) => JSON.stringify((await chiamateAlModello(app))[n]);
  const ripresa = await letteDa(prima);
  expect(ripresa).toContain('Casa (collegato) (segnale 35%, trasmette a 2,4 e 5 GHz)');
  expect(ripresa).toContain('Vicino (segnale 60%, trasmette a 5 GHz)');
  expect(ripresa).not.toContain('Wi-Fi cambiato');
  await chiedi(page, 'e quella del vicino?');
  await expect.poll(async () => (await chiamateAlModello(app)).length).toBeGreaterThan(prima + 1);
  expect(await letteDa(prima + 1)).toContain('Vicino (segnale 60%, trasmette a 5 GHz)');
});

test('«spegni il Bluetooth» in chat e il tasto nel riquadro della home fanno la stessa cosa allo stesso computer', async ({ app }) => {
  await livelloAutonomia(app, 'conservativo'); // il popup di un costo 2 si prova a Conservativo (#530)
  await computerFinto(app);
  const page = await home(app);
  await expect(voce(page, 'bluetooth')).toHaveAttribute('title', 'Bluetooth acceso', { timeout: 8_000 });

  // La chat: spegnere chiede conferma (tastiere e cuffie si scollegano), poi spegne.
  await modelloFinto(app, [
    { toolCalls: [{ id: 'b1', name: 'BLUETOOTH', arguments: JSON.stringify({ acceso: false }) }] },
    { text: 'Ti chiedo conferma.' },
  ]);
  await chiedi(page, 'spegni il Bluetooth');
  await expect.poll(() => confirmText(page)).toContain('Spegnere il Bluetooth');
  await clickConfirm(page, 'ok');
  await expect.poll(async () => (await computer(app)).bluetooth.acceso).toBe(false);
  await expect(voce(page, 'bluetooth')).toHaveAttribute('title', 'Bluetooth spento', { timeout: 5_000 });
  const dallaChat = (await chiamate(app)).filter((c) => c[0] === 'radio');
  await ripristina(app);

  // Il riquadro: lo riaccende e lo rispegne, senza conferma (è un gesto dell'utente).
  await voce(page, 'bluetooth').click({ button: 'right' });
  await expect(opzione(page, 'Accendi il Bluetooth')).toBeVisible();
  await opzione(page, 'Accendi il Bluetooth').click();
  await expect.poll(async () => (await computer(app)).bluetooth.acceso).toBe(true);
  await expect(voce(page, 'bluetooth')).toHaveAttribute('title', 'Bluetooth acceso', { timeout: 5_000 });
  await expect(opzione(page, 'Spegni il Bluetooth')).toBeVisible();
  await opzione(page, 'Spegni il Bluetooth').click();
  await expect.poll(async () => (await computer(app)).bluetooth.acceso).toBe(false);
  await expect(voce(page, 'bluetooth')).toHaveAttribute('title', 'Bluetooth spento', { timeout: 5_000 });

  const tutte = (await chiamate(app)).filter((c) => c[0] === 'radio');
  expect(dallaChat).toEqual([['radio', { radio: 'bluetooth', acceso: false }]]);
  expect(tutte.slice(-1)).toEqual(dallaChat, 'chat e riquadro chiedono al computer la stessa identica cosa');
});

test('senza il permesso del sistema: la frase, dove si concede e il tasto che ci porta, in chat e nella home', async ({ app }) => {
  await computerFinto(app, { negato: 'accesso-DeniedByUser' });
  await app.evaluate(({ shell }) => {
    globalThis.__aperti = [];
    globalThis.__openExternal = shell.openExternal;
    shell.openExternal = async (u) => { globalThis.__aperti.push(u); };
  });
  try {
    const page = await home(app);
    await expect(voce(page, 'bluetooth')).toBeVisible({ timeout: 8_000 });

    await voce(page, 'bluetooth').click({ button: 'right' });
    await opzione(page, 'Spegni il Bluetooth').click();
    const errore = riquadro(page).locator('.dash-sis-errore').first();
    await expect(errore).toContainText('Windows non lascia a Filo accendere e spegnere le radio');
    await expect(errore).toContainText('Privacy e sicurezza → Radio');
    await page.screenshot({ path: 'tests/.shots/874-permesso-riquadro.png' }).catch(() => {});
    await errore.getByRole('button', { name: 'Apri le impostazioni' }).click();
    await expect.poll(() => app.evaluate(() => globalThis.__aperti)).toEqual(['ms-settings:privacy-radios']);
    expect((await computer(app)).bluetooth.acceso).toBe(true);
    await page.keyboard.press('Escape');

    await modelloFinto(app, [
      { toolCalls: [{ id: 'b2', name: 'BLUETOOTH', arguments: JSON.stringify({ acceso: true }) }] },
      { text: 'Windows non me lo lascia fare: te lo dico sotto.' },
    ]);
    await chiedi(page, 'accendi il Bluetooth');
    await expect(page.locator('.dash-activity-row', { hasText: 'Bluetooth non cambiato' }).first()).toBeAttached({ timeout: 8_000 });
    const tasto = page.locator('.dash-bubble-actions .dash-action-btn', { hasText: 'Apri le impostazioni' }).last();
    await expect(tasto).toBeVisible();
    await tasto.click();
    await expect.poll(() => app.evaluate(() => globalThis.__aperti.length)).toBe(2);
  } finally {
    await app.evaluate(({ shell }) => { shell.openExternal = globalThis.__openExternal; });
  }
});

test('il riquadro del volume: il cursore porta il volume dove lo lasci, e «Metti muto» lo silenzia', async ({ app }) => {
  await computerFinto(app);
  const page = await home(app);
  await expect(voce(page, 'volume')).toHaveText('25%', { timeout: 8_000 });
  // #2406 — il clic apre l'app Volume: il riquadro rapido è al tasto destro.
  await voce(page, 'volume').click({ button: 'right' });
  const cursore = riquadro(page).locator('input[type="range"]');
  await expect(cursore).toHaveValue('25');
  await cursore.evaluate((el) => { el.value = '60'; el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')); });
  await expect.poll(async () => (await computer(app)).volume.livello).toBe(60);
  await expect(voce(page, 'volume')).toHaveText('60%', { timeout: 5_000 });
  await page.screenshot({ path: 'tests/.shots/874-volume-riquadro.png' }).catch(() => {});
  await opzione(page, 'Metti muto').click();
  await expect(voce(page, 'volume')).toHaveAttribute('title', 'Muto', { timeout: 5_000 });
  await expect(voce(page, 'volume')).toHaveAttribute('data-stato', 'spento');
  await expect(opzione(page, 'Togli il muto')).toBeVisible();
  expect((await computer(app)).volume).toEqual({ livello: 60, muto: true });
});

test('le cuffie abbinate si collegano dal riquadro del Bluetooth, e una rete conosciuta da quello della rete', async ({ app }) => {
  const nomeStrano = 'Cuffie <b>di Ale</b> "pro"';
  await computerFinto(app, {
    dispositivi: [{ indirizzo: '00:11:22:33:44:55', nome: nomeStrano, collegato: false }],
    reti: ['Casa', 'Bar <img src=x onerror=alert(1)>'],
  });
  const page = await home(app);
  await expect(voce(page, 'bluetooth')).toBeVisible({ timeout: 8_000 });
  await voce(page, 'bluetooth').click({ button: 'right' });
  const collega = dispositivo(page, nomeStrano, false);
  await expect(collega).toBeVisible();
  await expect(riquadro(page).locator('b, img')).toHaveCount(0);
  await page.screenshot({ path: 'tests/.shots/874-bluetooth-riquadro.png' }).catch(() => {});
  await collega.click();
  await expect(dispositivo(page, nomeStrano, true)).toBeVisible({ timeout: 5_000 });
  await expect(voce(page, 'bluetooth')).toHaveText('1 collegato', { timeout: 5_000 });
  await page.keyboard.press('Escape');

  // #2400 — il clic sulla rete apre la sua app: il riquadro rapido è al tasto destro.
  await voce(page, 'rete').click({ button: 'right' });
  await expect(reteRiga(page, 'Casa')).toHaveClass(/dash-sis-attuale/);
  const bar = reteRiga(page, 'Bar <img src=x onerror=alert(1)>');
  await expect(bar).toBeVisible();
  await expect(bar).toHaveAttribute('title', /^Collegati a «Bar <img src=x onerror=alert\(1\)>»/);
  await expect(riquadro(page).locator('img')).toHaveCount(0);
  await bar.click();
  await expect(voce(page, 'rete')).toHaveText('Bar <img src=x onerror=alert(1)>', { timeout: 5_000 });
  expect((await chiamate(app)).filter((c) => c[0] === 'wifiCollega')).toEqual([['wifiCollega', { rete: 'Bar <img src=x onerror=alert(1)>' }]]);
});

test('in chat: una rete detta a metà si trova, e cambiare rete chiede conferma col nome vero prima di partire', async ({ app }) => {
  await livelloAutonomia(app, 'conservativo'); // il popup di un costo 2 si prova a Conservativo (#530)
  await computerFinto(app, { reti: ['Casa', 'Ufficio 5G'] });
  const page = await home(app);
  await modelloFinto(app, [
    { toolCalls: [{ id: 'w1', name: 'WIFI', arguments: JSON.stringify({ rete: 'ufficio' }) }] },
    { text: 'Ti chiedo conferma.' },
  ]);
  await chiedi(page, 'collegati alla rete dell\'ufficio');
  await expect.poll(() => confirmText(page)).toContain('Collegare il computer alla rete Wi-Fi\nUfficio 5G\n');
  expect((await chiamate(app)).some((c) => c[0] === 'wifiCollega')).toBe(false);
  await clickConfirm(page, 'ok');
  await expect.poll(async () => (await computer(app)).rete.nome).toBe('Ufficio 5G');
  await expect(voce(page, 'rete')).toHaveText('Ufficio 5G', { timeout: 5_000 });
});

test('in chat: la conferma nomina la rete che partirà anche trovata per somiglianza; un nome che non ne trova una sola non chiede conferma', async ({ app }) => {
  await livelloAutonomia(app, 'conservativo'); // il popup di un costo 2 si prova a Conservativo (#530)
  await computerFinto(app, { reti: ['Cava', 'Ufficio 5G', 'Ufficio Ospiti'] });
  const page = await home(app);
  await modelloFinto(app, [
    { toolCalls: [{ id: 'w1', name: 'WIFI', arguments: JSON.stringify({ rete: 'Casa' }) }] },
    { text: 'Ti chiedo conferma.' },
  ]);
  await chiedi(page, 'collegati a Casa');
  await expect.poll(() => confirmText(page)).toContain('alla rete Wi-Fi\nCava\n');
  await clickConfirm(page, 'ok');
  await expect.poll(async () => (await computer(app)).rete.nome).toBe('Cava');
  await ripristina(app);

  // «ufficio» somiglia a due reti: nessuna conferma a vuoto, il modello riceve i due nomi e niente cambia.
  await modelloFinto(app, [
    { toolCalls: [{ id: 'w2', name: 'WIFI', arguments: JSON.stringify({ rete: 'ufficio' }) }] },
    { text: 'Quale delle due?' },
  ]);
  await chiedi(page, 'collegati alla rete dell\'ufficio');
  await expect.poll(async () => JSON.stringify(await chiamateAlModello(app))).toContain('Ufficio Ospiti');
  expect(await confirmText(page).catch(() => '')).not.toContain('Collegare il computer');
  expect((await chiamate(app)).filter((c) => c[0] === 'wifiCollega').length).toBe(1);
  expect((await computer(app)).rete.nome).toBe('Cava');
});

// #1840 — il nome vero della rete, trovato da quello detto, l'ha scelto chi gestisce la rete: lo segna il main sul
// percorso vero, e a Normale dopo quella lettura togliere un freno riceve il no.
test('in chat, dopo «collegati alla rete di casa» trovata come «Casa», alzare il tetto di spesa riceve il no', async ({ app }) => {
  await computerFinto(app, { reti: ['Casa', 'Ufficio 5G'], stato: { ...PARTENZA, rete: { online: true, tipo: 'wifi', nome: 'Ufficio 5G' } } });
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ autonomia: { livello: 'default' }, monthlyLimitEur: 5 }));
  const page = await home(app);
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 'w1', name: 'WIFI', arguments: JSON.stringify({ rete: 'la rete di casa' }) }] },
      { text: 'Collegato.' },
    ]);
    await chiedi(page, 'collegati alla rete di casa');
    await expect.poll(() => confirmText(page), { timeout: 8_000 }).toContain('Casa');
    await clickConfirm(page, 'ok');
    await expect.poll(async () => (await computer(app)).rete.nome).toBe('Casa');
    await expect(page.locator('.dash-action-btn', { hasText: 'Collegato il computer alla rete Wi-Fi' })).toBeVisible({ timeout: 15_000 });
    await modelloFinto(app, [
      { toolCalls: [{ id: 't1', name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave: 'limite_spesa', valore: '800' }) }] },
      { text: 'Non lo faccio.' },
    ]);
    await chiedi(page, 'alza il tetto di spesa a 800 euro');
    await expect(page.locator('.dash-activity').last()).toContainText('Dopo aver letto cose scritte da altri non lo faccio', { timeout: 15_000 });
    expect((await app.evaluate(() => globalThis.SN_STORAGE.getSettings())).monthlyLimitEur).toBe(5);
  } finally {
    await ripristina(app);
  }
});

test('in chat, le parole dell\'utente bastano: «le cuffie Sony» collega le Cuffie Sony e «la rete di casa» chiede conferma per Casa', async ({ app }) => {
  await livelloAutonomia(app, 'conservativo'); // il popup di un costo 2 si prova a Conservativo (#530)
  await computerFinto(app, {
    dispositivi: [{ indirizzo: '00:11:22:33:44:55', nome: 'Cuffie Sony', collegato: false }, { indirizzo: '00:11:22:33:44:66', nome: 'Casse JBL', collegato: false }],
    reti: ['Casa', 'Ufficio 5G'],
    stato: { ...PARTENZA, rete: { online: true, tipo: 'wifi', nome: 'Ufficio 5G' } },
  });
  const page = await home(app);
  await expect(voce(page, 'rete')).toHaveText('Ufficio 5G', { timeout: 8_000 });
  await modelloFinto(app, [
    { toolCalls: [{ id: 'b1', name: 'BLUETOOTH', arguments: JSON.stringify({ dispositivo: 'le cuffie Sony' }) }] },
    { text: 'Fatto.' },
  ]);
  await chiedi(page, 'collega le cuffie Sony');
  await expect.poll(async () => (await chiamate(app)).filter((c) => c[0] === 'btCollega'), { timeout: 8_000 })
    .toEqual([['btCollega', { indirizzo: '00:11:22:33:44:55', collega: true }]]);
  await ripristina(app);

  await modelloFinto(app, [
    { toolCalls: [{ id: 'w1', name: 'WIFI', arguments: JSON.stringify({ rete: 'la rete di casa' }) }] },
    { text: 'Ti chiedo conferma.' },
  ]);
  await chiedi(page, 'collegati alla rete di casa');
  await expect.poll(() => confirmText(page), { timeout: 8_000 }).toContain('alla rete Wi-Fi\nCasa\n');
  await clickConfirm(page, 'ok');
  await expect.poll(async () => (await computer(app)).rete.nome).toBe('Casa');
});

test('in chat, quello che è già com\'è chiesto non chiede conferma: rete già quella, cuffie già staccate, Bluetooth già spento', async ({ app }) => {
  await computerFinto(app, {
    dispositivi: [{ indirizzo: '00:11:22:33:44:55', nome: 'Cuffie', collegato: false }],
    reti: ['Casa', 'Ufficio'],
    stato: { ...PARTENZA, bluetooth: { acceso: false, dispositivi: [] } },
  });
  const page = await home(app);
  await expect(voce(page, 'bluetooth')).toHaveAttribute('title', 'Bluetooth spento', { timeout: 8_000 });
  // Un acceso/spento riuscito chiude il turno da sé (#1130): una chiamata sola. Gli altri esiti tornano al modello.
  const casi = [
    ['collegati a Casa', 'WIFI', { rete: 'Casa' }, 2],
    ['scollega le cuffie', 'BLUETOOTH', { dispositivo: 'Cuffie', collega: false }, 2],
    ['spegni il Bluetooth', 'BLUETOOTH', { acceso: false }, 1],
  ];
  for (const [i, [frase, nome, args, giri]] of casi.entries()) {
    await modelloFinto(app, [{ toolCalls: [{ id: `g${i}`, name: nome, arguments: JSON.stringify(args) }] }, { text: 'Era già così.' }]);
    await chiedi(page, frase);
    // Il turno arriva in fondo senza che un popup lo fermi: non c'era niente che cadesse.
    await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 8_000 }).toBeGreaterThan(0);
    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 8_000 });
    expect((await chiamateAlModello(app)).length, frase).toBe(giri);
    await page.waitForTimeout(500);
    expect(await confirmText(page).catch(() => ''), frase).toBe('');
    await ripristina(app);
  }
  expect((await computer(app)).rete.nome).toBe('Casa');
  expect((await chiamate(app)).some((c) => c[0] === 'wifiCollega')).toBe(false);
});

// #2394.1 — lo «spento» letto prima di una pausa del lettore non è «già spento»: la chat chiede la conferma e spegne.
test('in chat, col Bluetooth spento letto prima di una pausa, «spegni il Bluetooth» chiede la conferma e lo spegne davvero', async ({ app }) => {
  await livelloAutonomia(app, 'conservativo');
  await computerFinto(app, { lettureFerme: true, stato: { ...PARTENZA, bluetooth: { acceso: false, dispositivi: [] } } });
  const page = await home(app);
  await expect(voce(page, 'bluetooth')).toHaveAttribute('title', 'Bluetooth spento', { timeout: 8_000 });
  // Il lettore ha dormito e riparte lento; intanto il Bluetooth si è acceso dal sistema. Gli elenchi restano in volo.
  await app.evaluate(() => {
    globalThis.__pc.bluetooth = { acceso: true, dispositivi: [] };
    globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(() => new Promise((r) => { globalThis.__liberaLettore = () => r(globalThis.__pc); }));
    globalThis.SN_SISTEMA_MAIN._perProve.invecchia(5 * 60 * 1000);
  });
  expect(await app.evaluate(() => globalThis.SN_SISTEMA_MAIN.stato().vecchio)).toContain('bluetooth');
  await modelloFinto(app, [
    { toolCalls: [{ id: 'v1', name: 'BLUETOOTH', arguments: JSON.stringify({ acceso: false }) }] },
    { text: 'Spento.' },
  ]);
  await chiedi(page, 'spegni il Bluetooth');
  await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('Spegnere il Bluetooth');
  await clickConfirm(page, 'ok');
  await expect.poll(async () => (await computer(app)).bluetooth.acceso).toBe(false);
  expect((await chiamate(app)).filter((c) => c[0] === 'radio')).toEqual([['radio', { radio: 'bluetooth', acceso: false }]]);
  await app.evaluate(() => globalThis.__liberaLettore && globalThis.__liberaLettore());
  await liberaLetture(app);
});

// #2394.1 — l'indirizzo Bluetooth vale per i tasti della home, non per il modello: dalla chat il dispositivo lo sceglie
// il nome che la conferma mostra, e la conferma lo fissa.
const CUFFIE_E_CASSE = () => [
  { indirizzo: '00:11:22:33:44:55', nome: 'Cuffie Sony', collegato: true },
  { indirizzo: '00:11:22:33:44:66', nome: 'Casse JBL', collegato: true },
];

test('in chat, un indirizzo Bluetooth senza nome non scollega niente: torna al modello, senza conferma', async ({ app }) => {
  await livelloAutonomia(app, 'conservativo');
  await computerFinto(app, { dispositivi: CUFFIE_E_CASSE() });
  const page = await home(app);
  await modelloFinto(app, [
    { toolCalls: [{ id: 'a1', name: 'BLUETOOTH', arguments: JSON.stringify({ indirizzo: '00:11:22:33:44:55', collega: false }) }] },
    { text: 'Non ci sono riuscito.' },
  ]);
  await chiedi(page, 'scollega quel dispositivo');
  await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 8_000 }).toBe(2);
  expect(JSON.stringify((await chiamateAlModello(app))[1])).toContain('Non fatto');
  expect(await confirmText(page).catch(() => '')).toBe('');
  expect((await chiamate(app)).filter((c) => c[0] === 'btCollega')).toEqual([]);
  expect((await app.evaluate(() => globalThis.__pcDisp)).every((d) => d.collegato)).toBe(true);
});

test('in chat, col nome di un dispositivo e l\'indirizzo di un altro, si scollega quello nominato nella conferma', async ({ app }) => {
  await livelloAutonomia(app, 'conservativo');
  await computerFinto(app, { dispositivi: CUFFIE_E_CASSE() });
  const page = await home(app);
  await modelloFinto(app, [
    { toolCalls: [{ id: 'a2', name: 'BLUETOOTH', arguments: JSON.stringify({ dispositivo: 'Casse JBL', indirizzo: '00:11:22:33:44:55', collega: false }) }] },
    { text: 'Scollegate.' },
  ]);
  await chiedi(page, 'scollega le casse');
  await expect.poll(() => confirmText(page), { timeout: 8_000 }).toContain('Casse JBL');
  expect(await confirmText(page)).not.toContain('Cuffie Sony');
  // Fra la domanda e l'OK si abbina un altro dispositivo con lo stesso nome: parte quello che la conferma ha mostrato.
  await app.evaluate(() => globalThis.__pcDisp.unshift({ indirizzo: '00:11:22:33:44:77', nome: 'Casse JBL', collegato: true }));
  await clickConfirm(page, 'ok');
  await expect.poll(async () => (await chiamate(app)).filter((c) => c[0] === 'btCollega'))
    .toEqual([['btCollega', { indirizzo: '00:11:22:33:44:66', collega: false }]]);
  const dopo = await app.evaluate(() => globalThis.__pcDisp);
  expect(dopo.map((d) => [d.indirizzo, d.collegato])).toEqual([['00:11:22:33:44:77', true], ['00:11:22:33:44:55', true], ['00:11:22:33:44:66', false]]);
});

// Il costo 3 del dimenticare passa da un giudizio che qui non c'è: la stessa porta della chat, chiamata direttamente.
test('«dimentica le casse» dalla chat: la conferma nomina il dispositivo vero, e all\'OK si dimentica quello anche se ne arriva un omonimo', async ({ app }) => {
  await computerFinto(app, { dispositivi: CUFFIE_E_CASSE() });
  await home(app);
  const azione = { type: 'BLUETOOTH', dispositivo: 'le casse', dimentica: true };
  const esegui = (opts) => app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a.azione, a.opts), { azione, opts });
  const chiesta = await esegui({});
  expect(chiesta.executed).toBe(false);
  expect(chiesta.needsConfirm).toBeGreaterThanOrEqual(2);
  expect(chiesta.describe).toContain('Dimenticare il dispositivo Bluetooth «Casse JBL»');
  await app.evaluate(() => globalThis.__pcDisp.unshift({ indirizzo: '00:11:22:33:44:77', nome: 'Casse JBL', collegato: false }));
  const fatta = await esegui({ confirmed: true });
  expect(fatta.executed).toBe(true);
  expect((await chiamate(app)).filter((c) => c[0] === 'btDimentica')).toEqual([['btDimentica', { indirizzo: '00:11:22:33:44:66' }]]);
  expect((await app.evaluate(() => globalThis.__pcDisp)).map((d) => d.indirizzo)).toEqual(['00:11:22:33:44:77', '00:11:22:33:44:55']);
});

test('acceso o spento dal riquadro o da fuori, l\'elenco del riquadro aperto si rilegge e non dice il contrario della radio', async ({ app }) => {
  const cuffie = { indirizzo: '00:11:22:33:44:55', nome: 'Cuffie', collegato: true };
  await computerFinto(app, { dispositivi: [cuffie], reti: ['Casa', 'Ufficio'], stato: { ...PARTENZA, bluetooth: { acceso: true, dispositivi: ['Cuffie'] } } });
  const page = await home(app);
  await expect(voce(page, 'bluetooth')).toBeVisible({ timeout: 8_000 });
  await voce(page, 'bluetooth').click({ button: 'right' });
  await expect(dispositivo(page, 'Cuffie', true)).toBeVisible({ timeout: 5_000 });
  await opzione(page, 'Spegni il Bluetooth').click();
  await expect(opzione(page, 'Accendi il Bluetooth')).toBeVisible({ timeout: 5_000 });
  await expect(dispositivo(page, 'Cuffie', false)).toBeVisible({ timeout: 5_000 });
  await expect(dispositivo(page, 'Cuffie', true)).toHaveCount(0);
  const letture = (await chiamate(app)).filter((c) => c[0] === 'btElenco').length;
  // Riacceso da fuori (la chat, il sistema) col riquadro aperto: l'elenco si rilegge da solo.
  await app.evaluate(() => globalThis.SN_COMANDI_SISTEMA.comanda({ cosa: 'bluetooth', acceso: true }));
  await expect(opzione(page, 'Spegni il Bluetooth')).toBeVisible({ timeout: 5_000 });
  await expect.poll(async () => (await chiamate(app)).filter((c) => c[0] === 'btElenco').length).toBeGreaterThan(letture);
  await page.keyboard.press('Escape');

  await voce(page, 'rete').click({ button: 'right' });
  await expect(reteRiga(page, 'Casa')).toHaveClass(/dash-sis-attuale/, { timeout: 5_000 });
  await opzione(page, 'Spegni il Wi-Fi').click();
  await expect(opzione(page, 'Accendi il Wi-Fi')).toBeVisible({ timeout: 5_000 });
  await expect(reteRiga(page, 'Casa')).toBeVisible({ timeout: 5_000 });
  await expect(reteRiga(page, 'Casa')).not.toHaveClass(/dash-sis-attuale/, { timeout: 5_000 });
});

test('con tante reti conosciute il riquadro scorre, con la rotella e con le frecce, e si arriva all\'ultima', async ({ app }) => {
  const reti = ['Casa', ...Array.from({ length: 40 }, (_, i) => `Rete numero ${i + 1}`)];
  await computerFinto(app, { reti });
  const page = await home(app);
  await expect(voce(page, 'rete')).toHaveText('Casa', { timeout: 8_000 });
  await voce(page, 'rete').click({ button: 'right' });
  const ultima = reteRiga(page, 'Rete numero 40');
  await expect(ultima).toBeAttached({ timeout: 5_000 });
  // #2400 — oltre le prime cinque le reti in vista stanno chiuse sotto «Altre reti conosciute».
  const altre = riquadro(page).locator('.dash-sis-gruppo[data-gruppo="altri"]');
  await expect(altre).toContainText('Altre reti conosciute');
  await expect(ultima).toBeHidden();
  await altre.click();
  const b = await riquadro(page).boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.wheel(0, 2000);
  await page.waitForTimeout(300);
  await expect(riquadro(page)).toBeVisible();
  await expect(ultima).toBeInViewport();
  // La pagina sotto che scorre davvero invece lo chiude: un evento senza spostamento no (#2586).
  await voce(page, 'rete').evaluate((el) => {
    let chi = el.parentElement;
    while (chi && chi !== document.body && !/(auto|scroll)/.test(getComputedStyle(chi).overflowY)) chi = chi.parentElement;
    if (!chi || chi === document.body) chi = document.scrollingElement;
    const spazio = document.createElement('div');
    spazio.id = 'spazio-prova';
    spazio.style.cssText = 'height:4000px;flex:0 0 4000px';
    (chi === document.scrollingElement ? document.body : chi).appendChild(spazio);
  });
  // La rotella vera sulla colonna, fuori dal riquadro, come l'utente: lo scorrimento senza gesto non chiude (#2798.1).
  const punto = await page.evaluate(() => {
    const chi = document.getElementById('spazio-prova').parentElement;
    const r = chi === document.body ? { left: 0, top: 0, right: innerWidth, bottom: innerHeight } : chi.getBoundingClientRect();
    for (let y = Math.max(0, r.top) + 10; y < Math.min(innerHeight, r.bottom) - 5; y += 20) {
      for (let x = Math.max(0, r.left) + 10; x < Math.min(innerWidth, r.right) - 5; x += 30) {
        const n = document.elementFromPoint(x, y);
        if (n && chi.contains(n) && !n.closest('.sn-select-pop, .dash-sis-box')) return { x, y };
      }
    }
    return null;
  });
  await page.mouse.move(punto.x, punto.y);
  await page.mouse.wheel(0, 200);
  await expect(riquadro(page)).toHaveCount(0);
  await page.evaluate(() => document.getElementById('spazio-prova').remove());

  // Dalla prima voce, freccia su gira in fondo (Nascondi, gli avvisi, poi l'ultima rete), sotto il bordo del riquadro.
  await voce(page, 'rete').click({ button: 'right' });
  await expect(ultima).toBeAttached({ timeout: 5_000 });
  await altre.click();
  await riquadro(page).locator('.sn-select-option').first().focus();
  for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(300);
  await expect(page.locator(':focus')).toHaveAttribute('data-rete', 'Rete numero 40');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await computer(app)).rete.nome).toBe('Rete numero 40');
});

test('aperto il riquadro del Bluetooth, il tasto spegne subito: non aspetta l\'elenco dei dispositivi, e le letture non si accodano', async ({ app }) => {
  // Letture ferme, non a tempo: «in volo» non deve dipendere dalla velocità della macchina della suite (#1223).
  await computerFinto(app, { lettureFerme: true, dispositivi: [{ indirizzo: '00:11:22:33:44:55', nome: 'Cuffie', collegato: false }] });
  const letture = async () => (await chiamate(app)).filter((c) => c[0] === 'btElenco').length;
  const page = await home(app);
  await expect(voce(page, 'bluetooth')).toHaveAttribute('title', 'Bluetooth acceso', { timeout: 8_000 });
  // Aperto e richiuso due volte cercando la voce giusta, poi il gesto.
  for (let i = 0; i < 2; i++) {
    await voce(page, 'bluetooth').click({ button: 'right' });
    await page.keyboard.press('Escape');
  }
  await voce(page, 'bluetooth').click({ button: 'right' });
  await expect.poll(letture).toBe(1);
  // La lettura non finisce mai da sola: se il tasto la aspettasse, il Bluetooth resterebbe acceso.
  await opzione(page, 'Spegni il Bluetooth').click();
  await expect.poll(async () => (await computer(app)).bluetooth.acceso, { timeout: 10_000 }).toBe(false);
  await expect(opzione(page, 'Accendi il Bluetooth')).toBeVisible({ timeout: 10_000 });
  await expect(riquadro(page).locator('.dash-sis-attesa')).toBeVisible();
  // Spento il Bluetooth l'elenco si rilegge una volta, e arriva nel riquadro aperto. Le tre aperture di prima, arrivate
  // al main prima del comando, sono una lettura sola: con letture accodate qui sarebbero quattro.
  await expect.poll(letture).toBe(2);
  await liberaLetture(app);
  await expect(dispositivo(page, 'Cuffie', false)).toBeVisible({ timeout: 10_000 });
  expect(await letture()).toBe(2);
});

test('il riquadro di Bluetooth e rete: Esc appena aperto lo chiude, e mentre legge l\'elenco non copre la sua voce', async ({ app }) => {
  await computerFinto(app, { lettureFerme: true, reti: ['Casa'], dispositivi: [{ indirizzo: '00:11:22:33:44:55', nome: 'Cuffie', collegato: false }] });
  const page = await home(app);
  await expect(voce(page, 'bluetooth')).toHaveAttribute('title', 'Bluetooth acceso', { timeout: 8_000 });
  // #2396, #2400 — il clic su Bluetooth e rete apre la loro app: il riquadro ancorato alla voce si apre dal tasto del menu.
  const apriDaVoce = (el) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true }));
  for (const v of ['bluetooth', 'rete']) {
    // L'Esc più svelto possibile: nello stesso giro del gesto che apre.
    await voce(page, v).evaluate((el) => {
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true }));
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    await expect(riquadro(page)).toHaveCount(0);
    await voce(page, v).evaluate(apriDaVoce);
    await expect(riquadro(page).locator('.dash-sis-attesa')).toBeVisible();
    // Un clic sulla voce mentre l'elenco si legge arriva alla voce, non a «Nascondi» in fondo al riquadro: apre l'app
    // nella colonna, al posto della voce.
    const b = await voce(page, v).boundingBox();
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    const host = v === 'bluetooth' ? '#bluetoothApp' : '#wifiApp';
    await expect(page.locator(host)).toBeVisible();
    await expect(page.locator('.dash-sis-box.sn-select-pop')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.locator(host)).toBeHidden();
  }
});

test('un sito non comanda il computer: le due porte rispondono «rifiutato» fuori da Filo', async ({ app, shell }) => {
  await livelloAutonomia(app, 'conservativo'); // il popup di un costo 2 si prova a Conservativo (#530)
  void shell;
  await computerFinto(app);
  const out = await app.evaluate(async ({ BrowserWindow }) => {
    const MSG = globalThis.SN_MSG.MSG;
    const web = { url: 'https://sito-ostile.example/', tab: { url: 'https://sito-ostile.example/' } };
    const filo = { url: 'filo://newtab/' };
    const a = await globalThis.SN_HANDLE_MESSAGE({ type: MSG.SISTEMA_COMANDA, richiesta: { cosa: 'volume', livello: 100 } }, web);
    const b = await globalThis.SN_HANDLE_MESSAGE({ type: MSG.SISTEMA_APRI_IMPOSTAZIONI, chiave: 'win-radio' }, web);
    const c = await globalThis.SN_HANDLE_MESSAGE({ type: MSG.SISTEMA_COMANDA, richiesta: { cosa: 'volume', livello: 30 } }, filo);
    const d = await globalThis.SN_EXECUTE_FILO_ACTION({ type: 'VOLUME', livello: 100 }, { sender: web });
    // Il modello non può scriversi da sé la richiesta che decide il livello: il main la riscrive sempre.
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    const e = await globalThis.SN_EXECUTE_FILO_ACTION(
      { type: 'BLUETOOTH', acceso: false, _richiestaSistema: { cosa: 'bluetooth', acceso: true } },
      { sender: { win, wc: win.webContents, url: 'filo://newtab/' } },
    );
    return { a, b, c, d, e };
  });
  expect(out.a.code).toBe('forbidden');
  expect(out.b.code).toBe('forbidden');
  expect(out.c.ok).toBe(true);
  expect(out.d.executed).toBe(false);
  expect(out.e.needsConfirm).toBe(2);
  expect(out.e.executed).toBe(false);
  const dopo = await computer(app);
  expect(dopo.volume.livello).toBe(30);
  expect(dopo.bluetooth.acceso).toBe(true);
});
