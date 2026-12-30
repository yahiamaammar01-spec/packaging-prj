import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Auth } from '../services/auth';

export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(Auth);
  return auth.isLoggedIn() ? true : inject(Router).createUrlTree(['/connexion'], { queryParams: { redirect: state.url } });
};

export const staffGuard: CanActivateFn = (_route, state) => {
  const auth = inject(Auth);
  if (auth.isStaff()) return true;
  return inject(Router).createUrlTree(['/connexion'], { queryParams: { redirect: state.url } });
};

/** UX guard only — the backend enforces admin rights on every admin-only endpoint. */
export const adminGuard: CanActivateFn = () => (inject(Auth).isAdmin() ? true : inject(Router).createUrlTree(['/admin']));
