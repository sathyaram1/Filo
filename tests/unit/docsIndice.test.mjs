// Sentinella della prima pagina del repo e dei documenti di lavoro (#2880): chi arriva da fuori legge prima cos'è Filo
// e come si prova, ogni link relativo porta a un file che c'è, ogni documento di docs/ sta nell'indice, e la radice
// tiene solo i documenti che qualcuno legge per percorso.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';

const ROOT = resolve(process.cwd());
const leggi = (f) => readFileSync(resolve(ROOT, f), 'utf8');

function linkRelativi(testo) {
  const md = [...testo.matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1]);
  const html = [...testo.matchAll(/\b(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
  return [...md, ...html].filter((u) => !/^[a-z]+:/i.test(u) && !u.startsWith('#')).map((u) => u.replace(/#.*$/, ''));
}

function linkMancanti(doc) {
  const base = dirname(resolve(ROOT, doc));
  const link = linkRelativi(leggi(doc));
  assert.ok(link.length > 0, `${doc} ha dei link relativi da controllare`);
  return link.filter((u) => !existsSync(resolve(base, decodeURI(u))));
}

test('ogni link relativo del README porta a un file che esiste', () => {
  assert.deepEqual(linkMancanti('README.md'), [], 'il README punta a file che non ci sono');
});

test('ogni link relativo dell\'indice di docs/ porta a un file che esiste', () => {
  assert.deepEqual(linkMancanti('docs/README.md'), [], 'l\'indice di docs/ punta a file che non ci sono');
});

test('ogni documento di docs/ ha la sua riga nell\'indice', () => {
  const indice = new Set(linkRelativi(leggi('docs/README.md')));
  const fuori = readdirSync(resolve(ROOT, 'docs')).filter((f) => f.endsWith('.md') && f !== 'README.md' && !indice.has(f));
  assert.deepEqual(fuori, [], 'un documento nuovo in docs/ si aggiunge all\'indice con una riga');
});

test('in cima al repo restano solo i documenti che servono lì', () => {
  // Gli ultimi quattro li legge per percorso chi sta fuori dal repo: l'owner e i ruoli dei compiti del server.
  const ammessi = new Set(['README.md', 'SECURITY.md', 'CLAUDE.md', 'PATTERNS.md', 'PATTERNS-SICUREZZA.md',
    'FEEDBACK-STATES.md', 'SPEC-DOMANDE.md', 'SPEC-RIDISEGNO-LAVORO.md', 'filo-model-policy-v1.6.md']);
  const intrusi = readdirSync(ROOT).filter((f) => /\.md$/i.test(f) && !ammessi.has(f));
  assert.deepEqual(intrusi, [], 'un documento di lavoro va in docs/, con la sua riga in docs/README.md');
});

test('il README dice cos\'è Filo, che è in alpha e dove si scarica prima di qualunque comando', () => {
  const readme = leggi('README.md');
  const primoComando = readme.indexOf('```');
  assert.ok(primoComando > 0);
  const testa = readme.slice(0, primoComando);
  for (const atteso of ['assets/icons/filo-logo.svg', 'Un\'app la impari. Filo impara come lo usi.',
    'Filo è in alpha.', '](https://filo.red)', 'hello@filo.red', '](SECURITY.md)']) {
    assert.ok(testa.includes(atteso), `prima del primo comando manca «${atteso}»`);
  }
  assert.doesNotMatch(readme, /Non ancora pronto/);
  assert.ok(readme.indexOf('## Per chi sviluppa') > readme.indexOf('## Sistemi e aggiornamenti'),
    'la parte per chi sviluppa viene dopo quella per chi usa Filo');
});
