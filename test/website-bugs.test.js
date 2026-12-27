const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

async function fixture(t, seedStaff = []) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'ukf-website-test-'));
  await fs.mkdir(path.join(directory, 'public'));
  const source = await fs.readFile(path.join(__dirname, '..', 'server.js'), 'utf8');
  const serverPath = path.join(directory, 'server.js');
  await fs.writeFile(serverPath, source.replace("require('@neondatabase/serverless')", `require(${JSON.stringify(require.resolve('@neondatabase/serverless'))})`));
  await fs.copyFile(path.join(__dirname, '..', 'public', 'floorplans.json'), path.join(directory, 'public', 'floorplans.json'));
  if (seedStaff.length) {
    await fs.mkdir(path.join(directory, 'data'));
    await fs.writeFile(path.join(directory, 'data', 'clinic.json'), JSON.stringify({
      users: [], applications: [], patients: [], staff: seedStaff, prearrivals: [], sessions: [], consultDetails: {},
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
  let cookie = '';
  async function request(route, method = 'GET', body) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${route}`, {
      method,
      headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    return { status: response.status, body: await response.json() };
  }
  assert.equal((await request('/api/setup', 'POST', { username: 'admin', displayName: 'Test', password: 'test-password-123' })).status, 201);
  return { request, directory };
}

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
