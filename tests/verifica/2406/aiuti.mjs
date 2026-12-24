// Il computer finto dell'app Volume per le prove del giro (#2406), come in tests/home-app-volume.spec.mjs.
import { expect } from '../../fixtures/electron.mjs';

export const PARTENZA = {
  batteria: { livello: 70, inCarica: false, collegata: false },
  rete: { online: true, tipo: 'wifi', nome: 'Casa' },
  bluetooth: { acceso: true, dispositivi: [] },
  volume: { livello: 40, muto: false },
  wifi: { acceso: true },
};
export const AUDIO = {
  uscite: [
    { id: 'casse', nome: 'Altoparlanti (Realtek Audio)', breve: 'Altoparlanti', icona: 'casse', attuale: true },
    { id: 'cuffie', nome: 'Cuffie (WH-1000XM4)', breve: 'WH-1000XM4', icona: 'cuffie', bluetooth: true },
    { id: 'monitor', nome: 'LG HDR 4K (NVIDIA)', breve: 'LG HDR 4K', icona: 'schermo' },
  ],
  ingressi: [{ id: 'interno', nome: 'Microfono interno', attuale: true }, { id: 'webcam', nome: 'Microfono della webcam' }],
  sessioni: [
    { pid: 71, id: 'vlc', nome: 'VLC media player', volume: 50, muto: false, attivo: false, uscita: 'casse', flussi: [2] },
    { pid: 70, id: 'spotify', nome: 'Spotify', volume: 70, muto: false, attivo: true, uscita: 'casse', flussi: [1] },
    { pid: 72, id: 'zoom', nome: 'Zoom', volume: 100, muto: false, attivo: true, uscita: 'cuffie', flussi: [3] },
  ],
};

export async function computerFinto(app, { audio = AUDIO, stato = PARTENZA, ritardo = 0 } = {}) {
  await app.evaluate(async (_, a) => {
    globalThis.__pc = JSON.parse(JSON.stringify(a.stato));
    globalThis.__audio = { ok: true, porta: true, ...JSON.parse(JSON.stringify(a.audio)) };
    globalThis.__chiamate = [];
    globalThis.__ritardo = a.ritardo;
    const traccia = (...x) => globalThis.__chiamate.push(x);
    const dorme = () => new Promise((r) => setTimeout(r, globalThis.__ritardo));
    const A = () => globalThis.__audio;
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async btElenco() { return { ok: true, acceso: true, dispositivi: [] }; },
      async wifiElenco() { return { ok: true, acceso: true, attuale: null, reti: [], scansione: [] }; },
      async audioElenco() { const x = JSON.parse(JSON.stringify(A())); await dorme(); return x; },
      async volume(p) {
        traccia('volume', p.livello ?? null, p.muto ?? null);
        await dorme();
        const pc = globalThis.__pc.volume;
        const prima = pc.livello;
        if (p.livello != null) pc.livello = p.livello;
        if (p.muto != null) pc.muto = p.muto;
        return { ok: true, volume: pc.livello, muto: pc.muto, prima };
      },
      async audioProgramma(p) {
        traccia('programma', p.programma, p.livello ?? null, p.muto ?? null);
        await dorme();
        const s = A().sessioni.find((x) => x.id === p.programma);
        if (!s) return { ok: false, errore: 'programma-muto' };
        const prima = s.volume;
        if (p.livello != null) s.volume = p.livello;
        if (p.muto != null) s.muto = p.muto;
        return { ok: true, volume: s.volume, muto: s.muto, prima };
      },
      async audioUscita(p) {
        traccia('uscita', p.programma || '', p.uscita, p.flusso);
        await dorme();
        if (p.programma) A().sessioni.find((x) => x.id === p.programma).uscita = p.uscita || 'casse';
        else for (const x of p.flusso === 'ingresso' ? A().ingressi : A().uscite) x.attuale = x.id === p.uscita;
        return { ok: true };
      },
    });
    globalThis.SN_COMANDI_SISTEMA._perProve.usaPiattaformaPannelli('win32');
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
  }, { audio, stato, ritardo });
}
export async function togliComputer(app) {
  await app.evaluate(() => {
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer(null);
    globalThis.SN_COMANDI_SISTEMA._perProve.usaPiattaformaPannelli(null);
    globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(null);
  }).catch(() => {});
}

export const chiamate = (app) => app.evaluate(() => globalThis.__chiamate);
export const voce = (page) => page.locator('#altro .dash-sis-voce[data-voce="volume"]');
export const appVol = (page) => page.locator('#volumeApp');
export const riga = (page, id) => appVol(page).locator(`.dash-vol-riga[data-id="${id}"]`);
export const nomi = (page) => appVol(page).locator('.dash-vol-nome').allTextContents();
export async function apri(page) {
  await expect(voce(page)).toBeVisible({ timeout: 8_000 });
  await voce(page).click();
  await expect(appVol(page)).toBeVisible();
}

export function wav(secondi) {
  const sr = 8000;
  const n = sr * secondi;
  const data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i += 1) data.writeInt16LE(Math.round(8000 * Math.sin(i / 3)), i * 2);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(sr, 24); h.writeUInt32LE(sr * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}
