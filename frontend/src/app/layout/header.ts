import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { filter } from 'rxjs';
import { I18n, LANGS, TranslatePipe } from '../core/i18n/i18n';
import { Lang } from '../core/i18n/dictionaries';
import { Auth } from '../core/services/auth';
import { CartService } from '../core/services/cart';
import { Shop } from '../core/services/shop';
import { Icon } from '../shared/components/icon';

@Component({
  selector: 'app-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, RouterLinkActive, FormsModule, TranslatePipe, Icon],
  template: `
    <div class="topbar">
      <div class="container topbar-in">
        <span class="hide-sm">{{ 'home.adv.1.t' | t }} · {{ 'home.adv.4.t' | t }}</span>
        <span class="spacer"></span>
        @if (shop.settings()?.contact_phone) {
          <a class="tb-link" [href]="'tel:' + shop.settings()!.contact_phone"><app-icon [name]="'phone'" [size]="14" /> {{ shop.settings()!.contact_phone }}</a>
        }
        <a class="tb-link" routerLink="/suivi-commande"><app-icon [name]="'truck'" [size]="14" /> {{ 'nav.track' | t }}</a>
        <label class="lang">
          <app-icon [name]="'globe'" [size]="14" />
          <select [ngModel]="i18n.lang()" (ngModelChange)="setLang($event)" aria-label="Langue">
            @for (l of langs; track l.code) { <option [value]="l.code">{{ l.label }}</option> }
          </select>
        </label>
      </div>
    </div>

    <header class="main">
      <div class="container main-in">
        <button class="icon-btn burger" (click)="menuOpen.set(!menuOpen())" [attr.aria-label]="'nav.menu' | t"><app-icon [name]="menuOpen() ? 'close' : 'menu'" /></button>
        <a routerLink="/" class="brand" aria-label="Eco Film">
          <img src="brand/logo-mark.png" alt="" width="38" height="46" />
          <span class="wordmark">ECO FILM<small>{{ shop.settings()?.company_tagline || 'Emballages professionnels' }}</small></span>
        </a>
        <form class="search" (ngSubmit)="search()" role="search">
          <app-icon [name]="'search'" [size]="18" />
          <input name="q" [(ngModel)]="q" [placeholder]="'nav.search_placeholder' | t" autocomplete="off" />
        </form>
        <nav class="actions">
          @if (auth.isStaff()) {
            <a class="btn btn-dark btn-sm hide-sm" routerLink="/admin"><app-icon [name]="'dashboard'" [size]="16" /> {{ 'nav.admin' | t }}</a>
          }
          <a class="icon-btn" [routerLink]="auth.isLoggedIn() ? '/compte' : '/connexion'" [attr.aria-label]="'nav.account' | t" [title]="auth.user()?.full_name || ('nav.login' | t)">
            <app-icon [name]="'user'" />
          </a>
          <a class="icon-btn" routerLink="/panier" [attr.aria-label]="'nav.cart' | t">
            <app-icon [name]="'cart'" />
            @if (cart.count() > 0) { <span class="count">{{ cart.count() }}</span> }
          </a>
        </nav>
      </div>
      <nav class="nav" [class.open]="menuOpen()">
        <div class="container nav-in">
          <a routerLink="/catalogue" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }">{{ 'nav.catalog' | t }}</a>
          @for (c of categories(); track c.id) {
            <a [routerLink]="['/categorie', c.slug]" routerLinkActive="active">{{ c.name }}</a>
          }
          <span class="spacer"></span>
          <a routerLink="/vente-en-gros" routerLinkActive="active" class="em">{{ 'nav.wholesale' | t }}</a>
          <a routerLink="/devis" routerLinkActive="active" class="quote">{{ 'nav.quote' | t }}</a>
          @if (auth.isStaff()) { <a routerLink="/admin" class="show-sm">{{ 'nav.admin' | t }}</a> }
        </div>
      </nav>
    </header>
  `,
  styles: `
    :host { display: block; position: sticky; top: 0; z-index: 100; }
    .topbar { background: var(--ink-900); color: var(--ink-300); font-size: .8rem; }
    .topbar-in { display: flex; align-items: center; gap: 18px; height: 34px; }
    .tb-link { color: var(--ink-200); display: inline-flex; align-items: center; gap: 6px; } .tb-link:hover { color: #fff; }
    .lang { display: inline-flex; align-items: center; gap: 4px; color: var(--ink-200); }
    .lang select { background: transparent; border: 0; color: inherit; font: inherit; cursor: pointer; } .lang option { color: var(--ink-900); }
    .main { background: rgba(255,255,255,.97); backdrop-filter: saturate(1.4) blur(8px); border-bottom: 1px solid var(--ink-200); }
    .main-in { display: flex; align-items: center; gap: 20px; height: var(--header-h); }
    .brand { display: flex; align-items: center; gap: 10px; color: var(--brand-600); flex-shrink: 0; }
    .wordmark { font: 800 1.35rem/1 var(--font-display); letter-spacing: .02em; display: flex; flex-direction: column; }
    .wordmark small { font: 600 .6rem/1.3 var(--font-display); letter-spacing: .06em; text-transform: uppercase; color: var(--brand-700); margin-top: 4px; max-width: 220px; }
    .search { flex: 1; max-width: 560px; display: flex; align-items: center; gap: 8px; height: 44px; padding: 0 14px; border: 1.5px solid var(--ink-200); border-radius: 999px; background: var(--paper-light); color: var(--ink-500); }
    .search:focus-within { border-color: var(--brand-500); background: #fff; box-shadow: 0 0 0 3px var(--brand-100); }
    .search input { flex: 1; border: 0; background: transparent; font: inherit; height: 100%; min-width: 0; } .search input:focus { outline: none; }
    .actions { display: flex; align-items: center; gap: 6px; margin-inline-start: auto; }
    .count { position: absolute; top: 2px; inset-inline-end: 0; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 9px; background: var(--copper-500); color: #fff; font: 700 .68rem/18px var(--font-display); text-align: center; }
    .burger { display: none; }
    .nav { border-top: 1px solid var(--ink-100); background: #fff; }
    .nav-in { display: flex; align-items: center; gap: 4px; height: 46px; overflow-x: auto; scrollbar-width: none; }
    .nav a { flex-shrink: 0; padding: 8px 12px; border-radius: var(--radius-sm); color: var(--ink-700); font: 600 .86rem var(--font-display); white-space: nowrap; }
    .nav a:hover { background: var(--brand-50); color: var(--brand-800); }
    .nav a.active { color: var(--brand-700); background: var(--brand-50); }
    .nav a.em { color: var(--brand-700); }
    .nav a.quote { background: var(--brand-600); color: #fff; } .nav a.quote:hover { background: var(--brand-700); color: #fff; }
    .show-sm { display: none; }
    @media (max-width: 900px) {
      .burger { display: inline-flex; }
      .main-in { flex-wrap: wrap; height: auto; padding-top: 10px; padding-bottom: 10px; gap: 10px; }
      .search { order: 3; flex-basis: 100%; max-width: none; height: 40px; }
      .wordmark small { display: none; }
      .nav { display: none; } .nav.open { display: block; max-height: calc(100vh - 140px); overflow-y: auto; }
      .nav-in { flex-direction: column; align-items: stretch; height: auto; padding-top: 8px; padding-bottom: 12px; }
      .nav .spacer { display: none; }
      .hide-sm { display: none; } .show-sm { display: block; }
    }
  `,
})
export class Header {
  readonly auth = inject(Auth);
  readonly cart = inject(CartService);
  readonly shop = inject(Shop);
  readonly i18n = inject(I18n);
  private router = inject(Router);
  readonly langs = LANGS;
  readonly categories = toSignal(this.shop.categoriesWithProducts(), { initialValue: [] });
  readonly menuOpen = signal(false);
  q = '';

  constructor() {
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(() => this.menuOpen.set(false));
  }

  search(): void {
    const q = this.q.trim();
    this.router.navigate(['/catalogue'], { queryParams: q ? { q } : {} });
  }
  setLang(l: Lang): void {
    this.i18n.set(l);
  }
}
