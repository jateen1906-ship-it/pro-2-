import type { Act } from '../game/types';

export const ACT_LABEL: Record<Act, { name: string; desc: string; tone: string }> = {
  1: { name: 'Phase 1 · Normal operations', desc: 'clear the backlog · buy automation', tone: 'approve' },
  2: { name: 'Phase 2 · Anomalies detected', desc: 'some posts are not posted by people', tone: 'quarantine' },
  3: { name: 'Phase 3 · System breakdown', desc: 'the console is no longer reliable', tone: 'warning' },
  4: { name: 'Purge protocol', desc: 'final 10,000 · keep the servers clean', tone: 'delete' },
};
