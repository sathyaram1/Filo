// #2401, giro 6 — chi riconosce un file d'avvio (il profilo della shell) legge ancora la riga a modo suo: un apostrofo
// in un documento gli nasconde i comandi dopo, e un comando solo nominato nel documento gli sembra vero.
import { test, expect } from '../../fixtures/electron.mjs';

test('r2 — scrivere il profilo della shell chiede «conferma» anche dopo un testo con un apostrofo, e nominarlo in un testo no', async ({ app, openTab }) => {
  await openTab('filo://newtab/');
  const costi = (righe) => app.evaluate((_e, rr) => ['sh', 'bash'].flatMap((shell) => rr.map((r) => [shell, r, globalThis.SN_LIVELLI_TERMINALE.REGISTRY.ESEGUI_COMANDO.costo({ comando: r,
    _perimetro: { win: false, shell, home: '/home/u', cwd: '/home/u/proj' } }, {})])), righe);
  const scrivono = await costi(['cp scaricati/.zshrc ~', 'mv .zshrc ~'].flatMap((c) => [c, `cat <<EOF\nalbero\nEOF\n${c}`, `cat <<EOF\nl'albero\nEOF\n${c}`]));
  expect(scrivono.filter((x) => x[2] !== 4), 'chi sostituisce il profilo vale sempre il massimo').toEqual([]);
  const stampano = await costi(['cat <<EOF\ncp scaricati/.zshrc ~\nEOF']);
  expect(stampano.filter((x) => x[2] !== 0), 'un testo solo stampato parte da solo').toEqual([]);
});
