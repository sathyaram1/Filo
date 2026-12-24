// Una versione ha una pagina sola (#3623): due bozze con lo stesso numero dividono i file, e metà restano dove nessuno li vede.
// Lo strumento gira contro un GitHub finto; il caricamento lo fa il vero pubblicatore di electron-builder.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { esegui, ghVero, leggiArgomenti, pagineDellaVersione, GIRI } from '../../scripts/release-pagina.mjs';
import { paginaDellaVersione } from '../../scripts/release-platform-alarm.mjs';
import { cartellaTemporanea, togliCartella, collegaCartella } from '../helpers/percorsi.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);
const V = 'v0.3.36';
const REPO = 'proprietario/Filo';

/** Le release di un repo; `ritardo` = quante letture passano prima che una pagina nuova compaia nell'elenco. */
function githubFinto(pagine = [], { ritardo = 0, erroriLettura = 0, creazioneMuta = false } = {}) {
  const stato = { pagine: pagine.map((p, i) => ({ id: i + 1, draft: false, prerelease: false, assets: [], published_at: null, ...p })), create: 0, tolte: [], letture: 0 };
  const nuova = (dati) => {
    stato.create += 1;
    const p = { id: 100 + stato.create, assets: [], published_at: null, ...dati, daLettura: stato.letture + 1 + ritardo };
    // GitHub mette in cima l'ultima nata.
    stato.pagine.unshift(p);
    return p;
  };
  const non = (stderr) => Object.assign(new Error('Command failed'), { stderr });
  const gh = (args, { su } = {}) => {
    const metodo = args.includes('--method') ? args[args.indexOf('--method') + 1] : 'GET';
    const via = args.find((a) => /^(https:|repos\/)/.test(a)) || '';
    const allegati = stato.pagine.flatMap((p) => p.assets);
    const unaPagina = via.match(/\/releases\/(\d+)$/);
    if (metodo === 'GET' && unaPagina) {
      const nome = args[args.indexOf('--jq') + 1].match(/\.name == "([^"]+)"/)[1];
      const p = stato.pagine.find((x) => x.id === Number(unaPagina[1]));
      if (!p) throw non('gh: Not Found (HTTP 404)');
      return `${p.assets.filter((a) => a.name === nome).map((a) => a.id).join('\n')}\n`;
    }
    if (metodo === 'GET' && via.includes('/releases/assets/')) {
      const a = allegati.find((x) => String(x.id) === via.split('/').pop());
      if (!a) throw non('gh: Not Found (HTTP 404)');
      assert.ok(args.includes('Accept: application/octet-stream'), 'senza, GitHub manda la scheda del file e non il file');
      writeFileSync(su, a.dati);
      return null;
    }
    if (metodo === 'POST' && via.startsWith('https://uploads.github.com/')) {
      const [, id, name] = via.match(/\/releases\/(\d+)\/assets\?name=(.+)$/);
      const p = stato.pagine.find((x) => x.id === Number(id));
      if (p.assets.some((a) => a.name === name)) throw non('gh: Validation Failed (HTTP 422)');
      p.assets.push({ id: 900 + p.assets.length, name, dati: readFileSync(args[args.indexOf('--input') + 1]) });
      return '900\n';
    }
    if (metodo === 'GET') {
      stato.letture += 1;
      if (stato.letture <= erroriLettura) throw Object.assign(new Error('Command failed'), { stderr: 'HTTP 502' });
      return stato.pagine.filter((p) => !(p.daLettura > stato.letture))
        .map((p) => JSON.stringify({ id: p.id, tag: p.tag_name, bozza: p.draft, file: p.assets.map((a) => a.name) })).join('\n') + '\n';
    }
    if (metodo === 'POST') {
      const campi = Object.fromEntries(args.filter((_, i) => /^-[fF]$/.test(args[i - 1])).map((c) => [c.slice(0, c.indexOf('=')), c.slice(c.indexOf('=') + 1)]));
      const p = nuova({ tag_name: campi.tag_name, name: campi.name, draft: campi.draft === 'true', prerelease: campi.prerelease === 'true' });
      if (creazioneMuta) throw new Error('timeout');
      return `${p.id}\n`;
    }
    const id = Number(args[args.indexOf('DELETE') + 1].split('/').pop());
    const i = stato.pagine.findIndex((p) => p.id === id);
    if (i < 0) throw Object.assign(new Error('Command failed'), { stderr: 'gh: Not Found (HTTP 404)' });
    stato.tolte.push(id);
    stato.pagine.splice(i, 1);
    return '';
  };
  return { stato, gh, nuova };
}

const lancia = (modo, gh, { attendi = async () => {}, log } = {}) => esegui({ argv: [`--${modo}`, '--versione', V, '--repo', REPO], gh, attendi, log });

/** Carica i file come electron-builder: un pubblicatore vero per file, insieme. Rende le pagine su cui sono finiti. */
async function carica(finto, quanti, releaseType) {
  const { GitHubPublisher } = require('electron-publish');
  const { httpExecutor } = require('builder-util');
  const vera = httpExecutor.request;
  httpExecutor.request = async (opzioni, _annulla, dati) => {
    await new Promise((ok) => setImmediate(ok));
    if (dati) return JSON.stringify(finto.nuova(dati));
    assert.match(opzioni.path, /\/releases$/);
    return JSON.stringify(finto.stato.pagine);
  };
  try {
    const contesto = { cancellationToken: { createPromise: (f) => new Promise(f) }, progress: null };
    const pubblicatori = Array.from({ length: quanti }, () => new GitHubPublisher(contesto,
      { provider: 'github', owner: 'proprietario', repo: 'Filo', token: 'finto', ...(releaseType ? { releaseType } : {}) }, V.slice(1), { publish: 'always' }));
    return (await Promise.all(pubblicatori.map((p) => p._release.value))).map((r) => r.id);
  } finally {
    httpExecutor.request = vera;
  }
}

describe('--bozza: prima della costruzione per Windows', () => {
  test('la bozza si apre una volta, e installer e blockmap caricati insieme finiscono tutti e due lì', async () => {
    const finto = githubFinto([{ tag_name: 'v0.3.35' }]);
    const id = await lancia('bozza', finto.gh);
    assert.deepEqual(await carica(finto, 2), [id, id]);
    const sue = finto.stato.pagine.filter((p) => p.tag_name === V);
    assert.equal(sue.length, 1);
    assert.equal(sue[0].draft, true, 'finché i file non ci sono la pagina resta nascosta');
    assert.equal(sue[0].name, '0.3.36');
  });

  test('una bozza che compare in ritardo, o la cui creazione non risponde, non se ne porta dietro una seconda', async () => {
    for (const opzioni of [{ ritardo: 3 }, { creazioneMuta: true }, { erroriLettura: 2 }]) {
      const finto = githubFinto([], opzioni);
      await lancia('bozza', finto.gh);
      assert.equal(finto.stato.create, 1, JSON.stringify(opzioni));
    }
  });

  test('una bozza già aperta si riusa', async () => {
    const finto = githubFinto([{ tag_name: V, draft: true }]);
    assert.equal(await lancia('bozza', finto.gh), 1);
    assert.equal(finto.stato.create, 0);
  });

  test('versione già pubblicata, due bozze, o bozza che non compare mai: si ferma, senza togliere niente', async () => {
    for (const [pagine, opzioni, motivo] of [
      [[{ tag_name: V }], {}, /già pubblicata/],
      [[{ tag_name: V, draft: true }, { tag_name: V, draft: true }], {}, /2 bozze/],
      [[], { ritardo: GIRI }, /non compare/],
      [[], { erroriLettura: GIRI }, /non si leggono \(HTTP 502\)/],
    ]) {
      const finto = githubFinto(pagine, opzioni);
      await assert.rejects(lancia('bozza', finto.gh), motivo);
      assert.deepEqual(finto.stato.tolte, []);
      assert.ok(finto.stato.create <= 1);
    }
  });
});

describe('--pubblicata: prima delle costruzioni per Mac e Linux', () => {
  const nataDoppia = () => githubFinto([
    { tag_name: 'v0.3.37', draft: true },
    { tag_name: V, draft: true, assets: [{ name: 'Filo-Linux.AppImage' }] },
    { tag_name: V, published_at: '2026-12-23T05:50:11Z', assets: [{ name: 'Filo-Setup.exe' }] },
    { tag_name: 'v0.3.35' },
  ]);

  test('la v0.3.36 com\'è nata: la bozza doppia si toglie, e i file vanno sulla pagina che si scarica', async () => {
    process.env.EP_GH_IGNORE_TIME = 'true';
    try {
      const finto = nataDoppia();
      const righe = [];
      const id = await lancia('pubblicata', finto.gh, { log: (r) => righe.push(r) });
      assert.equal(id, 3);
      assert.deepEqual(finto.stato.tolte, [2], 'si toglie solo la bozza con lo stesso numero');
      assert.match(righe.join('\n'), /Conteneva: Filo-Linux\.AppImage/, 'cosa si è tolto resta nel registro');
      assert.deepEqual(await carica(finto, 2, 'release'), [3, 3]);
    } finally {
      delete process.env.EP_GH_IGNORE_TIME;
    }
  });

  test('Mac e Linux insieme: chi trova la bozza già tolta dall\'altro prosegue', async () => {
    const finto = nataDoppia();
    let primaDi = true;
    const inRitardo = (args) => {
      if (args.includes('DELETE') && primaDi) { primaDi = false; finto.gh(args); }
      return finto.gh(args);
    };
    assert.equal(await lancia('pubblicata', inRitardo), 3);
    assert.deepEqual(finto.stato.tolte, [2]);
  });

  test('senza una pagina pubblicata non si toglie niente e ci si ferma', async () => {
    for (const pagine of [[], [{ tag_name: V, draft: true }]]) {
      const finto = githubFinto(pagine);
      await assert.rejects(lancia('pubblicata', finto.gh), /0 pagine pubblicate/);
      assert.deepEqual(finto.stato.tolte, []);
      assert.equal(finto.stato.create, 0);
    }
  });

  test('appena pubblicata, e ancora data per bozza dall\'elenco: si rilegge senza toglierla', async () => {
    const finto = githubFinto([{ tag_name: V, draft: true }]);
    const id = await lancia('pubblicata', finto.gh, { attendi: async () => { finto.stato.pagine[0].draft = false; } });
    assert.equal(id, 1);
    assert.deepEqual(finto.stato.tolte, []);
  });

  test('una bozza che non si toglie ferma il lavoro: i file finirebbero lì', async () => {
    const finto = nataDoppia();
    const senzaPermesso = (args) => {
      if (args.includes('DELETE')) throw Object.assign(new Error('x'), { stderr: 'HTTP 403' });
      return finto.gh(args);
    };
    await assert.rejects(lancia('pubblicata', senzaPermesso), /bozze doppie/);
  });

  describe('la mappa dell\'installer Windows che sta solo nella bozza', () => {
    const MAPPA = 'Filo-Setup.exe.blockmap';
    // Byte che non sono testo: letti come utf8 si rovinerebbero.
    const DATI = Buffer.from([0x1f, 0x8b, 0x08, 0x00, 0xff, 0xfe, 0x80, 0x0a]);
    const conMappa = () => githubFinto([
      { tag_name: V, draft: true, assets: [{ id: 51, name: 'Filo-Mac.dmg', dati: DATI }, { id: 52, name: MAPPA, dati: DATI }] },
      { tag_name: V, assets: [{ id: 61, name: 'Filo-Setup.exe', dati: DATI }] },
    ]);
    const mappaPubblica = (finto) => finto.stato.pagine.find((p) => p.id === 2).assets.filter((a) => a.name === MAPPA);

    test('passa intera sulla pagina pubblicata, e solo dopo la bozza si toglie', async () => {
      const finto = conMappa();
      const gh = (args, opzioni) => {
        if (args.includes('DELETE')) assert.equal(mappaPubblica(finto).length, 1, 'tolta la bozza, la mappa sarebbe persa');
        return finto.gh(args, opzioni);
      };
      assert.equal(await lancia('pubblicata', gh), 2);
      assert.deepEqual(finto.stato.tolte, [1]);
      assert.deepEqual(mappaPubblica(finto).map((a) => a.dati), [DATI]);
      assert.deepEqual(finto.stato.pagine[0].assets.map((a) => a.name), ['Filo-Setup.exe', MAPPA], 'i file di Mac e Linux li rifà la loro costruzione');
    });

    test('portata nel frattempo dall\'altro lavoro: si prosegue, senza doppioni', async () => {
      const finto = conMappa();
      let primo = true;
      const gh = (args, opzioni) => {
        if (args.includes('POST') && primo) { primo = false; finto.gh(args, opzioni); }
        return finto.gh(args, opzioni);
      };
      assert.equal(await lancia('pubblicata', gh), 2);
      assert.equal(mappaPubblica(finto).length, 1);
    });

    test('se non si riesce a portarla, la bozza resta e il lavoro si ferma', async () => {
      const finto = conMappa();
      const gh = (args, opzioni) => {
        if (args.includes('POST')) throw Object.assign(new Error('x'), { stderr: 'HTTP 502' });
        return finto.gh(args, opzioni);
      };
      await assert.rejects(lancia('pubblicata', gh), /sta solo nella bozza doppia 1 .*\(HTTP 502\)/);
      assert.deepEqual(finto.stato.tolte, []);
    });
  });
});

test('lo strumento e l\'avviso scelgono la stessa pagina, con o senza la «v», e la pubblicata prima della bozza', () => {
  for (const tag of [V, V.slice(1)]) {
    const release = [
      { tag, bozza: true, allegati: ['nascosto'] }, { tag: 'v0.3.3', bozza: false, allegati: ['altra'] }, { tag, bozza: false, allegati: ['pubblico'] },
    ];
    assert.deepEqual(pagineDellaVersione(release, V), { pubbliche: [release[2]], bozze: [release[0]] });
    assert.deepEqual(paginaDellaVersione(release, V), { esiste: true, allegati: ['pubblico'] });
  }
  assert.deepEqual(pagineDellaVersione([{ tag: '', bozza: false }], ''), { pubbliche: [], bozze: [] });
});

// Il workflow lancia una COPIA, da sola, fuori dalla copia di lavoro e dietro un collegamento: deve lavorare lo stesso, e un
// guasto deve uscire rosso, o la costruzione dopo parte e i file finiscono sulla bozza nascosta.
describe('la copia dello strumento, da sola e dietro un collegamento', { skip: process.platform === 'win32' && 'il gh finto è uno script POSIX' }, () => {
  const conGhFinto = (corpo, fai) => {
    const base = cartellaTemporanea('filo-pagina-cli-');
    try {
      const vero = join(base, 'vero');
      const bin = join(base, 'bin');
      mkdirSync(vero);
      mkdirSync(bin);
      copyFileSync(join(ROOT, 'scripts', 'release-pagina.mjs'), join(vero, 'release-pagina.mjs'));
      collegaCartella(vero, join(base, 'link'));
      writeFileSync(join(bin, 'gh'), `#!/usr/bin/env node\n${corpo}\n`);
      chmodSync(join(bin, 'gh'), 0o755);
      return fai({ base, PATH: bin + delimiter + process.env.PATH });
    } finally {
      togliCartella(base);
    }
  };
  const lanciaCopia = ({ base, PATH }, modo) => spawnSync(process.execPath,
    [join(base, 'link', 'release-pagina.mjs'), `--${modo}`, '--versione', V, '--repo', REPO], { encoding: 'utf8', env: { ...process.env, PATH } });
  const unaPubblicata = `console.log(JSON.stringify({ id: 7, tag: '${V}', bozza: false, file: ['Filo-Setup.exe'] }))`;

  test('legge GitHub e dice la pagina; dove non può andare avanti esce rosso', () => {
    conGhFinto(unaPubblicata, (dove) => {
      const bene = lanciaCopia(dove, 'pubblicata');
      assert.equal(bene.status, 0, bene.stdout + bene.stderr);
      assert.match(bene.stdout, /la pagina è una sola \(7\)/, 'è uscito 0 senza guardare niente');
      const male = lanciaCopia(dove, 'bozza');
      assert.equal(male.status, 1, 'un guasto che esce 0 lascia partire la costruzione');
      assert.match(male.stderr, /::error::.*già pubblicata/);
    });
  });

  test('un allegato binario arriva nel file com\'è, e un gh che fallisce lo dice', () => {
    const byte = [0x1f, 0x8b, 0x00, 0xff, 0xfe, 0x80, 0x0a];
    conGhFinto(`if (process.argv[2] === 'no') { console.error('HTTP 404'); process.exit(1); }\nprocess.stdout.write(Buffer.from(${JSON.stringify(byte)}))`, ({ base, PATH }) => {
      const prima = process.env.PATH;
      process.env.PATH = PATH;
      try {
        const file = join(base, 'allegato');
        ghVero(['api'], { su: file });
        assert.deepEqual([...readFileSync(file)], byte);
        assert.throws(() => ghVero(['no'], { su: file }), (e) => /HTTP 404/.test(e.stderr));
      } finally {
        process.env.PATH = prima;
      }
    });
  });
});

test('un argomento sbagliato ferma prima di toccare GitHub', () => {
  for (const argv of [[], ['--bozza'], ['--bozza', '--versione', '0.3.36', '--repo', REPO], ['--bozza', '--versione', V, '--repo', 'x'],
    ['--pubblicata', '--versione', `${V}; rm`, '--repo', REPO], ['--altro', '--versione', V, '--repo', REPO], ['--bozza', '--tag', V]]) {
    assert.throws(() => leggiArgomenti(argv), undefined, JSON.stringify(argv));
  }
});
