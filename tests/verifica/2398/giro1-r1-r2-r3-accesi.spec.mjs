// Verifica #2398 giro 1: il giro a home chiusa con l'audio che suona, la domanda fuori da Filo, l'audio detto spostato.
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

// Il computer finto: `uscita` è la risposta del sistema allo spostamento dell'audio; `altri` dispositivi abbinati in più.
async function computerFinto(app, { cassaCollegata = false, uscita = { ok: true, uscita: 'spostata' }, altri = [] } = {}) {
  const disp = [
    { indirizzo: CUFFIE, nome: 'i17', collegato: false, classe: 0x240418 },
    { indirizzo: CASSA, nome: 'TREVI XF 480', collegato: cassaCollegata, classe: 0x240414 },
    ...altri.map((ind, k) => ({ indirizzo: ind, nome: `Cuffie ${k}`, collegato: false, classe: 0x240418 })),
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
      async btUscita(p) { traccia('btUscita', p); return a.uscita; },
      async btDimentica() { return { ok: true }; },
      async btCerca() { return { ok: true, acceso: true, dispositivi: [] }; },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
    globalThis.SN_BLUETOOTH_ACCESI._perProve.azzera();
    globalThis.SN_DISPOSITIVI_VICINI.usaSonda(async (ind) => ({ presente: globalThis.__vicini.has(ind) }), { homeInVista: () => true });
    await globalThis.SN_COMANDI_SISTEMA.comanda({ cosa: 'bluetooth', elenca: true });
  }, { stato: PARTENZA, disp, uscita });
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

test('r1 con la cassa che suona e la home chiusa, il giro non chiama i dispositivi abbinati uno dietro l\'altro', async ({ app }) => {
  const altri = ['AA:BB:CC:00:00:11', 'AA:BB:CC:00:00:12', 'AA:BB:CC:00:00:13', 'AA:BB:CC:00:00:14'];
  await computerFinto(app, { cassaCollegata: true, altri });
  const chiamati = await app.evaluate(async () => {
    await globalThis.SN_SISTEMA_MAIN._perProve.leggiOra();
    const sondati = [];
    const V = globalThis.SN_DISPOSITIVI_VICINI;
    V.usaSonda(async (ind) => { sondati.push(ind); return { presente: false }; }, {
      homeInVista: () => false,
      fuori: { utenteCe: () => true, sveglia: async () => true, riposa() {} },
    });
    V._perProve.giroFuoriSubito();
    await V._perProve.giroSonda();
    return sondati;
  });
  // Con l'audio che suona la home sonda al più un dispositivo al minuto: a home chiusa non di più.
  expect(chiamati.length).toBeLessThanOrEqual(1);
});

test('r2 cuffie accese con Filo dietro un\'altra app: cliccata la notifica dopo mezzo minuto, «Collega» c\'è e funziona', async ({ app, avvisi }) => {
  test.setTimeout(90_000);
  await computerFinto(app, { cassaCollegata: true });
  const pagina = await home(app);
  await sondato(app, CUFFIE, false);
  await app.evaluate(() => { globalThis.__filoAvvisoSistema.registroProva.length = 0; globalThis.__filoAvvisoSistema.impostaPerProva(false); });
  await pagina.waitForTimeout(300);
  await sondato(app, CUFFIE, true);
  await expect.poll(() => registro(app), { timeout: 8_000 }).toEqual([{ testo: expect.stringMatching(/^Collego .+\?$/), chiusa: false }]);
  // La notifica resta nel centro notifiche: l'utente la vede e la clicca dopo un po'.
  await pagina.waitForTimeout(25_000);
  expect(await registro(app)).toEqual([{ testo: expect.stringMatching(/^Collego .+\?$/), chiusa: false }]);
  await app.evaluate(() => { globalThis.__filoAvvisoSistema.impostaPerProva(true); globalThis.__filoAvvisoSistema.registroProva[0].clic(); });
  const az = (await avvisi()).locator('.shell-notif.show .shell-notif-action', { hasText: 'Collega' });
  await expect(az).toBeVisible({ timeout: 8_000 });
  await az.click();
  await expect.poll(() => chiamate(app, 'btCollega')).toEqual([{ indirizzo: CASSA, collega: false }, { indirizzo: CUFFIE, collega: true }]);
});

test('r3 cuffie collegate da sole ma l\'audio che il sistema non sposta: il toast non dice «Audio su»', async ({ app, avvisi }) => {
  await computerFinto(app, { cassaCollegata: false, uscita: { ok: false, errore: 'rifiutata' } });
  await home(app);
  await sondato(app, CUFFIE, false);
  await sondato(app, CUFFIE, true);
  await expect.poll(() => chiamate(app, 'btUscita')).toHaveLength(1);
  const toast = (await avvisi()).locator('.shell-notif.show .shell-notif-msg', { hasText: 'i17' });
  await expect(toast).toBeVisible({ timeout: 8_000 });
  await expect(toast).not.toHaveText(/^Audio su /);
});
