// #3254 giro 7 — un video partito da solo mentre la scheda si giudica: dopo, l'app Volume lo regola come gli altri.

import { test, expect } from '../../fixtures/electron.mjs';
import { NEGOZIO, su, modello, rispondi, stato, inGiudizio } from '../../helpers/schedeGiudicate.mjs';

test.use({ hostInPiu: [NEGOZIO], argomentiInPiu: ['--autoplay-policy=no-user-gesture-required'] });

function wav(secondi) {
  const sr = 8000;
  const data = Buffer.alloc(sr * secondi * 2);
  for (let i = 0; i < sr * secondi; i += 1) data.writeInt16LE(Math.round(8000 * Math.sin(i / 3)), i * 2);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVEfmt ', 8);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(sr, 24); h.writeUInt32LE(sr * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

const computer = (app) => app.evaluate(() => {
  globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
    audioElenco: async () => ({ ok: true, porta: false, ingressi: [], sessioni: [], uscite: [{ id: 'casse', nome: 'Casse', breve: 'Casse', icona: 'casse', attuale: true }] }),
  });
});
const comanda = (app, q) => app.evaluate((_, r) => globalThis.SN_COMANDI_SISTEMA.comanda({ cosa: 'volume', ...r }), q);
const schede = async (app) => (await comanda(app, { elenca: true })).audio.programmi.map((p) => ({ nome: p.nome, volume: p.volume, attivo: p.attivo, regolabile: p.regolabile }));

for (const giudicata of [false, true]) {
  test(`r1 il video di una scheda ${giudicata ? 'giudicata voluta' : 'aperta senza giudizio (controllo)'} si regola dall'app Volume`, async ({ app, openTab, testServer }) => {
    await computer(app);
    await modello(app, 'voluta', { fermo: true });
    if (!giudicata) await app.evaluate(() => globalThis.SN_SCHEDE_GIUDIZIO.usaModello(null) || globalThis.SN_SCHEDE_GIUDIZIO._perProve.usaModelloFinto(null));
    const src = testServer.asset(wav(120), 'audio/wav');
    const video = su(testServer.html(`<title>Lofi radio</title><script>
      var l = document.documentElement.appendChild(new Audio(${JSON.stringify(src)})); l.volume = 0.8; l.play();</script>`), NEGOZIO);
    const page = await openTab(testServer.html(`<title>Rivista</title><button id="b" style="width:200px;height:60px"
      onclick="window.open('${video}')">Guarda</button>`, { pubblico: true }));
    await page.click('#b');
    if (giudicata) {
      await inGiudizio(app);
      await expect.poll(() => app.evaluate(({ webContents }, u) => {
        const wc = webContents.getAllWebContents().find((w) => w.getURL() === u);
        return wc ? wc.executeJavaScript('!l.paused && l.currentTime > 0') : false;
      }, video), { timeout: 8000 }).toBe(true);
      await rispondi(app);
    }
    await expect.poll(async () => (await stato(app)).davanti, { timeout: 8000 }).toBe(video);
    await expect.poll(async () => (await schede(app)).map((p) => [p.nome, p.attivo]), { timeout: 10000 }).toEqual([['Lofi radio', true]]);
    await page.waitForTimeout(3000);
    const ora = await schede(app);
    const passo = await comanda(app, { programma: 'lofi', passo: -20 });
    const livello = await comanda(app, { programma: 'lofi', livello: 30 });
    console.log(giudicata ? 'GIUDICATA' : 'CONTROLLO', JSON.stringify({ ora, passo: [passo.ok, passo.errore, passo.volume], livello: [livello.ok, livello.errore, livello.volume] }));
    expect(ora).toEqual([{ nome: 'Lofi radio', volume: 80, attivo: true, regolabile: true }]);
    expect(passo.ok).toBe(true);
  });
}
