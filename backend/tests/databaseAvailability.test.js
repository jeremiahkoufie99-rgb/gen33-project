import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import requireDatabase from '../middleware/requireDatabase.js';

test('database middleware rejects requests without claiming data was saved', () => {
  const originalState = mongoose.connection.readyState;
  mongoose.connection.readyState = 0;
  let nextCalled = false;
  const response = {
    statusCode: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };

  try {
    requireDatabase({}, response, () => { nextCalled = true; });
  } finally {
    mongoose.connection.readyState = originalState;
  }

  assert.equal(nextCalled, false);
  assert.equal(response.statusCode, 503);
  assert.match(response.body.message, /No data was saved/);
});

test('database middleware passes requests through when MongoDB is connected', () => {
  const originalState = mongoose.connection.readyState;
  mongoose.connection.readyState = 1;
  let nextCalled = false;

  try {
    requireDatabase({}, {}, () => { nextCalled = true; });
  } finally {
    mongoose.connection.readyState = originalState;
  }

  assert.equal(nextCalled, true);
});
