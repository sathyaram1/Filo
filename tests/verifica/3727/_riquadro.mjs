// Il riquadro dei commenti di un blog, comune alle prove di #3727: si apre con «Apri i commenti», un clic in fondo lo chiude.
import { EDITOR, quanti, ricarica, scrive } from '../../helpers/editorDelSito.mjs';

export { quanti };
export const T = 'bella ricetta della nonna';
const CAMPI = {
  editor: EDITOR('id="box" role="textbox" aria-label="Scrivi un commento"'),
  textarea: '<textarea id="box" name="commento" aria-label="Scrivi un commento" style="width:420px;height:60px"></textarea>',
};
export const valore = (page) => page.evaluate(() => { const b = document.getElementById('box'); return b ? (b.value ?? b.innerText).trim() : null; });

// `bottoni` accanto al campo; `gesti` lo script che li lega con su(id, fai).
export const riquadro = (campo, bottoni, gesti) => `<!doctype html><html><head><meta charset="utf-8"><title>Blog</title></head><body style="margin:0;padding:24px;font-family:sans-serif">
<h2>Le torte di mele</h2><ul id="mandati"></ul><button id="apri">Apri i commenti</button><div id="v"></div><p id="stato"></p><p id="fuori" style="height:200px">fondo della pagina</p>
<script>const box = () => document.getElementById('box'); const leggi = () => { const b = box(); return (b.value ?? b.innerText).trim(); };
const metti = (t) => { const b = box(); if ('value' in b) b.value = t; else b.textContent = t; };
const pubblica = (t) => { const li = document.createElement('li'); li.textContent = t; document.getElementById('mandati').append(li); };
const dorme = (ms) => new Promise((ok) => setTimeout(ok, ms));
const spedisci = (t, u = location.pathname + '?api=1') => fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ corpo: t }) });
const v = document.getElementById('v'); const chiudi = () => v.replaceChildren(); const stato = (t) => { document.getElementById('stato').textContent = t; };
const su = (id, fai) => { document.getElementById(id).onclick = fai; };
const monta = () => { v.innerHTML = '<div>' + ${JSON.stringify(CAMPI[campo])} + ${JSON.stringify(bottoni)} + '</div>'; box().focus(); ${gesti} };
su('apri', () => { if (!box()) monta(); }); su('fuori', chiudi);</script></body></html>`;

export async function apreEScrive({ app, openTab, testServer }, html) {
  const page = await testServer.openReady(openTab, html);
  await page.locator('#apri').click();
  await scrive(page, app, T);
  return page;
}

// Cosa tiene Filo adesso, e cosa c'è nel riquadro riaperto dopo una ricarica, passato il tempo in cui Filo scriverebbe.
export async function dopoRicarica(page, app) {
  await page.waitForTimeout(2500);
  const tenuti = await quanti(app);
  await ricarica(page);
  await page.locator('#apri').click();
  await page.waitForTimeout(4500);
  return { campo: await valore(page), tenuti };
}
