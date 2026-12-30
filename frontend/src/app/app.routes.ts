import { Routes } from '@angular/router';
import { authGuard, staffGuard } from './core/guards/auth.guards';
import { Shell } from './layout/shell';

export const routes: Routes = [
  {
    path: 'admin',
    canActivate: [staffGuard],
    loadChildren: () => import('./features/admin/admin.routes').then((m) => m.ADMIN_ROUTES),
  },
  {
    path: '',
    component: Shell,
    children: [
      { path: '', loadComponent: () => import('./features/home/home').then((m) => m.Home), title: 'Eco Film — Emballages professionnels' },
      { path: 'catalogue', loadComponent: () => import('./features/catalog/catalog').then((m) => m.Catalog), title: 'Catalogue — Eco Film' },
      { path: 'categorie/:slug', loadComponent: () => import('./features/catalog/catalog').then((m) => m.Catalog) },
      { path: 'produit/:slug', loadComponent: () => import('./features/products/product-detail').then((m) => m.ProductDetailPage) },
      { path: 'panier', loadComponent: () => import('./features/cart/cart').then((m) => m.CartPage), title: 'Panier — Eco Film' },
      { path: 'commande', loadComponent: () => import('./features/checkout/checkout').then((m) => m.Checkout), title: 'Commande — Eco Film' },
      { path: 'commande/confirmation/:reference', loadComponent: () => import('./features/checkout/confirmation').then((m) => m.Confirmation) },
      { path: 'connexion', loadComponent: () => import('./features/auth/login').then((m) => m.Login), title: 'Connexion — Eco Film' },
      { path: 'inscription', loadComponent: () => import('./features/auth/register').then((m) => m.Register), title: 'Créer un compte — Eco Film' },
      { path: 'compte', canActivate: [authGuard], loadChildren: () => import('./features/account/account.routes').then((m) => m.ACCOUNT_ROUTES) },
      { path: 'suivi-commande', loadComponent: () => import('./features/orders/track-order').then((m) => m.TrackOrder), title: 'Suivi de commande — Eco Film' },
      { path: 'devis', loadComponent: () => import('./features/quotations/quote-request').then((m) => m.QuoteRequest), title: 'Demande de devis — Eco Film' },
      { path: 'devis/:reference', loadComponent: () => import('./features/quotations/quote-view').then((m) => m.QuoteView) },
      { path: 'vente-en-gros', loadComponent: () => import('./features/pages/wholesale').then((m) => m.Wholesale), title: 'Vente en gros — Eco Film' },
      { path: 'a-propos', loadComponent: () => import('./features/pages/static-pages').then((m) => m.About), title: 'À propos — Eco Film' },
      { path: 'contact', loadComponent: () => import('./features/pages/contact').then((m) => m.Contact), title: 'Contact — Eco Film' },
      { path: 'faq', loadComponent: () => import('./features/pages/static-pages').then((m) => m.Faq), title: 'FAQ — Eco Film' },
      { path: 'conditions-generales', loadComponent: () => import('./features/pages/static-pages').then((m) => m.Terms), title: 'Conditions générales — Eco Film' },
      { path: 'confidentialite', loadComponent: () => import('./features/pages/static-pages').then((m) => m.Privacy), title: 'Confidentialité — Eco Film' },
      { path: '**', loadComponent: () => import('./features/pages/static-pages').then((m) => m.NotFound) },
    ],
  },
];
