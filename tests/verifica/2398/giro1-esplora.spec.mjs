// Verifica #2398 giro 1: cuffie accese con Filo dietro un'altra app, toast ignorato, nome con markup.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, ripristina } from '../../helpers/chatFinta.mjs';

const CUFFIE = 'AA:BB:CC:00:00:01';
const CASSA = 'AA:BB:CC:00:00:02';
const PARTENZA = {
  batteria: { livello: 70, inCarica: false, collegata: false },
  rete: { online: true, tipo: 'wifi', nome: 'Casa' },
  bluetooth: { acceso: true, dispositivi: [] },
  volume: { livello: 25, muto: false },
  wifi: { acceso: true },
};

async function computerFinto(app, { cassaCollegata = false, nomeCuffie = 'i17' } = {}) {
  const disp = [
    { indirizzo: CUFFIE, nome: nomeCuffie, collegato: false, classe: 0x240418 },
    { indirizzo: CASSA, nome: 'TREVI XF 480', collegato: cassaCollegata, classe: 0x240414 },
  ];
  await app.evaluate(async (_, a) => {
    globalThis.__pc = JSON.parse(JSON.stringify(a.stato));
    globalThis.__pcChiamate = [];
    globalThis.__vicini = new Set();
    const disp = a.disp.map((d) => ({ ...d }));
    const nomiCollegati = () => disp.filter((d) => d.collegato).map((d) => d.nome);
    globalThis.__pc.bluetooth.dispositivi = nomiCollegati();
    const traccia = (nome, p) => globalThis.__pcChiamate.push([nome, p || {}]);
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async btElenco() { return { ok: true, acceso: true, dispositivi: disp.map((d) => ({ ...d })) }; },
      async btCollega(p) {
        traccia('btCollega', p);
        const d = disp.find((x) => x.indirizzo === p.indirizzo);
        if (!d) return { ok: false, errore: 'nessun-dispositivo' };
        d.collegato = p.collega;
        globalThis.__pc.bluetooth.dispositivi = nomiCollegati();
        return { ok: true, collegato: p.collega };
      },
      async btUscita(p) { traccia('btUscita', p); return { ok: true, uscita: 'spostata' }; },
      async btDimentica() { return { ok: true }; },
      async btCerca() { return { ok: true, acceso: true, dispositivi: [] }; },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
    globalThis.SN_BLUETOOTH_ACCESI._perProve.azzera();
    globalThis.SN_DISPOSITIVI_VICINI.usaSonda(async (ind) => ({ presente: globalThis.__vicini.has(ind) }), { homeInVista: () => true });
    await globalThis.SN_COMANDI_SISTEMA.comanda({ cosa: 'bluetooth', elenca: true });
  }, { stato: PARTENZA, disp });
}

const chiamate = (app, nome) => app.evaluate((_e, n) => globalThis.__pcChiamate.filter((c) => c[0] === n).map((c) => c[1]), nome);
async function sondato(app, ind, presente) {
  await app.evaluate((_e, { ind, presente }) => { if (presente) globalThis.__vicini.add(ind); else globalThis.__vicini.delete(ind); }, { ind, presente });
  await expect.poll(() => app.evaluate(async (_e, { ind, presente }) => {
    const V = globalThis.SN_DISPOSITIVI_VICINI;
    await V._perProve.giroSonda();
    const v = V._perProve.archivio().bt[ind];
    return !!(v && v.sonda && v.sonda.presente === presente);
  }, { ind, presente }), { timeout: 10_000 }).toBe(true);
  await app.evaluate(() => globalThis.SN_BLUETOOTH_ACCESI._perProve.decisa());
}
const registro = (app) => app.evaluate(() => globalThis.__filoAvvisoSistema.registroProva.map((r) => ({ testo: r.testo, chiusa: r.chiusa })));

test.afterEach(async ({ app }) => {
  await app.evaluate(() => {
    globalThis.__filoAvvisoSistema.impostaPerProva(true);
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer(null);
    globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(null);
    globalThis.SN_DISPOSITIVI_VICINI._perProve.ripristina();
    globalThis.SN_BLUETOOTH_ACCESI._perProve.azzera();
  }).catch(() => {});
  await ripristina(app).catch(() => {});
});

for (const [nome, attesa] of [['subito', 2_000], ['dopo mezzo minuto', 25_000]]) {
  test(`A cuffie accese con Filo dietro un'altra app: notifica del sistema, e al clic ${nome} «Collega» c'è e funziona`, async ({ app, shell, avvisi }) => {
    test.setTimeout(90_000);
    await computerFinto(app, { cassaCollegata: true });
    const pagina = await home(app);
    await sondato(app, CUFFIE, false);
    await app.evaluate(() => { globalThis.__filoAvvisoSistema.registroProva.length = 0; globalThis.__filoAvvisoSistema.impostaPerProva(false); });
    await pagina.waitForTimeout(300);
    await sondato(app, CUFFIE, true);
    await expect.poll(() => registro(app), { timeout: 8_000 }).toEqual([expect.objectContaining({ testo: expect.stringMatching(/^Collego .+\?$/) })]);
    // L'utente sta ascoltando da un'altra app: vede la notifica e ci clicca.
    await pagina.waitForTimeout(attesa);
    const modello = () => shell.evaluate(() => [...document.querySelectorAll('.shell-notif')]
      .map((c) => ({ t: c.textContent.slice(0, 80), luogo: c.dataset.luogo || '', closing: c.dataset.closing || '' })));
    console.log('[A prima del clic]', nome, JSON.stringify(await modello()), JSON.stringify(await registro(app)));
    await app.evaluate(() => { globalThis.__filoAvvisoSistema.impostaPerProva(true); globalThis.__filoAvvisoSistema.registroProva[0].clic(); });
    await pagina.waitForTimeout(1500);
    console.log('[A dopo il clic]', nome, JSON.stringify(await modello()));
    const az = (await avvisi()).locator('.shell-notif.show .shell-notif-action', { hasText: 'Collega' });
    await expect(az).toBeVisible({ timeout: 8_000 });
    await az.click();
    await expect.poll(() => chiamate(app, 'btCollega')).toEqual([{ indirizzo: CASSA, collega: false }, { indirizzo: CUFFIE, collega: true }]);
  });
}

test('B toast ignorato: non torna finché le cuffie restano accese, torna dopo spente e riaccese', async ({ app, avvisi }) => {
  await computerFinto(app, { cassaCollegata: true });
  await home(app);
  await sondato(app, CUFFIE, false);
  await sondato(app, CUFFIE, true);
  const vista = await avvisi();
  const domanda = vista.locator('.shell-notif.show', { hasText: 'al posto di' });
  await expect(domanda).toBeVisible({ timeout: 8_000 });
  await expect(domanda).toHaveCount(0, { timeout: 30_000 });
  await sondato(app, CUFFIE, true);
  await vista.waitForTimeout(1500);
  await expect(domanda).toHaveCount(0);
  await sondato(app, CUFFIE, false);
  await sondato(app, CUFFIE, true);
  await expect(domanda).toBeVisible({ timeout: 8_000 });
  expect(await chiamate(app, 'btCollega')).toEqual([]);
});

test('C un nome col markup si legge com\'è nel toast', async ({ app, avvisi }) => {
  const nome = '<img src=x onerror="window.__rotto=1"><b>Cuffie</b>';
  await computerFinto(app, { cassaCollegata: true, nomeCuffie: nome });
  await home(app);
  await sondato(app, CUFFIE, false);
  await sondato(app, CUFFIE, true);
  const vista = await avvisi();
  const msg = vista.locator('.shell-notif.show .shell-notif-msg', { hasText: 'al posto di' });
  await expect(msg).toBeVisible({ timeout: 8_000 });
  await expect(msg).toContainText('<b>Cuffie</b>');
  expect(await vista.evaluate(() => window.__rotto || 0)).toBe(0);
  await expect(msg.locator('img, b')).toHaveCount(0);
});

test('E l\'audio che non si è spostato non si dice spostato', async ({ app, avvisi }) => {
  await computerFinto(app, { cassaCollegata: false });
  // Il sistema rifiuta di cambiare l'uscita: le cuffie sono collegate, l'audio resta dov'era.
  await app.evaluate(async () => {
    const disp = [
      { indirizzo: 'AA:BB:CC:00:00:01', nome: 'i17', collegato: false, classe: 0x240418 },
    ];
    globalThis.__pcChiamate = [];
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async btElenco() { return { ok: true, acceso: true, dispositivi: disp.map((d) => ({ ...d })) }; },
      async btCollega(p) { globalThis.__pcChiamate.push(['btCollega', p]); disp[0].collegato = p.collega; return { ok: true, collegato: p.collega }; },
      async btUscita(p) { globalThis.__pcChiamate.push(['btUscita', p]); return { ok: false, errore: 'rifiutata' }; },
      async btDimentica() { return { ok: true }; },
      async btCerca() { return { ok: true, acceso: true, dispositivi: [] }; },
    });
    await globalThis.SN_COMANDI_SISTEMA.comanda({ cosa: 'bluetooth', elenca: true });
  });
  await home(app);
  await sondato(app, CUFFIE, false);
  await sondato(app, CUFFIE, true);
  await expect.poll(() => chiamate(app, 'btUscita')).toHaveLength(1);
  const vista = await avvisi();
  const toast = vista.locator('.shell-notif.show .shell-notif-msg', { hasText: 'i17' });
  await expect(toast).toBeVisible({ timeout: 8_000 });
  await expect(toast).not.toHaveText(/^Audio su /);
});

test('F con la cassa che suona e la home chiusa, il giro non chiama i dispositivi uno dietro l\'altro', async ({ app }) => {
  const altri = ['AA:BB:CC:00:00:11', 'AA:BB:CC:00:00:12', 'AA:BB:CC:00:00:13', 'AA:BB:CC:00:00:14'];
  await computerFinto(app, { cassaCollegata: true });
  const chiamati = await app.evaluate(async (_e, altri) => {
    const disp = [
      { indirizzo: 'AA:BB:CC:00:00:01', nome: 'i17', collegato: false, classe: 0x240418 },
      { indirizzo: 'AA:BB:CC:00:00:02', nome: 'TREVI XF 480', collegato: true, classe: 0x240414 },
      ...altri.map((ind, k) => ({ indirizzo: ind, nome: `Cuffie ${k}`, collegato: false, classe: 0x240418 })),
    ];
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async btElenco() { return { ok: true, acceso: true, dispositivi: disp.map((d) => ({ ...d })) }; },
      async btCollega() { return { ok: true }; },
      async btUscita() { return { ok: true, uscita: 'gia' }; },
      async btDimentica() { return { ok: true }; },
      async btCerca() { return { ok: true, acceso: true, dispositivi: [] }; },
    });
    globalThis.__pc.bluetooth.dispositivi = ['TREVI XF 480'];
    await globalThis.SN_SISTEMA_MAIN._perProve.leggiOra();
    await globalThis.SN_COMANDI_SISTEMA.comanda({ cosa: 'bluetooth', elenca: true });
    const sondati = [];
    const V = globalThis.SN_DISPOSITIVI_VICINI;
    V.usaSonda(async (ind) => { sondati.push(ind); return { presente: false }; }, {
      homeInVista: () => false,
      fuori: { utenteCe: () => true, sveglia: async () => true, riposa() {} },
    });
    V._perProve.giroFuoriSubito();
    await V._perProve.giroSonda();
    return sondati;
  }, altri);
  // Con l'audio che suona la home sonda al più un dispositivo al minuto: a home chiusa non di più.
  expect(chiamati.length).toBeLessThanOrEqual(1);
});

test('D Annulla dopo «Collega»: le cuffie si staccano, la cassa torna e l\'audio torna lì', async ({ app, avvisi }) => {
  await computerFinto(app, { cassaCollegata: true });
  await home(app);
  await sondato(app, CUFFIE, false);
  await sondato(app, CUFFIE, true);
  const vista = await avvisi();
  await vista.locator('.shell-notif.show .shell-notif-action', { hasText: 'Collega' }).click();
  const fatto = vista.locator('.shell-notif.show', { hasText: /Audio su/ });
  await expect(fatto).toBeVisible({ timeout: 8_000 });
  await fatto.locator('.shell-notif-action', { hasText: 'Annulla' }).click();
  await expect.poll(() => chiamate(app, 'btCollega')).toEqual([
    { indirizzo: CASSA, collega: false }, { indirizzo: CUFFIE, collega: true },
    { indirizzo: CUFFIE, collega: false }, { indirizzo: CASSA, collega: true },
  ]);
  expect((await chiamate(app, 'btUscita')).map((x) => x.indirizzo)).toEqual([CUFFIE, CASSA]);
});
