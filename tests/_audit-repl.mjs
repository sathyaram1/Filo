import http from 'node:http';
import fs from 'node:fs';
import { join } from 'node:path';
import { gestioneGrande, avviaGrande, fingiGrande } from './helpers/gestioneGrande.mjs';
import { primaFinestra } from './helpers/primaFinestra.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
const N = Number(process.env.N || 360);
const S = { N, userData: cartellaTemporanea('filo-audit-'), fs, join, avviaGrande, fingiGrande, primaFinestra, gestioneGrande };
S.dati = gestioneGrande(N, join(S.userData, 'documenti-finti.json'));
S.app = await avviaGrande(S.userData, S.dati);
const AF = Object.getPrototypeOf(async () => {}).constructor;
http.createServer((q, r) => {
  let b = ''; q.on('data', (c) => { b += c; }); q.on('end', async () => {
    try {
      const out = await new AF('S', 'app', 'page', b)(S, S.app, S.page);
      r.end(typeof out === 'string' ? out : JSON.stringify(out, null, 1) || 'undefined');
    } catch (e) { r.end('ERR ' + (e && e.stack || e)); }
  });
}).listen(Number(process.env.PORTA || 7788), '127.0.0.1', () => console.log('pronto'));
