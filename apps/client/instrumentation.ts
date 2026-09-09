export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { getServerRuntime } = await import('./app/_server/runtime');
  await getServerRuntime().assertProductionStartupReady();
}
