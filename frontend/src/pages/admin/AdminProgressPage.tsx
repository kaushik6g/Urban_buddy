import { useComplaintQueue } from '../../hooks/useComplaintQueue';
import QueuePagination from '../../components/ui/QueuePagination';
import ComplaintPhoto from '../../components/ui/ComplaintPhoto';
import Card from '../../components/ui/Card';

const AdminProgressPage = () => {
  const queue = useComplaintQueue('operations');
  return (
    <Card>
      <h2 className="text-2xl font-semibold tracking-tight text-ink">Progress Updates</h2>
      <p className="mt-1 text-sm text-muted">Track complaints currently moving through operations.</p>

      <div className="mt-4 space-y-3">
        {queue.state === 'loading' && <p role="status">Loading operations…</p>}
        {queue.state === 'error' && <p role="alert">Could not load operations. <button onClick={queue.reload}>Retry</button></p>}
        {queue.state === 'ready' && queue.items.map((item) => (
          <details key={item.id} className="rounded-md border border-line bg-paper px-3 py-2.5">
            <summary className="cursor-pointer text-sm">
              <div>
                <p className="font-semibold text-ink">{item.title}</p>
                <p className="mt-0.5 text-xs text-muted">{item.category} &middot; Reported by {item.createdByUser?.name || "Unknown reporter"}</p>
                {item.progressNote && <p className="mt-1 text-xs text-leaf">Update: {item.progressNote}</p>}
              </div>
              <p className="rounded-full bg-paper px-2 py-1 text-xs text-muted">{item.status}</p>
            </summary>
            <div className="mt-3 space-y-2 border-t border-line pt-3 text-sm">
              <p>{item.description}</p>
              <p>{new Date(item.createdAt).toLocaleString()}</p>
              <a className="text-leaf underline" href={`https://www.google.com/maps?q=${item.location.latitude},${item.location.longitude}`}>{item.location.address || 'View reported location'}</a>
              {(item.imageUrls?.length ? item.imageUrls : [item.imageUrl]).filter(Boolean).map((url) => <ComplaintPhoto key={url} url={url} alt={item.title} />)}
            </div>
          </details>
        ))}
        {queue.state === 'ready' && !queue.items.length && <p className="text-sm text-muted">No active operations right now.</p>}
        {queue.state === 'ready' && <QueuePagination {...queue} />}
      </div>
    </Card>
  );
};

export default AdminProgressPage;
