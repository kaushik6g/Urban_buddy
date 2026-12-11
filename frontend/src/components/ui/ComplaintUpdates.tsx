import { useEffect, useRef, useState } from 'react';
import { startRefresh } from '../../utils/startRefresh';
import api from '../../api/client';
import Card from './Card';

interface Update { id: number; complaint_id: string; title: string; status: string; note: string; previous_status: string | null; points_change: number; created_at: string }
const statusMessages: Record<string, string> = {
  Approved: 'was approved',
  Rejected: 'was rejected',
  'In Progress': 'is in progress',
  Resolved: 'was resolved',
  Deleted: 'was deleted',
};

const workflowOrder = ['Pending', 'Approved', 'In Progress', 'Resolved'];

type Page = { data: Update[]; hasMore: boolean };
const getPage = (signal: AbortSignal, before?: number) =>
  api.get<Page>('/users/updates', { signal, params: { paged: '1', before } });

export default function ComplaintUpdates({ refreshId }: { refreshId: number }) {
  const [page, setPage] = useState<Page>({ data: [], hasMore: false });
  const [message, setMessage] = useState('Loading updates.');
  const [loadingOlder, setLoadingOlder] = useState(false);
  const olderRequest = useRef<AbortController | null>(null);

  const latestRequest = useRef<AbortController | null>(null);
  useEffect(() => () => {
    latestRequest.current?.abort();
    latestRequest.current = null;
    olderRequest.current?.abort();
  }, []);
  useEffect(() => {
    if (!refreshId) return;
    void startRefresh(latestRequest, controller => getPage(controller.signal).then(({ data: latest }) => {
      if (controller.signal.aborted) return;
      setPage(current => {
        const last = latest.data[latest.data.length - 1];
        const overlap = last ? current.data.findIndex(item => item.id === last.id) : -1;
        if (overlap < 0 || !latest.hasMore) return latest;
        return { data: [...latest.data, ...current.data.slice(overlap + 1)], hasMore: current.hasMore };
      });
      setMessage(latest.data.length ? '' : 'No updates yet.');
    }).catch(() => { if (!controller.signal.aborted) setMessage('Could not refresh updates.'); }));
  }, [refreshId]);

  const showMore = async () => {
    if (olderRequest.current || !page.hasMore) return;
    const before = page.data[page.data.length - 1].id;
    const controller = new AbortController();
    olderRequest.current = controller;
    setLoadingOlder(true);
    try {
      const { data: older } = await getPage(controller.signal, before);
      if (controller.signal.aborted) return;
      setPage(current => current.data[current.data.length - 1]?.id === before
        ? { data: [...current.data, ...older.data], hasMore: older.hasMore } : current);
      setMessage('');
    } catch {
      if (!controller.signal.aborted) setMessage('Could not load older updates. Try again.');
    } finally {
      olderRequest.current = null;
      if (!controller.signal.aborted) setLoadingOlder(false);
    }
  };

  return (
    <Card>
      <h2 className="text-lg font-semibold">Updates</h2>
      {page.data.length > 0 && (
        <ul className="mt-2 divide-y divide-line">
          {page.data.map((item) => (
            <li key={item.id} className="space-y-1 py-3 first:pt-1 last:pb-0">
              {(item.previous_status === 'Rejected' && item.status === 'Rejected' && item.points_change < 0) ? (
                <p>Your balance was corrected by {item.points_change} points for <strong>&ldquo;{item.title}&rdquo;</strong>.</p>
              ) : <p>
                Your report <strong>&ldquo;{item.title}&rdquo;</strong> {statusMessages[item.status] ?? 'was updated'}{(workflowOrder.includes(item.status) && workflowOrder.indexOf(item.status) < workflowOrder.indexOf(item.previous_status || '')) && ' again'}.
                {item.points_change > 0 && ` You earned ${item.points_change} points.`}
                {item.points_change < 0 && ` The ${Math.abs(item.points_change)} points you earned for it were removed.`}
              </p>}
              {!(item.previous_status === 'Rejected' && item.status === 'Rejected' && item.points_change < 0) && item.note && <p className="text-sm">{item.note}</p>}
              <p className="text-sm text-muted">
                Updated on <time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString()}</time>
              </p>
            </li>
          ))}
        </ul>
      )}
      {message && <p role="status" className="mt-2 text-sm text-muted">{message}</p>}
      {page.hasMore && (
        <button type="button" className="mt-2 rounded border border-line px-3 py-2 text-sm font-semibold text-leaf"
          disabled={loadingOlder} onClick={showMore}>
          Show more
        </button>
      )}
    </Card>
  );
}
