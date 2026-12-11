export async function startRefresh(
  active: { current: AbortController | null },
  load: (controller: AbortController) => Promise<void>,
) {
  if (active.current) return;
  const controller = new AbortController();
  active.current = controller;
  try {
    await load(controller);
  } finally {
    if (active.current === controller) active.current = null;
  }
}
