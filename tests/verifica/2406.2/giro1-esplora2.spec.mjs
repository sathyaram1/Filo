// Giro 1, esplorazione: un comando per conversazione (dopo un cambio d'uscita il successivo chiede conferma).
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { menuDi, superficieDelMenu } from '../../helpers/menuContestuale.mjs';

const SHOTS = process.env.FOTO || join('tests', '.shots', 'v2406-2');

async function computer(app, prepara) {
  await app.evaluate(async (_, p) => {
    globalThis.__a = {
      ok: true, porta: true,
      uscite: [
        { id: 'casse', nome: 'Altoparlanti (Realtek Audio)', breve: 'Casse', icona: 'casse', attuale: true, volume: 45, muto: false },
        { id: 'tv', nome: 'Televisore LG (NVIDIA)', breve: 'Televisore LG', icona: 'schermo', volume: 60, muto: false },
        { id: 'cuffie', nome: 'Cuffie (WH-1000XM4 Stereo)', breve: 'WH-1000XM4', icona: 'cuffie', bluetooth: true, volume: 50, muto: false },
        { id: 'viva', nome: 'Cuffie (WH-1000XM4 Hands-Free AG Audio)', breve: 'WH-1000XM4', icona: 'cuffie', bluetooth: true, vivavoce: true, volume: 50, muto: false },
      ],
      ingressi: [{ id: 'interno', nome: 'Microfono interno', attuale: true }, { id: 'btmic', nome: 'Cuffie (WH-1000XM4 Hands-Free)', breve: 'WH-1000XM4', bluetooth: true }],
      sessioni: [{ pid: 70, id: 'spotify', nome: 'Spotify', volume: 40, muto: true, attivo: true, uscita: 'casse', flussi: [1] }],
    };
    if (p === 'jbl') globalThis.__a.uscite.push({ id: 'jbl', nome: 'JBL Flip 5', breve: 'JBL Flip 5', icona: 'casse', bluetooth: true, volume: 50, muto: false });
    if (p === 'niente') globalThis.__a.uscite = globalThis.__a.uscite.filter((x) => !x.bluetooth);
    const A = () => globalThis.__a;
    const inUso = () => A().uscite.find((x) => x.attuale);
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async btElenco() { return { ok: true, acceso: true, dispositivi: [] }; },
      async audioElenco() { return JSON.parse(JSON.stringify(A())); },
      async volume(q) {
        const u = inUso();
        const era = { prima: u.volume, primaMuto: u.muto };
        if (q.livello != null) u.volume = q.livello; else if (q.passo) u.volume = Math.max(0, Math.min(100, u.volume + q.passo));
        if (q.muto != null) u.muto = q.muto; else if (q.livello > 0 || q.passo > 0) u.muto = false;
        return { ok: true, volume: u.volume, muto: u.muto, ...era };
      },
      async audioProgramma(q) {
        const s = A().sessioni.find((x) => x.id === q.programma);
        if (!s) return { ok: false, errore: 'programma-muto' };
        const prima = s.volume;
        if (q.livello != null) s.volume = q.livello; else if (q.passo) s.volume += q.passo;
        if (q.muto != null) s.muto = q.muto; else if (q.livello > 0 || q.passo > 0) s.muto = false;
        return { ok: true, volume: s.volume, muto: s.muto, prima };
      },
      async audioUscita(q) {
        if (q.programma) A().sessioni.find((x) => x.id === q.programma).uscita = q.uscita || inUso().id;
        else for (const x of q.flusso === 'ingresso' ? A().ingressi : A().uscite) x.attuale = x.id === q.uscita;
        return { ok: true };
      },
    });
  }, prepara);
}
test.afterEach(async ({ app }) => {
  await app.evaluate(() => globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer(null)).catch(() => {});
  await ripristina(app).catch(() => {});
});
const stato = (app) => app.evaluate(() => {
  const a = globalThis.__a; const s = a.sessioni[0] || {};
  return JSON.stringify({ esce: a.uscite.find((x) => x.attuale).id, mic: a.ingressi.find((x) => x.attuale).id, volumi: a.uscite.map((u) => `${u.id} ${u.volume}${u.muto ? 'm' : ''}`).join(', '), spotify: `${s.volume}${s.muto ? 'm' : ''} ${s.uscita}` });
});

for (const [detto, args, prepara, chiudi] of [
  ['audio sulle casse al 30%', { uscita: 'casse', livello: 30 }],
  ['alza Spotify', { programma: 'Spotify', verso: 'su' }],
  ['Spotify sul bluetooth al 20', { programma: 'Spotify', uscita: 'bluetooth', livello: 20 }],
  ['audio sul bluetooth', { uscita: 'bluetooth' }],
  ['audio sul bluetooth, due', { uscita: 'bluetooth' }, 'jbl'],
  ['cassa bluetooth, con la JBL', { uscita: 'cassa bluetooth' }, 'jbl'],
  ['cassa bluetooth, senza', { uscita: 'cassa bluetooth' }],
  ['bluetooth, niente collegato', { uscita: 'bluetooth' }, 'niente'],
  ['cuffie', { uscita: 'le cuffie' }],
  ['usa il microfono bluetooth', { microfono: 'bluetooth' }],
  ['computer in muto', { muto: true }],
  ['alza Spotify al 90, poi si chiude', { programma: 'Spotify', livello: 90 }, null, true],
]) {
  test(`uno: ${detto}`, async ({ app }) => {
    await computer(app, prepara);
    const page = await home(app);
    const prima = await stato(app);
    await modelloFinto(app, [{ toolCalls: [{ id: 'v', name: 'VOLUME', arguments: JSON.stringify(args) }] }, { text: 'Fatto.' }]);
    await chiedi(page, detto);
    const blocco = page.locator('#bubbles .dash-activity').last();
    await expect(blocco).toHaveAttribute('data-phase', 'done', { timeout: 15_000 });
    if (await blocco.getAttribute('data-filo') === 'gomitolo') await blocco.locator('.dash-activity-head').click();
    const r = blocco.locator('.dash-activity-row').last();
    if (!(await r.isVisible())) await blocco.locator('.dash-activity-seg').last().locator('.dash-activity-seg-head').click();
    await page.waitForTimeout(500);
    const esito = (await chiamateAlModello(app)).at(-1).filter((m) => m.role === 'tool').at(-1)?.content;
    console.log(`\n### ${detto}\n prima ${prima}\n dopo  ${await stato(app)}\n riga: ${await r.textContent()}\n al modello: ${JSON.stringify(esito)}`);
    if (chiudi) await app.evaluate(() => { globalThis.__a.sessioni = []; });
    await r.click({ button: 'right' });
    const sup = superficieDelMenu(page);
    await sup.locator('.sn-menu').first().waitFor({ timeout: 5000 });
    await page.waitForTimeout(250);
    const voci = await sup.locator('.sn-menu-item, .sn-menu-row-btn:not(.sn-menu-row-overflow)').evaluateAll((n) => n.map((x) => x.getAttribute('aria-label') || x.textContent.trim()));
    const a = voci.find((v) => /^Annulla ·/.test(v));
    console.log(' annulla:', a || 'non c\'è');
    if (!a) return;
    await menuDi(page).voce(a).first().click();
    if (chiudi) {
      await page.waitForTimeout(1200);
      await page.screenshot({ path: join(SHOTS, 'annullo-programma-chiuso.png') });
      console.log(' errore:', await page.locator('.dash-sis-errore:visible').allTextContents());
      return;
    }
    await expect.poll(() => stato(app)).toBe(prima);
    console.log(' annullato: torna tutto');
  });
}
