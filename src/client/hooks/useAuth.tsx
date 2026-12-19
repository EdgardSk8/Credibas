import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { AUTH_SYNC_KEY, notifyAuthChange } from '../lib/auth-sync';
import { setDateFormatPreference } from '../lib/format';
import type { MeResponse, MembershipSummary } from '@shared/types';

interface AuthContextValue {
  me: MeResponse | null;
  loading: boolean;
  activeMembership: MembershipSummary | null;
  hasPermission: (permission: string) => boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
  switchOrganization: (orgId: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function fetchMe(): Promise<MeResponse | null> {
  const result = await api.get<MeResponse | { user: null }>('/api/auth/me');
  const me = result && result.user ? (result as MeResponse) : null;
  const active = me?.memberships.find((membership) => membership.orgId === me.activeOrgId);
  setDateFormatPreference(active?.dateFormat);
  return me;
}

/**
 * Sesión única de la aplicación: la cookie HttpOnly es la fuente de verdad y
 * `/api/auth/me` devuelve el usuario, sus organizaciones y los módulos activos.
 * `logout` y `switchOrganization` limpian la caché para no mezclar datos entre
 * cuentas u organizaciones. Un cambio de sesión en otra pestaña (login, demo,
 * logout u organización) avisa por `storage` y se relee al recuperar foco.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['me'],
    queryFn: fetchMe,
    retry: false,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });

  const me = data ?? null;

  const identityKey = me
    ? `${me.user.id}:${me.activeOrgId ?? ''}:${me.isDemo ? '1' : '0'}`
    : 'anonymous';
  const previousIdentity = useRef<string | null>(null);

  useEffect(() => {
    if (previousIdentity.current !== null && previousIdentity.current !== identityKey) {
      // Cambió la cuenta, la organización o el modo demo: los datos de negocio
      // en caché pertenecen a la sesión anterior y no deben mostrarse.
      queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== 'me' });
    }
    previousIdentity.current = identityKey;
  }, [identityKey, queryClient]);

  useEffect(() => {
    const refetchSession = () => {
      void queryClient.invalidateQueries({ queryKey: ['me'] });
    };
    const handleStorage = (event: StorageEvent) => {
      if (event.key === AUTH_SYNC_KEY) refetchSession();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') refetchSession();
    };

    window.addEventListener('storage', handleStorage);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('storage', handleStorage);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [queryClient]);

  const activeMembership = useMemo(() => {
    if (!me?.activeOrgId) return null;
    return me.memberships.find((membership) => membership.orgId === me.activeOrgId) ?? null;
  }, [me]);

  const hasPermission = useCallback(
    (permission: string) => activeMembership?.permissions?.includes(permission as never) ?? false,
    [activeMembership],
  );

  const refresh = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['me'] });
  }, [queryClient]);

  const logout = useCallback(async () => {
    await api.post('/api/auth/logout');
    notifyAuthChange();
    // Se descartan los datos de la cuenta anterior, pero la consulta `me`
    // debe seguir viva para que `invalidateQueries` la vuelva a pedir y la
    // interfaz salga del usuario anterior sin recargar la página.
    queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== 'me' });
    await queryClient.invalidateQueries({ queryKey: ['me'] });
  }, [queryClient]);

  const switchOrganization = useCallback(
    async (orgId: string) => {
      await api.post('/api/auth/switch-org', { orgId });
      notifyAuthChange();
      queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== 'me' });
      await queryClient.invalidateQueries({ queryKey: ['me'] });
    },
    [queryClient],
  );

  const value = useMemo<AuthContextValue>(
    () => ({ me, loading: isLoading, activeMembership, hasPermission, refresh, logout, switchOrganization }),
    [me, isLoading, activeMembership, hasPermission, refresh, logout, switchOrganization],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return context;
}
