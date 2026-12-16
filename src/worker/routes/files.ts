import { Hono } from 'hono';
import { dbFrom } from '../db';
import { AppError } from '../lib/errors';
import { requireAuth, requireOrg } from '../middleware/guards';
import { getOrgById } from '../repositories/organizations';
import type { AppEnv } from '../types';

export const fileRoutes = new Hono<AppEnv>();

fileRoutes.use('*', requireAuth, requireOrg);

fileRoutes.get('/logo/:orgId', async (c) => {
  const orgId = c.req.param('orgId');
  if (orgId !== c.get('orgId')) throw AppError.notFound('Logo no encontrado');

  const db = dbFrom(c.env.DB);
  const org = await getOrgById(db, orgId);
  if (!org?.logo_r2_key) throw AppError.notFound('Logo no encontrado');

  const object = await c.env.FILES.get(org.logo_r2_key);
  if (!object) throw AppError.notFound('Logo no encontrado');

  return new Response(object.body, {
    headers: {
      'content-type': object.httpMetadata?.contentType ?? 'image/jpeg',
      'content-disposition': 'inline',
      'cache-control': 'private, max-age=0, must-revalidate',
    },
  });
});
