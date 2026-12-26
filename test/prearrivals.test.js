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

async function request(base, route, { method = 'GET', body, key, cookie } = {}) {
  const response = await fetch(`${base}${route}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(key ? { 'X-API-Key': key } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, headers: response.headers, body: await response.json() };
}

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
  assert.equal((await post({ ...payload, incident: 'anders' })).status, 409);

  const patients = await request(base, '/api/patients', { cookie });
  const prearrivals = await request(base, '/api/prearrivals', { cookie });
  assert.equal(patients.body.length, 1);
  assert.equal(prearrivals.body.length, 1);
  const patient = patients.body[0];
  assert.equal(patient.status, 'Voranmeldung');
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
