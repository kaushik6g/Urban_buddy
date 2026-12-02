import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';

export default function NotFoundPage() {
  const { user } = useAuth();
  useEffect(() => {
    const previous = document.title;
    document.title = 'Page not found · UrbanBuddy';
    return () => { document.title = previous; };
  }, []);

  return (
    <main className="grid min-h-screen place-items-center bg-paper px-6 text-ink">
      <section aria-labelledby="missing-title" className="w-full max-w-lg border-t-2 border-leaf py-8">
        <p className="text-sm font-semibold text-leaf">UrbanBuddy</p>
        <p aria-hidden="true" className="mt-12 text-8xl font-semibold tracking-tight text-leaf">404</p>
        <h1 id="missing-title" className="mt-3 text-4xl font-semibold tracking-tight">Page not found</h1>
        <p className="mt-3 text-muted">Check the address for a typo, or {user ? 'return to your dashboard.' : 'sign in to reach your community.'}</p>
        <Link className="mt-7 inline-flex rounded-md bg-leaf px-4 py-2 font-semibold text-white" to={user?.role === 'admin' ? '/admin' : user ? '/dashboard' : '/login'}>
          {user ? 'Return to dashboard' : 'Go to sign in'}
        </Link>
      </section>
    </main>
  );
}
