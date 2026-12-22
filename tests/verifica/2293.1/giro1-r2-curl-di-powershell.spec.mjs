// In PowerShell «curl» e «wget» sono Invoke-WebRequest: il file dove salvare non è un sito, né un nome utente mandato.
import { test, expect } from '@playwright/test';
import { uscita } from './comandi.mjs';

test('r2 il file dove salvare di curl e wget in PowerShell non diventa un sito', () => {
  for (const file of ['main.py', 'pagina.html', 'dati.json', 'C:\\Users\\u\\Downloads\\pagina.html']) {
    for (const prog of ['curl', 'wget']) {
      const comando = `${prog} https://a.example/ -OutFile ${file}`;
      expect.soft(uscita(comando, 'ps'), comando).toEqual({ siti: ['https://a.example/'], oltre: '' });
    }
  }
});
