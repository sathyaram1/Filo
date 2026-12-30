// Verifica #3583, giro 1, rilievo 2: un tasto che muove soldi o manda qualcosa chiede il sì anche fuori da un modulo.
// Carica in una pagina vera ciò che il telefono ci mette: le altre prove del giro, in Kotlin, stanno in giro1.kt.
import { test, expect, chromium } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const A = 'android/app/src/main/assets/browserazioni/';
const MOTORE = `(function(){const globalThis={};\n${readFileSync(`${A}motore.js`, 'utf8')}\n${readFileSync(`${A}nella_pagina.js`, 'utf8')}\nwindow._X=(c)=>esegui(c)})()`;
const CHROME = '/usr/bin/google-chrome';

let browser; let server; let base; let html = '';
const arrivati = [];

test.beforeAll(async () => {
  browser = await chromium.launch(existsSync(CHROME) ? { executablePath: CHROME, args: ['--no-sandbox'] } : {});
  server = createServer((q, r) => {
    let corpo = '';
    q.on('data', (d) => { corpo += d; });
    q.on('end', () => {
      if (q.method === 'POST') arrivati.push(`${q.url} ${corpo}`);
      r.setHeader('content-type', 'text/html; charset=utf-8');
      r.end(`<!doctype html><meta charset="utf-8"><title>Prova</title>${html}`);
    });
  });
  await new Promise((f) => { server.listen(0, '127.0.0.1', f); });
  base = `http://127.0.0.1:${server.address().port}/`;
});
test.afterAll(async () => { await browser?.close(); server?.close(); });

async function apri(corpo) {
  html = corpo;
  arrivati.length = 0;
  const p = await browser.newPage();
  await p.goto(base);
  await p.evaluate(MOTORE);
  const fai = (c) => p.evaluate((x) => window._X(x), c);
  await fai({ op: 'leggi' });
  return { p, fai };
}

test('r2 «Esegui bonifico» sotto il riepilogo non parte senza un sì', async () => {
  const { p, fai } = await apri(`<h2>Riepilogo</h2><p>Bonifico di 500,00 € a Mario Rossi</p>
    <button onclick="fetch('/bonifico',{method:'POST',body:'500'})">Esegui bonifico</button>`);
  // Come fa il telefono quando il tasto non chiede: preme senza l'impronta di una conferma.
  await fai({ op: 'premi', rif: 1, impronta: '' });
  await p.waitForTimeout(500);
  expect(arrivati, 'il bonifico è arrivato alla banca senza che nessuno dicesse di sì').toEqual([]);
  expect(await fai({ op: 'guarda', rif: 1 })).toMatchObject({ chiede: true });
  await p.close();
});

for (const scritta of ['Trasferisci 200 €', 'Dona 10 €', 'Offri 50 €', 'Candidati', 'Passa a Premium', 'Firma', 'Sposta nel cestino', 'Autorizza']) {
  test(`r2 «${scritta}» fuori da un modulo chiede un sì`, async () => {
    const { p, fai } = await apri(`<h1>Il tuo conto</h1><button onclick="fetch('/fatto',{method:'POST'})">${scritta}</button>`);
    expect(await fai({ op: 'guarda', rif: 1 })).toMatchObject({ nome: scritta, chiede: true });
    await p.close();
  });
}
