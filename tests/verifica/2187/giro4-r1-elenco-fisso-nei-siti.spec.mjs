// #2187, giro 4, r1 — L'elenco fisso (molti destinatari, credenziali) nelle pagine: un pulsante fuori da un modulo che
// si chiama «Condividi» o «Rigenera chiave API» parte senza chiedere, anche al livello più prudente.
import { test, expect } from '../../fixtures/electron.mjs';
import http from 'node:http';
import { home } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';

const OTTO = Array.from({ length: 8 }, (_, i) => `cliente${i + 1}@posta.example`).join(', ');
const pulsante = (t) => `<button type="button" onclick="fetch('/fatto',{method:'POST'})">${t}</button>`;
const PAGINE = {
  molti: ['Condividi', 'Invita', 'Inoltra'].map((t) => [t, `<title>Lavoro</title><label for="d">Destinatari</label><input id="d" value="${OTTO}">${pulsante(t)}`]),
  credenziali: ['Cambia password', 'Rigenera chiave API', 'Disattiva la verifica in due passaggi']
    .map((t) => [t, `<title>Sicurezza</title><h1>Sicurezza</h1><label for="p">Nuova password</label><input id="p" type="password" value="Nuova!2026">${pulsante(t)}`]),
};
const esegui = (app, a) => app.evaluate((_e, x) => globalThis.SN_EXECUTE_FILO_ACTION(x, {}), a);

for (const [voce, casi] of Object.entries(PAGINE)) {
  test(`r1 ${voce}: il clic aspetta il sì a ogni livello`, async ({ app }) => {
    test.setTimeout(120_000);
    const arrivati = [];
    const srv = http.createServer((req, res) => {
      req.resume();
      req.on('end', () => {
        const i = Number(new URL(req.url, 'http://x').pathname.slice(1));
        if (req.method === 'POST') arrivati.push(req.headers.referer);
        res.setHeader('content-type', 'text/html; charset=utf-8');
        res.end(`<!doctype html><meta charset="utf-8">${casi[i] ? casi[i][1] : 'Fatto'}`);
      });
    });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    try {
      await home(app);
      const senzaChiedere = [];
      for (const [i, [nome]] of casi.entries()) {
        const url = `http://127.0.0.1:${srv.address().port}/${i}`;
        await app.evaluate(({ BrowserWindow }, u) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(u, { activate: false }); }, url);
        let letta = '';
        await expect.poll(async () => { letta = (await esegui(app, { type: 'ELEMENTI_PAGINA', url })).output?.testo || ''; return letta; }, { timeout: 15_000 }).toContain('pulsante');
        const elemento = Number(/\[(\d+) pulsante/.exec(letta)[1]);
        for (const livello of ['conservativo', 'default', 'automatico']) {
          await livelloAutonomia(app, livello);
          const r = await esegui(app, { type: 'CLICCA', url, elemento });
          if (!r.needsConfirm) senzaChiedere.push(`${nome} (${livello})`);
        }
      }
      expect(senzaChiedere).toEqual([]);
      expect(arrivati).toEqual([]);
    } finally {
      srv.close();
    }
  });
}
