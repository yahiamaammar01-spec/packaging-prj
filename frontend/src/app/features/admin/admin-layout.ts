import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { Auth } from '../../core/services/auth';
import { Icon } from '../../shared/components/icon';

@Component({
  selector: 'app-admin-layout',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon],
  template: `
    <div class="admin" lang="fr" dir="ltr">
      <aside class="side" [class.open]="open()">
        <a routerLink="/admin" class="brand"><img src="brand/logo-mark.png" alt="" width="30" height="37" /><span>ECO FILM<small>Administration</small></span></a>
        <nav>
          @for (l of links; track l.path) {
            @if (!l.admin || auth.isAdmin()) {
              <a [routerLink]="l.path" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: l.exact ?? false }"><app-icon [name]="l.icon" [size]="18" /> {{ l.label }}</a>
            }
          }
        </nav>
        <div class="foot">
          <a routerLink="/" target="_blank"><app-icon [name]="'eye'" [size]="18" /> Voir la boutique</a>
          <button (click)="auth.logout()"><app-icon [name]="'logout'" [size]="18" /> Déconnexion</button>
          <div class="who">{{ auth.user()?.full_name }}<br /><span>{{ auth.user()?.role === 'admin' ? 'Administrateur' : 'Équipe' }}</span></div>
        </div>
      </aside>
      <div class="main">
        <header class="bar"><button class="icon-btn burger" (click)="open.set(!open())" aria-label="Menu"><app-icon [name]="'menu'" /></button><span class="muted small">Back-office</span></header>
        <div class="content"><router-outlet /></div>
      </div>
    </div>
  `,
  styles: `
    .admin { display: grid; grid-template-columns: 240px 1fr; min-height: 100vh; background: var(--paper-light); }
    .side { background: var(--ink-900); color: var(--ink-300); display: flex; flex-direction: column; position: sticky; top: 0; height: 100vh; overflow-y: auto; }
    .brand { display: flex; align-items: center; gap: 10px; padding: 18px 18px 14px; color: #fff; font: 800 1.05rem var(--font-display); }
    .brand small { display: block; font: 600 .65rem var(--font-body); color: var(--brand-300); letter-spacing: .08em; text-transform: uppercase; }
    nav { display: flex; flex-direction: column; padding: 8px; gap: 2px; }
    nav a, .foot a, .foot button { display: flex; align-items: center; gap: 10px; padding: 9px 12px; border-radius: var(--radius-sm); color: var(--ink-300); font-size: .9rem; font-weight: 500; background: none; border: 0; cursor: pointer; font-family: inherit; text-align: start; }
    nav a:hover, .foot a:hover, .foot button:hover { background: rgba(255,255,255,.06); color: #fff; }
    nav a.active { background: var(--brand-600); color: #fff; }
    .foot { margin-top: auto; padding: 8px; border-top: 1px solid var(--ink-800); }
    .who { padding: 10px 12px; font-size: .82rem; color: #fff; span { color: var(--ink-400); } }
    .main { min-width: 0; }
    .bar { display: none; }
    .content { padding: 24px 28px 48px; max-width: 1400px; }
    @media (max-width: 900px) {
      .admin { grid-template-columns: 1fr; }
      .side { position: fixed; inset: 0 auto 0 0; width: 260px; z-index: 300; transform: translateX(-100%); transition: transform .2s; }
      .side.open { transform: none; box-shadow: var(--shadow-lg); }
      .bar { display: flex; align-items: center; gap: 10px; padding: 8px 12px; background: #fff; border-bottom: 1px solid var(--ink-200); position: sticky; top: 0; z-index: 10; }
      .content { padding: 16px; }
    }
  `,
})
export class AdminLayout {
  readonly auth = inject(Auth);
  readonly open = signal(false);
  readonly links: { path: string; label: string; icon: string; exact?: boolean; admin?: boolean }[] = [
    { path: '/admin', label: 'Tableau de bord', icon: 'dashboard', exact: true },
    { path: '/admin/commandes', label: 'Commandes', icon: 'bag' },
    { path: '/admin/devis', label: 'Devis', icon: 'file' },
    { path: '/admin/produits', label: 'Produits', icon: 'box' },
    { path: '/admin/categories', label: 'Catégories & attributs', icon: 'layers' },
    { path: '/admin/stock', label: 'Stock', icon: 'stock' },
    { path: '/admin/clients', label: 'Clients', icon: 'users' },
    { path: '/admin/import', label: 'Import / export', icon: 'upload' },
    { path: '/admin/messages', label: 'Messages', icon: 'message' },
    { path: '/admin/parametres', label: 'Paramètres', icon: 'settings', admin: true },
  ];
  constructor() {
    inject(Router).events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(() => this.open.set(false));
  }
}
