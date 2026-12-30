import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { ApplicationConfig, inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';
import { routes } from './app.routes';
import { apiInterceptor } from './core/interceptors/api.interceptor';
import { Auth } from './core/services/auth';
import { CartService } from './core/services/cart';
import { Shop } from './core/services/shop';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding(), withInMemoryScrolling({ scrollPositionRestoration: 'top', anchorScrolling: 'enabled' })),
    provideHttpClient(withInterceptors([apiInterceptor])),
    provideAppInitializer(async () => {
      const auth = inject(Auth);
      const shop = inject(Shop);
      const cart = inject(CartService);
      await Promise.all([auth.init(), shop.loadSettings()]);
      cart.load().subscribe({ error: () => undefined });
    }),
  ],
};
