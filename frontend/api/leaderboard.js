// Compatibility for older clients. Stay on the same origin and use the app's existing API route.
export default function leaderboard(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).end();
  }
  return res.redirect(307, '/backend-api/users/leaderboard');
}
