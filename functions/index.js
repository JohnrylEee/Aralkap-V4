const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { onCall, HttpsError } = require('firebase-functions/v2/https');

initializeApp();
const auth = getAuth();
const db = getFirestore();
const roles = new Set(['admin', 'super_admin']);

exports.getStudentCount = onCall(async (request) => {
  if (!request.auth || !roles.has(request.auth.token.role)) {
    throw new HttpsError('permission-denied', 'Administrator access is required.');
  }
  const snapshot = await db.collection('users').count().get();
  return { total: snapshot.data().count };
});

function requireSuperAdmin(request) {
  if (!request.auth || request.auth.token.role !== 'super_admin') {
    throw new HttpsError('permission-denied', 'Super Admin access is required.');
  }
}

exports.setAdministratorRole = onCall(async (request) => {
  requireSuperAdmin(request);
  const { uid, role } = request.data || {};
  if (typeof uid !== 'string' || uid === request.auth.uid || !['admin', 'remove'].includes(role)) {
    throw new HttpsError('invalid-argument', 'Provide a target UID and role admin/remove; self changes are not allowed.');
  }
  let target;
  try { target = await auth.getUser(uid); }
  catch { throw new HttpsError('not-found', 'Target account was not found.'); }
  if (target.customClaims?.role === 'super_admin') {
    throw new HttpsError('failed-precondition', 'Super Admin accounts cannot be changed by this operation.');
  }
  const claims = { ...(target.customClaims || {}) };
  if (role === 'admin') claims.role = 'admin';
  else delete claims.role;
  await auth.setCustomUserClaims(uid, claims);
  await db.collection('adminAudit').add({ actorUid: request.auth.uid, targetUid: uid, operation: role === 'admin' ? 'grant_admin' : 'remove_admin', createdAt: FieldValue.serverTimestamp() });
  return { success: true };
});

exports.setMaintenanceMode = onCall(async (request) => {
  requireSuperAdmin(request);
  const { enabled, message = '' } = request.data || {};
  if (typeof enabled !== 'boolean' || typeof message !== 'string' || message.length > 500) {
    throw new HttpsError('invalid-argument', 'A boolean enabled value and message up to 500 characters are required.');
  }
  await db.doc('settings/maintenance').set({ enabled, message: message.trim(), updatedAt: FieldValue.serverTimestamp(), updatedBy: request.auth.uid }, { merge: true });
  return { success: true };
});
