import { expect, test } from '@playwright/test';
import { API, DEMO_PRODUCT, checkoutAsGuest, uniqueEmail } from './helpers';

test.describe('Storefront', () => {
  test('home page shows categories and the catalog lists products', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Film étirable' }).first()).toBeVisible();

    await page.goto('/catalogue');
    await expect(page.getByText(/\d+ produit\(s\)/)).toBeVisible();
    await expect(page.locator('app-product-card').first()).toBeVisible();
  });

  test('home shows real products as 3rd section and the menu lists only categories that have products', async ({ page }) => {
    await page.goto('/');
    const third = page.locator('app-home > section').nth(2);
    await expect(third).toHaveClass(/band/);
    await expect(third.locator('app-product-card').first()).toBeVisible();
    // The old categories grid and best-sellers/new blocks are gone
    await expect(page.getByRole('heading', { name: 'Nos catégories' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Meilleures ventes' })).toHaveCount(0);

    const nav = page.locator('app-header nav.nav');
    await expect(nav.getByRole('link', { name: 'Film étirable' })).toBeVisible();
    // Seeded category without any product must not appear in the menu
    await expect(nav.getByRole('link', { name: 'Sacs en plastique' })).toHaveCount(0);
  });

  test('home page has no horizontal overflow on a phone', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    await page.goto('/');
    await expect(page.locator('app-home app-product-card').first()).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await ctx.close();
  });

  test('search finds a product by name', async ({ page }) => {
    await page.goto('/');
    const search = page.getByRole('banner').getByPlaceholder('Rechercher un produit, une référence…');
    await search.fill('gobelet');
    await search.press('Enter');
    await expect(page).toHaveURL(/catalogue\?q=gobelet/);
    await expect(page.locator('app-product-card')).toHaveCount(1);
    await expect(page.locator('app-product-card')).toContainText('Gobelet');
  });

  test('category page filters the catalog', async ({ page }) => {
    await page.goto('/categorie/film-etirable');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Film étirable');
    const cards = page.locator('app-product-card');
    await expect(cards).toHaveCount(2);
    for (const card of await cards.all()) await expect(card).toContainText(/film étirable/i);
  });

  test('product page applies volume tiers and packaging units (server-computed price)', async ({ page }) => {
    await page.goto(`/produit/${DEMO_PRODUCT}`);
    const total = page.locator('.total-line');
    // MOQ 6 rolls at the base tier
    await expect(total).toContainText('108,000');
    await expect(page.getByText('Ajoutez 30 rouleau pour passer à 16,900 TND / rouleau')).toBeVisible();

    // 6 cartons of 6 = 36 rolls → 16.900 tier
    await page.getByRole('button', { name: /Carton de 6/ }).click();
    const qty = page.locator('app-qty-stepper input');
    // Switching unit keeps the base quantity: 6 rolls = 1 carton. Wait for it before typing.
    await expect(qty).toHaveValue('1');
    await expect(total).toContainText('108,000');
    await qty.fill('6');
    await qty.press('Tab');
    await expect(qty).toHaveValue('6');
    await expect(total).toContainText('608,400');
    await expect(page.getByText(/Vous économisez 39,600/)).toBeVisible();
  });

  test('guest can buy, then track the order with reference + e-mail', async ({ page }) => {
    await page.goto(`/produit/${DEMO_PRODUCT}`);
    await page.getByRole('button', { name: 'Ajouter au panier' }).click();
    await expect(page.getByRole('dialog')).toContainText('Ajouté au panier');
    await page.getByRole('button', { name: 'Voir le panier' }).click();

    await expect(page).toHaveURL(/\/panier/);
    await expect(page.locator('.lines')).toContainText('Film étirable manuel');
    await expect(page.locator('app-cart-totals')).toContainText('108,000');

    const email = uniqueEmail('guest');
    const ref = await checkoutAsGuest(page, email);
    expect(ref).toMatch(/^CMD-\d{4}-\d{5}$/);
    await expect(page.getByText('Merci, votre commande est enregistrée !')).toBeVisible();

    // Cart is emptied after the order
    await expect(page.getByRole('link', { name: 'Panier' }).locator('.count')).toHaveCount(0);

    // Tracking: the e-mail must not appear in the URL (personal data)
    await page.getByRole('link', { name: 'Suivre la commande' }).click();
    await expect(page).toHaveURL(new RegExp(`suivi-commande\\?ref=${ref}$`));
    expect(page.url()).not.toContain('@');
    await expect(page.locator('app-order-timeline')).toContainText('En attente');

    // Wrong e-mail reveals nothing
    await page.getByLabel('E-mail').fill('someone.else@example.com');
    await page.getByRole('button', { name: 'Rechercher' }).click();
    await expect(page.getByText('Aucune commande trouvée avec ces informations.')).toBeVisible();
  });

  test('API enforces MOQ and ignores any price sent by the client', async ({ request }) => {
    const product = await (await request.get(`${API}/products/${DEMO_PRODUCT}`)).json();

    const belowMoq = await request.post(`${API}/cart/items`, { data: { product_id: product.id, quantity: 2 } });
    const cart = await belowMoq.json();
    // Either refused outright or accepted with a blocking line error and an invalid cart
    if (belowMoq.ok()) {
      expect(cart.valid).toBe(false);
      expect(cart.items[0].error).toBeTruthy();
    } else {
      expect(belowMoq.status()).toBeGreaterThanOrEqual(400);
    }

    const tampered = await request.post(`${API}/cart/items`, {
      headers: { 'X-Cart-Token': 'e2e-tamper-' + Date.now() },
      data: { product_id: product.id, quantity: 6, unit_price: 0.001, price: 0.001 },
    });
    expect(tampered.ok()).toBeTruthy();
    const line = (await tampered.json()).items[0];
    expect(line.unit_price).toBe(18);
    expect(line.line_total).toBe(108);
  });

  test('quotation request with a logo file, then the customer views it with its private link', async ({ page }) => {
    await page.goto('/devis');
    await page.getByLabel("Type d'emballage *").fill('Sac kraft imprimé');
    await page.getByLabel('Quantité souhaitée *').fill('5000');
    await page.getByLabel('Impression (logo, texte)').check();
    await page.locator('input[type=file]').first().setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAE0lEQVR4nGO07fJhgAEmOAsvBwA2qwEbCZjoTAAAAABJRU5ErkJggg==', 'base64') });
    await expect(page.getByText('logo.png')).toBeVisible();
    await page.getByLabel('Nom complet *').fill('Client Devis');
    await page.getByLabel('E-mail *').fill(uniqueEmail('quote'));
    await page.getByLabel('Téléphone *').fill('20000001');
    await page.getByRole('button', { name: 'Envoyer ma demande' }).click();

    await expect(page.getByRole('heading', { name: /^DEV-\d{4}-\d{5}$/ })).toBeVisible();
    await expect(page.getByText(/Votre demande DEV-\d{4}-\d{5} a bien été reçue/)).toBeVisible();
    await page.getByRole('link', { name: 'Suivre ma demande' }).click();
    await expect(page).toHaveURL(/\/devis\/DEV-.*token=/);
    await expect(page.getByText('Sac kraft imprimé')).toBeVisible();
    await expect(page.getByText('Reçue').first()).toBeVisible();

    // Without the token the quotation is not accessible
    await page.goto(page.url().split('?')[0]);
    await expect(page.locator('.alert-error')).toBeVisible();
  });
});
