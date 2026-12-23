// La home si disegna prima dei suoi script: chi scrive e preme Invio in quel momento non perde niente.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const HOME = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'pages', 'dashboard');
const html = readFileSync(join(HOME, 'dashboard.html'), 'utf8');

function pagina() {
  const ascolti = new Map();
  const visti = [];
  const campo = { id: 'input', value: '', dispatchEvent: (e) => visti.push(e.type), form: { requestSubmit: () => visti.push('mandato') } };
  const documento = {
    addEventListener: (t, f) => { if (!ascolti.has(t)) ascolti.set(t, new Set()); ascolti.get(t).add(f); },
    removeEventListener: (t, f) => ascolti.get(t)?.delete(f),
    getElementById: () => campo,
  };
  const da = (tipo, altro = {}) => {
    const e = { type: tipo, target: campo, fermato: false, preventDefault() { this.fermato = true; }, stopImmediatePropagation() {}, ...altro };
    for (const f of [...(ascolti.get(tipo) || [])]) f(e);
    return e;
  };
  vm.runInNewContext(readFileSync(join(HOME, 'invioPresto.js'), 'utf8'), { document: documento, InputEvent: class { constructor(type) { this.type = type; } } });
  return { campo, visti, da };
}

test('Invio prima che la home sia pronta: nessun a capo, e la richiesta parte una volta sola appena è pronta', () => {
  const p = pagina();
  p.campo.value = 'che tempo fa';
  assert.equal(p.da('keydown', { key: 'Enter' }).fermato, true);
  assert.equal(p.da('submit').fermato, true);
  assert.deepEqual(p.visti, []);
  p.da('DOMContentLoaded');
  assert.deepEqual(p.visti, ['input', 'mandato']);
  assert.equal(p.da('keydown', { key: 'Enter' }).fermato, false, 'da qui in poi decide dashboard.js');
});

test('il testo scritto presto si vede come ogni altro, e Maiusc+Invio resta un a capo', () => {
  const p = pagina();
  p.campo.value = 'ciao';
  assert.equal(p.da('keydown', { key: 'Enter', shiftKey: true }).fermato, false);
  p.da('DOMContentLoaded');
  assert.deepEqual(p.visti, ['input']);
});

test('gli script della home aspettano il primo disegno, tranne il tema e chi tiene l\'Invio', () => {
  const subito = [...html.matchAll(/<script(?: data-dentro)? src="([^"]+)"><\/script>/g)].map((m) => m[1].split('/').pop());
  assert.deepEqual(subito, ['themeTokens.js', 'aestheticRefiner.js', 'avvisiTempo.js', 'pageBootstrap.js', 'invioPresto.js']);
});
