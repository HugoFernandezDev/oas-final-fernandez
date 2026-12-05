import http from 'k6/http';
import { check, sleep } from 'k6';

// Uso: k6 run -e BASE_URL=https://<CLOUDFRONT_DOMAIN> load-test/load-test.js
const BASE_URL = __ENV.BASE_URL || 'http://localhost:8090';

export const options = {
  stages: [
    { duration: '45s', target: 25 },
    { duration: '2m15s', target: 60 },
    { duration: '30s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.02'],
    http_req_duration: ['p(95)<2500'],
  },
};

export default function () {
  const res = http.get(`${BASE_URL}/api/citas?work=1`);
  check(res, {
    'HTTP 200': (r) => r.status === 200,
    'devuelve citas': (r) => r.body && r.body.includes('citas'),
  });
  sleep(0.15);
}
