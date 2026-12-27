import { Routes } from '@angular/router';
import { AccountLayout } from './account-layout';

export const ACCOUNT_ROUTES: Routes = [
  {
    path: '',
    component: AccountLayout,
    children: [
      { path: '', loadComponent: () => import('./profile').then((m) => m.Profile), title: 'Mon compte — Eco Film' },
      { path: 'commandes', loadComponent: () => import('./my-orders').then((m) => m.MyOrders), title: 'Mes commandes — Eco Film' },
      { path: 'commandes/:reference', loadComponent: () => import('./my-order-detail').then((m) => m.MyOrderDetail) },
      { path: 'devis', loadComponent: () => import('./my-quotations').then((m) => m.MyQuotations), title: 'Mes devis — Eco Film' },
      { path: 'adresses', loadComponent: () => import('./addresses').then((m) => m.Addresses), title: 'Mes adresses — Eco Film' },
      { path: 'professionnel', loadComponent: () => import('./business').then((m) => m.Business), title: 'Compte professionnel — Eco Film' },
    ],
  },
];
