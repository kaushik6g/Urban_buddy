export function shouldExpireSession(status: number | undefined, path: string | undefined, authorization: unknown, token: string | null) {
  if (status !== 401 || !token || authorization !== `Bearer ${token}`) return false;
  return Boolean(path && (/^\/(users|admin|complaints)(\/|$)/.test(path) ||
    ['/auth/change-password', '/auth/backup-codes', '/auth/member-reset-code'].includes(path)));
}
