import { expect, test } from '@playwright/test';
import { E2E } from './env.mjs';
import { API, DEMO_PRODUCT, adminToken, checkoutAsGuest, loginAsAdmin, uniqueEmail } from './helpers';

test.describe('Back-office', () => {
  test('admin logs in through the form and lands on the dashboard', async ({ page }) => {
    await page.goto('/connexion');
    await page.getByLabel('E-mail').fill(E2E.adminEmail);
    await page.getByLabel('Mot de passe').fill(E2E.adminPassword);
    await page.getByRole('button', { name: 'Connexion' }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole('heading', { name: 'Tableau de bord' })).toBeVisible();
    await expect(page.getByText('Produits actifs')).toBeVisible();
  });

  test('wrong password is rejected', async ({ page }) => {
    await page.goto('/connexion');
    await page.getByLabel('E-mail').fill(E2E.adminEmail);
    await page.getByLabel('Mot de passe').fill('not-the-password');
    await page.getByRole('button', { name: 'Connexion' }).click();
    await expect(page.locator('.alert-error')).toBeVisible();
    await expect(page).toHaveURL(/connexion/);
  });

  test('order workflow: confirm, then cancel restocks the product', async ({ page, request }) => {
    const auth = { Authorization: `Bearer ${await adminToken(request)}` };
    const product = await (await request.get(`${API}/products/${DEMO_PRODUCT}`)).json();
    const stockBefore = product.stock_quantity;

    await page.goto(`/produit/${DEMO_PRODUCT}`);
    await page.getByRole('button', { name: 'Ajouter au panier' }).click();
    const ref = await checkoutAsGuest(page, uniqueEmail('stock'));

    const afterOrder = (await (await request.get(`${API}/products/${DEMO_PRODUCT}`)).json()).stock_quantity;
    expect(afterOrder).toBe(stockBefore - 6);

    const list = await (await request.get(`${API}/admin/orders?q=${ref}`, { headers: auth })).json();
    const orderId = list.items[0].id;

    await loginAsAdmin(page);
    await page.goto(`/admin/commandes/${orderId}`);
    await expect(page.getByRole('heading', { name: ref })).toBeVisible();
    await page.getByLabel('Passer à').selectOption({ label: 'Confirmée' });
    await page.getByRole('button', { name: 'Mettre à jour' }).click();
    await expect(page.locator('.head app-status').first()).toContainText('Confirmée');

    page.once('dialog', (d) => d.accept());
    await page.getByLabel('Passer à').selectOption({ label: 'Annulée' });
    await page.getByRole('button', { name: 'Mettre à jour' }).click();
    await expect(page.locator('.head app-status').first()).toContainText('Annulée');

    const afterCancel = (await (await request.get(`${API}/products/${DEMO_PRODUCT}`)).json()).stock_quantity;
    expect(afterCancel).toBe(stockBefore);
  });

  test('create a product, publish it, and see it in the shop', async ({ page }) => {
    const sku = `E2E-${Date.now()}`;
    await loginAsAdmin(page);
    await page.goto('/admin/produits/nouveau');
    await page.getByLabel('Nom', { exact: true }).fill(`Produit test ${sku}`);
    await page.getByLabel('SKU', { exact: true }).fill(sku);
    await page.getByLabel('Prix détail').fill('2.5');
    await page.getByLabel('Catégorie', { exact: true }).selectOption({ label: 'Emballage alimentaire' });
    await page.getByRole('button', { name: 'Ajouter un palier' }).click();
    const tier = page.locator('table.compact').first().locator('tbody tr').first();
    await tier.locator('input').nth(0).fill('100');
    await tier.locator('input').nth(2).fill('2.1');
    await page.getByRole('button', { name: 'Enregistrer & publier' }).click();

    await expect(page).toHaveURL(/\/admin\/produits\/\d+$/);
    await expect(page.locator('.head app-status')).toContainText('Actif');

    await page.goto(`/catalogue?q=${sku}`);
    await expect(page.locator('app-product-card')).toHaveCount(1);
    await page.locator('app-product-card').getByRole('link').first().click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(sku);
    await expect(page.locator('app-tier-table')).toContainText('2,100');
  });

  test('a completely empty product can be saved (nothing is mandatory) and is flagged to review', async ({ page }) => {
    await loginAsAdmin(page);
    await page.goto('/admin/produits/nouveau');
    // clear the pre-filled defaults too
    await page.getByLabel('Unité de base').fill('');
    await page.getByLabel('Quantité minimum (MOQ)').fill('');
    await page.getByLabel('Pas de commande').fill('');
    await page.getByRole('button', { name: 'Ajouter un palier' }).click(); // an empty tier row must not block the save
    await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();

    await expect(page).toHaveURL(/\/admin\/produits\/\d+$/);
    await expect(page.locator('.head h1')).toContainText(/Produit PRD-\d{6}/);
    await expect(page.locator('.alert-warning')).toContainText('Nom à compléter');
    await expect(page.locator('.head app-status')).toContainText('Brouillon');
    await expect(page.getByLabel('Quantité minimum (MOQ)')).toHaveValue('1');

    // naming it later clears the "to review" flag; an empty variant row can be added too
    await page.getByLabel('Nom', { exact: true }).fill('Produit complété E2E');
    await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    await expect(page.locator('.head h1')).toHaveText('Produit complété E2E');
    await expect(page.locator('.alert-warning')).toHaveCount(0);
    await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
    // (values are bound as DOM properties, so read them instead of matching the value attribute)
    await expect.poll(() => page.locator('table.compact input').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value).filter((v) => /^PRD-\d{6}-V1$/.test(v)).length)).toBe(2);
  });

  test('a category and an attribute can be saved with every field empty', async ({ page }) => {
    await loginAsAdmin(page);
    await page.goto('/admin/categories');
    await page.getByRole('button', { name: 'Nouvelle', exact: true }).click();
    await page.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(page.locator('.toast, [role=status]').first()).toContainText('Catégorie enregistrée');
    await expect(page.getByRole('row', { name: /Nouvelle catégorie/ }).first()).toBeVisible();

    await page.getByRole('button', { name: 'Nouvel attribut' }).click();
    await page.getByLabel('Nom', { exact: true }).fill('Grammage E2E');
    await page.locator('.attr-form').getByRole('button', { name: 'Enregistrer' }).click();
    await expect(page.getByRole('row', { name: /Grammage E2E/ })).toContainText('grammage_e2e');
  });

  test('every admin screen opens without errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await loginAsAdmin(page);
    for (const path of ['/admin', '/admin/produits', '/admin/produits/nouveau', '/admin/categories', '/admin/commandes', '/admin/devis',
      '/admin/clients', '/admin/stock', '/admin/import', '/admin/messages', '/admin/parametres']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
      await expect(page.locator('.alert-error')).toHaveCount(0);
    }
    expect(errors, errors.join('\n')).toEqual([]);
  });

  test('stock adjustment is recorded in the movement history', async ({ page }) => {
    await loginAsAdmin(page);
    await page.goto('/admin/stock');
    const row = page.getByRole('row', { name: /Gobelet carton 25 cl/ });
    const before = Number((await row.locator('td').nth(1).innerText()).trim());
    await row.getByRole('button', { name: 'Ajuster' }).click();
    await page.getByLabel(/Variation/).fill('25');
    await page.getByLabel('Note').fill('Réception E2E');
    await page.getByRole('button', { name: 'Valider le mouvement' }).click();
    await expect(page.locator('aside.card')).toContainText('Réception E2E');
    await expect(row.locator('td').nth(1)).toHaveText(String(before + 25));
  });

  test('CSV import: preview first, nothing written until confirmed', async ({ page, request }) => {
    const sku = `IMP-${Date.now()}`;
    const csv = ['SKU;Nom;Catégorie;Prix détail;MOQ;Stock;Statut', `${sku};Produit importé E2E;Emballage alimentaire;1.250;10;40;active`, `;Ligne sans SKU;;;;;`].join('\n');
    await loginAsAdmin(page);
    await page.goto('/admin/import');
    await page.locator('input[type=file]').setInputFiles({ name: 'catalogue.csv', mimeType: 'text/csv', buffer: Buffer.from(csv, 'utf-8') });
    await page.getByRole('button', { name: 'Analyser le fichier' }).click();

    await expect(page.getByRole('heading', { name: /Aperçu/ })).toBeVisible();
    await page.getByRole('button', { name: 'Tout', exact: true }).click();
    await expect(page.getByRole('row', { name: new RegExp(sku) })).toContainText('Création');

    // Preview only: the product does not exist yet
    const auth = { Authorization: `Bearer ${await adminToken(request)}` };
    const beforeApply = await (await request.get(`${API}/admin/products?q=${sku}`, { headers: auth })).json();
    expect(beforeApply.total).toBe(0);

    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Confirmer et importer' }).click();
    await expect(page.getByRole('heading', { name: 'Import terminé' })).toBeVisible();

    const afterApply = await (await request.get(`${API}/admin/products?q=${sku}`, { headers: auth })).json();
    expect(afterApply.total).toBe(1);
    expect(afterApply.items[0].retail_price).toBe(1.25);
    expect(afterApply.items[0].moq).toBe(10);
  });

  test('quotation: admin prepares and sends an offer, the customer accepts, admin converts it to an order', async ({ page, request }) => {
    const auth = { Authorization: `Bearer ${await adminToken(request)}` };
    const submit = await request.post(`${API}/quotations`, {
      multipart: { data: JSON.stringify({ contact_name: 'Client Devis E2E', email: uniqueEmail('offer'), phone: '20000003', product_type: 'Boîte pâtisserie imprimée', quantity: 1000 }) },
    });
    expect(submit.status()).toBe(201);
    const { reference, access_token } = await submit.json();
    const q = (await (await request.get(`${API}/admin/quotations?q=${reference}`, { headers: auth })).json()).items[0];

    await loginAsAdmin(page);
    await page.goto(`/admin/devis/${q.id}`);
    await page.getByLabel('Passer à').selectOption({ label: 'En étude' });
    await page.getByRole('button', { name: 'Mettre à jour' }).click();
    await expect(page.locator('.head app-status')).toContainText('En étude');

    const line = page.locator('tbody[formarrayname=items] tr').first();
    await line.locator('input').nth(2).fill('0.75');
    await page.getByLabel('Délai de production (jours) *').fill('15');
    const validUntil = new Date(Date.now() + 20 * 86400_000).toISOString().slice(0, 10);
    await page.getByLabel("Valable jusqu'au *").fill(validUntil);
    await page.getByRole('button', { name: "Enregistrer l'offre" }).click();
    await expect(page.locator('.head app-status')).toContainText('Offre préparée');

    // Not visible to the customer before it is sent
    const hidden = await (await request.get(`${API}/quotations/${reference}?token=${access_token}`)).json();
    expect(hidden.offer_total).toBeNull();

    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Envoyer au client' }).click();
    await expect(page.locator('.head app-status')).toContainText('Envoyé');

    // Customer side (no account, private link)
    await page.goto(`/devis/${reference}?token=${access_token}`);
    await expect(page.locator('.price').last()).toContainText('750,000');
    await expect(page.getByText('15 jours')).toBeVisible();
    await page.getByRole('button', { name: "Accepter l'offre" }).click();
    await expect(page.locator('.alert-success')).toBeVisible();

    await page.goto(`/admin/devis/${q.id}`);
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Convertir en commande' }).click();
    await expect(page).toHaveURL(/\/admin\/commandes\/\d+$/);
    await expect(page.getByText('Boîte pâtisserie imprimée')).toBeVisible();
  });
});
