import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { Auth } from '../services/auth';
import { CART_TOKEN_KEY } from '../services/cart';

/** Adds the JWT and the guest cart token; signs the user out when the session has expired. */
export const apiInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith('/api/')) return next(req);
  const auth = inject(Auth);
  const headers: Record<string, string> = {};
  const token = auth.token;
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const cart = localStorage.getItem(CART_TOKEN_KEY);
  if (cart) headers['X-Cart-Token'] = cart;
  return next(req.clone({ setHeaders: headers })).pipe(
    catchError((err: HttpErrorResponse) => {
      if (err.status === 401 && err.error?.code === 'invalid_token') auth.logout(false);
      return throwError(() => err);
    }),
  );
};
