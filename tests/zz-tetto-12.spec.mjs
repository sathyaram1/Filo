import { test, expect } from '@playwright/test';

test('prova finta del tetto', async () => {
  await new Promise((r) => setTimeout(r, 2000));
  expect(1).toBe(1);
});
