// Un comando locale che nomina un servizio, un file o un manuale chiamato come un programma di rete non scarica niente.
import { test, expect } from '@playwright/test';
import { fonte } from './comandi.mjs';

test('r3 il nome di un programma di rete dato come argomento non fa dire «ho scaricato una pagina»', () => {
  const casi = [['systemctl status ssh'], ['diff ping host'], ['sed -n 5p host'], ['man curl'], ['chmod +x host'], ['sudo cat ping'], ['time cat ping'],
    ['if [ -f host ]; then cat host; fi'], ['where.exe curl', 'ps'], ['certutil -hashfile file.zip SHA256', 'ps'], ['certutil -hashfile file.zip SHA256', 'cmd']];
  for (const [comando, shell] of casi) expect.soft(fonte(comando, shell), comando).not.toBe('web:comando');
});
