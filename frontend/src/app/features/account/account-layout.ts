import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { TranslatePipe } from '../../core/i18n/i18n';
import { Auth } from '../../core/services/auth';
import { Icon } from '../../shared/components/icon';

@Component({
  selector: 'app-account-layout',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, TranslatePipe, Icon],
  template: `
    <div class="container">
      <div class="page-head">
        <h1>{{ 'account.title' | t }}</h1>
        <p class="muted">{{ auth.user()?.full_name }} · {{ auth.user()?.email }}</p>
      </div>
      <div class="layout">
        <nav class="side card">
          <a routerLink="/compte" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }"><app-icon [name]="'user'" /> {{ 'account.profile' | t }}</a>
          <a routerLink="/compte/commandes" routerLinkActive="active"><app-icon [name]="'box'" /> {{ 'account.orders' | t }}</a>
          <a routerLink="/compte/devis" routerLinkActive="active"><app-icon [name]="'file'" /> {{ 'account.quotations' | t }}</a>
          <a routerLink="/compte/adresses" routerLinkActive="active"><app-icon [name]="'pin'" /> {{ 'account.addresses' | t }}</a>
          <a routerLink="/compte/professionnel" routerLinkActive="active"><app-icon [name]="'layers'" /> {{ 'account.business' | t }}</a>
          <button class="logout" (click)="auth.logout()"><app-icon [name]="'logout'" /> {{ 'nav.logout' | t }}</button>
        </nav>
        <section><router-outlet /></section>
      </div>
    </div>
  `,
  styles: `
    .layout { display: grid; grid-template-columns: 240px 1fr; gap: 24px; align-items: start; }
    .side { padding: 8px; display: flex; flex-direction: column; position: sticky; top: calc(var(--header-h) + 100px); }
    .side a, .logout { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: var(--radius); color: var(--ink-700); font-weight: 600; font-size: .92rem; border: 0; background: none; cursor: pointer; text-align: start; font-family: inherit; }
    .side a:hover, .logout:hover { background: var(--paper-light); color: var(--ink-900); }
    .side a.active { background: var(--brand-50); color: var(--brand-800); }
    .logout { color: var(--danger-600); margin-top: 6px; border-top: 1px solid var(--ink-100); border-radius: 0 0 var(--radius) var(--radius); }
    @media (max-width: 900px) { .layout { grid-template-columns: 1fr; } .side { position: static; flex-direction: row; overflow-x: auto; } .side a, .logout { white-space: nowrap; } }
  `,
})
export class AccountLayout {
  readonly auth = inject(Auth);
}
