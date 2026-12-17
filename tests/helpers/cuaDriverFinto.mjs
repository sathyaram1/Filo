// Il Cua Driver finto delle prove di computer(usa): un pacchetto tar servito in locale (FILO_ALTRE_APP_PACCHETTI), la scena
// che il driver mostra (FINTO_SCENA) e il registro dei gesti che riceve (FINTO_REGISTRO). Va chiamato al livello del file,
// prima che Filo parta: le variabili d'ambiente le legge il processo di Filo.
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import * as zlib from 'node:zlib';
import { cartellaTemporanea, togliCartella } from './percorsi.mjs';

function tarDi(voci) {
  const blocchi = [];
  for (const [nome, contenuto] of voci) {
    const dati = Buffer.from(contenuto);
    const h = Buffer.alloc(512);
    h.write(nome, 0); h.write('0000755', 100); h.write('0000000', 108); h.write('0000000', 116);
    h.write(dati.length.toString(8).padStart(11, '0'), 124); h.write('00000000000', 136); h.write('0', 156);
    h.write('ustar\u0000', 257, 'latin1'); h.write('00', 263); h.fill(32, 148, 156);
    let s = 0; for (const b of h) s += b;
    h.write(`${s.toString(8).padStart(6, '0')}\u0000 `, 148, 'latin1');
    blocchi.push(h, dati, Buffer.alloc((512 - (dati.length % 512)) % 512));
  }
  blocchi.push(Buffer.alloc(1024));
  return zlib.gzipSync(Buffer.concat(blocchi), { level: 0 });
}

// I gesti che il driver ha ricevuto: clic, scritture, scorrimenti, tasti.
const GESTI = new Set(['click', 'right_click', 'double_click', 'type_text', 'scroll', 'press_key', 'hotkey', 'drag']);

/** Registra beforeAll/afterAll del server del pacchetto e rende scena(), atti() e azzera(). */
export function driverFinto(test, prefisso) {
  const lavoro = cartellaTemporanea(prefisso);
  const elenco = join(lavoro, 'pacchetti.json');
  const scenaFile = join(lavoro, 'scena.json');
  const registro = join(lavoro, 'registro.jsonl');
  process.env.FILO_ALTRE_APP_PACCHETTI = elenco;
  process.env.FINTO_SCENA = scenaFile;
  process.env.FINTO_REGISTRO = registro;
  const finto = resolve('tests/fixtures/cua-driver-finto.mjs');
  const file = tarDi([['cua-driver', `#!/bin/sh\nexec "${process.execPath}" "${finto}" "$@"\n`]]);
  let server;
  test.beforeAll(async () => {
    server = createServer((req, res) => { res.writeHead(200, { 'Content-Length': file.length }); res.end(file); });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    writeFileSync(elenco, JSON.stringify({
      VERSIONE: '0.0.1-prova',
      BASE: `http://127.0.0.1:${server.address().port}/`,
      PACCHETTI: { [`${process.platform}-${process.arch}`]: { file: 'finto.tar.gz', sha256: createHash('sha256').update(file).digest('hex'), byte: file.length, formato: 'tar.gz', eseguibile: 'cua-driver' } },
    }));
  });
  test.afterAll(async () => {
    await new Promise((r) => { server.closeAllConnections?.(); server.close(r); });
    togliCartella(lavoro);
  });
  return {
    /** `finestre`: [{ id, app, titolo }]; l'albero `elementi` vale per tutte. */
    scena(finestre, elementi) {
      writeFileSync(scenaFile, JSON.stringify({
        windows: finestre.map((f, i) => ({ window_id: f.id, pid: 700 + i, app_name: f.app, title: f.titolo, bounds: { x: 0, y: 0, width: 800, height: 600 }, is_on_screen: true, z_index: i + 1 })),
        app_name: finestre[0].app, window_title: finestre[0].titolo, elements: elementi,
      }));
    },
    atti() {
      if (!existsSync(registro)) return [];
      return readFileSync(registro, 'utf8').split('\n').filter(Boolean).map((r) => JSON.parse(r)).filter((v) => GESTI.has(v.chiamata));
    },
    azzera() { rmSync(registro, { force: true }); },
    /** Il driver ha ricevuto almeno una chiamata (anche solo l'elenco delle finestre). */
    partito() { return existsSync(registro); },
  };
}
