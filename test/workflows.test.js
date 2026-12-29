const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

async function fixture(t) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'ukf-workflow-test-'));
  await fs.mkdir(path.join(directory, 'public'));
  const source = await fs.readFile(path.join(__dirname, '..', 'server.js'), 'utf8');
  const serverPath = path.join(directory, 'server.js');
  await fs.writeFile(serverPath, source.replace("require('@neondatabase/serverless')", `require(${JSON.stringify(require.resolve('@neondatabase/serverless'))})`));
  await fs.copyFile(path.join(__dirname, '..', 'public', 'floorplans.json'), path.join(directory, 'public', 'floorplans.json'));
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
    let cookie = '';
    return async function request(route, method = 'GET', body) {
      const response = await fetch(`http://127.0.0.1:${server.address().port}${route}`, {
        method,
        headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const setCookie = response.headers.get('set-cookie');
      if (setCookie) cookie = setCookie.split(';')[0];
      return { status: response.status, body: await response.json() };
    };
  }
  const admin = newClient();
  assert.equal((await admin('/api/setup', 'POST', {
    username: 'admin', displayName: 'Klinikleitung', password: 'test-password-123',
  })).status, 201);
  return { admin, newClient, directory };
}

test('Arbeitsabläufe decken Berechtigungen, Zuweisungen, Übergaben, Checklisten, Dienstplan und Meldungen ab', async (t) => {
  const { admin, newClient, directory } = await fixture(t);
  assert.equal((await newClient()('/api/workflows')).status, 401);

  const staffResponse = await admin('/api/staff', 'POST', {
    name: 'Pflege Test', department: 'Pflegedienst', role: 'Pflegefachkraft',
  });
  assert.equal(staffResponse.status, 201);
  const userResponse = await admin('/api/users', 'POST', {
    username: 'pflege', displayName: 'Pflege Test', password: 'test-password-123',
  });
  assert.equal(userResponse.status, 201);
  assert.equal((await admin(`/api/staff/${staffResponse.body.id}/account`, 'PATCH', { userId: userResponse.body.id })).status, 200);
  const employee = newClient();
  assert.equal((await employee('/api/login', 'POST', { username: 'pflege', password: 'test-password-123' })).status, 200);

  const invalidAssignee = await admin('/api/workflows/tasks', 'POST', {
    title: 'Unmögliche Zuweisung', assignedStaffId: 'missing-staff',
  });
  assert.equal(invalidAssignee.status, 400);
  const invalidDeadline = await admin('/api/workflows/tasks', 'POST', {
    title: 'Ungültige Frist', dueAt: '2027-02-31T10:00',
  });
  assert.equal(invalidDeadline.status, 400);
  const taskResponse = await admin('/api/workflows/tasks', 'POST', {
    title: 'Rückruf planen', description: 'Organisatorischer Rückruf', assignedStaffId: staffResponse.body.id,
    priority: 'Hoch', dueAt: '2027-01-02T10:00',
  });
  assert.equal(taskResponse.status, 201);
  assert.equal(taskResponse.body.assignedName, 'Pflege Test');
  const employeeInbox = await employee('/api/workflows');
  assert.equal(employeeInbox.body.notifications.length, 1);
  const assignmentNotification = employeeInbox.body.notifications[0];
  assert.match(assignmentNotification.title, /Rückruf planen/);
  assert.equal((await admin(`/api/workflows/notifications/${assignmentNotification.id}`, 'PATCH', {})).status, 404);
  assert.equal((await employee(`/api/workflows/notifications/${assignmentNotification.id}`, 'PATCH', {})).status, 200);
  assert.equal((await admin(`/api/workflows/tasks/${taskResponse.body.id}`, 'PATCH', { status: 'Erledigt' })).status, 200);
  assert.equal((await admin(`/api/workflows/tasks/${taskResponse.body.id}`, 'PATCH', { status: 'falsch' })).status, 400);

  const handoffResponse = await admin('/api/workflows/handoffs', 'POST', {
    shift: 'Frühdienst', title: 'Offene Übergabepunkte', note: 'Rückruf an die nächste Schicht übergeben.',
  });
  assert.equal(handoffResponse.status, 201);
  assert.equal((await employee(`/api/workflows/handoffs/${handoffResponse.body.id}/acknowledge`, 'POST', {})).status, 200);
  await employee(`/api/workflows/handoffs/${handoffResponse.body.id}/acknowledge`, 'POST', {});

  const templateResponse = await admin('/api/workflows/checklist-templates', 'POST', {
    title: 'Übergabe-SOP', items: ['Aufgaben prüfen', 'Übergabe dokumentieren'],
  });
  assert.equal(templateResponse.status, 201);
  const checklistResponse = await employee('/api/workflows/checklists', 'POST', { templateId: templateResponse.body.id });
  assert.equal(checklistResponse.status, 201);
  assert.equal(checklistResponse.body.items.length, 2);
  const stepResponse = await employee(`/api/workflows/checklists/${checklistResponse.body.id}/items/${checklistResponse.body.items[0].id}`, 'PATCH', { done: true });
  assert.equal(stepResponse.status, 200);
  assert.equal(stepResponse.body.items[0].done, true);

  assert.equal((await admin('/api/workflows/shifts', 'POST', {
    date: '2027-02-31', period: 'Frühdienst', staffId: staffResponse.body.id,
  })).status, 400);
  assert.equal((await admin('/api/workflows/shifts', 'POST', {
    date: '2027-02-28ignored', period: 'Frühdienst', staffId: staffResponse.body.id,
  })).status, 400);
  const shiftResponse = await admin('/api/workflows/shifts', 'POST', {
    date: '2027-02-28', period: 'Frühdienst', staffId: staffResponse.body.id, role: 'Übergabe',
  });
  assert.equal(shiftResponse.status, 201);
  const finalWorkflows = await employee('/api/workflows');
  assert.equal(finalWorkflows.body.shifts[0].staffName, 'Pflege Test');
  assert.ok(finalWorkflows.body.notifications.some((item) => item.sourceType === 'shift'));
  assert.ok(finalWorkflows.body.activity.some((item) => item.type === 'Checkliste gestartet'));
  assert.equal(finalWorkflows.body.handoffs[0].acknowledgements.length, 1);

  const stored = JSON.parse(await fs.readFile(path.join(directory, 'data', 'clinic.json'), 'utf8'));
  assert.equal(stored.workflowTasks.length, 1);
  assert.equal(stored.workflowChecklistTemplates.length, 1);
  assert.equal(stored.workflowChecklists[0].items[0].done, true);
  assert.equal(stored.workflowShifts.length, 1);
});
