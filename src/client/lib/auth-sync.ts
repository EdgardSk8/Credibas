/**
 * Aviso ligero entre pestañas cuando cambia la cookie de sesión (login, demo,
 * logout o cambio de organización). La cookie HttpOnly se comparte en el
 * navegador, pero cada pestaña conserva su propio estado de React Query; sin
 * este aviso una pestaña vieja sigue mostrando al usuario anterior mientras
 * sus peticiones ya viajan con la sesión nueva.
 */
export const AUTH_SYNC_KEY = 'credibas.auth.sync';

export function notifyAuthChange(): void {
  try {
    window.localStorage.setItem(AUTH_SYNC_KEY, `${Date.now()}-${Math.random().toString(36).slice(2)}`);
  } catch {
    // Sin almacenamiento disponible la cookie sigue siendo la fuente de verdad.
  }
}
