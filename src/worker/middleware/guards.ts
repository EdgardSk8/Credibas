import { createMiddleware } from 'hono/factory';
import { AppError } from '../lib/errors';
import { dbFrom } from '../db';
import { getActiveModuleKeys, assertSubscriptionWritable } from '../services/limits';
import { getSubscription } from '../repositories/subscriptions';
import type { Permission } from '../../shared/rbac';
import type { AppEnv } from '../types';

export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  if (!c.get('userId')) throw AppError.unauthorized();
  await next();
});

export const requireVerifiedEmail = createMiddleware<AppEnv>(async (c, next) => {
  if (!c.get('userId')) throw AppError.unauthorized();
  if (!c.get('emailVerified')) {
    throw new AppError('email_not_verified', 403, 'Confirma tu correo para continuar');
  }
  await next();
});

export const requireOrg = createMiddleware<AppEnv>(async (c, next) => {
  if (!c.get('orgId')) {
    throw new AppError('organization_required', 409, 'Crea o selecciona un negocio para continuar');
  }
  await next();
});

export function requireModule(moduleKey: string) {
  return createMiddleware<AppEnv>(async (c, next) => {
    if (!c.get('orgId')) throw new AppError('organization_required', 409, 'Crea o selecciona un negocio para continuar');
    const modules = await getActiveModuleKeys(dbFrom(c.env.DB), c.get('orgId') as string);
    if (!modules.has(moduleKey)) {
      throw new AppError(
        'module_not_in_plan',
        403,
        'Tu plan no incluye este módulo. Actualiza tu plan para usarlo.',
      );
    }
    await next();
  });
}

export function requirePermission(permission: Permission) {
  return createMiddleware<AppEnv>(async (c, next) => {
    if (!c.get('userId')) throw AppError.unauthorized();
    const permissions = c.get('permissions') ?? [];
    if (!permissions.includes(permission)) {
      throw AppError.forbidden(`Tu rol no tiene el permiso "${permission}"`);
    }
    await next();
  });
}

export const requirePlatformAdmin = createMiddleware<AppEnv>(async (c, next) => {
  if (!c.get('userId')) throw AppError.unauthorized();
  // La demo pública nunca entra al panel de plataforma.
  if (c.get('isDemo')) throw AppError.notFound('No encontramos esta página');
  if (!c.get('isPlatformAdmin')) throw AppError.notFound('No encontramos esta página');
  await next();
});

/**
 * Una suscripción expirada o cancelada deja la cuenta en solo lectura. Se
 * aplica a toda escritura autenticada; quedan fuera únicamente las rutas que
 * permiten pagar, reactivar o crear un negocio nuevo.
 */
const WRITE_EXEMPT_PREFIXES = ['/api/auth/', '/api/public/', '/api/webhooks/', '/api/admin/', '/api/subscriptions/'];

export const requireWritableSubscription = createMiddleware<AppEnv>(async (c, next) => {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(c.req.method.toUpperCase())) {
    await next();
    return;
  }
  if (!c.get('userId') || !c.get('orgId')) {
    await next();
    return;
  }

  const path = new URL(c.req.url).pathname;
  if (path === '/api/organizations') {
    await next();
    return;
  }
  if (WRITE_EXEMPT_PREFIXES.some((prefix) => path.startsWith(prefix))) {
    await next();
    return;
  }

  const db = dbFrom(c.env.DB);
  const subscription = await getSubscription(db, c.get('orgId') as string);
  assertSubscriptionWritable(subscription?.status ?? 'expired');
  await next();
});

/**
 * Rutas de acceso que una sesión de demo sí puede usar: permiten iniciar
 * sesión con una cuenta real (lo que reemplaza la cookie de demo), crear una
 * cuenta o recuperar la contraseña sin tocar datos de negocio.
 */
const DEMO_ALLOWED_AUTH_PATHS = new Set([
  '/api/auth/login',
  '/api/auth/logout',
  '/api/auth/register',
  '/api/auth/forgot-password',
  '/api/auth/reset-password',
  '/api/auth/verify-email-code',
  '/api/auth/resend-verification',
]);

/**
 * Endpoints POST que solo calculan y no persisten nada. La demo de solo
 * lectura puede invocarlos (p. ej. cotizar un plan) sin permitir cambios:
 * cualquier otra escritura sigue rechazada por defecto.
 */
const DEMO_SAFE_COMPUTE_PATHS = new Set(['/api/subscriptions/quote']);

/**
 * La demo pública es de solo lectura: se permiten GET/HEAD, cerrar sesión,
 * volver a pedir la demo y las rutas de acceso. Cualquier otra escritura se
 * rechaza en el servidor, no solo en la interfaz.
 */
export const blockDemoWrites = createMiddleware<AppEnv>(async (c, next) => {
  const method = c.req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    await next();
    return;
  }
  if (!c.get('isDemo')) {
    await next();
    return;
  }
  const path = new URL(c.req.url).pathname;
  if (DEMO_ALLOWED_AUTH_PATHS.has(path)) {
    await next();
    return;
  }
  // Volver a pedir la demo solo renueva la sesión de solo lectura.
  if (path === '/api/public/demo') {
    await next();
    return;
  }
  // Cálculos de solo lectura (no escriben en la base) permitidos en la demo.
  if (DEMO_SAFE_COMPUTE_PATHS.has(path)) {
    await next();
    return;
  }
  throw new AppError(
    'demo_read_only',
    403,
    'La demo es de solo lectura. Crea tu cuenta para trabajar con tus propios datos.',
  );
});
