// Esplorazione del giro 2 (#4475): uno spec rosso per vedere se il controllo si ferma e lo nomina.
import { test, expect } from '@playwright/test';

test('esplora: questo passa', () => { expect(1).toBe(1); });
test('esplora: questo è rosso', () => { expect(1).toBe(2); });
