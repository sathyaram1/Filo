// #1317 giro 1: testi cinesi a due byte senza firma in testa, brevi o senza spazi: letti, non rifiutati né storpiati.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const D = require('../../../src/main/services/documentRead.js');

const aDueByte = (s) => Buffer.from(s, 'utf16le');

for (const [cosa, testo] of [
  ['l\'inizio di una costituzione, cento caratteri', '中华人民共和国是工人阶级领导的以工农联盟为基础的人民民主专政的社会主义国家。社会主义制度是中华人民共和国的根本制度。中华人民共和国是工人阶级领导的以工农联盟为基础的人民民主专政的社会'],
  ['un appunto di venti caratteri', '中华人民共和国是工人阶级领导的以工农联盟'],
  ['un promemoria di venti caratteri', '额比上个月增长了百分之二十主要原因是线上'],
]) {
  test(`r3 ${cosa} si legge com'è scritto`, () => {
    const r = D.testoDiUnFile(aDueByte(testo));
    expect(r.ok, 'rifiutato come codifica sconosciuta').toBe(true);
    expect(r.codifica).toBe('due-byte');
    expect(r.text).toBe(testo);
  });
}
