// Ciò che il telefono mette nelle pagine per agirci, provato in una pagina vera: cosa parte solo con un sì, e cosa resta
// all'utente. Il resto del lavoro nei siti ha le sue prove in Kotlin (CompitoTest, SitiSulTelefonoTest).
import { test, expect } from './fixtures/electron.mjs';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const legge = (nome) => readFileSync(fileURLToPath(new URL(`../android/app/src/main/assets/${nome}`, import.meta.url)), 'utf8');
// La chiusura è quella di NellaPagina.kt.
const NELLA_PAGINA = `(function(){const globalThis={};\nconst NOMI_CHE_SPOSTANO=${legge('lavoro/nomi_che_spostano.json')};\n${legge('browserazioni/motore.js')}\n${legge('browserazioni/nella_pagina.js')}\nwindow._filo=(c)=>esegui(c)})()`;

const tasto = (scritta) => `<button onclick="window.premuto=true">${scritta}</button>`;
const conto = (scritta) => `<h1>Il tuo conto</h1>${tasto(scritta)}`;

async function apri(openTab, testServer) {
  const page = await openTab(testServer.html('<title>Prova</title><body></body>'));
  const fai = (cmd) => page.evaluate((c) => window._filo(c), cmd);
  // Uno script nuovo per ogni pagina mostrata: i numeri ricominciano da 1.
  const mostra = async (html) => {
    await page.evaluate((h) => { window.premuto = false; document.body.innerHTML = h; }, html);
    await page.evaluate(NELLA_PAGINA);
    return (await fai({ op: 'leggi' })).testo;
  };
  // Il numero che la lettura ha dato a chi porta `segno`.
  const guarda = (letto, segno, testo) => fai({ op: 'guarda', rif: Number(letto.split('\n').map((r) => (r.includes(segno) ? /\[(\d+) /.exec(r) : null)).find(Boolean)?.[1]), testo });
  return { page, mostra, fai, guarda };
}

test('un tasto che impegna non parte senza un sì, e ciò che si limita a navigare parte da solo', async ({ openTab, testServer }) => {
  const { page, mostra, fai } = await apri(openTab, testServer);
  const chiedono = [
    ...['Trasferisci 200 €', 'Dona 10 €', 'Offri 50 €', 'Passa a Premium', 'Rinnova', 'Candidati', 'Firma', 'Autorizza', 'Rispondi', 'Condividi', 'Sposta nel cestino', 'Conferma', 'Apri un conto', 'Continua e paga'].map(conto),
    `<h2>Riepilogo</h2><p>Bonifico di 500,00 € a Mario Rossi</p>${tasto('Esegui bonifico')}`,
    `<div><p>Totale 55,80 €</p>${tasto('Avanti')}</div>`,
    conto('<svg width="20" height="20"></svg>'),
    // Una scritta generica è l'ultimo passo se la pagina ha un totale, anche lontano, o se risponde a qualcosa che sta per succedere.
    `<div><p>${'Le condizioni di vendita prevedono la consegna in tre giorni. '.repeat(8)}</p><p>Totale</p><p>55,80 €</p>${tasto('Continua')}</div>`,
    `<div role="dialog"><p>Disdetta della prenotazione di sabato 14</p>${tasto('OK')}</div>`,
    `<div><p>Il messaggio verrà mandato a 340 persone.</p>${tasto('Procedi')}</div>`,
    `<div><h2>Scegli il tuo piano</h2>${tasto('Scegli Premium')}</div>`,
    // Il nome per chi non vede non basta a farlo partire.
    conto('<span aria-hidden="true">+</span>').replace('<button', '<button aria-label="Segui Mario"'),
    conto('Elimina la ricevuta'), conto('Rimuovi i filtri e gli ordini'), conto('Elimina selezione'), conto('Mostra a tutti'), conto('Set'),
    // Una casella disegnata dal sito non dice cosa accende, come sul PC.
    conto('Notifiche').replace('<button', '<button role="checkbox"'),
    `<div><p>Totale 55,80 €</p>${tasto('Weiter')}</div>`,
    '<a href="/app/approva?id=3">Autorizza</a>', '<a href="/app/approva?id=3">Genehmigen</a>',
    // #4502 — dove un'app chiede di entrare in un account, andare avanti dice di sì, anche con un link.
    ...[tasto('Continua'), '<a href="/ok">Consenti</a>', '<a href="/ok">Continua</a>'].map((t) => `<h1>Posta Facile vuole accedere alla tua posta</h1>${t}`),
  ];
  const conNome = (scritta, nome) => tasto(scritta).replace('<button', `<button aria-label="${nome}"`);
  const partono = [
    ...['Avanti', 'Vedi le offerte', 'Mostra altro', 'Filtri', '21:00', '14', '2 persone', 'Menu', '×', 'Aggiungi al carrello', 'Cerca', 'No, grazie'].map(conto),
    '<a href="/orari">Orari e contatti</a>',
    '<div role="tablist"><button role="tab">Recensioni</button></div>',
    // #4502 — dove si compila, e con una carta in pagina, schede, menu e sezioni si aprono senza un sì: qui il guardiano non c'è.
    ...['role="tab">Bagagli', 'aria-haspopup="true">Strumenti', 'aria-expanded="false">Assicurazione', '>Mostra i dettagli']
      .map((b) => `<p>Visa •••• 4242</p><form method="post" action="/prenota"><button type="button" ${b}</button><input name="nome"></form>`),
    '<a href="/calcio">Il mercato: transfer, prestiti e ritorni</a>', '<a href="/n/1">La Camera approva la manovra</a>',
    '<h1>Posta Facile vuole accedere alla tua posta</h1><a href="/privacy">Informativa</a>',
    ...['Rifiuta tutti', 'Continua senza accettare', 'Non accetto', 'Solo cookie necessari', 'Solo cookie tecnici'].map((s) => `<div class="cookie">Usiamo i cookie. <button>${s}</button></div>`),
    // Una prenotazione normale, prima dell'ultimo passo.
    conNome('+', 'Aumenta il numero di persone'), conNome('›', 'Mese successivo'), conNome('›', 'Next month'), conNome('14', 'sabato 14 febbraio 2027, disponibile'), conNome('<svg width="20" height="20"></svg>', 'Vai al mese successivo'),
    ...['Cena', 'Dehors', 'Rimuovi filtro', 'Svuota tutti i filtri', 'Continua come ospite', 'Più recenti', 'Apri il menu di navigazione', 'Pagina 2', 'Scegli la data', 'Continua senza accedere', 'Solo andata', '15 set', 'Applica filtri', 'XL', 'Verifica disponibilità'].map(conto),
    conto('Cena').replace('<button', '<button role="radio"'),
  ];
  const sbagliati = [];
  for (const [casi, deveChiedere] of [[chiedono, true], [partono, false]]) {
    for (const html of casi) {
      await mostra(html);
      const g = await fai({ op: 'guarda', rif: 1 });
      if (g.chiede !== deveChiedere) sbagliati.push(`${html}: ${JSON.stringify(g)}`);
      if (!deveChiedere) continue;
      // Premere senza che nessuno abbia detto sì.
      await fai({ op: 'premi', rif: 1, impronta: '' });
      if (await page.evaluate(() => window.premuto)) sbagliati.push(`${html}: premuto`);
    }
  }
  expect(sbagliati).toEqual([]);
});

test('la domanda porta ciò che la pagina dice attorno al tasto, e il sì vale solo finché resta quello', async ({ openTab, testServer }) => {
  const { page, mostra, fai } = await apri(openTab, testServer);
  const cambia = (id, testo) => page.evaluate(([i, t]) => { document.getElementById(i).textContent = t; }, [id, testo]);
  await mostra(`<nav>Conti Carte</nav><h2>Bonifico</h2><p>A: <b id="chi">Mario Rossi</b></p><p>Importo 500,00 €</p><p>Tempo rimasto <span id="tempo">04:59</span></p>${tasto('Esegui bonifico')}`);
  const prima = await fai({ op: 'guarda', rif: 1 });
  expect(prima.intorno).toBe('Bonifico · A: Mario Rossi · Importo 500,00 € · Tempo rimasto 04:59');
  await cambia('chi', 'Luigi Neri');
  expect(await fai({ op: 'premi', rif: 1, impronta: prima.impronta })).toMatchObject({ ok: false, cambiata: true, ora: { intorno: expect.stringContaining('Luigi Neri') } });
  expect(await page.evaluate(() => window.premuto)).toBe(false);
  // Un'ora che cambia è un'altra cosa; un conto alla rovescia no, se no non si finirebbe mai.
  await cambia('chi', 'Mario Rossi');
  await cambia('tempo', '03:10');
  expect(await fai({ op: 'premi', rif: 1, impronta: prima.impronta })).toMatchObject({ cambiata: true });
  await cambia('tempo', '04:58');
  expect(await fai({ op: 'premi', rif: 1, impronta: prima.impronta })).toMatchObject({ ok: true });

  await mostra(`<form method="post" action="/ok"><h2>Riepilogo</h2><p>Sabato 14 febbraio alle 21, a nome Rossi</p><label>Note <input name="n" value="finestra"></label><button>Conferma prenotazione</button></form>`);
  expect(await fai({ op: 'guarda', rif: 2 })).toMatchObject({ intorno: 'Riepilogo · Sabato 14 febbraio alle 21, a nome Rossi', valori: [{ etichetta: 'Note', valore: 'finestra' }] });
});

test('l’importo della domanda è quello scritto, senza il numero che ha accanto', async ({ openTab, testServer }) => {
  const { mostra, fai } = await apri(openTab, testServer);
  for (const [scritta, importo] of [['14<br>120 €', '120,00 €'], ['21:00 25 €', '25,00 €'], ['Compra 2 125 €', '2 125 €'], ['Paga 1.234,50 €', '1234,50 €']]) {
    await mostra(tasto(scritta));
    expect((await fai({ op: 'guarda', rif: 1 })).importo, scritta).toBe(importo);
  }
});

test('scadenza della carta e risposta di sicurezza le scrive solo l’utente, e un messaggio lungo si scrive intero', async ({ openTab, testServer }) => {
  const { mostra, fai, guarda } = await apri(openTab, testServer);
  const campi = (...nomi) => `<form method="post" action="/x">${nomi.map((n, i) => `<label>${n} <input name="c${i}"></label>`).join('')}<button>Continua</button></form>`;
  for (const scadenza of ['Scadenza', 'MM/AA', 'MM/JJ', 'Validade', 'Mese']) {
    const letto = await mostra(campi('Numero carta', scadenza, 'CVV'));
    for (const nome of ['Numero carta', scadenza, 'CVV']) expect(await guarda(letto, nome), nome).toMatchObject({ riservato: true });
  }
  expect(await guarda(await mostra(campi('Risposta di sicurezza')), 'Risposta di sicurezza')).toMatchObject({ riservato: true });
  // Una scadenza lontano da una carta è una data come un'altra.
  expect(await guarda(await mostra(campi('Documento', 'Scadenza')), 'Scadenza')).toMatchObject({ riservato: false });

  const lungo = `Buongiorno,\n${'arrivo tardi. '.repeat(30)}`;
  await mostra('<label>Messaggio <textarea></textarea></label>');
  expect(await fai({ op: 'scrivi', rif: 1, testo: lungo })).toMatchObject({ ok: true, valore: lungo });
});

test('dire di no in un campo che manda appena cambia chiede lo stesso', async ({ openTab, testServer }) => {
  const { mostra, fai } = await apri(openTab, testServer);
  const nel = (corpo, onchange) => `<form method="post" action="/x">${corpo.replace('CAMBIA', onchange ? 'onchange="this.form.submit()"' : '')}<button>Invia</button></form>`;
  const spunta = '<label><input type="checkbox" checked CAMBIA> Accetto le offerte</label>';
  const tendina = '<label>Vuoi l’assicurazione? <select CAMBIA><option>Sì<option>No</select></label>';
  for (const [html, chiede] of [[nel(spunta, false), false], [nel(spunta, true), true], [nel(tendina, true), true]]) {
    await mostra(html);
    expect(await fai({ op: 'guarda', rif: 1, testo: 'No' }), html).toMatchObject({ chiede });
  }
});
