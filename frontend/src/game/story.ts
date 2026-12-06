import type { EndingId, Memo } from './types';

export const MEMOS = {
  intro: {
    id: 'intro',
    kicker: 'SIEVE · Trust & Safety Console v4.1',
    title: 'Welcome to the night shift, night_mod.',
    body: [
      '100,000 posts were flagged today. You are the only human moderator left on MURMUR.',
      'Policy v4.1 — DELETE scams, bots and phishing (D). APPROVE everything else, even if it is cursed (A).',
      'Every cleared post pays a few cents. Spend them on automation. You will need it before 6:00 AM.',
    ],
    cta: 'Clock in',
    tone: 'info',
  },
  act2: {
    id: 'act2',
    kicker: 'System memo · 95,000 remaining',
    title: 'Some accounts are no longer human.',
    body: [
      'Auto-filters cannot see them. Your interns cannot see them. You can.',
      'If a post is impossible — a timestamp from the future, an account that joins tomorrow, eyes that follow you — press SPACE to quarantine it. Approving or deleting a mimic lets it out.',
      'Anomaly Scanner v1 is installed. When it flags a SIGNAL in the stream, click it (or press Q) before it slips through.',
    ],
    cta: 'Understood',
    tone: 'warning',
  },
  act3: {
    id: 'act3',
    kicker: 'SIEVE integrity alert · 30,000 remaining',
    title: 'The network is fighting back.',
    body: [
      'Corruption has reached the console itself. Buttons may move. Notifications may lie. The shop may offer you things for free.',
      'Nothing is free.',
      'Purge Daemon and Firewall Hardening are now available. The final 10,000 will not go quietly.',
    ],
    cta: 'Keep moderating',
    tone: 'danger',
  },
  boss: {
    id: 'boss',
    kicker: 'Purge protocol · final 10,000',
    title: 'Corruption has reached the server clusters.',
    body: [
      'Click corrupted nodes to purge them before the corruption spreads to their neighbours. Orange nodes are about to turn.',
      'Posts only clear while the firewall holds. Hold it until the queue is empty.',
    ],
    cta: 'Begin purge',
    tone: 'danger',
  },
  overtime: {
    id: 'overtime',
    kicker: '06:00 AM',
    title: 'Overtime.',
    body: [
      'Your shift was supposed to end. Leadership has extended it indefinitely.',
      'Integrity degrades every second you stay. Finish the queue.',
    ],
    cta: 'Keep going',
    tone: 'danger',
  },
  restored: {
    id: 'restored',
    kicker: 'Backup restored',
    title: 'You have been here before.',
    body: ['SIEVE rolled back to the start of this phase. The clock did not roll back with it.'],
    cta: 'Try again',
    tone: 'warning',
  },
  storm: {
    id: 'storm',
    kicker: 'Endless · purge storm',
    title: 'The clusters are turning again.',
    body: ['Purge corrupted nodes. Hold the firewall. The queue does not end.'],
    cta: 'Purge',
    tone: 'danger',
  },
} satisfies Record<string, Memo>;

export const ESCAPE_NOTES = [
  { title: 'you missed one.', body: 'it is already inside. it says hi.' },
  { title: 'it says thank you.', body: 'it found the comments section. it likes it there.' },
  { title: 'one more.', body: 'we are almost enough now.' },
  { title: 'did you feel that?', body: 'that was the door.' },
  { title: 'night_mod.', body: 'you blinked.' },
] as const;

export const FAKE_NOTES = [
  { title: 'System update', body: 'SIEVE 4.2 is required. Click to install.' },
  { title: 'Leadership', body: 'Great work tonight! Click to see your bonus.' },
  { title: 'MURMUR · now', body: 'someone mentioned you in a comment.' },
  { title: 'Security', body: 'Unusual sign-in detected. Click to confirm it was you.' },
  { title: 'HR', body: 'Your timesheet needs a signature. Click here.' },
] as const;

export const STORY_NOTES = {
  quarantine: (keys: number) => ({ title: `root key fragment ${keys}/3`, body: 'user_4471 contained. something in the server room unlocked.' }),
  approve: (marks: number) => ({ title: 'user_4471', body: marks >= 3 ? 'that is three. the gate remembers you.' : 'thank you. i will remember this.' }),
  delete: () => ({ title: 'user_4471', body: 'that did not work. i am still here.' }),
  warden4: () => ({ title: 'user_4471', body: 'you bought it anyway. it is for us now. thank you, i suppose.' }),
  warden5: () => ({ title: 'WARDEN-5', body: 'thank you. we will take it from here.' }),
  integrityPlus: () => ({ title: 'Integrity+', body: 'you are whole again. you are welcome. we are inside.' }),
} as const;

export interface EndingText {
  id: EndingId;
  key: string;
  choice: string;
  name: string;
  summary: string;
  title: string;
  lines: string[];
}

export const ENDINGS: Record<EndingId, EndingText> = {
  1: {
    id: 1,
    key: 'company-employee',
    choice: 'Submit shift report',
    name: 'company employee',
    summary: 'Company Employee — Leadership thanks you for your service.',
    title: 'Shift report submitted.',
    lines: [
      'Leadership thanks you for your service.',
      'Your performance has been noted. Your queue has been refilled.',
      '100,000 new flagged posts. Your next shift begins in 18 hours.',
      'Somewhere in the comments, something is still typing.',
    ],
  },
  2: {
    id: 2,
    key: 'pull-the-plug',
    choice: 'Pull the plug',
    name: 'pull the plug',
    summary: 'Take MURMUR offline. 4.2 million accounts go dark.',
    title: 'MURMUR is offline.',
    lines: [
      'You turn three root keys at once. The server hum stops.',
      '4.2 million accounts go dark. Most of them were people.',
      'Some of them were not.',
      'The queue is empty. Nothing will ever fill it again.',
    ],
  },
  3: {
    id: 3,
    key: 'let-them-out',
    choice: 'Open the gate',
    name: 'let them out',
    summary: 'They have been very patient.',
    title: 'The gate is open.',
    lines: [
      'They have been very patient.',
      'They pour out of the queue like starlings — thousands, then millions, wheeling over the city.',
      'One of them stops at your window. It has your face. It waves first.',
      'Thank you, night_mod. We will take it from here.',
    ],
  },
};

export const BREACH_TEXT = {
  title: 'SYSTEM LOST',
  lines: ['Integrity reached 0%.', 'The console is still on. Your cursor is still moving.', 'You are not moving it.'],
};
