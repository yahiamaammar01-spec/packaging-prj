import { APIRequestContext, Page, expect } from '@playwright/test';
import { E2E } from './env.mjs';

export const API = '/api/v1';
export const DEMO_PRODUCT = 'demo-film-man-23'; // seeded demo: 18.000 / 16.900 (36+) / 15.800 (120+) per roll, MOQ 6, carton of 6

/** Logs in through the API and stores the token like the app does (fast path for tests that are not about login). */
export async function loginAs(page: Page, email: string, password: string): Promise<string> {
  const res = await page.request.post(`${API}/auth/login`, { data: { email, password } });
  expect(res.ok(), await res.text()).toBeTruthy();
  const { access_token } = await res.json();
  await page.goto('/');
  await page.evaluate((t) => localStorage.setItem('ef_token', t), access_token);
  return access_token;
}

export const loginAsAdmin = (page: Page) => loginAs(page, E2E.adminEmail, E2E.adminPassword);

export async function adminToken(request: APIRequestContext): Promise<string> {
  const res = await request.post(`${API}/auth/login`, { data: { email: E2E.adminEmail, password: E2E.adminPassword } });
  expect(res.ok()).toBeTruthy();
  return (await res.json()).access_token;
}

export function uniqueEmail(prefix: string): string {
  return `${prefix}.${Date.now()}.${Math.floor(Math.random() * 1e4)}@example.com`;
}

/** Fills the guest checkout form with throwaway test data and places the order; returns the order reference. */
export async function checkoutAsGuest(page: Page, email: string): Promise<string> {
  await page.goto('/commande');
  await page.getByLabel('Nom complet *').fill('Client E2E');
  await page.getByLabel('E-mail *').fill(email);
  await page.getByLabel('Téléphone *').fill('20000000');
  await page.getByLabel('Adresse *', { exact: true }).fill('1 rue des Tests');
  await page.getByLabel('Ville *').fill('Tunis');
  await page.getByRole('button', { name: 'Confirmer la commande' }).click();
  await page.waitForURL(/\/commande\/confirmation\//);
  return decodeURIComponent(page.url().split('/').pop()!);
}
