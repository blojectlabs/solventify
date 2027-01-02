export type SecurityEvent = { time: number; title: string; message: string; tone: 'info' | 'warning' | 'success' }

// Memory-only, bounded, no wallet identifiers, RPC URLs, signatures or raw exceptions
export function createSecurityActivity(limit = 40) {
  let entries: SecurityEvent[] = []
  return {
    record(title: string, message: string, tone: SecurityEvent['tone'] = 'info') {
      entries = [{ time: Date.now(), title, message, tone }, ...entries].slice(0, limit)
    },
    list: () => entries.map(event => ({ ...event })),
    clear: () => { entries = [] },
  }
}
