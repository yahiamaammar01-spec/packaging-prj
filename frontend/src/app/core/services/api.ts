import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

export const API_BASE = '/api/v1';

type ParamValue = string | number | boolean | null | undefined | (string | number)[];

export function toParams(params: Record<string, ParamValue> = {}): HttpParams {
  let p = new HttpParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === null || v === undefined || v === '') continue;
    if (Array.isArray(v)) v.forEach((x) => (p = p.append(k, String(x))));
    else p = p.set(k, String(v));
  }
  return p;
}

/** Thin typed wrapper around HttpClient. Every feature service goes through it. */
@Injectable({ providedIn: 'root' })
export class Api {
  private http = inject(HttpClient);

  get<T>(path: string, params?: Record<string, ParamValue>): Observable<T> {
    return this.http.get<T>(API_BASE + path, { params: toParams(params) });
  }
  post<T>(path: string, body: unknown = {}, params?: Record<string, ParamValue>): Observable<T> {
    return this.http.post<T>(API_BASE + path, body, { params: toParams(params) });
  }
  put<T>(path: string, body: unknown): Observable<T> {
    return this.http.put<T>(API_BASE + path, body);
  }
  patch<T>(path: string, body: unknown): Observable<T> {
    return this.http.patch<T>(API_BASE + path, body);
  }
  delete<T = void>(path: string, params?: Record<string, ParamValue>): Observable<T> {
    return this.http.delete<T>(API_BASE + path, { params: toParams(params) });
  }
  download(path: string, params?: Record<string, ParamValue>): Observable<Blob> {
    return this.http.get(API_BASE + path, { params: toParams(params), responseType: 'blob' });
  }
}

export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function errorMessage(err: unknown, fallback = 'Une erreur est survenue'): string {
  const e = err as { error?: { detail?: string; errors?: { field: string; message: string }[] }; status?: number };
  if (e?.status === 0) return 'Serveur injoignable. Vérifiez votre connexion.';
  const first = e?.error?.errors?.[0];
  if (first) return `${first.field ? first.field + ' : ' : ''}${first.message}`;
  return e?.error?.detail || fallback;
}
