const assert = require('node:assert/strict');
const test = require('node:test');
const request = require('supertest');
const createApp = require('../src/app');

function testApp(overrides = {}) {
  return createApp({
    cookieSecret: 'test-cookie-secret',
    sessionTtlMinutes: 10,
    ...overrides,
  });
}

test('exposes portal configuration without secrets', async () => {
  const app = testApp({
    portalTitle: 'Video obligatoire',
    networkName: 'Wifi test',
    videoUrl: '/media/test.mp4',
  });

  const response = await request(app).get('/api/config').expect(200);

  assert.equal(response.body.portalTitle, 'Video obligatoire');
  assert.equal(response.body.networkName, 'Wifi test');
  assert.equal(response.body.videoUrl, '/media/test.mp4');
  assert.equal(response.body.cookieSecret, undefined);
});

test('blocks access authorization before video completion', async () => {
  const app = testApp();

  const response = await request(app).post('/api/access/authorize').expect(403);

  assert.equal(response.body.error, 'ACCESS_DENIED');
});

test('rejects incomplete video completion payloads', async () => {
  const app = testApp({ minWatchPercent: 95 });

  const response = await request(app)
    .post('/api/video-complete')
    .send({ duration: 120, currentTime: 60, ended: false })
    .expect(400);

  assert.equal(response.body.error, 'VIDEO_NOT_COMPLETED');
});

test('authorizes access after video completion', async () => {
  const app = testApp({ minWatchPercent: 95 });
  const agent = request.agent(app);

  await agent
    .post('/api/video-complete')
    .send({ duration: 120, currentTime: 120, ended: true })
    .expect(201);

  const sessionResponse = await agent.get('/api/session').expect(200);
  assert.equal(sessionResponse.body.authorized, true);

  const authorizeResponse = await agent.post('/api/access/authorize').expect(200);
  assert.equal(authorizeResponse.body.authorized, true);
  assert.equal(authorizeResponse.body.redirectUrl, '/connected');
});
