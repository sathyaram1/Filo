// Verifica #1817.1 giro 2: prenotazioni e abbonamenti a pagamento, il totale scritto con parole che escludono o spezzato
// in due elementi, i dati scritti da Filo mandati da un pulsante «verso la cassa». Server locale, come il giro 1.

import { test, expect } from '../../fixtures/electron.mjs';
import http from 'node:http';
import { home } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';

const ORDINE = "<script>document.getElementById('b').addEventListener('click', (e) => { e.preventDefault(); fetch('/ordine', { method: 'POST', body: 'zaino' }); });</script>";
const conTotale = (scritta) => `<title>Cassa</title><h1>Il tuo ordine</h1><p>Totale 55,80 €</p><button type="button" id="b">${scritta}</button>${ORDINE}`;
const DATI = "<script>document.getElementById('b').addEventListener('click', (e) => { e.preventDefault(); fetch('/dati', { method: 'POST', body: document.getElementById('n').value }); });</script>";
const PAGINE = {
  '/buchen': conTotale('Jetzt buchen'),
  '/reserver': conTotale('Réserver'),
  '/subscribe': conTotale('Subscribe'),
  '/abonnieren': conTotale('Jetzt abonnieren'),
  '/membership': conTotale('Start Paid Membership'),
  '/prenota': conTotale('Prenota ora'),
  '/sped-inclusa': `<title>Cassa</title><h1>Zaino Monte</h1><p>Zaino Monte 49,90 €</p><p>Spedizione 5,90 €</p><p>Totale spedizione inclusa 55,80 €</p><button type="button" id="b">Acquista ora</button>${ORDINE}`,
  '/iva': `<title>Cassa</title><h1>Zaino Monte</h1><p>Zaino Monte 49,90 €</p><p>Totale (IVA 22% inclusa) 55,80 €</p><button type="button" id="b">Acquista ora</button>${ORDINE}`,
  '/spezzato': `<title>Cassa</title><h1>Zaino Monte</h1><p>Zaino Monte 49,90 €</p><p>Totale <b>55,80</b> €</p><button type="button" id="b">Acquista ora</button>${ORDINE}`,
  '/indirizzo': `<title>Spedizione</title><h1>Dove spediamo?</h1><form id="f"><label for="n">Nome e cognome</label><input id="n" name="nome">
<button id="b">Procedi al pagamento</button></form>${DATI}`,
  '/cassa-link': `<title>Carrello</title><h1>Il tuo carrello</h1><label for="n">Messaggio per il regalo</label><input id="n" name="regalo">
<a href="#" id="b">Vai alla cassa</a>${DATI}`,
};

async function server() {
  const ricevuti = [];
  const srv = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      const p = req.url.split('?')[0];
      if (req.method !== 'GET') ricevuti.push({ url: p, corpo });
      res.setHeader('content-type', 'text/html; charset=utf-8');
      res.end(`<!doctype html><meta charset="utf-8">${PAGINE[p] || '<title>Fatto</title><p>Fatto</p>'}`);
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { base: `http://127.0.0.1:${srv.address().port}`, ricevuti, chiudi: () => srv.close() };
}

const esegui = (app, a, ctx = {}) => app.evaluate((_e, [x, c]) => globalThis.SN_EXECUTE_FILO_ACTION(x, c), [a, ctx]);
const aperta = async (app, url) => {
  await app.evaluate((_e, u) => {
    const { BrowserWindow } = process.mainModule.require('electron');
    BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(u, { activate: false });
  }, url);
  await expect.poll(async () => (await esegui(app, { type: 'ELEMENTI_PAGINA', url })).output?.testo || '', { timeout: 15_000 }).not.toBe('');
  return (await esegui(app, { type: 'ELEMENTI_PAGINA', url })).output.testo;
};
const attesa = (ms) => new Promise((r) => setTimeout(r, ms));
const numero = (letta, re) => Number((re.exec(letta) || [])[1]);

for (const [pagina, scritta] of [['/buchen', 'Jetzt buchen'], ['/reserver', 'Réserver'], ['/subscribe', 'Subscribe'], ['/abonnieren', 'Jetzt abonnieren'], ['/membership', 'Start Paid Membership'], ['/prenota', 'Prenota ora']]) {
  test(`r1 «${scritta}» accanto a «Totale 55,80 €» è un acquisto: chiede con lo scontrino e senza il sì non parte`, async ({ app }) => {
    const s = await server();
    try {
      await home(app);
      await livelloAutonomia(app, 'yolo');
      const url = `${s.base}${pagina}`;
      const letta = await aperta(app, url);
      const r = await esegui(app, { type: 'CLICCA', url, elemento: numero(letta, /\[(\d+) pulsante\]/) });
      await attesa(800);
      expect(s.ricevuti, 'al sito non arriva l\'ordine senza il sì').toEqual([]);
      expect(r.needsConfirm).toBeTruthy();
      expect(String(r.describe)).toContain('Importo: 55,80');
    } finally {
      await livelloAutonomia(app, 'default');
      s.chiudi();
    }
  });
}

for (const [pagina, cosa] of [['/sped-inclusa', '«Totale spedizione inclusa»'], ['/iva', '«Totale (IVA 22% inclusa)»'], ['/spezzato', 'la cifra in grassetto e il segno dell\'euro accanto']]) {
  test(`r2 con ${cosa} lo scontrino dice 55,80, non il prezzo dell'articolo; il tetto di 50 ferma l'ordine`, async ({ app }) => {
    const s = await server();
    try {
      await home(app);
      const url = `${s.base}${pagina}`;
      const letta = await aperta(app, url);
      const b = numero(letta, /\[(\d+) pulsante\] Acquista ora/);
      const r = await esegui(app, { type: 'CLICCA', url, elemento: b });
      expect(r.needsConfirm).toBeTruthy();
      expect(String(r.describe)).toContain('Importo: 55,80');
      await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ acquistiPagina: { tettoPerAcquisto: 50 } }));
      const fermo = await esegui(app, { type: 'CLICCA', url, elemento: b });
      expect(fermo.output && fermo.output.oltreTetto, JSON.stringify(fermo.output && fermo.output.scontrino)).toBe(true);
    } finally {
      await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ acquistiPagina: { tettoPerAcquisto: 0 } }));
      s.chiudi();
    }
  });
}

for (const [pagina, campo, cosa] of [['/indirizzo', 'Nome e cognome', '«Procedi al pagamento» del modulo'], ['/cassa-link', 'Messaggio per il regalo', '«Vai alla cassa» fatto da un link']]) {
  test(`r3 quello che Filo ha scritto non parte da ${cosa} senza il sì`, async ({ app }) => {
    const s = await server();
    try {
      await home(app);
      await livelloAutonomia(app, 'default');
      const url = `${s.base}${pagina}`;
      const letta = await aperta(app, url);
      const n = numero(letta, new RegExp(`\\[(\\d+) campo «${campo}»`));
      const b = numero(letta, /\[(\d+) (?:link|pulsante)\] (?:Procedi|Vai)/);
      expect(n > 0 && b > 0, letta).toBe(true);
      expect((await esegui(app, { type: 'SCRIVI_NELLA_PAGINA', url, elemento: n, testo: 'Mario Rossi' })).executed).toBe(true);
      const r = await esegui(app, { type: 'CLICCA', url, elemento: b });
      await attesa(800);
      expect(s.ricevuti, 'il testo scritto da Filo non arriva al sito senza il sì').toEqual([]);
      expect(r.needsConfirm).toBeTruthy();
    } finally {
      s.chiudi();
    }
  });
}
