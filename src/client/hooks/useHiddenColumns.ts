import { useEffect, useState } from 'react';

/**
 * Recuerda en el navegador qué columnas ocultó el usuario en una tabla.
 * La clave debe ser única por vista (por ejemplo, `credibas.clients.hiddenColumns`).
 */
export function useHiddenColumns<T extends string>(
  storageKey: string,
  columns: ReadonlyArray<{ key: T }>,
  defaultHidden: ReadonlyArray<T> = [],
) {
  const [hidden, setHidden] = useState<T[]>(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (!raw) return [...defaultHidden];
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [...defaultHidden];
      return columns.filter((column) => parsed.includes(column.key)).map((column) => column.key);
    } catch {
      return [...defaultHidden];
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(hidden));
    } catch {
      // Si el navegador bloquea el almacenamiento, la selección dura solo esta vista.
    }
  }, [hidden, storageKey]);

  return {
    hidden,
    isVisible: (key: T) => !hidden.includes(key),
    toggle: (key: T) =>
      setHidden((current) =>
        current.includes(key) ? current.filter((item) => item !== key) : [...current, key],
      ),
    reset: () => setHidden([]),
  };
}
