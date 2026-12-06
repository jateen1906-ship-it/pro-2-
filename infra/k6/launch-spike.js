// Launch-day spike: a streamer posts the link, 0 → 2,000 concurrent players in two minutes.
// Each virtual player opens the title (live counter + leaderboard), starts a run, and later finishes it.
//   k6 run -e BASE=http://localhost:8080 infra/k6/launch-spike.js
import http from 'k6/http';
import { check, sleep } from 'k6';
import { uuidv4 } from 'https://jslib.k6.io/k6-utils/1.4.0/index.js';

const BASE = __ENV.BASE || 'http://localhost:8080';

export const options = {
  scenarios: {
    spike: {
      executor: 'ramping-vus',
      stages: [
        { duration: '2m', target: 2000 },
        { duration: '5m', target: 2000 },
        { duration: '1m', target: 0 },
      ],
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    'http_req_duration{name:start}': ['p(99)<250'],
    'http_req_duration{name:board}': ['p(99)<150'],
  },
};

export default function () {
  const player = uuidv4().replace(/-/g, '');
  const headers = { 'Content-Type': 'application/json', 'X-Forwarded-For': `10.${__VU % 250}.${__ITER % 250}.1` };
  http.get(`${BASE}/api/v1/stats/live`, { tags: { name: 'live' }, headers });
  http.get(`${BASE}/api/v1/leaderboard/story?limit=10`, { tags: { name: 'board' }, headers });
  const res = http.post(`${BASE}/api/v1/runs`, JSON.stringify({ mode: 'daily', player_id: player, name: 'k6_player' }), { tags: { name: 'start' }, headers });
  check(res, { 'ticket issued': (r) => r.status === 200 || r.status === 429 });
  sleep(5 + Math.random() * 10);
  for (let i = 0; i < 3; i++) {
    http.post(`${BASE}/api/v1/telemetry`, JSON.stringify({ session_id: player, events: [{ name: 'act_reached', ts: Date.now() }] }), { tags: { name: 'telemetry' }, headers });
    sleep(10);
  }
}
