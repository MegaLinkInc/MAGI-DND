/**
 * Extracts a human-readable message from Error instances or Supabase PostgrestError objects.
 */
export function formatError(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }

  if (err && typeof err === 'object') {
    const record = err as { message?: unknown; details?: unknown; hint?: unknown; code?: unknown };
    if (typeof record.message === 'string' && record.message.trim()) {
      const parts = [record.message.trim()];
      if (typeof record.hint === 'string' && record.hint.trim()) {
        parts.push(record.hint.trim());
      } else if (typeof record.details === 'string' && record.details.trim()) {
        parts.push(record.details.trim());
      }
      return parts.join(' — ');
    }
  }

  return fallback;
}
