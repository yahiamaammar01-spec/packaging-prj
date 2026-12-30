import { Pipe, PipeTransform, inject } from '@angular/core';
import { I18n } from '../../core/i18n/i18n';
import { Shop } from '../../core/services/shop';

/** Formats an amount in the shop currency (TND by default, 3 decimals): 1 234,500 TND */
@Pipe({ name: 'money', pure: false })
export class MoneyPipe implements PipeTransform {
  private i18n = inject(I18n);
  private shop = inject(Shop);

  transform(value: number | null | undefined, currency?: string): string {
    if (value === null || value === undefined || Number.isNaN(value)) return '—';
    const cur = currency || this.shop.settings()?.currency || 'TND';
    const decimals = this.shop.settings()?.currency_decimals ?? 3;
    const n = new Intl.NumberFormat(this.i18n.meta().locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(value);
    return `${n} ${cur === 'TND' && this.i18n.lang() === 'ar' ? 'د.ت' : cur}`;
  }
}
