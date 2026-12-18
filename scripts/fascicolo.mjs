#!/usr/bin/env node
// `node scripts/fascicolo.mjs --ticket <biglietto>`: dopo una compattazione dice dove stanno ruolo e fascicolo del
// lavoro (#2792). Sola lettura. Regole: scripts/lib/fascicolo.mjs.

import { testoFascicolo, trovaFascicolo } from './lib/fascicolo.mjs';
import { absolutizeOutput } from './lib/tools-pin.mjs';

absolutizeOutput();

const argv = process.argv.slice(2);
const i = argv.findIndex((a) => a === '--ticket' || a === '--biglietto');
const eq = argv.find((a) => /^--(ticket|biglietto)=/.test(a));
const ticket = eq ? eq.replace(/^--(ticket|biglietto)=/, '') : (i >= 0 ? argv[i + 1] : '');
const r = trovaFascicolo(ticket);
process.stdout.write(`${testoFascicolo(r)}\n`);
process.exit(r.ok ? 0 : 1);
