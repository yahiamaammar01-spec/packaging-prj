import { expect, test } from '@playwright/test';
import { API, DEMO_PRODUCT, adminToken, uniqueEmail } from './helpers';

const PASSWORD = 'Client-Pass-2026';

test.describe('Customer accounts', () => {
  test('a customer registers, orders while logged in and finds the order in the account', async ({ page }) => {
    const email = uniqueEmail('client');
    await page.goto('/inscription');
    await page.getByLabel('Nom complet *').fill('Client Inscrit');
    await page.getByLabel('E-mail *').fill(email);
    await page.getByLabel('Mot de passe *').fill(PASSWORD);
    await page.getByRole('button', { name: 'Créer un compte' }).click();
    await expect(page).toHaveURL(/\/compte$/);

    await page.goto(`/produit/${DEMO_PRODUCT}`);
    await page.getByRole('button', { name: 'Ajouter au panier' }).click();
    await page.getByRole('button', { name: 'Voir le panier' }).click();
    await page.getByRole('link', { name: 'Passer la commande' }).click();

    // Contact details are prefilled from the account
    await expect(page.getByLabel('E-mail *')).toHaveValue(email);
    await page.getByLabel('Téléphone *').fill('20000002');
    await page.getByLabel('Adresse *', { exact: true }).fill('2 rue des Clients');
    await page.getByLabel('Ville *').fill('Sfax');
    await page.getByRole('button', { name: 'Confirmer la commande' }).click();
    await page.waitForURL(/confirmation/);
    const ref = decodeURIComponent(page.url().split('/').pop()!);

    await page.goto('/compte/commandes');
    await expect(page.getByRole('cell', { name: ref })).toBeVisible();
    await page.getByRole('row', { name: new RegExp(ref) }).getByRole('link').click();
    await expect(page.getByRole('heading', { name: ref })).toBeVisible();

    // A pending order can be cancelled by its owner
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: /Annuler la commande/ }).click();
    await expect(page.locator('app-status').first()).toContainText('Annulée');
  });

  test('business account: wholesale price only after admin approval', async ({ page, request }) => {
    const email = uniqueEmail('pro');
    await page.goto('/inscription?type=pro');
    await page.getByLabel('Nom complet *').fill('Acheteur Pro');
    await page.getByLabel('E-mail *').fill(email);
    await page.getByLabel('Mot de passe *').fill(PASSWORD);
    await page.getByLabel('Société *').fill('Société E2E SARL');
    await page.getByRole('button', { name: 'Créer un compte' }).click();
    await expect(page).toHaveURL(/\/compte$/);

    await page.goto('/compte/professionnel');
    await expect(page.getByText('En attente de validation')).toBeVisible();

    const product = await (await request.get(`${API}/products/${DEMO_PRODUCT}`)).json();
    const userToken = await page.evaluate(() => localStorage.getItem('ef_token'));
    const priceFor = async () =>
      (await (await request.get(`${API}/products/${product.id}/price?quantity=6`, { headers: { Authorization: `Bearer ${userToken}` } })).json()).unit_price;
    expect(await priceFor()).toBe(18);

    // Admin approves the business account (via API) → wholesale group
    const admin = await adminToken(request);
    const auth = { Authorization: `Bearer ${admin}` };
    const profiles = await (await request.get(`${API}/admin/business-profiles?status=pending`, { headers: auth })).json();
    const profile = profiles.items.find((p: { company_name: string }) => p.company_name === 'Société E2E SARL');
    expect(profile).toBeTruthy();
    const review = await request.post(`${API}/admin/business-profiles/${profile.id}/review`, { headers: auth, data: { status: 'approved', price_group: 'wholesale' } });
    expect(review.ok()).toBeTruthy();

    // Seeded demo wholesale price is 16.500 (public retail 18.000 at 6 rolls)
    expect(await priceFor()).toBe(16.5);
    // Anonymous visitors still get the retail price
    expect((await (await request.get(`${API}/products/${product.id}/price?quantity=6`)).json()).unit_price).toBe(18);

    await page.reload();
    await expect(page.getByText(/approuvé|validé/i)).toBeVisible();
  });

  test('a customer cannot open the back-office or call admin endpoints', async ({ page, request }) => {
    const email = uniqueEmail('nosy');
    const reg = await request.post(`${API}/auth/register`, { data: { email, password: PASSWORD, full_name: 'Client Curieux' } });
    expect(reg.ok()).toBeTruthy();
    const { access_token } = await reg.json();

    for (const path of ['/admin/dashboard', '/admin/orders', '/admin/customers', '/admin/settings']) {
      const r = await request.get(`${API}${path}`, { headers: { Authorization: `Bearer ${access_token}` } });
      expect(r.status(), path).toBe(403);
    }
    const anon = await request.get(`${API}/admin/orders`);
    expect(anon.status()).toBe(401);

    await page.goto('/');
    await page.evaluate((t) => localStorage.setItem('ef_token', t), access_token);
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/connexion\?redirect=%2Fadmin/);
  });
});
