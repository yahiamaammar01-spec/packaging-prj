import { DOCUMENT } from '@angular/common';
import { Injectable, Pipe, PipeTransform, computed, inject, signal } from '@angular/core';
import { DICTIONARIES, Lang } from './dictionaries';

const LANG_KEY = 'ef_lang';
export const LANGS: { code: Lang; label: string; dir: 'ltr' | 'rtl'; locale: string }[] = [
  { code: 'fr', label: 'Français', dir: 'ltr', locale: 'fr-TN' },
  { code: 'ar', label: 'العربية', dir: 'rtl', locale: 'ar-TN' },
  { code: 'en', label: 'English', dir: 'ltr', locale: 'en-GB' },
];

/** Runtime translations (FR default, AR with RTL, EN). Storefront strings live in dictionaries.ts. */
@Injectable({ providedIn: 'root' })
export class I18n {
  private doc = inject(DOCUMENT);
  readonly lang = signal<Lang>((localStorage.getItem(LANG_KEY) as Lang) || 'fr');
  readonly meta = computed(() => LANGS.find((l) => l.code === this.lang()) ?? LANGS[0]);

  constructor() {
    this.apply();
  }

  set(lang: Lang): void {
    this.lang.set(lang);
    localStorage.setItem(LANG_KEY, lang);
    this.apply();
  }

  t(key: string, params?: Record<string, string | number>): string {
    const dict = DICTIONARIES[this.lang()];
    let s = dict[key] ?? DICTIONARIES.fr[key] ?? key;
    if (params) for (const [k, v] of Object.entries(params)) s = s.replaceAll(`{${k}}`, String(v));
    return s;
  }

  private apply(): void {
    const m = this.meta();
    this.doc.documentElement.lang = m.code;
    this.doc.documentElement.dir = m.dir;
  }
}

@Pipe({ name: 't', pure: false })
export class TranslatePipe implements PipeTransform {
  private i18n = inject(I18n);
  transform(key: string, params?: Record<string, string | number>): string {
    return this.i18n.t(key, params);
  }
}
