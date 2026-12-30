import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { TranslatePipe } from '../../core/i18n/i18n';
import { Shop } from '../../core/services/shop';
import { Icon } from '../../shared/components/icon';
import { ProductCard } from '../../shared/components/product-card';

@Component({
  selector: 'app-home',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, FormsModule, TranslatePipe, Icon, ProductCard],
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class Home {
  readonly shop = inject(Shop);
  private router = inject(Router);
  q = '';

  readonly categories = toSignal(this.shop.categories(), { initialValue: [] });
  readonly featured = toSignal(this.shop.products({ featured: true, page_size: 8 }).pipe(map((p) => p.items)), { initialValue: null });
  readonly bestSellers = toSignal(this.shop.products({ best_seller: true, page_size: 4 }).pipe(map((p) => p.items)), { initialValue: null });
  readonly newest = toSignal(this.shop.products({ new: true, page_size: 4, sort: '-created_at' }).pipe(map((p) => p.items)), { initialValue: null });

  readonly advantages = [
    { icon: 'tag', t: 'home.adv.1.t', d: 'home.adv.1.d' },
    { icon: 'layers', t: 'home.adv.2.t', d: 'home.adv.2.d' },
    { icon: 'brush', t: 'home.adv.3.t', d: 'home.adv.3.d' },
    { icon: 'cash', t: 'home.adv.4.t', d: 'home.adv.4.d' },
  ];

  search(): void {
    this.router.navigate(['/catalogue'], { queryParams: this.q.trim() ? { q: this.q.trim() } : {} });
  }
}
