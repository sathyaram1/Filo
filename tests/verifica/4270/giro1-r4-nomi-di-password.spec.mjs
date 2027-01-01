import { createRequire } from 'node:module';
import { test, expect } from '../../fixtures/electron.mjs';
import { DISCO_JS } from './aiuto.mjs';

const { segreto } = createRequire(import.meta.url)(DISCO_JS);

test('r4: i nomi che la gente dà davvero ai file di password', () => {
  const nomi = ['banca password.txt', 'email e password.txt', 'account e password.xlsx', 'nuove password.txt', 'vecchie password.docx', 'wifi password.txt', 'spid password.txt', 'password.pdf',
    'codici accesso.txt', 'chiave privata.txt', 'codici backup google.txt', 'github-recovery-codes.txt', 'bitwarden_export_20260101.csv', '1PasswordExport.csv', 'lastpass_export.csv', 'aws_credentials.csv', 'server.key'];
  expect(nomi.filter((n) => !segreto(n))).toEqual([]);
  expect(['come cambiare la password.pdf', 'password policy aziendale.docx', 'reset password.txt'].filter((n) => segreto(n)), 'le guide restano fuori').toEqual([]);
});
