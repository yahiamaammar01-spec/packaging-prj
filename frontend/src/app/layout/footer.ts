import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../core/i18n/i18n';
import { Shop } from '../core/services/shop';
import { Icon } from '../shared/components/icon';

@Component({
  selector: 'app-footer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe, Icon],
  template: `
    <footer>
      <div class="container cols">
        <div class="about">
          <a routerLink="/" class="brand"><img src="brand/logo-mark.png" alt="" width="34" height="42" /><span>ECO FILM</span></a>
          <p>{{ shop.settings()?.company_description || ('footer.about' | t) }}</p>
          <div class="pay"><app-icon [name]="'cash'" [size]="18" /> {{ 'checkout.cod' | t }}</div>
        </div>
        <div>
          <h4>{{ 'footer.links' | t }}</h4>
          <a routerLink="/catalogue">{{ 'nav.catalog' | t }}</a>
          @for (c of categories().slice(0, 5); track c.id) { <a [routerLink]="['/categorie', c.slug]">{{ c.name }}</a> }
          <a routerLink="/vente-en-gros">{{ 'nav.wholesale' | t }}</a>
          <a routerLink="/devis">{{ 'nav.quote' | t }}</a>
        </div>
        <div>
          <h4>{{ 'footer.legal' | t }}</h4>
          <a routerLink="/a-propos">{{ 'nav.about' | t }}</a>
          <a routerLink="/faq">{{ 'nav.faq' | t }}</a>
          <a routerLink="/suivi-commande">{{ 'nav.track' | t }}</a>
          <a routerLink="/conditions-generales">{{ 'terms.title' | t }}</a>
          <a routerLink="/confidentialite">{{ 'privacy.title' | t }}</a>
        </div>
        <div>
          <h4>{{ 'footer.contact' | t }}</h4>
          @let s = shop.settings();
          @if (s?.contact_phone) { <a [href]="'tel:' + s!.contact_phone"><app-icon [name]="'phone'" [size]="16" /> {{ s!.contact_phone }}</a> }
          @if (s?.contact_email) { <a [href]="'mailto:' + s!.contact_email"><app-icon [name]="'mail'" [size]="16" /> {{ s!.contact_email }}</a> }
          @if (s?.contact_address) { <span class="line"><app-icon [name]="'pin'" [size]="16" /> {{ s!.contact_address }}</span> }
          @if (s?.opening_hours) { <span class="line"><app-icon [name]="'clock'" [size]="16" /> {{ s!.opening_hours }}</span> }
          <a routerLink="/contact" class="btn btn-outline btn-sm cta">{{ 'nav.contact' | t }}</a>
        </div>
      </div>
      <div class="bottom">
        <div class="container row">
          <span>© {{ year }} {{ shop.settings()?.company_name || 'Eco Film' }}. {{ 'footer.rights' | t }}</span>
        </div>
      </div>
    </footer>
  `,
  styles: `
    footer { background: var(--ink-900); color: var(--ink-300); margin-top: 64px; }
    .cols { display: grid; grid-template-columns: 1.4fr 1fr 1fr 1.2fr; gap: 32px; padding-top: 48px; padding-bottom: 40px; }
    h4 { color: #fff; font-size: .85rem; text-transform: uppercase; letter-spacing: .08em; margin-bottom: 14px; }
    a, .line { display: flex; align-items: center; gap: 8px; color: var(--ink-300); font-size: .9rem; padding: 4px 0; }
    a:hover { color: #fff; }
    .brand { color: #fff; font: 800 1.2rem var(--font-display); gap: 10px; margin-bottom: 10px; }
    .brand img { filter: brightness(1.15); }
    .about p { font-size: .9rem; max-width: 320px; }
    .pay { display: inline-flex; align-items: center; gap: 8px; padding: 8px 12px; border: 1px solid var(--ink-700); border-radius: var(--radius); font-size: .85rem; }
    .cta { display: inline-flex; margin-top: 10px; --fg: var(--brand-200); --bd: var(--brand-500); }
    .bottom { border-top: 1px solid var(--ink-800); padding: 16px 0; font-size: .8rem; color: var(--ink-400); }
    @media (max-width: 900px) { .cols { grid-template-columns: 1fr 1fr; } }
    @media (max-width: 600px) { .cols { grid-template-columns: 1fr; gap: 20px; } }
  `,
})
export class Footer {
  readonly shop = inject(Shop);
  readonly categories = toSignal(this.shop.categoriesWithProducts(), { initialValue: [] });
  readonly year = new Date().getFullYear();
}
