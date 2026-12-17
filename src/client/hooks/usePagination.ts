import { useEffect, useMemo, useState } from 'react';

export const TABLE_PAGE_SIZE = 15;
export const TABLE_PAGE_SIZES = [10, 15, 20, 50, 100] as const;
export type TablePageSize = (typeof TABLE_PAGE_SIZES)[number];

export function slicePage<T>(items: T[], page: number, pageSize = TABLE_PAGE_SIZE) {
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(1, page), totalPages);
  return {
    page: current,
    total,
    totalPages,
    pageSize,
    items: items.slice((current - 1) * pageSize, current * pageSize),
  };
}

export function usePagination<T>(items: T[], initialPageSize: number = TABLE_PAGE_SIZE) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSizeState] = useState(initialPageSize);
  const sliced = useMemo(() => slicePage(items, page, pageSize), [items, page, pageSize]);

  useEffect(() => {
    if (page > sliced.totalPages) setPage(sliced.totalPages);
  }, [page, sliced.totalPages]);

  const setPageSize = (size: number) => {
    setPageSizeState(size);
    setPage(1);
  };

  return {
    page: sliced.page,
    setPage,
    total: sliced.total,
    totalPages: sliced.totalPages,
    pageSize: sliced.pageSize,
    setPageSize,
    pageItems: sliced.items,
  };
}
