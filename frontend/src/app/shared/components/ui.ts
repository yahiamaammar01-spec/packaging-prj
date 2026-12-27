import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/i18n';
import { ToastService } from '../../core/services/toast';
import { Icon } from './icon';

@Component({
  selector: 'app-pagination',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    @if (pages() > 1) {
      <nav class="pager" aria-label="pagination">
        <button class="btn btn-light btn-sm" [disabled]="page() <= 1" (click)="go.emit(page() - 1)">{{ 'common.prev' | t }}</button>
        <span class="muted small">{{ 'common.page' | t: { p: page(), n: pages() } }}</span>
        <button class="btn btn-light btn-sm" [disabled]="page() >= pages()" (click)="go.emit(page() + 1)">{{ 'common.next' | t }}</button>
      </nav>
    }
  `,
  styles: `.pager { display: flex; align-items: center; justify-content: center; gap: 14px; margin: 28px 0 8px; }`,
})
export class Pagination {
  readonly page = input(1);
  readonly pages = input(1);
  readonly go = output<number>();
}

const STATUS_CLASS: Record<string, string> = {
  pending: 'b-amber', confirmed: 'b-blue', processing: 'b-blue', ready_for_shipment: 'b-blue', shipped: 'b-green', delivered: 'b-green',
  cancelled: 'b-red', submitted: 'b-amber', under_review: 'b-blue', info_required: 'b-amber', prepared: 'b-blue', sent: 'b-copper',
  accepted: 'b-green', rejected: 'b-red', expired: 'b-red', converted: 'b-dark', active: 'b-green', draft: 'b-amber', inactive: '',
  archived: 'b-red', approved: 'b-green', paid: 'b-green', previewed: 'b-blue', applied: 'b-green',
};

@Component({
  selector: 'app-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `<span class="badge {{ cls() }}">{{ label() ?? (prefix() + status() | t) }}</span>`,
})
export class StatusBadge {
  readonly status = input.required<string>();
  readonly prefix = input<'status.' | 'qstatus.'>('status.');
  readonly label = input<string | null>(null);
  readonly cls = computed(() => STATUS_CLASS[this.status()] ?? '');
}

@Component({
  selector: 'app-toasts',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <div class="toasts" role="status" aria-live="polite">
      @for (t of toast.toasts(); track t.id) {
        <div class="toast {{ t.kind }}">
          <app-icon [name]="t.kind === 'error' ? 'close' : 'check'" [size]="18" />
          <span>{{ t.text }}</span>
          <button class="x" (click)="toast.dismiss(t.id)" aria-label="close"><app-icon [name]="'close'" [size]="14" /></button>
        </div>
      }
    </div>
  `,
  styles: `
    .toasts { position: fixed; bottom: 20px; inset-inline-end: 20px; z-index: 1000; display: flex; flex-direction: column; gap: 10px; max-width: min(380px, calc(100vw - 40px)); }
    .toast { display: flex; align-items: center; gap: 10px; padding: 12px 14px; border-radius: var(--radius); background: var(--ink-900); color: #fff; box-shadow: var(--shadow-lg); font-size: .9rem; animation: in .25s var(--ease); }
    .toast.success app-icon:first-child { color: var(--brand-300); }
    .toast.error { background: var(--danger-600); }
    .x { margin-inline-start: auto; background: transparent; border: 0; color: inherit; opacity: .7; cursor: pointer; }
    @keyframes in { from { opacity: 0; transform: translateY(8px); } }
  `,
})
export class Toasts {
  readonly toast = inject(ToastService);
}
