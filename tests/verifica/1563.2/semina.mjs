// Un diario scritto dalla compattazione con un modello finto, come in tests/quaderno-diario.spec.mjs.
import { expect } from '../../fixtures/electron.mjs';
import { chiedi, chiamateAlModello } from '../../helpers/chatFinta.mjs';

export const QUADERNO = 'filo://quaderno/quaderno.html';
export const DIARIO = [
  { giorniFa: 2, h: 10, testo: 'scrivo la mail al relatore', riga: 'scritta la mail al relatore' },
  { giorniFa: 2, h: 15, testo: 'prenota il volo per Lisbona', riga: 'prenotato il volo per Lisbona' },
  { giorniFa: 0, h: 0, testo: 'porto Pepe dal veterinario', riga: 'portato Pepe dal veterinario' },
];

export const semina = (app, cose = DIARIO) => app.evaluate(async (_e, cose) => {
  const C = globalThis.SN_COMPATTAZIONE;
  const alle = (g, h) => { const d = new Date(); d.setDate(d.getDate() - g); d.setHours(h, 0, 0, 0); return d.getTime(); };
  for (const [i, c] of cose.entries()) {
    const ts = (dopo) => new Date(alle(c.giorniFa, c.h) + dopo).toISOString();
    await globalThis.SN_FILO_CHATS.append(`diario-${i}`, { role: 'user', text: c.testo, ts: ts(0) });
    await globalThis.SN_FILO_CHATS.append(`diario-${i}`, { role: 'filo', text: 'Va bene.', ts: ts(4000) });
  }
  C._dip.chiama = async ({ messages, motivo }) => {
    const t = messages[1].content;
    if (motivo === 'giorni') {
      const [, g, m] = t.match(/^GIORNO: (\d+)\/(\d+)/);
      return `${g}/${m}: ${t.split('\n').filter((r) => r.startsWith('- ')).map((r) => r.replace(/^- (\d+:\d+ )?/, '')).join(', ')}`;
    }
    const ore = [];
    for (const pezzo of t.split(/^(?=\[\d+\])/m)) {
      const n = Number((pezzo.match(/^\[(\d+)\]/) || [])[1]);
      for (const c of cose) if (n && pezzo.includes(c.testo)) ore.push({ testo: `${String(c.h).padStart(2, '0')}:00 ${c.riga}`, righe: [n] });
    }
    return JSON.stringify({ ore, memorie: [] });
  };
  const tetti = { giorni: 60, token: 100000, soglia: 70000, cache: '1h' };
  const r = await C.compatta({ incognito: false, motivo: 'prova', ora: Date.now() + 26 * 60 * 60 * 1000, tetti, forza: true });
  if (!r.fatto) throw new Error(r.motivo);
  await C.riassumiGiorni({});
}, cose);

export const riga = (page, t) => page.locator('.qd-riga', { hasText: t });
export const sezione = (app) => app.evaluate(() => globalThis.SN_COMPATTAZIONE.sezione(false));

export async function correggi(page, quale, nuovo) {
  await riga(page, quale).locator('.qd-tasto[title="Correggi"]').click({ force: true });
  await page.locator('.qd-campo').fill(nuovo);
  await page.locator('.qd-campo').press('Enter');
  await expect(riga(page, nuovo)).toHaveCount(1);
}

// Manda un messaggio in chat e ritorna tutto quello che il modello ha ricevuto con lui.
export async function manda(app, casa, testo, risposta) {
  await chiedi(casa, testo);
  await expect(casa.locator('.dash-bubble').filter({ hasText: risposta })).toBeVisible({ timeout: 15_000 });
  return JSON.stringify((await chiamateAlModello(app)).at(-1));
}
