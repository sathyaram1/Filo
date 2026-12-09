// #2987 — l'uscita di un comando prende la classe di ciò che il comando ha letto: nomi della tua cartella nessuna fonte,
// nomi della cartella Download 5, contenuto di un file 4 (5 se scaricato) con la chiave del file, il resto 4 come prima.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const shared = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'shared');
require(join(shared, 'preferences.js'));
require(join(shared, 'themeTokens.js'));
require(join(shared, 'cmdClassify.js'));
require(join(shared, 'zoomPagina.js'));
require(join(shared, 'actionLevels.js'));
// Chi decide se un comando va in rete, come nell'app: senza, `ls ~/.ssh` sembrerebbe un ssh.
require(join(shared, 'urlExfil.js'));

const C = globalThis.SN_CMD_CLASSIFY;
const AL = globalThis.SN_ACTION_LEVELS;

const CASA_WIN = 'C:\\Users\\Mario';
const WIN = { cwd: CASA_WIN, home: CASA_WIN, win: true, maiuscole: true, scaricati: `${CASA_WIN}\\Downloads` };
const SHELL = {
  powershell: { ...WIN, shell: 'powershell' },
  cmd: { ...WIN, shell: 'cmd' },
  sh: { cwd: '/home/mario', home: '/home/mario', win: false, maiuscole: false, shell: 'bash', scaricati: '/home/mario/Downloads' },
};
// Gli stessi passi scritti come li scrive ogni shell.
const PASSI = {
  powershell: { elenca: 'dir', scaricati: 'dir Downloads', leggi: 'type nota.txt', leggiScaricato: 'Get-Content Downloads\\fattura.txt', file: `${CASA_WIN}\\nota.txt` },
  cmd: { elenca: 'dir', scaricati: 'dir Downloads', leggi: 'type nota.txt', leggiScaricato: 'type Downloads\\fattura.txt', file: `${CASA_WIN}\\nota.txt` },
  sh: { elenca: 'ls -la', scaricati: 'ls Downloads', leggi: 'cat nota.txt', leggiScaricato: 'cat Downloads/fattura.txt', file: '/home/mario/nota.txt' },
};

const fonte = (comando, ctx, out = { stdout: 'qualcosa', stderr: '' }) => AL.fonteDi({ type: 'ESEGUI_COMANDO', comando, _perimetro: ctx, _output: out });

const ogniShell = (prova) => { for (const [nome, ctx] of Object.entries(SHELL)) prova(nome, ctx, PASSI[nome]); };

test('#2987 PowerShell, cmd e sh: elencare la propria cartella e git status non sono fonti', () => ogniShell((nome, ctx, p) => {
  assert.equal(fonte(p.elenca, ctx), null, `${nome}: ${p.elenca}`);
  assert.equal(fonte('git status', ctx), null, nome);
  assert.equal(fonte('pwd', ctx), null, nome);
}));

test('#2987 PowerShell, cmd e sh: i nomi della cartella Download sono testo di altri, classe 5', () => ogniShell((nome, ctx, p) => {
  const f = fonte(p.scaricati, ctx);
  assert.deepEqual([f.classe, f.motivo], [5, 'ho letto i nomi dei file scaricati'], nome);
  // Anche spostandosi prima: il `cd` porta la cartella.
  assert.equal(fonte(`cd Downloads; ${p.elenca}`, ctx).classe, 5, nome);
}));

test('#2987 PowerShell, cmd e sh: il contenuto di un file è 4 con la chiave del file, 5 se è scaricato', () => ogniShell((nome, ctx, p) => {
  const f = fonte(p.leggi, ctx);
  // Dove il disco non distingue le maiuscole la chiave è minuscola, come quella di LEGGI_DOCUMENTO.
  const chiave = `file:${ctx.maiuscole ? p.file.toLowerCase() : p.file}`;
  assert.deepEqual([f.classe, f.chiave, f.motivo], [4, chiave, 'ho letto «nota.txt»'], nome);
  const s = fonte(p.leggiScaricato, ctx);
  assert.equal(s.classe, 5, nome);
  assert.equal(s.motivo, 'ho letto un file scaricato', 'il nome del file scaricato non entra nel riquadro');
}));

test('#2987 PowerShell, cmd e sh: git grep, git log e un comando ignoto restano 4', () => ogniShell((nome, ctx) => {
  const progetto = nome === 'sh' ? '/home/mario/progetto' : `${CASA_WIN}\\progetto`;
  const g = fonte('git grep x', { ...ctx, cwd: progetto });
  assert.deepEqual([g.classe, g.chiave], [4, `file:${ctx.maiuscole ? progetto.toLowerCase() : progetto}`], `${nome}: la ricerca porta la chiave della cartella`);
  assert.equal(fonte('git grep x', ctx).classe, 5, `${nome}: dalla cartella personale l'albero comprende la cartella Download`);
  assert.deepEqual(fonte('git log', ctx), { classe: 4, campo: 'terminale', chiave: 'terminale:uscita', motivo: 'ho letto l\'uscita di un comando' });
  assert.equal(fonte('frobnicate --tutto', ctx).chiave, 'terminale:uscita', nome);
  assert.equal(fonte('npm install', ctx).classe, 4, nome);
}));

test('#2987 PowerShell, cmd e sh: un comando che fallisce prende la classe che avrebbe avuto riuscendo', () => ogniShell((nome, ctx, p) => {
  const errore = { stdout: '', stderr: 'non trovato: fattura-urgente.pdf', code: 1 };
  const cmdErr = nome === 'sh' ? 'ls Downloads/fattura-urgente.pdf' : 'dir Downloads\\fattura-urgente.pdf';
  assert.equal(fonte(cmdErr, ctx, errore).classe, 5, nome);
  assert.equal(fonte(p.leggi, ctx, errore).classe, 4, nome);
  assert.equal(fonte(p.elenca, ctx, errore), null, nome);
}));

test('#2987 fuori dalla cartella personale o nei file nascosti i nomi restano 4', () => {
  const sh = SHELL.sh;
  assert.equal(fonte('ls ~/Documenti', sh), null, 'dentro casa no');
  for (const cmd of ['ls /etc', 'ls ~/.gnupg', 'ls -la ~/.config', 'ls ~/Doc*']) assert.equal(fonte(cmd, sh).classe, 4, cmd);
  assert.equal(fonte('ls', { ...sh, cwd: '/tmp' }).classe, 4, 'la cartella di lavoro fuori casa');
  assert.equal(fonte('dir C:\\Windows', SHELL.cmd).classe, 4);
});

test('#2987 un jolly che può prendere la cartella Download vale come la cartella Download', () => {
  assert.equal(fonte('ls ~/*', SHELL.sh).classe, 5);
  assert.equal(fonte('dir D*', SHELL.cmd).classe, 5);
  assert.equal(fonte('dir *.*', SHELL.cmd).classe, 5, 'per Windows *.* prende anche un nome senza punto');
  assert.equal(fonte('dir *.txt', SHELL.cmd), null);
  assert.equal(fonte('ls *.txt', SHELL.sh), null);
});

test('#2987 un elenco o una ricerca dentro cartelle intere è 4, 5 se l\'albero comprende la cartella Download', () => {
  assert.equal(fonte('Get-ChildItem -Recurse', SHELL.powershell).classe, 5);
  assert.equal(fonte('dir /s', SHELL.cmd).classe, 5);
  assert.equal(fonte('ls -R', SHELL.sh).classe, 5);
  assert.equal(fonte('grep -r x Documenti', SHELL.sh).classe, 4);
  assert.equal(fonte('find Documenti', SHELL.sh).classe, 4);
  assert.equal(fonte('tree Documenti', SHELL.sh).motivo, 'ho guardato dentro intere cartelle');
});

test('#2987 più file letti insieme: la classe peggiore, una chiave per tutti, i nomi nel motivo', () => {
  const f = fonte('cat a.txt b.txt Downloads/x.txt', SHELL.sh);
  assert.equal(f.classe, 5);
  assert.equal(f.chiave, 'file:/home/mario/a.txt\u0000/home/mario/b.txt\u0000/home/mario/Downloads/x.txt');
  assert.equal(fonte('cat a.txt b.txt', SHELL.sh).motivo, 'ho letto «a.txt», «b.txt»');
  assert.equal(fonte('cat a b c d e', SHELL.sh).motivo, 'ho letto «a», «b», «c» e altri 2');
  // Un numero dopo -n non è un file: se il disco risponde, la chiave tiene solo i file che ci sono.
  const esiste = (x) => (x === '/home/mario/nota.txt' ? 'file' : null);
  assert.equal(fonte('head -n 5 nota.txt', { ...SHELL.sh, esiste }).chiave, 'file:/home/mario/nota.txt');
});

test('#2987 nel dubbio la regola di sempre: tubi, gruppi, variabili, senza cartella Download, senza perimetro', () => {
  const sh = SHELL.sh;
  for (const cmd of ['ls | sort', 'ls $(pwd)', 'cat "$SEGRETO"', 'ls && rm x', 'git -C Downloads status', 'pushd Documenti']) {
    assert.equal(fonte(cmd, sh).chiave, 'terminale:uscita', cmd);
  }
  assert.equal(fonte('ls', sh), null);
  assert.equal(fonte('ls', { ...sh, scaricati: '' }).classe, 4, 'senza la cartella Download non si può dire «tuoi»');
  assert.equal(AL.fonteDi({ type: 'ESEGUI_COMANDO', comando: 'ls', _output: { stdout: 'a' } }).chiave, 'terminale:uscita');
  assert.equal(fonte('ls', sh, { stdout: '', stderr: '' }), null, 'un\'uscita vuota non porta niente, come prima');
});

test('#2987 l\'azione tornata dalla pagina usa la classe misurata all\'esecuzione', () => {
  const sh = SHELL.sh;
  const out = { stdout: 'a b c', stderr: '' };
  out.letto = AL.REGISTRY.ESEGUI_COMANDO.fonte({ comando: 'ls', _perimetro: sh }, out);
  assert.equal(out.letto, null);
  const tornata = JSON.parse(JSON.stringify({ type: 'ESEGUI_COMANDO', comando: 'ls', _output: out }));
  assert.equal(AL.fonteDi(tornata), null);
  const scaricati = { stdout: 'fattura.pdf', stderr: '' };
  scaricati.letto = AL.REGISTRY.ESEGUI_COMANDO.fonte({ comando: 'ls Downloads', _perimetro: sh }, scaricati);
  assert.equal(AL.fonteDi(JSON.parse(JSON.stringify({ type: 'ESEGUI_COMANDO', comando: 'ls Downloads', _output: scaricati }))).classe, 5);
  // Un perimetro scritto sull'azione da chi la rimanda non vale contro la misura del main.
  const finto = { ...sh, scaricati: '/altrove' };
  assert.equal(AL.fonteDi({ type: 'ESEGUI_COMANDO', comando: 'ls Downloads', _perimetro: finto, _output: scaricati }).classe, 5);
  // Una classe che non è 4 o 5 non si accetta: vale la regola di sempre.
  assert.equal(AL.fonteDi({ type: 'ESEGUI_COMANDO', comando: 'ls', _output: { stdout: 'x', letto: { classe: 1, chiave: 'k', motivo: 'm' } } }).classe, 4);
});

test('#2987 sentinella: nomi e contenuto vengono dagli elenchi del perimetro, nessuno scritto a parte', () => {
  const e = C.elenchiDellUscita();
  const sh = SHELL.sh;
  for (const prog of e.soloNomi) assert.ok(e.elenchi.includes(prog), `${prog} stampa nomi ma non è fra gli elenchi del perimetro`);
  // Ogni elenco del perimetro è nomi, oppure sta fra quelli che stampano testo del file (e allora vale 4).
  for (const prog of e.elenchi) {
    const u = C.uscitaDi(`${prog} nota.txt`, sh);
    if (e.soloNomi.includes(prog)) assert.ok(u && u.every((x) => x.tipo === 'nomi' || x.tipo === 'cartella'), prog);
    else assert.equal(u, null, `${prog} stampa testo del file: non è un elenco di nomi`);
  }
  for (const prog of e.lettori) {
    const u = C.uscitaDi(`${prog} nota.txt`, sh);
    assert.ok(u && u.length && u.every((x) => x.tipo === 'file'), `${prog} stampa il contenuto dei file`);
  }
  assert.equal(fonte('file nota.txt', sh).chiave, 'terminale:uscita');
});
