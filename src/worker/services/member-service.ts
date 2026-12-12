import type { Db } from '../db';
import type { Env } from '../env';
import { findUserByEmail } from '../repositories/users';

/** Prefijo de respaldo cuando el nombre no produce un correo legible. */
const ROLE_EMAIL_PREFIX: Record<string, string> = {
  admin: 'administrador',
  supervisor: 'supervisor',
  collector: 'cobrador',
  viewer: 'consulta',
};

const DEFAULT_MEMBER_EMAIL_DOMAIN = 'credibas.nic';
const PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';

export function memberEmailDomain(env: Env): string {
  const configured = env.MEMBER_EMAIL_DOMAIN?.trim().replace(/^@+/, '').toLowerCase();
  return configured || DEFAULT_MEMBER_EMAIL_DOMAIN;
}

/** «Edgard Téllez» → «edgardtellez». */
export function emailLocalPart(fullName: string, roleKey: string): string {
  const base = fullName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 40);
  if (base.length >= 3) return base;
  const prefix = ROLE_EMAIL_PREFIX[roleKey] ?? 'usuario';
  return `${prefix}${base}`.slice(0, 40);
}

/**
 * Genera un correo único para la cuenta. Si ya existe, numera el alias
 * (edgardtellez2, edgardtellez3…).
 */
export async function generateMemberEmail(db: Db, env: Env, fullName: string, roleKey: string): Promise<string> {
  const domain = memberEmailDomain(env);
  const base = emailLocalPart(fullName, roleKey);

  let candidate = `${base}@${domain}`;
  let counter = 2;
  while (await findUserByEmail(db, candidate)) {
    candidate = `${base}${counter}@${domain}`;
    counter += 1;
    if (counter > 999) throw new Error('No se pudo generar un correo único para el usuario');
  }
  return candidate;
}

/**
 * Contraseña temporal para entregar al administrador. Cumple la política de
 * acceso (al menos una letra y un número) y se muestra una sola vez.
 */
export function generateTemporaryPassword(length = 10): string {
  const random = crypto.getRandomValues(new Uint32Array(length));
  let password = '';
  for (let index = 0; index < length; index += 1) {
    password += PASSWORD_ALPHABET[(random[index] as number) % PASSWORD_ALPHABET.length];
  }
  if (!/[A-Za-z]/.test(password)) password = `C${password.slice(1)}`;
  if (!/\d/.test(password)) password = `${password.slice(0, -1)}7`;
  return password;
}
