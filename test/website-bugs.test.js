const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

async function fixture(t, seedStaff = [], seedUsers = [], seedApplications = []) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'ukf-website-test-'));
  await fs.mkdir(path.join(directory, 'public'));
  const source = await fs.readFile(path.join(__dirname, '..', 'server.js'), 'utf8');
  const serverPath = path.join(directory, 'server.js');
  await fs.writeFile(serverPath, source.replace("require('@neondatabase/serverless')", `require(${JSON.stringify(require.resolve('@neondatabase/serverless'))})`));
  await fs.copyFile(path.join(__dirname, '..', 'public', 'floorplans.json'), path.join(directory, 'public', 'floorplans.json'));
  if (seedStaff.length || seedUsers.length || seedApplications.length) {
    await fs.mkdir(path.join(directory, 'data'));
    await fs.writeFile(path.join(directory, 'data', 'clinic.json'), JSON.stringify({
      users: seedUsers, applications: seedApplications, patients: [], staff: seedStaff, prearrivals: [], sessions: [], consultDetails: {},
    }));
  }
  const environment = {};
  for (const name of ['DATABASE_URL', 'DISCORD_BOT_TOKEN', 'DISCORD_WEBHOOK_URL']) {
    environment[name] = process.env[name];
    delete process.env[name];
  }
  const { handleRequest } = require(serverPath);
  const server = http.createServer(handleRequest);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    for (const [name, value] of Object.entries(environment)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    delete require.cache[require.resolve(serverPath)];
    await fs.rm(directory, { recursive: true, force: true });
  });
  function newClient() {
    const cookies = new Map();
    return async function request(route, method = 'GET', body, extraHeaders = {}) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${route}`, {
      method,
      headers: { ...(cookies.size ? { Cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join('; ') } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...extraHeaders },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) {
      const [name, value] = setCookie.split(';')[0].split('=');
      if (value) cookies.set(name, value);
      else cookies.delete(name);
    }
    return { status: response.status, body: await response.json() };
    };
  }
  const request = newClient();
  if (seedUsers.length) {
    assert.equal((await request('/api/login', 'POST', { username: 'admin', password: 'test-password-123' })).status, 200);
  } else {
    assert.equal((await request('/api/setup', 'POST', { username: 'admin', displayName: 'Test', password: 'test-password-123' })).status, 201);
  }
  return { request, newClient, directory };
}

async function registerApplicant(request, username = 'applicant') {
  return request('/api/applicant/register', 'POST', { username, password: 'test-password-123' });
}

test('Öffentliche Konten speichern Vorgänge getrennt und erlauben keinen Mitarbeiterzugriff', async (t) => {
  const legacyToken = 'legacy-fictional-token';
  const legacy = { id: 'legacy-id', firstName: 'Alt', lastName: 'Test', submissionType: 'Antrag',
    requestType: 'Beschwerde', status: 'Eingegangen', messages: [], createdAt: new Date().toISOString(),
    applicantAccessHash: crypto.createHash('sha256').update(legacyToken).digest('hex') };
  const { request: admin, newClient, directory } = await fixture(t, [], [], [legacy]);
  const alice = newClient();
  const bob = newClient();
  const body = { firstName: 'Test', lastName: 'Person', department: 'Pflegedienst', motivation: 'Test' };
  assert.equal((await alice('/api/applications', 'POST', body)).status, 401);
  assert.equal((await registerApplicant(alice, 'alice')).status, 201);
  assert.equal((await registerApplicant(bob, 'alice')).status, 409);
  assert.equal((await registerApplicant(bob, 'bob')).status, 201);
  assert.equal((await alice('/api/session')).body.user, null);
  assert.equal((await alice('/api/login', 'POST', { username: 'alice', password: 'test-password-123' })).status, 401);
  assert.equal((await alice('/api/patients')).status, 401);
  const created = await alice('/api/applications', 'POST', body);
  assert.equal(created.status, 201);
  assert.equal(created.body.accessToken, undefined);
  const route = `/api/applications/${created.body.id}/messages`;
  assert.equal((await bob(route)).status, 401);
  assert.equal((await alice(route, 'POST', { text: 'Nachricht' })).status, 201);
  assert.equal((await bob('/api/applicant/applications')).body.length, 0);
  assert.equal((await alice('/api/applicant/applications')).body.length, 1);
  assert.equal((await alice('/api/applications/legacy-id/messages')).status, 401);
  assert.equal((await alice('/api/applications/legacy-id/messages', 'GET', undefined, { Authorization: `Bearer ${legacyToken}` })).status, 200);
  await alice('/api/applicant/logout', 'POST');
  assert.equal((await alice(route)).status, 401);
  const otherBrowser = newClient();
  assert.equal((await otherBrowser('/api/applicant/login', 'POST', { username: 'alice', password: 'test-password-123' })).status, 200);
  assert.equal((await otherBrowser('/api/applicant/applications')).body[0].id, created.body.id);
  assert.equal((await otherBrowser(route)).body.messages[0].text, 'Nachricht');
  await admin('/api/applicant/login', 'POST', { username: 'alice', password: 'test-password-123' });
  assert.equal((await admin(route, 'POST', { text: 'Als bewerbende Person' }, { 'X-Applicant-Portal': '1' })).body.authorType, 'applicant');
  const stored = JSON.parse(await fs.readFile(path.join(directory, 'data', 'clinic.json'), 'utf8'));
  assert.equal(stored.applicantUsers.find((item) => item.username === 'alice').password, undefined);
  assert.equal(stored.applicantSessions[0].token, undefined);
  const hr = (await admin('/api/users', 'POST', { username: 'hr', displayName: 'Personal', password: 'test-password-123' })).body;
  await admin('/api/staff', 'POST', { name: 'Personal', department: 'Pflegedienst', role: 'Pflegefachkraft', userId: hr.id, personnelManagement: true });
  const personnel = newClient();
  await personnel('/api/login', 'POST', { username: 'hr', password: 'test-password-123' });
  assert.equal((await personnel('/api/applicant/reset-password', 'POST', { username: 'alice', password: 'temporary-password', identityVerified: true })).status, 403);
  assert.equal((await admin('/api/applicant/reset-password', 'POST', { username: 'alice', password: 'temporary-password', identityVerified: false })).status, 400);
  assert.equal((await bob('/api/applicant/reset-password', 'POST', { username: 'alice', password: 'temporary-password', identityVerified: true })).status, 403);
  assert.equal((await admin('/api/applicant/reset-password', 'POST', { username: 'alice', password: 'temporary-password', identityVerified: true })).status, 200);
  assert.equal((await otherBrowser(route)).status, 401);
  assert.equal((await otherBrowser('/api/applicant/login', 'POST', { username: 'alice', password: 'test-password-123' })).status, 401);
  assert.equal((await otherBrowser('/api/applicant/login', 'POST', { username: 'alice', password: 'temporary-password' })).body.user.passwordChangeRequired, true);
  assert.equal((await otherBrowser('/api/applicant/applications')).status, 401);
  assert.equal((await otherBrowser(route)).status, 401);
  assert.equal((await otherBrowser('/api/applicant/password', 'POST', { currentPassword: 'temporary-password', newPassword: 'new-password-123' })).status, 200);
  assert.equal((await otherBrowser(route)).status, 200);
  assert.equal((await admin('/api/applications')).body[0].id, created.body.id);
  for (let attempt = 0; attempt < 5; attempt++) {
    assert.equal((await bob('/api/applicant/login', 'POST', { username: 'bob', password: 'wrong-password' })).status, 401);
  }
  assert.equal((await bob('/api/applicant/login', 'POST', { username: 'bob', password: 'test-password-123' })).status, 429);
});

test('Personalverwaltung steuert offene Bewerbungsbereiche, ohne bestehende Vorgänge zu ändern', async (t) => {
  const { request, directory } = await fixture(t);
  assert.equal((await registerApplicant(request)).status, 201);
  const original = (await request('/api/application-departments')).body;
  assert.deepEqual(original, ['Klinikleitung', 'Ärztlicher Dienst', 'Pflegedienst', 'Medizinisch-Technischer Dienst', 'Luftrettung', 'Rettungsdienst']);
  const application = { firstName: 'Test', lastName: 'Person', department: 'Pflegedienst', motivation: 'Test' };
  const existing = await request('/api/applications', 'POST', application);
  assert.equal(existing.status, 201);
  assert.equal((await request('/api/application-departments', 'PUT', { departments: ['Unbekannt'] })).status, 400);
  assert.equal((await request('/api/application-departments', 'PUT', { departments: ['Pflegedienst', 'Pflegedienst'] })).status, 400);
  assert.deepEqual((await request('/api/application-departments', 'PUT', { departments: ['Rettungsdienst'] })).body, ['Rettungsdienst']);
  assert.equal((await request('/api/applications', 'POST', application)).status, 400);
  assert.equal((await request('/api/applications', 'POST', { ...application, department: 'Rettungsdienst' })).status, 201);
  assert.equal((await request(`/api/applications/${existing.body.id}`, 'PATCH', { status: 'In Prüfung' })).status, 200);
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(directory, 'data', 'clinic.json'), 'utf8')).openApplicationDepartments, ['Rettungsdienst']);

  const hr = (await request('/api/users', 'POST', { username: 'hr', displayName: 'Personal', password: 'test-password-123' })).body;
  await request('/api/staff', 'POST', { name: 'Personal', department: 'Pflegedienst', role: 'Pflegefachkraft', userId: hr.id, personnelManagement: true });
  await request('/api/login', 'POST', { username: 'hr', password: 'test-password-123' });
  assert.deepEqual((await request('/api/application-departments', 'PUT', { departments: [] })).body, []);
  assert.equal((await request('/api/applications', 'POST', { ...application, department: 'Rettungsdienst' })).status, 400);
  assert.equal((await request('/api/applications', 'POST', { ...application, submissionType: 'Antrag', requestType: 'Sonstiges Anliegen', requestText: 'Test' })).status, 201);
  await request('/api/logout', 'POST');
  assert.deepEqual((await request('/api/application-departments')).body, []);
  assert.equal((await request('/api/application-departments', 'PUT', { departments: original })).status, 403);
  await request('/api/login', 'POST', { username: 'admin', password: 'test-password-123' });
  assert.deepEqual((await request('/api/application-departments', 'PUT', { departments: original })).body, original);
  assert.equal((await request('/api/applications', 'POST', application)).status, 201);
});

test('Bestehende Personalkonten werden abhängig von der Personalverknüpfung umgestellt', async (t) => {
  const salt = 'fictional-test-salt';
  const hash = crypto.scryptSync('test-password-123', salt, 64).toString('hex');
  const users = [
    { id: 'admin', username: 'admin', displayName: 'Admin', role: 'admin', salt, hash },
    { id: 'linked', username: 'linked', displayName: 'Linked', role: 'personal', salt, hash },
    { id: 'unlinked', username: 'unlinked', displayName: 'Unlinked', role: 'personal', salt, hash },
  ];
  const staff = [{ id: 'profile', userId: 'linked', name: 'Linked', role: 'Pflegefachkraft',
    department: 'Pflegedienst', status: 'Aktiv', actions: [] }];
  const { request, directory } = await fixture(t, staff, users);
  const persisted = JSON.parse(await fs.readFile(path.join(directory, 'data', 'clinic.json'), 'utf8'));
  assert.equal(persisted.users.find((user) => user.id === 'linked').role, 'klinik');
  assert.equal(persisted.users.find((user) => user.id === 'unlinked').role, 'klinik');
  assert.equal(persisted.staff[0].personnelManagement, true);
  let login = await request('/api/login', 'POST', { username: 'linked', password: 'test-password-123' });
  assert.equal(login.body.user.canManagePersonnel, true);
  assert.equal((await request('/api/applications')).status, 200);
  login = await request('/api/login', 'POST', { username: 'unlinked', password: 'test-password-123' });
  assert.equal(login.body.user.role, 'klinik');
  assert.equal(login.body.user.canManagePersonnel, false);
  assert.equal((await request('/api/applications')).status, 403);
  assert.equal((await request('/api/patients')).status, 200);
});

test('Personalzusatzrolle und gesamte aktive Klinikleitung erhalten die richtigen Rechte', async (t) => {
  const { request } = await fixture(t);
  const account = async (username) => (await request('/api/users', 'POST', {
    username, displayName: username, password: 'test-password-123',
  })).body;
  assert.equal((await request('/api/users', 'POST', {
    username: 'oldrole', displayName: 'Test', password: 'test-password-123', role: 'personal',
  })).status, 400);
  const hr = await account('hrtest');
  const profile = (await request('/api/staff', 'POST', {
    name: 'Personal', department: 'Pflegedienst', role: 'Pflegefachkraft', userId: hr.id, personnelManagement: true,
  })).body;
  const leader = await account('leader');
  const leaderProfile = (await request('/api/staff', 'POST', {
    name: 'Leitung', department: 'Klinikleitung', role: 'Pflegedirektor/-in', userId: leader.id,
  })).body;
  const otherLeadershipRoles = ['Klinikleitung', 'Stellv. Klinikleitung', 'Ärztlicher Direktor/-in',
    'Stellv. Ärztlicher Direktor/-in', 'Stellv. Pflegedirektor/-in'];
  for (let index = 0; index < otherLeadershipRoles.length; index++) {
    const user = await account(`leader${index}`);
    assert.equal((await request('/api/staff', 'POST', {
      name: 'Leitung', department: 'Klinikleitung', role: otherLeadershipRoles[index], userId: user.id,
    })).status, 201);
  }
  const unlinked = await account('unlinked2');
  assert.equal(unlinked.role, 'klinik');
  let login = await request('/api/login', 'POST', { username: 'hrtest', password: 'test-password-123' });
  assert.equal(login.body.user.role, 'klinik');
  assert.equal(login.body.user.canManagePersonnel, true);
  assert.equal((await request('/api/patients')).status, 200);
  assert.equal((await request('/api/staff')).status, 200);
  assert.equal((await request('/api/applications')).status, 200);
  assert.equal((await request('/api/users')).status, 403);
  assert.equal((await request('/api/staff', 'POST', {
    name: 'Manipulation', department: 'Klinikleitung', role: 'Klinikleitung',
  })).status, 403);
  assert.equal((await request(`/api/staff/${profile.id}/actions`, 'POST', {
    type: 'Versetzung', role: 'Klinikleitung', department: 'Klinikleitung', note: 'Test',
  })).status, 403);
  assert.equal((await request(`/api/staff/${profile.id}/actions`, 'POST', {
    type: 'Ernennung', role: 'Pflegefachkraft', department: 'Pflegedienst', note: 'Test', personnelManagement: false,
  })).status, 403);

  login = await request('/api/login', 'POST', { username: 'leader', password: 'test-password-123' });
  assert.equal(login.body.user.role, 'admin');
  assert.equal(login.body.user.isClinicAccount, true);
  assert.equal((await request('/api/users')).status, 200);
  assert.equal((await request('/api/applications')).status, 200);
  assert.equal((await request('/api/staff', 'POST', {
    name: 'Neue Pflege', department: 'Pflegedienst', role: 'Pflegefachkraft', personnelManagement: true,
  })).status, 201);
  for (let index = 0; index < otherLeadershipRoles.length; index++) {
    const otherLeader = await request('/api/login', 'POST', { username: `leader${index}`, password: 'test-password-123' });
    assert.equal(otherLeader.body.user.role, 'admin');
    assert.equal((await request('/api/users')).status, 200);
  }
  await request('/api/login', 'POST', { username: 'admin', password: 'test-password-123' });
  assert.equal((await request(`/api/staff/${leaderProfile.id}/actions`, 'POST', { type: 'Entlassung', note: 'Test' })).status, 200);
  assert.equal((await request(`/api/staff/${profile.id}/actions`, 'POST', { type: 'Entlassung', note: 'Test' })).status, 200);
  login = await request('/api/login', 'POST', { username: 'leader', password: 'test-password-123' });
  assert.equal(login.body.user.role, 'klinik');
  assert.equal((await request('/api/users')).status, 403);
  login = await request('/api/login', 'POST', { username: 'hrtest', password: 'test-password-123' });
  assert.equal(login.body.user.canManagePersonnel, false);
  assert.equal((await request('/api/staff')).status, 403);
  login = await request('/api/login', 'POST', { username: 'admin', password: 'test-password-123' });
  assert.equal(login.body.user.role, 'admin');
  assert.equal((await request('/api/users')).status, 200);
});

test('Mehrere Fachrichtungen steuern Konsile, OP und Anträge und erhalten alte Einträge', async (t) => {
  const legacy = { id: 'legacy', name: 'Facharzt', department: 'Ärztlicher Dienst', role: 'Facharzt/-in',
    status: 'Aktiv', specialization: 'Kardiologie', actions: [] };
  const { request } = await fixture(t, [legacy]);
  const newPerson = { name: 'Neu', department: 'Ärztlicher Dienst', role: 'Facharzt/-in',
    specializations: ['Neurologie', 'Kardiologie'] };
  assert.deepEqual((await request('/api/staff', 'POST', newPerson)).body.specializations, newPerson.specializations);
  assert.equal((await request('/api/staff', 'POST', { ...newPerson, role: 'Assistenzarzt/-in' })).status, 400);
  assert.equal((await request('/api/staff', 'POST', { ...newPerson, specializations: ['Ungültig'] })).status, 400);
  const doctor = (await request('/api/users', 'POST', { username: 'facharzt', displayName: 'Facharzt', password: 'test-password-123', role: 'klinik' })).body;
  assert.equal((await request('/api/staff/legacy/account', 'PATCH', { userId: doctor.id })).status, 200);
  const patient = (await request('/api/patients', 'POST', {
    firstName: 'Test', lastName: 'Patient', roomId: '7', bedId: '7-1', destinationCategory: 'Schockraum',
  })).body;
  const action = `/api/patients/${patient.id}/actions`;
  for (const specialty of ['Kardiologie', 'Allgemeinchirurgie', 'Neurologie']) {
    assert.equal((await request(action, 'PATCH', { type: 'consult', specialty, reason: 'Test' })).status, 200);
  }
  const consults = (await request('/api/patients')).body[0].consults;
  await request('/api/login', 'POST', { username: 'facharzt', password: 'test-password-123' });
  let session = (await request('/api/session')).body.user;
  assert.deepEqual(session.specializations, ['Kardiologie']);
  assert.deepEqual((await request('/api/consults')).body.map((consult) => consult.specialty), ['Kardiologie']);
  assert.equal((await request('/api/requests')).status, 403);

  await request('/api/login', 'POST', { username: 'admin', password: 'test-password-123' });
  const route = '/api/staff/legacy/actions';
  const update = { type: 'Ernennung', department: 'Ärztlicher Dienst', role: 'Facharzt/-in', note: 'Test',
    specializations: ['Kardiologie', 'Allgemeinchirurgie', 'Psychologie und Psychiatrie'] };
  assert.equal((await request(route, 'POST', { ...update, specializations: ['Kardiologie', 'Ungültig'] })).status, 400);
  assert.equal((await request(route, 'POST', { ...update, specializations: 'Kardiologie' })).status, 400);
  const changed = await request(route, 'POST', update);
  assert.deepEqual(changed.body.specializations, update.specializations);
  assert.equal(changed.body.specialization, 'Kardiologie');

  await request('/api/login', 'POST', { username: 'facharzt', password: 'test-password-123' });
  session = (await request('/api/session')).body.user;
  assert.deepEqual(session.specializations, update.specializations);
  assert.equal(session.isSurgical, true);
  assert.equal(session.canManageRequests, true);
  assert.equal((await request('/api/requests')).status, 200);
  assert.deepEqual((await request('/api/consults')).body.map((consult) => consult.specialty).sort(), ['Allgemeinchirurgie', 'Kardiologie']);
  for (const consult of consults) {
    const result = await request(`/api/consults/${patient.id}/${consult.id}`, 'PATCH', { response: 'Testantwort' });
    assert.equal(result.status, consult.specialty === 'Neurologie' ? 403 : 200);
  }
  const planned = (await request(action, 'PATCH', { type: 'surgery', procedure: 'Test', scheduledAt: '2026-01-01' })).body.surgeries[0];
  assert.equal((await request(action, 'PATCH', { type: 'accept-surgery', surgeryId: planned.id })).status, 200);

  await request('/api/login', 'POST', { username: 'admin', password: 'test-password-123' });
  const removed = await request(route, 'POST', { ...update, specializations: [] });
  assert.deepEqual(removed.body.specializations, []);
  await request('/api/login', 'POST', { username: 'facharzt', password: 'test-password-123' });
  session = (await request('/api/session')).body.user;
  assert.equal(session.canManageConsults, false);
  assert.equal(session.canManageRequests, false);
  assert.equal(session.isSurgical, false);
  assert.equal((await request('/api/consults')).status, 403);
  assert.equal((await request('/api/requests')).status, 403);
  assert.equal((await request(action, 'PATCH', { type: 'accept-surgery', surgeryId: planned.id })).status, 403);
  await request('/api/login', 'POST', { username: 'admin', password: 'test-password-123' });
  assert.equal((await request(route, 'POST', update)).status, 200);
  const transferred = await request(route, 'POST', { type: 'Versetzung', department: 'Pflegedienst', role: 'Pflegefachkraft', note: 'Test' });
  assert.deepEqual(transferred.body.specializations, []);
  await request('/api/login', 'POST', { username: 'facharzt', password: 'test-password-123' });
  assert.equal((await request('/api/session')).body.user.isSurgical, false);
});

test('Abgelehnte Änderungen bleiben auch nach späterem Speichern unverändert', async (t) => {
  const { request, directory } = await fixture(t);
  await registerApplicant(request);
  const patient = (await request('/api/patients', 'POST', {
    firstName: 'Test', lastName: 'Patient', roomId: '7', bedId: '7-1', destinationCategory: 'Schockraum',
  })).body;
  const application = (await request('/api/applications', 'POST', {
    firstName: 'Test', lastName: 'Bewerbung', department: 'Pflegedienst', motivation: 'Test',
  })).body;
  const person = (await request('/api/staff', 'POST', { name: 'Testperson', department: 'Pflegedienst', role: 'Pflegefachkraft' })).body;
  const doctor = (await request('/api/users', 'POST', { username: 'arzt', displayName: 'Arzt', password: 'test-password-123', role: 'klinik' })).body;
  const docs = `/api/patients/${patient.id}/documents`;
  const document = (await request(docs, 'POST', { type: 'Arztbrief', title: 'Original', recipient: 'Empfänger', treatingDoctorUserId: doctor.id })).body;
  const action = `/api/patients/${patient.id}/actions`;
  const surgery = (await request(action, 'PATCH', { type: 'surgery', procedure: 'Original', scheduledAt: '2026-01-01' })).body.surgeries[0];

  assert.equal((await request(`/api/patients/${patient.id}`, 'PATCH', { firstName: 'Falsch', triageCategory: 'INVALID' })).status, 400);
  assert.equal((await request(`/api/patients/${patient.id}`, 'PATCH', { firstName: '', lastName: '', codename: '' })).status, 400);
  assert.equal((await request(`/api/applications/${application.id}`, 'PATCH', { firstName: 'Falsch', lastName: '' })).status, 400);
  assert.equal((await request(`/api/staff/${person.id}/actions`, 'POST', { type: 'Versetzung', role: 'Chefarzt/-in', department: 'Ungültig', note: 'Test' })).status, 400);
  assert.equal((await request(`/api/staff/${person.id}/actions`, 'POST', { type: 'Entlassung', note: '' })).status, 400);
  assert.equal((await request(`${docs}/${document.id}`, 'PATCH', { title: 'Falsch', treatingDoctorUserId: 'unbekannt' })).status, 400);
  assert.equal((await request(action, 'PATCH', { type: 'update-surgery', surgeryId: surgery.id, procedure: 'Falsch', scheduledAt: '' })).status, 400);
  assert.equal((await request(action, 'PATCH', { type: 'complete-surgery', surgeryId: surgery.id, documentation: '' })).status, 400);
  assert.equal((await request(action, 'PATCH', { type: 'document-surgery', surgeryId: surgery.id, documentation: '' })).status, 400);

  const current = (await request('/api/patients')).body[0];
  assert.equal(current.firstName, 'Test');
  assert.equal(current.triageCategory, '');
  assert.equal(current.documents[0].title, 'Original');
  assert.equal(current.surgeries[0].procedure, 'Original');
  assert.equal(current.surgeries[0].status, 'Geplant');
  assert.equal((await request('/api/applications')).body[0].firstName, 'Test');
  assert.equal((await request('/api/staff')).body[0].role, 'Pflegefachkraft');
  assert.equal((await request('/api/staff')).body[0].status, 'Aktiv');
  await request('/api/staff', 'POST', { name: 'Weitere Testperson', department: 'Pflegedienst', role: 'Pflegefachkraft' });
  const stored = JSON.parse(await fs.readFile(path.join(directory, 'data', 'clinic.json'), 'utf8'));
  assert.equal(stored.patients[0].firstName, 'Test');
  assert.equal(stored.applications[0].lastName, 'Bewerbung');
  assert.equal(stored.staff.find((entry) => entry.id === person.id).department, 'Pflegedienst');
  assert.equal(stored.patients[0].documents[0].title, 'Original');
  assert.equal(stored.patients[0].surgeries[0].status, 'Geplant');
});

test('Gleiche Vitalmessungen werden erneut protokolliert', async (t) => {
  const { request } = await fixture(t);
  const patient = (await request('/api/patients', 'POST', {
    firstName: 'Test', lastName: 'Patient', roomId: '7', bedId: '7-1', destinationCategory: 'Schockraum',
  })).body;
  const route = `/api/patients/${patient.id}`;
  const first = await request(route, 'PATCH', { vitals: { pulse: '80' } });
  const second = await request(route, 'PATCH', { vitals: { pulse: '80' } });
  assert.equal(first.body.vitalsHistory.length, 1);
  assert.equal(second.body.vitalsHistory.length, 2);
  assert.notEqual(second.body.vitalsHistory[0].id, second.body.vitalsHistory[1].id);
  const empty = await request(route, 'PATCH', { vitals: { pulse: '' } });
  assert.equal(empty.body.vitalsHistory.length, 2);
});

test('Parallele lokale Schreibvorgänge speichern alle Vorgänge', async (t) => {
  const { request, directory } = await fixture(t);
  await registerApplicant(request);
  const results = await Promise.all(Array.from({ length: 10 }, (_, index) => request('/api/applications', 'POST', {
    firstName: 'Parallel', lastName: `Test${index}`, department: 'Pflegedienst', motivation: 'Test',
  })));
  assert.deepEqual(results.map((result) => result.status), Array(10).fill(201));
  const stored = JSON.parse(await fs.readFile(path.join(directory, 'data', 'clinic.json'), 'utf8'));
  assert.equal(stored.applications.length, 10);
  assert.equal(new Set(stored.applications.map((application) => application.id)).size, 10);
});

test('Konsilrückmeldung erscheint in der Patientenakte ohne interne Notiz', async (t) => {
  const { request } = await fixture(t);
  const patient = (await request('/api/patients', 'POST', {
    firstName: 'Test', lastName: 'Patient', roomId: '7', bedId: '7-1', destinationCategory: 'Schockraum',
  })).body;
  const doctor = (await request('/api/users', 'POST', { username: 'facharzt', displayName: 'Facharzt', password: 'test-password-123', role: 'klinik' })).body;
  assert.equal((await request('/api/staff', 'POST', {
    name: 'Facharzt', role: 'Facharzt/-in', department: 'Ärztlicher Dienst', specialization: 'Kardiologie', userId: doctor.id,
  })).status, 201);
  const action = `/api/patients/${patient.id}/actions`;
  const consult = (await request(action, 'PATCH', { type: 'consult', specialty: 'Kardiologie', reason: 'Testfrage' })).body.consults[0];
  assert.equal((await request('/api/login', 'POST', { username: 'facharzt', password: 'test-password-123' })).status, 200);
  assert.equal((await request(`/api/consults/${patient.id}/${consult.id}`, 'PATCH', {
    status: 'Abgeschlossen', response: 'Testantwort', internalNote: 'Nur fachintern',
  })).status, 200);
  const current = (await request('/api/patients')).body[0];
  assert.equal(current.consults[0].response, 'Testantwort');
  assert.equal(JSON.stringify(current).includes('Nur fachintern'), false);
  const updated = await request(`/api/patients/${patient.id}`, 'PATCH', { firstName: 'Neu' });
  assert.equal(updated.body.consults[0].response, 'Testantwort');
  assert.equal(JSON.stringify(updated.body).includes('Nur fachintern'), false);
});

test('Wiederholte Patientenaufnahme erzeugt keinen Doppel-Eintrag und Entlassung finalisiert den Bericht', async (t) => {
  const { request } = await fixture(t);
  const admission = {
    firstName: 'Idempotent', lastName: 'Patient', admissionReason: 'Testaufnahme',
    roomId: '7', bedId: '7-1', destinationCategory: 'Schockraum', admissionKey: 'admission-test-key',
  };
  const first = await request('/api/patients', 'POST', admission);
  const second = await request('/api/patients', 'POST', admission);
  assert.equal(first.status, 201);
  assert.equal(second.status, 201);
  assert.equal(first.body.id, second.body.id);
  assert.equal((await request('/api/patients')).body.filter((patient) => patient.admissionKey === 'admission-test-key').length, 1);

  const doctor = await request('/api/users', 'POST', {
    username: 'entlassungsarzt', displayName: 'Entlassungsarzt', password: 'test-password-123', role: 'klinik',
  });
  assert.equal(doctor.status, 201);
  const letter = await request(`/api/patients/${first.body.id}/documents`, 'POST', {
    type: 'Entlassungsbrief',
    title: 'Entlassungsbrief Test',
    recipient: 'Weiterbehandelnde Stelle',
    treatingDoctorUserId: doctor.body.id,
    diagnosis: 'Testdiagnose',
  });
  assert.equal(letter.status, 201, JSON.stringify(letter.body));
  assert.equal(letter.body.type, 'Entlassungsbrief');

  const discharged = await request(`/api/patients/${first.body.id}/actions`, 'PATCH', {
    type: 'discharge', dischargeType: 'Nach Hause', note: 'Ambulante Weiterbetreuung',
  });
  assert.equal(discharged.status, 200);
  assert.equal(discharged.body.status, 'Entlassen');
  assert.equal(discharged.body.dischargeType, 'Nach Hause');
  const finalLetter = discharged.body.documents.find((document) => document.type === 'Entlassungsbrief');
  assert.equal(finalLetter.status, 'Freigegeben');
  assert.equal(finalLetter.dischargeType, 'Nach Hause');
});

test('Wiederaufnahme verknüpft getrennte Fälle und verhindert gleichzeitige Aufenthalte', async (t) => {
  const { request, directory } = await fixture(t);
  const admission = {
    firstName: 'Alex', lastName: 'Beispiel', dob: '1990-01-02', insurance: 'Testversicherung',
    emergencyName: 'Kontakt', admissionReason: 'Erster Aufenthalt',
    roomId: '7', bedId: '7-1', destinationCategory: 'Schockraum',
  };
  const first = await request('/api/patients', 'POST', admission);
  assert.equal(first.status, 201);
  const route = `/api/patients/${first.body.id}`;
  assert.equal((await request('/api/patients', 'POST', { ...admission, previousPatientId: first.body.id })).status, 409);
  assert.equal((await request('/api/patients', 'POST', { ...admission, previousPatientId: 'missing' })).status, 404);
  const diagnosis = await request(`${route}/diagnoses`, 'POST', { classification: 'Diagnose', name: 'Alter Befund', justification: 'Dokumentiert' });
  assert.equal(diagnosis.status, 201);
  assert.equal((await request(`${route}/actions`, 'PATCH', { type: 'discharge', dischargeType: 'Nach Hause' })).status, 200);

  const readmission = { ...admission, previousPatientId: first.body.id, admissionReason: 'Neuer Aufenthalt', admissionKey: 'second-case' };
  const second = await request('/api/patients', 'POST', readmission);
  assert.equal(second.status, 201);
  assert.notEqual(second.body.id, first.body.id);
  assert.notEqual(second.body.caseId, first.body.caseId);
  assert.equal(second.body.personId, first.body.id);
  assert.equal(second.body.diagnoses.length, 0);
  assert.equal(second.body.admissionReason, 'Neuer Aufenthalt');
  assert.equal((await request('/api/patients', 'POST', readmission)).body.id, second.body.id);
  assert.equal((await request('/api/patients', 'POST', { ...readmission, admissionKey: 'another-attempt' })).status, 409);

  assert.equal((await request(`/api/patients/${second.body.id}/actions`, 'PATCH', { type: 'discharge', dischargeType: 'Nach Hause' })).status, 200);
  const third = await request('/api/patients', 'POST', { ...readmission, previousPatientId: second.body.id, admissionKey: 'third-case' });
  assert.equal(third.status, 201);
  assert.equal(third.body.personId, first.body.id);
  const patients = (await request('/api/patients')).body;
  assert.equal(patients.find((patient) => patient.id === first.body.id).diagnoses[0].name, 'Alter Befund');
  assert.equal(patients.find((patient) => patient.id === first.body.id).status, 'Entlassen');
  assert.equal((await request(`/api/patients/${third.body.id}/actions`, 'PATCH', { type: 'discharge', dischargeType: 'Nach Hause' })).status, 200);
  const namesake = await request('/api/patients', 'POST', { ...admission, dob: '1980-01-02' });
  assert.equal(namesake.status, 201);
  assert.equal(namesake.body.personId, undefined);
  const stored = JSON.parse(await fs.readFile(path.join(directory, 'data', 'clinic.json'), 'utf8'));
  assert.equal(stored.patients.filter((patient) => (patient.personId || patient.id) === first.body.id).length, 3);
});

test('OP-Abschluss und Bericht werden gemeinsam validiert und gespeichert', async (t) => {
  const { request } = await fixture(t);
  const patient = (await request('/api/patients', 'POST', {
    firstName: 'Test', lastName: 'Patient', roomId: '7', bedId: '7-1', destinationCategory: 'Schockraum',
  })).body;
  const action = `/api/patients/${patient.id}/actions`;
  const surgery = (await request(action, 'PATCH', { type: 'surgery', procedure: 'Test-OP', scheduledAt: '2026-01-01' })).body.surgeries[0];
  const docs = `/api/patients/${patient.id}/documents`;
  const report = { type: 'OP-Bericht', title: 'Testbericht', treatment: 'Dokumentation', surgeryId: surgery.id, completeSurgery: true };
  assert.equal((await request(docs, 'POST', { ...report, treatment: '' })).status, 400);
  assert.equal((await request(docs, 'POST', { ...report, surgeryId: 'unbekannt' })).status, 404);
  let current = (await request('/api/patients')).body[0];
  assert.equal(current.surgeries[0].status, 'Geplant');
  assert.equal((current.documents || []).length, 0);
  const saved = await request(docs, 'POST', report);
  assert.equal(saved.status, 201);
  current = (await request('/api/patients')).body[0];
  assert.equal(current.surgeries[0].status, 'Dokumentiert');
  assert.equal(current.surgeries[0].documentation, report.treatment);
  assert.equal(current.documents[0].id, saved.body.id);
  assert.ok(current.events.some((event) => event.type === 'OP abgeschlossen'));
  assert.ok(current.events.some((event) => event.type === 'OP-Bericht erstellt'));
});
