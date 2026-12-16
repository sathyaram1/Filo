// Verifica #852, giro 1: la pagina Privacy non deve dire che browser e sistema sono cifrati nell'archivio
// degli attacchi «come nel feedback», se poco sopra dice che nel feedback restano in chiaro.

import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const md = fs.readFileSync(path.join(process.cwd(), 'transparency', 'privacy-completa.md'), 'utf8');
const righe = md.split('\n');

test('r1 l\'archivio degli attacchi e il feedback si descrivono senza contraddirsi su browser e sistema', () => {
  const feedback = righe.find((r) => r.startsWith('Prima di lasciare il tuo computer vengono cifrati'));
  const archivio = righe.find((r) => r.includes('archivio separato'));
  expect(feedback, 'paragrafo su cosa del feedback resta in chiaro').toBeTruthy();
  expect(archivio, 'paragrafo sull\'archivio degli attacchi').toBeTruthy();
  const nelFeedbackInChiaro = /Restano in chiaro[^.]*browser e sistema/.test(feedback);
  const archivioDiceComeNelFeedback = /browser e sistema[^.]*cifrat[^.]*come nel feedback/.test(archivio);
  expect(nelFeedbackInChiaro && archivioDiceComeNelFeedback).toBe(false);
});
