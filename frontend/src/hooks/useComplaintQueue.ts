import { useEffect, useState } from 'react';
import { adminApi } from '../api/services';
import type { Complaint } from '../types';

export function useComplaintQueue(initialStatus: string) {
  const [filter, setFilter] = useState({ status: initialStatus, page: 1 });
  const [revision, setRevision] = useState(0);
  const [items, setItems] = useState<Complaint[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [hasMore, setHasMore] = useState(false);

  useEffect(() => {
    const request = new AbortController();
    setState('loading');
    adminApi.listComplaints(filter.page, filter.status, request.signal).then(({ data }) => {
      if (request.signal.aborted) return;
      setItems(data.data);
      setHasMore(data.hasMore);
      setState('ready');
    }).catch(() => { if (!request.signal.aborted) setState('error'); });
    return () => request.abort();
  }, [filter, revision]);

  return { items, state, hasMore, ...filter,
    reload: () => setRevision(n => n + 1),
    setStatus: (status: string) => setFilter({ page: 1, status }),
    setPage: (page: number) => setFilter(current => ({ ...current, page })),
  };
}
