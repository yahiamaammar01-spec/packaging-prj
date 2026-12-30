import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { I18n } from './core/i18n/i18n';
import { DICTIONARIES as dictionaries } from './core/i18n/dictionaries';
import { MoneyPipe } from './shared/pipes/money.pipe';

describe('App shell', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), MoneyPipe],
    });
  });

  it('creates the root component', () => {
    expect(TestBed.createComponent(App).componentInstance).toBeTruthy();
  });

  it('switches to Arabic with right-to-left direction', () => {
    const i18n = TestBed.inject(I18n);
    i18n.set('ar');
    expect(document.documentElement.getAttribute('dir')).toBe('rtl');
    i18n.set('fr');
    expect(document.documentElement.getAttribute('dir')).toBe('ltr');
  });

  it('interpolates translation parameters and falls back to the key', () => {
    const i18n = TestBed.inject(I18n);
    i18n.set('fr');
    expect(i18n.t('catalog.results', { n: 3 })).toContain('3');
    expect(i18n.t('missing.key')).toBe('missing.key');
  });

  it('has the same keys in French, English and Arabic', () => {
    const fr = Object.keys(dictionaries.fr).sort();
    expect(Object.keys(dictionaries.en).sort()).toEqual(fr);
    expect(Object.keys(dictionaries.ar).sort()).toEqual(fr);
  });

  it('formats TND amounts with 3 decimals', () => {
    TestBed.inject(I18n).set('fr');
    const money = TestBed.inject(MoneyPipe);
    expect(money.transform(16.9)).toMatch(/16,900\s?TND/);
    expect(money.transform(null)).toBe('—');
  });
});
