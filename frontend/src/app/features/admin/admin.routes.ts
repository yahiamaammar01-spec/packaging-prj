import { Routes } from '@angular/router';
import { adminGuard } from '../../core/guards/auth.guards';
import { AdminLayout } from './admin-layout';

const t = (s: string) => `${s} — Admin Eco Film`;

export const ADMIN_ROUTES: Routes = [
  {
    path: '',
    component: AdminLayout,
    children: [
      { path: '', loadComponent: () => import('./dashboard').then((m) => m.AdminDashboard), title: t('Tableau de bord') },
      { path: 'produits', loadComponent: () => import('./products-list').then((m) => m.AdminProducts), title: t('Produits') },
      { path: 'produits/nouveau', loadComponent: () => import('./product-form').then((m) => m.AdminProductForm), title: t('Nouveau produit') },
      { path: 'produits/:id', loadComponent: () => import('./product-form').then((m) => m.AdminProductForm), title: t('Produit') },
      { path: 'categories', loadComponent: () => import('./categories').then((m) => m.AdminCategories), title: t('Catégories') },
      { path: 'commandes', loadComponent: () => import('./orders').then((m) => m.AdminOrders), title: t('Commandes') },
      { path: 'commandes/:id', loadComponent: () => import('./order-detail').then((m) => m.AdminOrderDetail), title: t('Commande') },
      { path: 'devis', loadComponent: () => import('./quotations').then((m) => m.AdminQuotations), title: t('Devis') },
      { path: 'devis/:id', loadComponent: () => import('./quotation-detail').then((m) => m.AdminQuotationDetail), title: t('Devis') },
      { path: 'clients', loadComponent: () => import('./customers').then((m) => m.AdminCustomers), title: t('Clients') },
      { path: 'clients/:id', loadComponent: () => import('./customer-detail').then((m) => m.AdminCustomerDetail), title: t('Client') },
      { path: 'stock', loadComponent: () => import('./inventory').then((m) => m.AdminInventory), title: t('Stock') },
      { path: 'import', loadComponent: () => import('./import').then((m) => m.AdminImport), title: t('Import / export') },
      { path: 'messages', loadComponent: () => import('./messages').then((m) => m.AdminMessages), title: t('Messages') },
      { path: 'parametres', canActivate: [adminGuard], loadComponent: () => import('./settings').then((m) => m.AdminSettings), title: t('Paramètres') },
    ],
  },
];
