function firstText(...values) {
  return values.find((value) => typeof value === 'string' && value.trim())?.trim() || '';
}

function timestampToIso(value) {
  const date = value?.toDate
    ? value.toDate()
    : value instanceof Date
      ? value
      : null;
  return date && !Number.isNaN(date.getTime()) ? date.toISOString() : null;
}

function isStudentProfile(profile) {
  const course = firstText(
    profile.course,
    profile.program,
    profile.courseName,
    profile.courseStrand,
    profile.strand,
  );
  const yearLevel = firstText(profile.yearLevel, profile.collegeLevel, profile.year);
  const college = firstText(
    profile.college,
    profile.school,
    profile.university,
    profile.collegeName,
  );
  return profile.studentInformationComplete === true
    || Boolean(course || yearLevel || college || profile.gender || profile.sex
      || profile.age != null || profile.studentAge != null);
}

function toDirectoryEntry(user, profile) {
  if (!isStudentProfile(profile)) return null;

  const fullName = firstText(profile.fullName, profile.name);
  const course = firstText(
    profile.course,
    profile.program,
    profile.courseName,
    profile.courseStrand,
    profile.strand,
  );
  const yearLevel = firstText(profile.yearLevel, profile.collegeLevel, profile.year);
  const gender = firstText(profile.gender, profile.sex);
  const age = Number(profile.age ?? profile.studentAge);
  const college = firstText(
    profile.college,
    profile.school,
    profile.university,
    profile.collegeName,
  );
  const profileComplete = profile.studentInformationComplete === true
    || Boolean(
      fullName
      && gender
      && Number.isFinite(age)
      && age >= 1
      && age <= 120
      && college
      && course
      && yearLevel,
    );

  return {
    fullName,
    email: firstText(profile.email, user.email),
    course,
    yearLevel,
    registrationDate: timestampToIso(profile.createdAt),
    profileStatus: profileComplete ? 'complete' : 'incomplete',
  };
}

async function requireSuperAdmin(request, { auth, HttpsError }) {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Sign in with a Super Admin account first.');
  }
  const caller = await auth.getUser(request.auth.uid);
  if (caller.customClaims?.role !== 'super_admin') {
    throw new HttpsError('permission-denied', 'Super Admin access is required.');
  }
  return caller;
}

function createListStudentsHandler({ auth, db, HttpsError }) {
  return async (request) => {
    await requireSuperAdmin(request, { auth, HttpsError });

    const { pageSize = 50, pageToken } = request.data || {};
    if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100
        || (pageToken != null && (typeof pageToken !== 'string' || pageToken.length > 4096))) {
      throw new HttpsError('invalid-argument', 'Provide a page size from 1 to 100 and a valid page token.');
    }

    const page = await auth.listUsers(pageSize, pageToken || undefined);
    const studentAccounts = page.users.filter((user) => {
      const role = user.customClaims?.role;
      return role === 'student' || role == null;
    });
    const profiles = studentAccounts.length
      ? await db.getAll(...studentAccounts.map((user) => db.doc(`users/${user.uid}`)))
      : [];
    const students = studentAccounts.flatMap((user, index) => {
      const profile = profiles[index];
      return profile.exists ? [toDirectoryEntry(user, profile.data())] : [];
    }).filter(Boolean);

    return { students, nextPageToken: page.pageToken || null };
  };
}

module.exports = {
  createListStudentsHandler,
  requireSuperAdmin,
};
