import assert from 'node:assert/strict';
import test from 'node:test';
import contributionRoutes from '../routes/contributionRoutes.js';

test('contribution collection and named endpoints are registered before the ID lookup route', () => {
  const routes = contributionRoutes.stack
    .filter((layer) => layer.route)
    .map(({ route }) => ({ path: route.path, methods: route.methods }));
  const listRouteIndex = routes.findIndex(({ path, methods }) => path === '/' && methods.get);
  const idRouteIndex = routes.findIndex(({ path }) => path === '/:id');

  assert.notEqual(listRouteIndex, -1);
  assert.notEqual(idRouteIndex, -1);
  assert.ok(listRouteIndex < idRouteIndex);
  assert.ok(routes.findIndex(({ path }) => path === '/statistics') < idRouteIndex);
  assert.ok(routes.findIndex(({ path }) => path === '/balance') < idRouteIndex);
});
