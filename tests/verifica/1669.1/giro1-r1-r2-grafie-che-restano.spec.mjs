// #1669.1, giro 1: le grafie del nome che la rete lascia ancora nella segnalazione. Logica pura, senza aprire Filo.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const { ripulisci } = createRequire(import.meta.url)('../../../src/shared/segnalazioneAnonima.js');

test('r1 un cognome con l\'apostrofo esce anche quando il file lo scrive col trattino', () => {
  expect(ripulisci('Non apre cv-giulia-d-angelo.pdf', { nomi: ['Giulia D\'Angelo'] })).not.toMatch(/giulia|angelo/i);
  expect(ripulisci('Non apre Marta_Dell_Acqua.docx', { nomi: ['Marta Dell\'Acqua'] })).not.toMatch(/marta|acqua/i);
});

test('r1 il nome esce da un file con gli spazi anche se dopo c\'è un\'altra parola', () => {
  expect(ripulisci('Non apre «cv giulia 2026.pdf»', { nomi: ['Giulia Ferraris'] })).not.toMatch(/giulia/i);
});

test('r1 iniziale e cognome attaccati in un nome di file', () => {
  expect(ripulisci('Non apre cv-gferraris.pdf', { nomi: ['Giulia Ferraris'] })).not.toMatch(/ferraris/i);
});

test('r2 il nome dell\'utente del computer esce anche fuori dalla cartella personale', () => {
  const id = { nomi: ['Giulia Ferraris'], cartella: '/home/gferra82' };
  expect(ripulisci('Non legge /media/gferra82/USB/nota.txt', id)).not.toMatch(/gferra82/i);
  expect(ripulisci('Il terminale mostra gferra82@pc:~$', id)).not.toMatch(/gferra82/i);
});
