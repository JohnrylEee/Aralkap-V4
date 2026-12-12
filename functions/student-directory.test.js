const assert = require('node:assert/strict');
const test = require('node:test');
const { createListStudentsHandler } = require('./student-directory');

class TestHttpsError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function makeHandler({ role, users = [], profiles = {}, nextPageToken = null }) {
  const listUsersCalls = [];
  const auth = {
    getUser: async (uid) => ({ uid, customClaims: { role } }),
    listUsers: async (pageSize, pageToken) => {
      listUsersCalls.push({ pageSize, pageToken });
      return { users, pageToken: nextPageToken };
    },
  };
  const db = {
    doc: (path) => ({ path }),
    getAll: async (...refs) => refs.map((ref) => {
      const data = profiles[ref.path];
      return {
        exists: Boolean(data),
        data: () => data,
      };
    }),
  };
  return {
    handler: createListStudentsHandler({ auth, db, HttpsError: TestHttpsError }),
    listUsersCalls,
  };
}

test('rejects unauthenticated directory requests', async () => {
  const { handler } = makeHandler({ role: 'super_admin' });
  await assert.rejects(
    handler({ auth: null, data: {} }),
    (error) => error.code === 'unauthenticated',
  );
});

test('rejects normal student access even if the request supplies a Super Admin role', async () => {
  const { handler } = makeHandler({ role: 'student' });
  await assert.rejects(
    handler({
      auth: { uid: 'student-1', token: { role: 'super_admin' } },
      data: { role: 'super_admin' },
    }),
    (error) => error.code === 'permission-denied',
  );
});

test('rejects Admin access to the Super-Admin-only directory', async () => {
  const { handler } = makeHandler({ role: 'admin' });
  await assert.rejects(
    handler({ auth: { uid: 'student-1' }, data: {} }),
    (error) => error.code === 'permission-denied',
  );
});

test('returns only approved profile fields to a Super Admin and preserves pagination', async () => {
  const { handler, listUsersCalls } = makeHandler({
    role: 'super_admin',
    users: [
      { uid: 'student-1', email: 'student@example.com', customClaims: { role: 'student' } },
      { uid: 'admin-1', email: 'admin@example.com', customClaims: { role: 'admin' } },
    ],
    profiles: {
      'users/student-1': {
        fullName: 'Student One',
        email: 'student@example.com',
        course: 'Computer Science',
        yearLevel: '1st Year',
        createdAt: new Date('2025-08-01T00:00:00.000Z'),
        studentInformationComplete: true,
        age: 20,
        gender: 'Other',
        phoneNumber: 'private',
        allowanceBalance: 500,
        password: 'must-not-return',
      },
    },
    nextPageToken: 'next-page',
  });

  const result = await handler({
    auth: { uid: 'super-admin-1' },
    data: { pageSize: 25, pageToken: 'current-page' },
  });

  assert.deepEqual(listUsersCalls, [{ pageSize: 25, pageToken: 'current-page' }]);
  assert.equal(result.nextPageToken, 'next-page');
  assert.deepEqual(result.students, [{
    fullName: 'Student One',
    email: 'student@example.com',
    course: 'Computer Science',
    yearLevel: '1st Year',
    registrationDate: '2025-08-01T00:00:00.000Z',
    profileStatus: 'complete',
  }]);
  assert.deepEqual(Object.keys(result.students[0]).sort(), [
    'course',
    'email',
    'fullName',
    'profileStatus',
    'registrationDate',
    'yearLevel',
  ]);
});

test('rejects invalid pagination input', async () => {
  const { handler } = makeHandler({ role: 'super_admin' });
  await assert.rejects(
    handler({ auth: { uid: 'super-admin-1' }, data: { pageSize: 101 } }),
    (error) => error.code === 'invalid-argument',
  );
});
