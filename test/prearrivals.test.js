const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

async function fixture(t, key) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'ukf-prearrival-test-'));
  await fs.mkdir(path.join(directory, 'public'));
  await fs.copyFile(path.join(__dirname, '..', 'server.js'), path.join(directory, 'server.js'));
  await fs.copyFile(path.join(__dirname, '..', 'public', 'floorplans.json'), path.join(directory, 'public', 'floorplans.json'));

  const previousDatabase = process.env.DATABASE_URL;
  const previousKey = process.env.RETTUNGSDIENST_API_KEY;
  const previousBot = process.env.DISCORD_BOT_TOKEN;
  const previousWebhook = process.env.DISCORD_WEBHOOK_URL;
  delete process.env.DATABASE_URL;
  delete process.env.DISCORD_BOT_TOKEN;
  delete process.env.DISCORD_WEBHOOK_URL;
  if (key) process.env.RETTUNGSDIENST_API_KEY = key;
  else delete process.env.RETTUNGSDIENST_API_KEY;
  // Resolve the production dependency from the repository, without using its data directory.
  const serverPath = path.join(directory, 'server.js');
  const source = await fs.readFile(serverPath, 'utf8');
  await fs.writeFile(serverPath, source.replace("require('@neondatabase/serverless')", `require(${JSON.stringify(require.resolve('@neondatabase/serverless'))})`));
  const { handleRequest } = require(serverPath);
  const server = http.createServer(handleRequest);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    for (const [name, value] of Object.entries({
      DATABASE_URL: previousDatabase, RETTUNGSDIENST_API_KEY: previousKey,
      DISCORD_BOT_TOKEN: previousBot, DISCORD_WEBHOOK_URL: previousWebhook,
    })) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    delete require.cache[require.resolve(serverPath)];
    await fs.rm(directory, { recursive: true, force: true });
  });
  return { base: `http://127.0.0.1:${server.address().port}`, directory };
}

async function request(base, route, { method = 'GET', body, key, cookie, token } = {}) {
  const response = await fetch(`${base}${route}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(key ? { 'X-API-Key': key } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, headers: response.headers, body: await response.json() };
}

test('Voranmeldungsalarm ist für alle Mitarbeiter ohne Patientendetails abrufbar', async (t) => {
  const { base } = await fixture(t, 'fictional-test-key');
  assert.equal((await request(base, '/api/prearrival-alerts')).status, 401);
  const setup = await request(base, '/api/setup', { method: 'POST', body: { username: 'admin', displayName: 'Test', password: 'test-password-123' } });
  const adminCookie = setup.headers.get('set-cookie').split(';')[0];
  for (const username of ['personal', 'klinik']) {
    const account = await request(base, '/api/users', { method: 'POST', cookie: adminCookie, body: {
      username, displayName: 'Test', password: 'test-password-123', role: 'klinik',
    } });
    if (username === 'personal') await request(base, '/api/staff', { method: 'POST', cookie: adminCookie, body: {
      name: 'Test', department: 'Pflegedienst', role: 'Pflegefachkraft', userId: account.body.id, personnelManagement: true,
    } });
  }
  const cookies = [adminCookie];
  for (const role of ['personal', 'klinik']) {
    const login = await request(base, '/api/login', { method: 'POST', body: { username: role, password: 'test-password-123' } });
    cookies.push(login.headers.get('set-cookie').split(';')[0]);
  }
  const body = { externalId: 'alarm-test', firstName: 'Fiktiv', lastName: 'Person', unit: 'RTW 1', sender: 'Team' };
  const created = await request(base, '/api/prearrivals', { method: 'POST', key: 'fictional-test-key', body });
  assert.equal(created.status, 201);
  for (const cookie of cookies) {
    assert.deepEqual((await request(base, '/api/prearrival-alerts', { cookie })).body, [created.body.id]);
  }
  assert.equal((await request(base, '/api/prearrivals', { cookie: cookies[1] })).status, 200);
  const duplicate = await request(base, '/api/prearrivals', { method: 'POST', key: 'fictional-test-key', body });
  assert.equal(duplicate.body.duplicate, true);
  assert.deepEqual((await request(base, '/api/prearrival-alerts', { cookie: adminCookie })).body, [created.body.id]);
  await request(base, `/api/prearrivals/${created.body.id}`, { method: 'PATCH', cookie: adminCookie, body: { status: 'In Bearbeitung' } });
  assert.deepEqual((await request(base, '/api/prearrival-alerts', { cookie: adminCookie })).body, [created.body.id]);
});

test('Antragsanhänge sind dauerhaft, begrenzt und nur für Berechtigte zugänglich', async (t) => {
  const { base, directory } = await fixture(t);
  const firstAccount = await request(base, '/api/applicant/register', { method: 'POST', body: { username: 'first', password: 'test-password-123' } });
  const secondAccount = await request(base, '/api/applicant/register', { method: 'POST', body: { username: 'second', password: 'test-password-123' } });
  const firstCookie = firstAccount.headers.get('set-cookie').split(';')[0];
  const secondCookie = secondAccount.headers.get('set-cookie').split(';')[0];
  const create = (requestText, cookie) => request(base, '/api/applications', {
    method: 'POST', cookie, body: { submissionType: 'Antrag', requestType: 'Beschwerde', requestText, firstName: 'Test', lastName: 'Person' },
  });
  const first = (await create('Erster Antrag', firstCookie)).body;
  await create('Zweiter Antrag', secondCookie);
  const messages = `/api/applications/${first.id}/messages`;
  const attachment = { name: 'dokument.pdf', data: Buffer.from('%PDF-1.4\nTest').toString('base64') };
  assert.equal((await request(base, messages, { method: 'POST', body: { attachment }, cookie: secondCookie })).status, 401);
  assert.equal((await request(base, messages, { method: 'POST', body: { attachment: { name: 'test.pdf', data: Buffer.from('<script>').toString('base64') } }, cookie: firstCookie })).status, 400);
  assert.equal((await request(base, messages, { method: 'POST', body: { attachment: { name: '../test.pdf', data: attachment.data } }, cookie: firstCookie })).status, 400);
  assert.equal((await request(base, messages, { method: 'POST', body: { attachment: { name: 'test.pdf', data: '!!!!' } }, cookie: firstCookie })).status, 400);
  assert.equal((await request(base, messages, { method: 'POST', body: { text: '' }, cookie: firstCookie })).status, 400);
  assert.equal((await request(base, messages, { method: 'POST', body: { attachment: { name: 'test.pdf', data: Buffer.alloc(512 * 1024 + 1).toString('base64') } }, cookie: firstCookie })).status, 400);
  const sent = await request(base, messages, { method: 'POST', body: { text: '', attachment }, cookie: firstCookie });
  assert.equal(sent.status, 201);
  assert.equal(sent.body.attachment.name, attachment.name);
  assert.equal(sent.body.attachment.data, undefined);
  const download = `/api/applications/${first.id}/attachments/${sent.body.attachment.id}`;
  assert.equal((await request(base, download, { cookie: secondCookie })).status, 401);
  assert.equal((await request(base, download)).status, 401);
  assert.equal((await request(base, download, { cookie: firstCookie })).body.data, attachment.data);
  const retrieved = await request(base, messages, { cookie: firstCookie });
  assert.equal(retrieved.body.messages[0].attachment.data, undefined);

  const setup = await request(base, '/api/setup', { method: 'POST', body: { username: 'admin', displayName: 'Test', password: 'test-password-123' } });
  const cookie = setup.headers.get('set-cookie').split(';')[0];
  assert.equal((await request(base, download, { cookie })).body.data, attachment.data);
  assert.equal((await request(base, '/api/requests', { cookie })).body.find((item) => item.id === first.id).messages[0].attachment.data, undefined);
  const reply = await request(base, messages, { method: 'POST', cookie, body: { attachment } });
  assert.equal(reply.status, 201);
  assert.equal(reply.body.authorType, 'staff');
  assert.equal((await request(base, `/api/applications/${first.id}/attachments/${reply.body.attachment.id}`, { cookie: firstCookie })).body.data, attachment.data);
  const stored = JSON.parse(await fs.readFile(path.join(directory, 'data', 'clinic.json'), 'utf8'));
  assert.equal(stored.applications.find((item) => item.id === first.id).messages[0].attachment.data, attachment.data);
  for (let count = 2; count < 20; count++) {
    assert.equal((await request(base, messages, { method: 'POST', cookie: firstCookie, body: { attachment } })).status, 201);
  }
  assert.equal((await request(base, messages, { method: 'POST', cookie: firstCookie, body: { attachment } })).status, 400);
  const application = await request(base, '/api/applications', { method: 'POST', cookie: firstCookie, body: {
    firstName: 'Test', lastName: 'Person', department: 'Pflegedienst', motivation: 'Test',
  } });
  assert.equal((await request(base, `/api/applications/${application.body.id}/messages`, { method: 'POST', cookie: firstCookie, body: { attachment } })).status, 400);
});

test('Antragsanhänge akzeptieren die Dateigrenze und setzen die Gesamtgrenze durch', async (t) => {
  const { base } = await fixture(t);
  const account = await request(base, '/api/applicant/register', { method: 'POST', body: { username: 'applicant', password: 'test-password-123' } });
  const cookie = account.headers.get('set-cookie').split(';')[0];
  const created = await request(base, '/api/applications', { method: 'POST', cookie, body: {
    submissionType: 'Antrag', requestType: 'Beschwerde', requestText: 'Test', firstName: 'Test', lastName: 'Person',
  } });
  const bytes = Buffer.alloc(512 * 1024);
  bytes.write('%PDF-');
  const attachment = { name: 'test.pdf', data: bytes.toString('base64') };
  const route = `/api/applications/${created.body.id}/messages`;
  for (let count = 0; count < 10; count++) {
    assert.equal((await request(base, route, { method: 'POST', cookie, body: { attachment } })).status, 201);
  }
  const extra = { name: 'extra.pdf', data: Buffer.from('%PDF-').toString('base64') };
  const rejected = await request(base, route, { method: 'POST', cookie, body: { attachment: extra } });
  assert.equal(rejected.status, 400);
  assert.match(rejected.body.error, /5 MB/);
});

test('Patientendokumente werden geprüft und nur für Berechtigte bereitgestellt', async (t) => {
  const { base, directory } = await fixture(t, 'fictional-test-key');
  const setup = await request(base, '/api/setup', { method: 'POST', body: { username: 'admin', displayName: 'Test', password: 'test-password-123' } });
  const cookie = setup.headers.get('set-cookie').split(';')[0];
  const created = await request(base, '/api/prearrivals', { method: 'POST', key: 'fictional-test-key', body: {
    externalId: 'patient-document-test', firstName: 'Test', lastName: 'Person', unit: 'RTW 1', sender: 'Team',
  } });
  const patientId = created.body.patientId;
  const route = `/api/patients/${patientId}/documents`;
  const attachment = { name: 'dokument.pdf', data: Buffer.from('%PDF-1.4\nTest').toString('base64') };
  const upload = (file, auth = cookie) => request(base, route, { method: 'POST', cookie: auth, body: { type: 'Upload', attachment: file } });
  assert.equal((await upload(attachment, '')).status, 401);
  for (const file of [
    { name: '../test.pdf', data: attachment.data },
    { name: 'test.pdf', data: '!!!!' },
    { name: 'test.pdf', data: Buffer.from('<script>').toString('base64') },
    { name: 'test.pdf', data: Buffer.alloc(512 * 1024 + 1).toString('base64') },
  ]) assert.equal((await upload(file)).status, 400);
  const sent = await upload(attachment);
  assert.equal(sent.status, 201);
  assert.equal(sent.body.document.title, attachment.name);
  assert.equal(sent.body.document.attachment.data, undefined);
  assert.equal(sent.body.patient.documents[0].attachment.data, undefined);
  const download = `${route}/${sent.body.document.id}/file`;
  assert.equal((await request(base, download)).status, 401);
  assert.equal((await request(base, download, { cookie })).body.data, attachment.data);
  assert.equal((await request(base, route, { cookie })).body[0].attachment.data, undefined);
  assert.equal((await request(base, '/api/patients', { cookie })).body[0].documents[0].attachment.data, undefined);
  const patched = await request(base, `/api/patients/${patientId}`, { method: 'PATCH', cookie, body: { firstName: 'Neu' } });
  assert.equal(patched.body.documents[0].attachment.data, undefined);
  const medication = await request(base, `/api/patients/${patientId}/rescue-medications`, { method: 'POST', cookie, body: { name: 'Test', dose: '1 mg' } });
  assert.equal(medication.body.patient.documents[0].attachment.data, undefined);
  const diagnosis = await request(base, `/api/patients/${patientId}/diagnoses`, { method: 'POST', cookie, body: { classification: 'Diagnose', name: 'Test', justification: 'Test' } });
  assert.equal(diagnosis.body.patient.documents[0].attachment.data, undefined);
  const action = await request(base, `/api/patients/${patientId}/actions`, { method: 'PATCH', cookie, body: { type: 'surgery', procedure: 'Test', scheduledAt: '2026-01-01' } });
  assert.equal(action.body.documents[0].attachment.data, undefined);
  const stored = JSON.parse(await fs.readFile(path.join(directory, 'data', 'clinic.json'), 'utf8'));
  assert.equal(stored.patients[0].documents[0].attachment.data, attachment.data);
  const personnel = await request(base, '/api/users', { method: 'POST', cookie, body: { username: 'personal', displayName: 'Personal', password: 'test-password-123', role: 'klinik' } });
  await request(base, '/api/staff', { method: 'POST', cookie, body: { name: 'Personal', department: 'Pflegedienst', role: 'Pflegefachkraft', userId: personnel.body.id, personnelManagement: true } });
  const login = await request(base, '/api/login', { method: 'POST', body: { username: 'personal', password: 'test-password-123' } });
  const personalCookie = login.headers.get('set-cookie').split(';')[0];
  assert.equal((await request(base, download, { cookie: personalCookie })).status, 200);
  const doctor = await request(base, '/api/users', { method: 'POST', cookie, body: { username: 'klinik', displayName: 'Arzt', password: 'test-password-123', role: 'klinik' } });
  const doctorLogin = await request(base, '/api/login', { method: 'POST', body: { username: 'klinik', password: 'test-password-123' } });
  const doctorCookie = doctorLogin.headers.get('set-cookie').split(';')[0];
  assert.equal((await request(base, download, { cookie: doctorCookie })).body.data, attachment.data);
  const letter = await request(base, route, { method: 'POST', cookie, body: {
    type: 'Arztbrief', title: 'Brief', recipient: 'Empfänger', treatingDoctorUserId: doctor.body.id,
  } });
  assert.equal(letter.status, 201);
  const edit = await request(base, `${route}/${letter.body.id}`, { method: 'PATCH', cookie, body: { title: 'Bearbeiteter Brief' } });
  assert.equal(edit.body.title, 'Bearbeiteter Brief');
  const approved = await request(base, `${route}/${letter.body.id}/approve`, { method: 'POST', cookie: doctorCookie, body: {} });
  assert.equal(approved.body.status, 'Freigegeben');
  assert.equal((await request(base, `${route}/${letter.body.id}/file`, { cookie })).status, 404);
  const report = await request(base, route, { method: 'POST', cookie, body: { type: 'OP-Bericht', title: 'Operation' } });
  assert.equal(report.status, 201);
  assert.equal(report.body.status, 'Freigegeben');
  assert.equal((await upload({ name: 'bild.png', data: Buffer.from('89504e470d0a1a0a', 'hex').toString('base64') })).status, 201);
  assert.equal((await upload({ name: 'bild.jpg', data: Buffer.from('ffd8ff', 'hex').toString('base64') })).status, 201);
  for (let count = 3; count < 20; count++) assert.equal((await upload(attachment)).status, 201);
  assert.equal((await upload(attachment)).status, 400);
});

test('Patientendokumente beachten Gesamtgröße und Aufbewahrungsfristen', async (t) => {
  const { base, directory } = await fixture(t);
  const bytes = Buffer.alloc(512 * 1024);
  bytes.write('%PDF-');
  const attachment = { id: 'file', name: 'test.pdf', size: bytes.length, data: bytes.toString('base64') };
  const now = Date.now();
  const recent = new Date(now).toISOString();
  const old = new Date(now - 20 * 86400000).toISOString();
  const expired = new Date(now - 200 * 86400000).toISOString();
  const docs = Array.from({ length: 8 }, (_, i) => ({ id: `recent-${i}`, type: 'Upload', status: 'Hochgeladen', createdAt: recent, attachment }));
  docs.push({ id: 'archived', type: 'Upload', status: 'Hochgeladen', createdAt: old, attachment });
  docs.push({ id: 'expired', type: 'Upload', status: 'Hochgeladen', createdAt: expired, attachment });
  await fs.mkdir(path.join(directory, 'data'));
  await fs.writeFile(path.join(directory, 'data', 'clinic.json'), JSON.stringify({
    users: [], applications: [], patients: [{ id: 'patient', documents: docs, events: [] }], staff: [], prearrivals: [], sessions: [], consultDetails: {},
  }));
  const setup = await request(base, '/api/setup', { method: 'POST', body: { username: 'admin', displayName: 'Test', password: 'test-password-123' } });
  const cookie = setup.headers.get('set-cookie').split(';')[0];
  const route = '/api/patients/patient/documents';
  const list = await request(base, route, { cookie });
  assert.equal(list.body.length, 9);
  const archived = list.body.find((item) => item.id === 'archived');
  assert.equal(archived.status, 'Archiviert');
  assert.equal(archived.statusBeforeArchive, 'Hochgeladen');
  assert.equal((await request(base, `${route}/archived/file`, { cookie })).body.data, attachment.data);
  assert.equal((await request(base, `${route}/expired/file`, { cookie })).status, 404);
  const atLimit = await request(base, route, { method: 'POST', cookie, body: { type: 'Upload', attachment } });
  assert.equal(atLimit.status, 201);
  const extra = await request(base, route, { method: 'POST', cookie, body: { type: 'Upload', attachment: { name: 'extra.pdf', data: Buffer.from('%PDF-').toString('base64') } } });
  assert.equal(extra.status, 400);
  assert.match(extra.body.error, /5 MB/);
  const stored = JSON.parse(await fs.readFile(path.join(directory, 'data', 'clinic.json'), 'utf8'));
  assert.equal(stored.patients[0].documents.some((item) => item.id === 'expired'), false);
});

test('xABCDE und Stammdaten lassen Rettungsdienstübergabe und Vitalwerte unverändert', async (t) => {
  const { base } = await fixture(t, 'fictional-test-key');
  const setup = await request(base, '/api/setup', { method: 'POST', body: { username: 'admin', displayName: 'Test', password: 'test-password-123' } });
  const cookie = setup.headers.get('set-cookie').split(';')[0];
  const created = await request(base, '/api/prearrivals', { method: 'POST', key: 'fictional-test-key', body: {
    externalId: 'xabcde-test', firstName: 'Test', lastName: 'Person', unit: 'RTW 1', sender: 'Team',
    incident: 'Einsatzgrund', interventions: 'Maßnahmen', note: 'Übergabenotiz',
    assessment: { a: 'Atemweg frei' }, vitals: { pulse: '80' },
  } });
  const patientId = created.body.patientId;
  const medication = await request(base, `/api/patients/${patientId}/rescue-medications`, { method: 'POST', cookie, body: { name: 'Testmedikament', dose: '5 mg' } });
  const before = medication.body.patient;
  const edited = await request(base, `/api/patients/${patientId}`, { method: 'PATCH', cookie, body: {
    rescueProtocol: { x: '', a: 'Patient intubiert', b: 'O₂ über Maske', c: '', d: '', e: '' },
  } });
  assert.equal(edited.status, 200);
  assert.equal(edited.body.rescueProtocol.a, 'Patient intubiert');
  assert.deepEqual(edited.body.rescueHandoff, before.rescueHandoff);
  assert.deepEqual(edited.body.rescueMedications, before.rescueMedications);
  assert.deepEqual(edited.body.vitals, before.vitals);
  assert.deepEqual(edited.body.vitalsHistory, before.vitalsHistory);
  assert.equal(edited.body.events[0].type, 'xABCDE aktualisiert');
  const masterData = await request(base, `/api/patients/${patientId}`, { method: 'PATCH', cookie, body: { firstName: 'Neu' } });
  assert.equal(masterData.status, 200);
  assert.deepEqual(masterData.body.rescueProtocol, edited.body.rescueProtocol);
  assert.deepEqual(masterData.body.rescueHandoff, before.rescueHandoff);
  assert.deepEqual(masterData.body.rescueMedications, before.rescueMedications);
  assert.deepEqual(masterData.body.vitalsHistory, before.vitalsHistory);
});

test('Schnittstelle verweigert Anfragen ohne konfigurierten Schlüssel', async (t) => {
  const { base } = await fixture(t);
  const response = await request(base, '/api/prearrivals', { method: 'POST', body: { externalId: 'test-1' } });
  assert.equal(response.status, 503);
});

test('Übermittlung speichert den vollständigen Bericht und stellt den Status für Liora bereit', async (t) => {
  const { base } = await fixture(t, 'fictional-test-key');
  const externalId = 'liora-550e8400-e29b-41d4-a716-446655440000';
  const payload = { externalId, report: 'Fiktiver Einsatzbericht\nZeile zwei' };
  const post = (body, key = 'fictional-test-key') => request(base, '/api/prearrivals', { method: 'POST', body, key });

  assert.equal((await request(base, '/api/prearrivals/status', {
    method: 'POST', key: 'wrong', body: { externalId },
  })).status, 401);
  assert.equal((await request(base, '/api/prearrivals/status', {
    method: 'POST', key: 'fictional-test-key', body: { externalId: 'liora-not-a-uuid' },
  })).status, 400);
  assert.equal((await post({ externalId: 'case-too-long-report', report: 'x'.repeat(50001) })).status, 400);

  const created = await post(payload);
  assert.equal(created.status, 201);
  assert.equal(created.body.status, 'Neu');
  const duplicate = await post(payload);
  assert.equal(duplicate.status, 200);
  assert.equal(duplicate.body.status, 'Neu');
  assert.equal(duplicate.body.id, created.body.id);
  assert.equal((await post({ ...payload, report: 'Geänderter Bericht' })).status, 409);

  const setup = await request(base, '/api/setup', {
    method: 'POST', body: { username: 'admin', displayName: 'Test', password: 'test-password-123' },
  });
  assert.equal(setup.status, 201);
  const cookie = setup.headers.get('set-cookie').split(';')[0];
  const prearrivals = await request(base, '/api/prearrivals', { cookie });
  assert.equal(prearrivals.body[0].report, payload.report);

  const statusRequest = () => request(base, '/api/prearrivals/status', {
    method: 'POST', key: 'fictional-test-key', body: { externalId },
  });
  const initialStatus = await statusRequest();
  assert.equal(initialStatus.status, 200);
  assert.deepEqual(initialStatus.body, { ok: true, id: created.body.id, status: 'Neu' });

  const updated = await request(base, `/api/prearrivals/${created.body.id}`, {
    method: 'PATCH', cookie, body: { status: 'In Bearbeitung' },
  });
  assert.equal(updated.status, 200);
  assert.equal((await statusRequest()).body.status, 'In Bearbeitung');

  const rejectedBeforeAdmission = await request(base, `/api/prearrivals/${created.body.id}`, {
    method: 'PATCH', cookie, body: { status: 'Abgelehnt' },
  });
  assert.equal(rejectedBeforeAdmission.status, 200);
  assert.equal((await statusRequest()).body.status, 'Abgelehnt');
  await request(base, `/api/prearrivals/${created.body.id}`, {
    method: 'PATCH', cookie, body: { status: 'In Bearbeitung' },
  });

  const patient = (await request(base, '/api/patients', { cookie })).body[0];
  const transfer = await request(base, `/api/patients/${patient.id}/actions`, {
    method: 'PATCH', cookie, body: { type: 'transfer', destinationCategory: 'Schockraum', roomId: '7', bedId: '7-1' },
  });
  assert.equal(transfer.status, 200);
  const rejectedAfterAdmission = await request(base, `/api/prearrivals/${created.body.id}`, {
    method: 'PATCH', cookie, body: { status: 'Abgelehnt' },
  });
  assert.equal(rejectedAfterAdmission.status, 409);
  assert.equal((await statusRequest()).body.status, 'In Bearbeitung');
  const accepted = await request(base, `/api/prearrivals/${created.body.id}`, {
    method: 'PATCH', cookie, body: { status: 'Übernommen' },
  });
  assert.equal(accepted.status, 200);
  const rescue = await request(base, '/api/rescue', { cookie });
  assert.equal(rescue.body.missions.find((mission) => mission.prearrivalId === created.body.id).status, 'Übergeben');
  assert.equal((await statusRequest()).body.status, 'Übernommen');
});

test('Voranmeldung erstellt genau eine Akte ohne Bett und erlaubt spätere Aufnahme', async (t) => {
  const { base, directory } = await fixture(t, 'fictional-test-key');
  const post = (body, key = 'fictional-test-key') => request(base, '/api/prearrivals', { method: 'POST', body, key });
  assert.equal((await post({ externalId: 'case-1' }, 'wrong')).status, 401);
  assert.equal((await post({})).status, 400);
  assert.equal((await post({ externalId: 'age', estimatedAge: 'unbekannt' })).status, 400);

  const setup = await request(base, '/api/setup', {
    method: 'POST', body: { username: 'admin', displayName: 'Test', password: 'test-password-123' },
  });
  assert.equal(setup.status, 201);
  const cookie = setup.headers.get('set-cookie').split(';')[0];
  const payload = {
    externalId: 'case-1', unit: 'RTW 1', destination: 'Schockraum', diagnosis: 'Verdacht',
    medications: 'Medikament', incident: 'Sturz', assessment: { a: 'frei' }, vitals: { pulse: '88' },
  };
  const created = await post(payload);
  assert.equal(created.status, 201);
  assert.equal(created.body.duplicate, false);
  const retry = await post(payload);
  assert.equal(retry.status, 200);
  assert.equal(retry.body.duplicate, true);
  assert.equal(retry.body.patientId, created.body.patientId);
  assert.equal(retry.body.caseId, created.body.caseId);
  assert.equal(retry.body.missionId, created.body.missionId);
  assert.equal((await post({ ...payload, incident: 'anders' })).status, 409);

  const patients = await request(base, '/api/patients', { cookie });
  const prearrivals = await request(base, '/api/prearrivals', { cookie });
  assert.equal(patients.body.length, 1);
  assert.equal(prearrivals.body.length, 1);
  const patient = patients.body[0];
  assert.equal(patient.status, 'Voranmeldung');
  assert.match(patient.caseId, /^UKF-[A-F0-9]{8}$/);
  assert.equal(prearrivals.body[0].caseId, patient.caseId);
  assert.equal(patient.rescueMissions.length, 1);
  assert.equal(patient.rescueMissions[0].id, created.body.missionId);
  assert.equal(patient.codename, 'Unbekannter Patient');
  assert.equal(patient.estimatedAge, null);
  assert.equal(patient.roomId, '');
  assert.equal(patient.vitals.pulse, '88');
  assert.equal(patient.rescueProtocol.a, 'frei');
  assert.equal(patient.prearrivalDiagnosis, 'Verdacht');
  assert.equal(patient.prearrivalMedications, 'Medikament');
  assert.equal(patient.prearrivalId, prearrivals.body[0].id);
  assert.equal(prearrivals.body[0].diagnosis, 'Verdacht');
  assert.equal(prearrivals.body[0].medications, 'Medikament');
  const persisted = JSON.parse(await fs.readFile(path.join(directory, 'data', 'clinic.json'), 'utf8'));
  assert.equal(persisted.prearrivals[0].patientId, patient.id);
  assert.equal(persisted.patients[0].prearrivalId, prearrivals.body[0].id);

  const transfer = await request(base, `/api/patients/${patient.id}/actions`, {
    method: 'PATCH', cookie, body: { type: 'transfer', destinationCategory: 'Schockraum', roomId: '7', bedId: '7-1' },
  });
  assert.equal(transfer.status, 200);
  assert.equal(transfer.body.status, 'Stationär');
  assert.equal(transfer.body.bedId, '7-1');
  assert.equal(transfer.body.checklists.filter((checklist) => checklist.kind === 'admission').length, 1);
  assert.equal((await post(payload)).body.patientId, patient.id);
  assert.equal((await request(base, '/api/patients', { cookie })).body.length, 1);
  const second = await post({ externalId: 'case-2', firstName: 'Alex' });
  assert.equal(second.status, 201);
  const occupied = await request(base, `/api/patients/${second.body.patientId}/actions`, {
    method: 'PATCH', cookie, body: { type: 'transfer', destinationCategory: 'Schockraum', roomId: '7', bedId: '7-1' },
  });
  assert.equal(occupied.status, 409);
  const after = await request(base, '/api/patients', { cookie });
  assert.equal(after.body.find((item) => item.id === second.body.patientId).status, 'Voranmeldung');
});

test('Fallkoordination, Patientenchecklisten und Rettungseinsätze bleiben konsistent', async (t) => {
  const { base } = await fixture(t, 'fictional-test-key');
  const setup = await request(base, '/api/setup', {
    method: 'POST', body: { username: 'admin', displayName: 'Test', password: 'test-password-123' },
  });
  const cookie = setup.headers.get('set-cookie').split(';')[0];
  const prearrival = await request(base, '/api/prearrivals', {
    method: 'POST', key: 'fictional-test-key', body: { externalId: 'workflow-case', firstName: 'Test', lastName: 'Patient' },
  });
  const patientId = prearrival.body.patientId;
  assert.equal((await request(base, '/api/patients', { cookie })).body[0].checklists.length, 0);

  const transfer = await request(base, `/api/patients/${patientId}/actions`, {
    method: 'PATCH', cookie, body: { type: 'transfer', destinationCategory: 'Schockraum', roomId: '7', bedId: '7-1' },
  });
  assert.equal(transfer.status, 200);
  const admissionChecklist = transfer.body.checklists.find((checklist) => checklist.kind === 'admission');
  assert.ok(admissionChecklist);

  const invalidDate = await request(base, `/api/patients/${patientId}/coordination`, {
    method: 'PATCH', cookie, body: { responsibleName: 'Team', nextStep: 'Prüfung', dueAt: '2027-02-31T10:00' },
  });
  assert.equal(invalidDate.status, 400);
  const coordination = await request(base, `/api/patients/${patientId}/coordination`, {
    method: 'PATCH', cookie, body: { responsibleName: 'Team', nextStep: 'Übergabe prüfen', dueAt: '2027-03-01T10:00' },
  });
  assert.equal(coordination.status, 200);
  assert.equal(coordination.body.coordination.responsibleName, 'Team');
  assert.equal(coordination.body.coordination.nextStep, 'Übergabe prüfen');

  for (const item of admissionChecklist.items) {
    const updated = await request(base, `/api/patients/${patientId}/checklists/${admissionChecklist.id}/items/${item.id}`, {
      method: 'PATCH', cookie, body: { done: true },
    });
    assert.equal(updated.status, 200);
    if (item === admissionChecklist.items.at(-1)) {
      assert.equal(updated.body.checklists.find((checklist) => checklist.id === admissionChecklist.id).status, 'Erledigt');
    }
  }
  const discharge = await request(base, `/api/patients/${patientId}/checklists`, {
    method: 'POST', cookie, body: { kind: 'discharge' },
  });
  assert.equal(discharge.status, 201);
  assert.equal(discharge.body.checklists.find((checklist) => checklist.kind === 'discharge').status, 'Offen');
  assert.equal((await request(base, `/api/patients/${patientId}/checklists`, {
    method: 'POST', cookie, body: { kind: 'discharge' },
  })).status, 409);

  const vehicle = await request(base, '/api/rescue/vehicles', { method: 'POST', cookie, body: { type: 'RTW', label: 'RTW Test' } });
  assert.equal(vehicle.status, 201);
  const mission = await request(base, '/api/rescue/missions', {
    method: 'POST', cookie, body: { kind: 'Rettungsdienst', vehicleId: vehicle.body.id, patientId, crew: 'Team' },
  });
  assert.equal(mission.status, 201);
  assert.equal(mission.body.caseId, coordination.body.caseId);
  assert.equal((await request(base, `/api/rescue/vehicles/${vehicle.body.id}`, {
    method: 'PATCH', cookie, body: { status: 'Außer Dienst' },
  })).status, 409);
  const groundVehicle = await request(base, '/api/rescue/vehicles', { method: 'POST', cookie, body: { type: 'RTW', label: 'RTW Zweitfahrzeug' } });
  assert.equal((await request(base, '/api/rescue/missions', {
    method: 'POST', cookie, body: { kind: 'Luftrettung', vehicleId: groundVehicle.body.id },
  })).status, 400);
  assert.equal((await request(base, '/api/rescue/missions', {
    method: 'POST', cookie, body: { kind: 'Rettungsdienst', vehicleId: vehicle.body.id },
  })).status, 409);
  assert.equal((await request(base, `/api/rescue/missions/${mission.body.id}`, {
    method: 'PATCH', cookie, body: { status: 'Transport' },
  })).status, 409);

  let finalStatus;
  for (const status of ['Ausgerückt', 'Vor Ort', 'Transport', 'Übergeben', 'Abgeschlossen']) {
    const update = await request(base, `/api/rescue/missions/${mission.body.id}`, { method: 'PATCH', cookie, body: { status } });
    assert.equal(update.status, 200);
    finalStatus = update.body.status;
  }
  assert.equal(finalStatus, 'Abgeschlossen');
  const board = await request(base, '/api/rescue', { cookie });
  assert.equal(board.body.vehicles.find((item) => item.id === vehicle.body.id).status, 'Verfügbar');
  assert.equal(board.body.missions.find((item) => item.id === mission.body.id).caseId, coordination.body.caseId);

  const airVehicle = await request(base, '/api/rescue/vehicles', { method: 'POST', cookie, body: { type: 'RTH', label: 'RTH Test' } });
  const airMission = await request(base, '/api/rescue/missions', {
    method: 'POST', cookie, body: { kind: 'Luftrettung', vehicleId: airVehicle.body.id },
  });
  assert.equal(airMission.status, 201);
  assert.equal(airMission.body.kind, 'Luftrettung');
  assert.equal((await request(base, `/api/rescue/missions/${airMission.body.id}`, {
    method: 'PATCH', cookie, body: { status: 'Abgebrochen' },
  })).status, 200);
  const afterCancellation = await request(base, '/api/rescue', { cookie });
  assert.equal(afterCancellation.body.vehicles.find((item) => item.id === airVehicle.body.id).status, 'Verfügbar');
});

test('Manuelle Patientenaufnahme speichert xABCDE getrennt von Vitalwerten ohne Übergabeanhang', async (t) => {
  const { base } = await fixture(t);
  const setup = await request(base, '/api/setup', {
    method: 'POST', body: { username: 'admin', displayName: 'Test', password: 'test-password-123' },
  });
  assert.equal(setup.status, 201);
  const cookie = setup.headers.get('set-cookie').split(';')[0];

  const admission = await request(base, '/api/patients', {
    method: 'POST',
    cookie,
    body: {
      firstName: 'Test', lastName: 'Patient', admissionReason: 'Testaufnahme',
      roomId: '7', bedId: '7-1', destinationCategory: 'Schockraum',
      assessmentA: 'Patient intubiert', assessmentB: 'O₂ über Nasenbrille',
      pulse: '80', oxygen: '98', rescueHandOff: 'true', rescueUnit: 'RTW 1',
    },
  });
  assert.equal(admission.status, 201);
  assert.equal(admission.body.rescueProtocol.a, 'Patient intubiert');
  assert.equal(admission.body.rescueProtocol.b, 'O₂ über Nasenbrille');
  assert.equal(admission.body.vitals.pulse, '80');
  assert.equal(admission.body.vitals.oxygen, '98');
  assert.deepEqual(admission.body.rescueHandoff, { enabled: false });
});
