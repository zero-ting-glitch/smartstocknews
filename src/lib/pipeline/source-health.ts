export type SourceHealthStatus = 'ok' | 'empty' | 'error' | 'skipped';

export interface SourceHealth {
  id: string;
  name: string;
  status: SourceHealthStatus;
  itemCount: number;
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  error: string | null;
}

export function initialSourceHealth(
  id: string,
  name: string,
  previous?: Partial<SourceHealth>,
): SourceHealth {
  return {
    id,
    name,
    status: 'empty',
    itemCount: 0,
    lastAttemptAt: previous?.lastAttemptAt ?? null,
    lastSuccessAt: previous?.lastSuccessAt ?? null,
    error: null,
  };
}
