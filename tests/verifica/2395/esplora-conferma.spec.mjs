// Esplorazione: quale conferma resta aperta dopo «collega le cuffie Sony» a Conservativo (giro 6).
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';
import { confirmText } from '../../helpers/confirm.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';

const PARTENZA = {
  batteria: { livello: 70, inCarica: false, collegata: false },
  rete: { online: true, tipo: 'wifi', nome: 'Ufficio 5G' },
  bluetooth: { acceso: true, dispositivi: [] },
  volume: { livello: 25, muto: false },
  wifi: { acceso: true },
};

test('dopo il collega in chat non resta aperta nessuna conferma', async ({ app }) => {
  await livelloAutonomia(app, 'conservativo');
  if (process.env.SENZA_NOMI) await app.evaluate(() => globalThis.SN_DISPOSITIVI_VICINI.usaModello(null));
  await app.evaluate(async (_, a) => {
    globalThis.__pc = JSON.parse(JSON.stringify(a.stato));
    globalThis.__pcChiamate = [];
    const pc = globalThis.__pc;
    const disp = a.dispositivi;
    const traccia = (nome, p) => globalThis.__pcChiamate.push([nome, p || {}]);
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async btElenco() { traccia('btElenco'); return { ok: true, acceso: true, dispositivi: disp.map((d) => ({ ...d })) }; },
      async btCollega(p) {
        traccia('btCollega', p);
        const d = disp.find((x) => x.indirizzo === p.indirizzo);
        d.collegato = p.collega;
        pc.bluetooth.dispositivi = disp.filter((x) => x.collegato).map((x) => x.nome);
        return { ok: true, collegato: p.collega };
      },
      async wifiElenco() { traccia('wifiElenco'); return { ok: true, acceso: true, reti: a.reti.map((r) => ({ nome: r, attiva: pc.rete.nome === r })), attuale: pc.rete.nome || null }; },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
  }, {
    stato: PARTENZA,
    dispositivi: [{ indirizzo: '00:11:22:33:44:55', nome: 'Cuffie Sony', collegato: false }, { indirizzo: '00:11:22:33:44:66', nome: 'Casse JBL', collegato: false }],
    reti: ['Casa', 'Ufficio 5G'],
  });
  const page = await home(app);
  await modelloFinto(app, [
    { toolCalls: [{ id: 'b1', name: 'BLUETOOTH', arguments: JSON.stringify({ dispositivo: 'le cuffie Sony' }) }] },
    { text: 'Fatto.' },
  ]);
  await chiedi(page, 'collega le cuffie Sony');
  await expect.poll(async () => (await app.evaluate(() => globalThis.__pcChiamate)).filter((c) => c[0] === 'btCollega').length, { timeout: 8_000 }).toBe(1);
  await ripristina(app);
  await modelloFinto(app, [
    { toolCalls: [{ id: 'w1', name: 'WIFI', arguments: JSON.stringify({ rete: 'la rete di casa' }) }] },
    { text: 'Ti chiedo conferma.' },
  ]);
  const visti = [];
  for (let i = 0; i < 60; i += 1) {
    const t = await confirmText(page);
    const host = await page.locator('.sn-confirm-host').count();
    if (t || host) visti.push(`${host}|${t}`);
    await page.waitForTimeout(100);
  }
  const chiamate = await app.evaluate(() => globalThis.__pcChiamate.map((c) => c[0]));
  console.log('CONFERME', JSON.stringify(visti.slice(0, 3)), 'CHIAMATE', JSON.stringify(chiamate));
  expect(visti).toEqual([]);
});
