import Button from './Button';

export default function QueuePagination({ page, hasMore, setPage }: {
  page: number; hasMore: boolean; setPage: (page: number) => void;
}) {
  if (page === 1 && !hasMore) return null;
  return <nav aria-label="Complaint pages" className="flex items-center gap-3">
    <Button variant="ghost" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button>
    <span>Page {page}</span>
    <Button variant="ghost" disabled={!hasMore} onClick={() => setPage(page + 1)}>Next</Button>
  </nav>;
}
