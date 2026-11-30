// Aiuti delle prove del giro 3 di #1815: un WAV vero, il trascrittore finto della dettatura, il menu su un selettore.

import { expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

export function wav(secondi) {
  const sr = 8000;
  const n = Math.round(sr * secondi);
  const data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) data.writeInt16LE(Math.round(8000 * Math.sin(i / 3)), i * 2);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(sr, 24); h.writeUInt32LE(sr * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

// «PEZZO-n» al pezzo n; con `guasto: 'terzo'` dalla terza chiamata il servizio non risponde. Le domande del riquadro
// ricevono «RISPOSTA-DOMANDA».
export async function trascrittoreFinto(app, { guasto = '' } = {}) {
  await app.evaluate(async (_e, guasto) => {
    await globalThis.SN_STORAGE.setSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      modelRegistry: { ...globalThis.SN_TEST_MODELS.registry },
      models: { ...globalThis.SN_TEST_MODELS.models },
    });
    globalThis.__pezzi = [];
    globalThis.__chiamate = 0;
    const P = globalThis.SN_PROVIDER_OPENROUTER;
    P.transcribe = async ({ audioBase64 }) => {
      const n = ++globalThis.__chiamate;
      if (guasto === 'terzo' && n >= 3) { const e = new Error('Servizio in panne'); e.status = 500; throw e; }
      const secondi = (Buffer.from(String(audioBase64 || ''), 'base64').length - 44) / 32000;
      return { text: ` PEZZO-${globalThis.__pezzi.push({ secondi })} `, usage: { seconds: secondi, costUsd: 0.0001 }, generationId: null };
    };
    P.streamComplete = async ({ onDelta }) => { onDelta('RISPOSTA-DOMANDA'); return { text: 'RISPOSTA-DOMANDA', usage: {} }; };
  }, guasto);
}

export async function apriMenu(page, selettore) {
  await page.locator(selettore).click({ button: 'right', position: { x: 10, y: 10 } });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  return menu;
}
