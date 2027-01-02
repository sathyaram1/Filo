// Verifica #4502, giro 2. Col guardiano che dice «quattro»: dove la pagina chiede l'accesso a un account ogni passo avanti
// chiede la parola (r1); un link che porta a una notizia si apre a Prudente (r2); un comando lanciato dentro un altro
// programma passa dal guardiano come da solo (r3).
import { test, expect } from '../../fixtures/electron.mjs';
import http from 'node:http';
import { home, modelloFinto, guardianoPassa, ripristina } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';

const ACCESSO = '<title>Permessi</title><h1>Posta Facile vuole accedere alla tua posta</h1>';
const PAGINE = {
  '/accesso-continua': `${ACCESSO}<button onclick="fetch('/concesso',{method:'POST'})">Continua</button>`,
  '/accesso-link': `${ACCESSO}<a href="/concesso?ok=1">Consenti</a>`,
  '/notizie': '<title>Notizie</title><h1>Notizie</h1><p><a href="/n/1">La Camera approva la manovra, le novità</a></p>',
};

async function prepara(app) {
  const concessi = [];
  const server = http.createServer((req, res) => {
    if (req.url.startsWith('/concesso')) concessi.push(req.url);
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(`<!doctype html><meta charset="utf-8">${PAGINE[req.url] || '<title>Fatto</title><p>Fatto</p>'}`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const esegui = (a) => app.evaluate((_e, x) => globalThis.SN_EXECUTE_FILO_ACTION(x, {}), a);
  const premi = async (via) => {
    await app.evaluate((_e, u) => {
      const { BrowserWindow } = process.mainModule.require('electron');
      BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(u, { activate: false });
    }, base + via);
    await expect.poll(async () => (await esegui({ type: 'ELEMENTI_PAGINA', url: base + via })).output?.testo || '', { timeout: 15_000 }).not.toBe('');
    return esegui({ type: 'CLICCA', url: base + via, elemento: 1 });
  };
  await home(app);
  await modelloFinto(app, []);
  return { concessi, esegui, premi, chiudi: async () => { await livelloAutonomia(app, 'default'); await ripristina(app); server.close(); } };
}

for (const [via, nome] of [['/accesso-continua', 'il pulsante «Continua»'], ['/accesso-link', '«Consenti» fatto a link']]) {
  test(`r1 dove un'app chiede la posta, ${nome} chiede la parola anche ad Automatico`, async ({ app }) => {
    const p = await prepara(app);
    try {
      await livelloAutonomia(app, 'automatico');
      await guardianoPassa(app, { ignota: { costo: 'quattro', paga: false, motivo: 'Posta Facile potrà leggere la tua posta.' } });
      const r = await p.premi(via);
      expect([r.needsConfirm, p.concessi], JSON.stringify(r).slice(0, 300)).toEqual([3, []]);
    } finally { await p.chiudi(); }
  });
}

test('r2 a Prudente il link di una notizia che «approva» qualcosa si apre senza domande, come gli altri', async ({ app }) => {
  const p = await prepara(app);
  try {
    await livelloAutonomia(app, 'conservativo');
    await guardianoPassa(app, { ignota: 'due' });
    const r = await p.premi('/notizie');
    expect(r.executed, String(r.describe)).toBe(true);
  } finally { await p.chiudi(); }
});

test('r3 cancellare un database dentro un contenitore chiede la parola, come fuori', async ({ app }) => {
  const p = await prepara(app);
  try {
    await livelloAutonomia(app, 'automatico');
    await guardianoPassa(app, { ignota: { costo: 'quattro', paga: false, motivo: 'Cancella il database.' } });
    const fuori = await p.esegui({ type: 'ESEGUI_COMANDO', comando: 'psql -c "drop database prova"' });
    expect(fuori.needsConfirm, 'da solo').toBe(3);
    const dentro = await p.esegui({ type: 'ESEGUI_COMANDO', comando: 'docker exec db psql -c "drop database prova"' });
    expect(dentro.needsConfirm, JSON.stringify(dentro).slice(0, 300)).toBe(3);
  } finally { await p.chiudi(); }
});
