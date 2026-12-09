import assert from 'node:assert/strict';
import test from 'node:test';
import { selectMongoUri } from '../config/db.js';

test('MONGO_URI takes precedence over configured Atlas and legacy MongoDB URIs', () => {
  assert.equal(selectMongoUri({
    MONGO_URI: 'mongodb+srv://explicit-host.example/susu',
    MONGODB_ATLAS_URI: 'mongodb+srv://atlas-host.example/susu',
    MONGODB_URI: 'mongodb+srv://legacy-host.example/susu',
  }), 'mongodb+srv://explicit-host.example/susu');
});

test('configured Atlas URI takes precedence over the legacy MongoDB URI', () => {
  assert.equal(selectMongoUri({
    MONGODB_ATLAS_URI: 'mongodb+srv://atlas-host.example/susu',
    MONGODB_URI: 'mongodb+srv://legacy-host.example/susu',
  }), 'mongodb+srv://atlas-host.example/susu');
});

test('legacy MongoDB URI remains supported when Atlas URI is absent', () => {
  assert.equal(selectMongoUri({ MONGODB_URI: 'mongodb://127.0.0.1:27017/susupro' }), 'mongodb://127.0.0.1:27017/susupro');
});

test('missing MongoDB URIs fail with a clear configuration error', () => {
  assert.throws(
    () => selectMongoUri({}),
    /MONGO_URI, MONGODB_ATLAS_URI, or MONGODB_URI must be configured/,
  );
});
