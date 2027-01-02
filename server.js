const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { AsyncLocalStorage } = require('node:async_hooks');
const { Pool } = require('@neondatabase/serverless');

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const DATA_FILE = path.join(DATA_DIR, 'clinic.json');
const FLOORPLAN_FILE = path.join(PUBLIC_DIR, 'floorplans.json');
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const SESSION_MAX_AGE = 12 * 60 * 60 * 1000;
const APPLICANT_SESSION_MAX_AGE = 30 * 24 * 60 * 60 * 1000;
const requestContext = new AsyncLocalStorage();
const departments = [
  'Klinikleitung',
  'Ärztlicher Dienst',
  'Pflegedienst',
  'Medizinisch-Technischer Dienst',
];
const applicationDepartments = [...departments, 'Luftrettung', 'Rettungsdienst'];
const departmentRoles = {
  'Klinikleitung': [
    'Klinikleitung',
    'Stellv. Klinikleitung',
    'Ärztlicher Direktor/-in',
    'Stellv. Ärztlicher Direktor/-in',
    'Pflegedirektor/-in',
    'Stellv. Pflegedirektor/-in',
  ],
  'Ärztlicher Dienst': [
    'Chefarzt/-in', 'Stellv. Chefarzt/-in', 'Oberarzt/-in', 'Facharzt/-in',
    'Assistenzarzt/-in', 'Medizinstudent/-in',
  ],
  'Pflegedienst': [
    'Pflegedienstleitung', 'Stationsleitung NS 1', 'Stationsleitung NS 2', 'Stationsleitung ITS 1',
    'Intensivpflegefachkraft', 'Pflegefachkraft', 'Pflegehelfer/-in', 'Pflegeauszubildende/-r',
  ],
  'Medizinisch-Technischer Dienst': [
    'Operationstechnische/-r Assistent/-in', 'Anästhesietechnische/-r Assist/-in',
    'Medizinische/-r Technolog/-in für Radiologie', 'Medizinische/-r Fachangestellte/-r',
  ],
};
const airRescueRoles = ['Leitung Luftrettung', 'TC-NVIS', 'TC-HEMS', 'Pilot', 'Flugnotarzt'];
const medicalSpecializations = [
  'Anästhesie', 'Intensivmedizin', 'Allgemeinchirurgie', 'Unfallchirurgie', 'Herzchirurgie',
  'Neurochirurgie', 'Kardiologie', 'Innere Medizin', 'Neurologie', 'Radiologie',
  'Palliativmedizin', 'Psychologie und Psychiatrie',
];
const requestManagementSpecialization = 'Psychologie und Psychiatrie';
const rescueVehicleTypes = ['RTW', 'NEF', 'KTW', 'RTH', 'ITH'];
const rescueMissionStatuses = ['Alarmiert', 'Ausgerückt', 'Vor Ort', 'Transport', 'Übergeben', 'Abgeschlossen', 'Abgebrochen'];
const patientChecklistDefinitions = Object.freeze({
  admission: {
    title: 'Aufnahme-Checkliste',
    items: ['Aufnahmegrund und Übergabe geprüft', 'Patientenklasse dokumentiert', 'Zielbereich und Bett zugewiesen', 'Zuständiges Behandlungsteam festgelegt'],
  },
  discharge: {
    title: 'Entlassungs-Checkliste',
    items: ['Entlassungsentscheidung dokumentiert', 'Entlassungsbrief erstellt', 'Freigabe durch behandelnden Arzt geprüft', 'Empfehlungen und Übergabe dokumentiert'],
  },
});
const specializationEligibleRoles = ['Chefarzt/-in', 'Stellv. Chefarzt/-in', 'Oberarzt/-in', 'Facharzt/-in'];
const discordChannels = Object.freeze({
  applications: '1586083689865936916',
  requests: '1586083731138158682',
  promotions: '1586083770283335843',
  appointments: '1586083799161241671',
  staffTransfers: '1586083908536107018',
  patientAdmissions: '1586085461107933394',
  prearrivals: '1586085494331154502',
  patientTransfers: '1586085601059279038',
  consults: '1586085626791469198',
  discharges: '1586085654067028100',
  surgeryPlanning: '1586085709637492946',
  operationReports: '1586085823135350804',
  anesthesiaReports: '1586085764041539594',
  icuTransfers: '1586085793191952456',
});
const legacyWebhookChannels = new Set(['applications', 'requests', 'prearrivals']);

let store;
let floorPlan;
let databasePool;
let initializationPromise;
let localPersistQueue = Promise.resolve();

function id() {
  return crypto.randomUUID();
}

function newCaseId() {
  let caseId;
  do {
    caseId = `UKF-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  } while (store.patients.some((patient) => patient.caseId === caseId)
    || store.rescueMissions.some((mission) => mission.caseId === caseId));
  return caseId;
}

function createPatientChecklist(kind, createdBy) {
  const definition = patientChecklistDefinitions[kind];
  return {
    id: id(), kind, title: definition.title, status: 'Offen',
    items: definition.items.map((label) => ({ id: id(), label, done: false })),
    createdBy, createdAt: new Date().toISOString(),
  };
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyPassword(password, salt, expected) {
  const actual = Buffer.from(hashPassword(password, salt).hash, 'hex');
  const target = Buffer.from(expected, 'hex');
  return actual.length === target.length && crypto.timingSafeEqual(actual, target);
}

function emptyStore() {
  return {
    users: [], applicantUsers: [], applicantSessions: [], applications: [], patients: [], staff: [],
    prearrivals: [], sessions: [], consultDetails: {}, workflowTasks: [], workflowHandoffs: [],
    workflowChecklistTemplates: [], workflowChecklists: [], workflowShifts: [], workflowNotifications: [], workflowActivity: [],
    rescueMissions: [], rescueVehicles: [],
  };
}

function ensureWorkflowStore() {
  let migrated = false;
  for (const key of ['workflowTasks', 'workflowHandoffs', 'workflowChecklistTemplates', 'workflowChecklists', 'workflowShifts', 'workflowNotifications', 'workflowActivity']) {
    if (!Array.isArray(store[key])) {
      store[key] = [];
      migrated = true;
    }
  }
  return migrated;
}

function ensureRescueStore() {
  let migrated = false;
  for (const key of ['rescueMissions', 'rescueVehicles']) {
    if (!Array.isArray(store[key])) {
      store[key] = [];
      migrated = true;
    }
  }
  return migrated;
}

async function ensureDatabase() {
  if (!process.env.DATABASE_URL) return false;
  if (!databasePool) databasePool = new Pool({ connectionString: process.env.DATABASE_URL });
  await databasePool.query(`
    CREATE TABLE IF NOT EXISTS portal_state (
      id SMALLINT PRIMARY KEY CHECK (id = 1),
      data JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await databasePool.query(
    'INSERT INTO portal_state (id, data) VALUES (1, $1::jsonb) ON CONFLICT (id) DO NOTHING',
    [JSON.stringify(emptyStore())],
  );
  return true;
}

async function persist() {
  const context = requestContext.getStore();
  if (context?.client) {
    await context.client.query(
      'UPDATE portal_state SET data = $1::jsonb, updated_at = NOW() WHERE id = 1',
      [JSON.stringify(store)],
    );
    return;
  }
  if (databasePool) {
    const client = await databasePool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT id FROM portal_state WHERE id = 1 FOR UPDATE');
      await client.query(
        'UPDATE portal_state SET data = $1::jsonb, updated_at = NOW() WHERE id = 1',
        [JSON.stringify(store)],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    return;
  }
  const temporaryFile = `${DATA_FILE}.${process.pid}.tmp`;
  const snapshot = JSON.stringify(store, null, 2);
  const write = async () => {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(temporaryFile, snapshot, { mode: 0o600 });
    await fs.rename(temporaryFile, DATA_FILE);
  };
  localPersistQueue = localPersistQueue.then(write, write);
  await localPersistQueue;
}

async function loadStore() {
  floorPlan = JSON.parse(await fs.readFile(FLOORPLAN_FILE, 'utf8'));
  if (await ensureDatabase()) {
    const result = await databasePool.query('SELECT data FROM portal_state WHERE id = 1');
    store = result.rows[0]?.data || emptyStore();
  } else {
    try {
      store = JSON.parse(await fs.readFile(DATA_FILE, 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      store = emptyStore();
      await persist();
    }
  }
  let migrated = false;
  if (ensureWorkflowStore()) migrated = true;
  if (ensureRescueStore()) migrated = true;
  if (!Array.isArray(store.prearrivals)) { store.prearrivals = []; migrated = true; }
  if (!Array.isArray(store.sessions)) { store.sessions = []; migrated = true; }
  if (!store.consultDetails || typeof store.consultDetails !== 'object' || Array.isArray(store.consultDetails)) {
    store.consultDetails = {};
    migrated = true;
  }
  const activeSessions = store.sessions.filter((session) => session.expiresAt > Date.now());
  if (activeSessions.length !== store.sessions.length) {
    store.sessions = activeSessions;
    migrated = true;
  }
  for (const person of store.staff || []) {
    if (typeof person.userId !== 'string') { person.userId = ''; migrated = true; }
  }
  if (!databasePool && migratePersonnelAccounts()) migrated = true;
  for (const patient of store.patients) {
    if (typeof patient.caseId !== 'string' || !patient.caseId) { patient.caseId = newCaseId(); migrated = true; }
    if (!Array.isArray(patient.rescueMissionIds)) { patient.rescueMissionIds = []; migrated = true; }
    if (!Array.isArray(patient.checklists)) { patient.checklists = []; migrated = true; }
    if (!patient.coordination || typeof patient.coordination !== 'object') {
      patient.coordination = { responsibleUserId: '', responsibleName: '', nextStep: '', dueAt: '' };
      migrated = true;
    }
    if (patient.status === 'Stationär' && !patient.checklists.some((checklist) => checklist.kind === 'admission')) {
      patient.checklists.push(createPatientChecklist('admission', 'Systemmigration'));
      migrated = true;
    }
    if (!['SKI', 'SKII', 'SKIII', 'SKIV'].includes(patient.triageCategory)) { patient.triageCategory = ''; migrated = true; }
    if (!Array.isArray(patient.vitalsHistory)) { patient.vitalsHistory = []; migrated = true; }
    if (!Array.isArray(patient.documents)) { patient.documents = []; migrated = true; }
    if (!Array.isArray(patient.diagnoses)) { patient.diagnoses = []; migrated = true; }
    if (!Array.isArray(patient.rescueMedications)) { patient.rescueMedications = []; migrated = true; }
    if (!patient.rescueProtocol || typeof patient.rescueProtocol !== 'object') { patient.rescueProtocol = {}; migrated = true; }
    for (const section of ['x', 'a', 'b', 'c', 'd', 'e']) {
      if (typeof patient.rescueProtocol[section] !== 'string') { patient.rescueProtocol[section] = ''; migrated = true; }
    }
    if (!patient.rescueHandoff || typeof patient.rescueHandoff !== 'object') { patient.rescueHandoff = { enabled: false }; migrated = true; }
  }
  for (const prearrival of store.prearrivals) {
    const patient = store.patients.find((item) => item.id === prearrival.patientId || item.prearrivalId === prearrival.id);
    if (patient && prearrival.caseId !== patient.caseId) { prearrival.caseId = patient.caseId; migrated = true; }
    const existingMission = store.rescueMissions.find((mission) => mission.prearrivalId === prearrival.id);
    if (!existingMission && patient) {
      const createdAt = prearrival.createdAt || new Date().toISOString();
      const mission = {
        id: id(), code: `RD-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
        kind: 'Rettungsdienst', caseId: patient.caseId, prearrivalId: prearrival.id, patientId: patient.id,
        vehicleId: '', vehicleLabel: prearrival.unit || 'Rettungsmittel unbekannt', crew: prearrival.sender || '',
        destination: prearrival.destination || '', status: 'Transport', createdBy: 'Rettungsdienst-Voranmeldung',
        createdAt, updatedAt: createdAt, timestamps: { Transport: createdAt },
        timeline: [{ status: 'Transport', by: 'Rettungsdienst-Voranmeldung', at: createdAt }],
      };
      store.rescueMissions.unshift(mission);
      if (!patient.rescueMissionIds.includes(mission.id)) patient.rescueMissionIds.push(mission.id);
      migrated = true;
    } else if (existingMission && patient) {
      if (existingMission.caseId !== patient.caseId) { existingMission.caseId = patient.caseId; migrated = true; }
      if (existingMission.patientId !== patient.id) { existingMission.patientId = patient.id; migrated = true; }
      if (!patient.rescueMissionIds.includes(existingMission.id)) { patient.rescueMissionIds.push(existingMission.id); migrated = true; }
    }
  }
  for (const mission of store.rescueMissions) {
    if (!mission.patientId) continue;
    const patient = store.patients.find((item) => item.id === mission.patientId);
    if (patient && mission.caseId !== patient.caseId) { mission.caseId = patient.caseId; migrated = true; }
    if (patient && !patient.rescueMissionIds.includes(mission.id)) { patient.rescueMissionIds.push(mission.id); migrated = true; }
  }
  if (migrated) await persist();
}

async function runWithDatabaseState(callback, response = null) {
  const client = await databasePool.connect();
  const context = { client, pendingResponse: null };
  try {
    await client.query('BEGIN');
    const result = await client.query('SELECT data FROM portal_state WHERE id = 1 FOR UPDATE');
    if (!result.rows[0]) {
      const error = new Error('Der Portal-Datensatz in der Datenbank fehlt.');
      error.statusCode = 500;
      throw error;
    }
    store = result.rows[0].data;
    await requestContext.run(context, async () => {
      if (ensureWorkflowStore()) await persist();
      if (ensureRescueStore()) await persist();
      if (migratePersonnelAccounts()) await persist();
      await pruneExpiredSessions();
      await archiveExpiredDocuments();
      await callback();
    });
    await client.query('COMMIT');
    if (response && context.pendingResponse) {
      response.writeHead(context.pendingResponse.status, context.pendingResponse.headers);
      response.end(context.pendingResponse.payload);
    }
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function pruneExpiredSessions() {
  const activeSessions = (store.sessions || []).filter((session) => session.expiresAt > Date.now());
  const activeApplicantSessions = (store.applicantSessions || []).filter((session) => session.expiresAt > Date.now());
  let changed = false;
  if (activeSessions.length !== (store.sessions || []).length) {
    store.sessions = activeSessions;
    changed = true;
  }
  if (activeApplicantSessions.length !== (store.applicantSessions || []).length) {
    store.applicantSessions = activeApplicantSessions;
    changed = true;
  }
  if (changed) await persist();
}

function addCalendarMonths(value, months) {
  const date = new Date(value);
  const day = date.getDate();
  date.setDate(1);
  date.setMonth(date.getMonth() + months);
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  date.setDate(Math.min(day, lastDay));
  return date;
}

async function archiveExpiredDocuments() {
  const now = Date.now();
  let changed = false;
  for (const patient of store.patients) {
    const retained = [];
    for (const document of patient.documents || []) {
      const createdAt = new Date(document.createdAt).getTime();
      if (!Number.isFinite(createdAt)) { retained.push(document); continue; }
      const archiveAt = createdAt + 14 * 24 * 60 * 60 * 1000;
      if (!document.archivedAt && now >= archiveAt) {
        document.statusBeforeArchive = document.status;
        document.status = 'Archiviert';
        document.archivedAt = new Date(archiveAt).toISOString();
        changed = true;
      }
      if (document.archivedAt && now >= addCalendarMonths(document.archivedAt, 4).getTime()) {
        patient.events?.unshift({ type: 'Dokument gelöscht', text: 'Aufbewahrungsfrist abgelaufen.', at: new Date().toISOString() });
        changed = true;
        continue;
      }
      retained.push(document);
    }
    patient.documents = retained;
  }
  if (changed) await persist();
}

function sendJson(response, status, value, headers = {}) {
  const responseHeaders = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  };
  const payload = JSON.stringify(value);
  const context = requestContext.getStore();
  if (context) {
    context.pendingResponse = { status, headers: responseHeaders, payload };
    return;
  }
  response.writeHead(status, responseHeaders);
  response.end(payload);
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    let body = '';
    request.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) {
        reject(new Error('Die Anfrage ist zu groß.'));
        request.destroy();
      }
    });
    request.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error('Ungültige JSON-Anfrage.'));
      }
    });
    request.on('error', reject);
  });
}

function staffProfileForUser(user) {
  if (!user) return null;
  return store.staff?.find((person) => person.userId === user.id) || null;
}

function migratePersonnelAccounts() {
  let migrated = false;
  for (const user of store.users || []) {
    if (user.role !== 'personal') continue;
    const profile = staffProfileForUser(user);
    if (profile) profile.personnelManagement = true;
    user.role = 'klinik';
    migrated = true;
  }
  return migrated;
}

function isAdmin(user) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  const profile = staffProfileForUser(user);
  return Boolean(profile?.status === 'Aktiv' && profile.department === 'Klinikleitung');
}

function canManagePersonnel(user) {
  if (isAdmin(user)) return true;
  const profile = staffProfileForUser(user);
  return Boolean(profile?.status === 'Aktiv' && profile.personnelManagement === true);
}

function staffSpecializations(person) {
  if (Array.isArray(person?.specializations)) return person.specializations;
  return person?.specialization ? [person.specialization] : [];
}

function submittedSpecializations(body) {
  const values = body.specializations !== undefined
    ? body.specializations
    : body.specialization === undefined || body.specialization === '' ? [] : [body.specialization];
  if (!Array.isArray(values) || values.some((value) => !medicalSpecializations.includes(value))) return null;
  return [...new Set(values)];
}

function publicUser(user) {
  const staffProfile = staffProfileForUser(user);
  const linkedProfile = store.staff?.find((person) => person.userId === user.id);
  const surgicalSpecializations = ['Allgemeinchirurgie', 'Unfallchirurgie', 'Herzchirurgie', 'Neurochirurgie'];
  const specializations = staffSpecializations(staffProfile);
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    role: isAdmin(user) ? 'admin' : user.role,
    isClinicAccount: user.role === 'klinik',
    specialization: specializations[0] || '',
    specializations,
    isSurgical: isAdmin(user) || specializations.some((specialization) => surgicalSpecializations.includes(specialization)),
    canManagePersonnel: canManagePersonnel(user),
    canManageRequests: canManageRequests(user),
    canManageConsults: canManageConsults(user),
    staffId: linkedProfile?.id || '',
    staffName: linkedProfile?.name || '',
  };
}

function safeApplication(application) {
  const { applicantAccessHash, ...safe } = application;
  return { ...safe, messages: safeMessages(application.messages) };
}

function safeMessages(messages) {
  return (messages || []).map((message) => {
    if (!message.attachment) return message;
    const { data, ...attachment } = message.attachment;
    return { ...message, attachment };
  });
}

function validateAttachment(file) {
  if (!file || typeof file.name !== 'string' || !file.name.trim() || file.name.length > 150
    || /[\/\\\x00-\x1f\x7f]/.test(file.name) || typeof file.data !== 'string'
    || file.data.length > Math.ceil(512 * 1024 / 3) * 4
    || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(file.data)) {
    return { error: 'Ungültiger Anhang oder Datei größer als 512 KB.' };
  }
  const bytes = Buffer.from(file.data, 'base64');
  const extension = path.extname(file.name).toLowerCase();
  const valid = (extension === '.pdf' && bytes.subarray(0, 5).toString() === '%PDF-')
    || (extension === '.png' && bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')))
    || ((extension === '.jpg' || extension === '.jpeg') && bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex')));
  if (!valid || !bytes.length || bytes.length > 512 * 1024 || bytes.toString('base64') !== file.data) {
    return { error: 'Bitte eine gültige PDF-, PNG- oder JPEG-Datei bis 512 KB auswählen.' };
  }
  return { attachment: { id: id(), name: file.name.trim(), size: bytes.length, data: file.data } };
}

function safeDocument(document) {
  if (!document.attachment) return document;
  const { data, ...attachment } = document.attachment;
  return { ...document, attachment };
}

function safePatient(patient) {
  return {
    ...patient,
    rescueMissions: store.rescueMissions.filter((mission) => mission.patientId === patient.id)
      .map((mission) => ({
        id: mission.id, code: mission.code, kind: mission.kind, caseId: mission.caseId,
        status: mission.status, vehicleLabel: mission.vehicleLabel, crew: mission.crew,
        destination: mission.destination, timestamps: mission.timestamps, timeline: mission.timeline,
        createdAt: mission.createdAt,
      })),
    ...(patient.documents ? { documents: patient.documents.map(safeDocument) } : {}),
    ...(patient.consults ? { consults: patient.consults.map((consult) => {
      const response = store.consultDetails[consult.id]?.response;
      return response ? { ...consult, response } : consult;
    }) } : {}),
  };
}

function applicantApplication(application) {
  return {
    id: application.id,
    submissionType: application.submissionType || 'Bewerbung',
    requestType: application.requestType || '',
    department: application.department || '',
    status: application.status,
    createdAt: application.createdAt,
    interviewAt: application.interviewAt || '',
    messages: safeMessages(application.messages),
  };
}

function applicantHasAccess(application, request) {
  const account = currentApplicant(request);
  if (account && !account.passwordChangeRequired && application.applicantUserId === account.id) return true;
  const supplied = request.headers.authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!supplied || !application.applicantAccessHash) return false;
  const actual = crypto.createHash('sha256').update(supplied).digest();
  const expected = Buffer.from(application.applicantAccessHash, 'hex');
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

function requestCookies(request) {
  return Object.fromEntries((request.headers.cookie || '').split(';').map((part) => {
    const separator = part.indexOf('=');
    return separator < 0 ? ['', ''] : [part.slice(0, separator).trim(), part.slice(separator + 1).trim()];
  }));
}

function currentUser(request) {
  const token = requestCookies(request).ukf_session;
  const session = token && store.sessions?.find((item) => item.token === token);
  if (!session || session.expiresAt <= Date.now()) return null;
  return store.users.find((user) => user.id === session.userId) || null;
}

function currentApplicant(request) {
  const token = requestCookies(request).ukf_applicant_session;
  if (!token) return null;
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const session = (store.applicantSessions || []).find((item) => item.tokenHash === tokenHash);
  if (!session || session.expiresAt <= Date.now()) return null;
  return (store.applicantUsers || []).find((account) => account.id === session.userId) || null;
}

function publicApplicant(account) {
  return { username: account.username, passwordChangeRequired: Boolean(account.passwordChangeRequired) };
}

function recordFailedApplicantLogin(account) {
  account.failedLogins = (account.failedLogins || 0) + 1;
  if (account.failedLogins >= 5) {
    account.lockedUntil = Date.now() + 15 * 60 * 1000;
    account.failedLogins = 0;
  }
}

function hasRole(user, roles) {
  return Boolean(user && ((roles.includes('admin') && isAdmin(user))
    || (roles.includes('personal') && canManagePersonnel(user))
    || (roles.includes('klinik') && user.role === 'klinik')));
}

function canManageRequests(user) {
  if (isAdmin(user)) return true;
  if (user?.role !== 'klinik') return false;
  const profile = staffProfileForUser(user);
  return Boolean(profile?.status === 'Aktiv'
    && profile.department === 'Ärztlicher Dienst'
    && staffSpecializations(profile).includes(requestManagementSpecialization));
}

function consultSpecializationsFor(user) {
  if (user?.role !== 'klinik') return [];
  const profile = staffProfileForUser(user);
  if (profile?.status !== 'Aktiv' || profile.department !== 'Ärztlicher Dienst'
    || !specializationEligibleRoles.includes(profile.role)) return [];
  return staffSpecializations(profile).filter((specialization) => medicalSpecializations.includes(specialization));
}

function canManageConsults(user) {
  return consultSpecializationsFor(user).length > 0;
}

function canManageSubmission(user, application) {
  if (!user || !application) return false;
  return application.submissionType === 'Antrag'
    ? canManageRequests(user)
    : hasRole(user, ['admin', 'personal']);
}

function canManageSurgeries(user) {
  if (!user) return false;
  if (isAdmin(user)) return true;
  const surgicalSpecializations = ['Allgemeinchirurgie', 'Unfallchirurgie', 'Herzchirurgie', 'Neurochirurgie'];
  return staffSpecializations(staffProfileForUser(user)).some((specialization) => surgicalSpecializations.includes(specialization));
}

function destinationCategoryForRoom(roomId) {
  const numericRoomId = Number(roomId);
  if (!Number.isInteger(numericRoomId)) return null;
  return Object.entries(floorPlan.destinationCategories || {}).find(([, roomIds]) => roomIds.includes(numericRoomId))?.[0] || null;
}

function roomForId(roomId) {
  return floorPlan.floors.flatMap((floor) => floor.rooms.map((room) => ({ floor, room })))
    .find(({ room }) => String(room[0]) === String(roomId));
}

function bedNumberForRoom(room, bedId) {
  const prefix = `${room[0]}-`;
  if (typeof bedId !== 'string' || !bedId.startsWith(prefix)) return null;
  const bedNumber = Number(bedId.slice(prefix.length));
  const capacity = Number(room[9] || 1);
  return Number.isInteger(bedNumber) && bedNumber >= 1 && bedNumber <= capacity ? bedNumber : null;
}

function bedIsOccupied(roomId, bedId, exceptPatientId = null) {
  return store.patients.some((patient) => patient.status === 'Stationär'
    && String(patient.roomId) === String(roomId)
    && patient.id !== exceptPatientId
    && String(patient.bedId || `${patient.roomId}-1`) === String(bedId));
}

function bedDisplayName(room, bedId) {
  const bedNumber = bedNumberForRoom(room, bedId);
  const capacity = Number(room[9] || 1);
  return capacity > 1 ? `${room[0]} · ${room[1]} · Bett ${bedNumber}/${capacity}` : `${room[0]} · ${room[1]}`;
}

function cookie(value, maxAge, name = 'ukf_session') {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${name}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure}`;
}

function discordText(value, maxLength = 1000) {
  return String(value || '').replace(/@/g, '@\u200b').replace(/\s+/g, ' ').trim().slice(0, maxLength) || 'Nicht angegeben';
}

async function notifyDiscord(channel, title, description) {
  const channelId = discordChannels[channel];
  if (!channelId) {
    console.error(`Discord-Benachrichtigung hat einen unbekannten Channel-Schlüssel: ${channel}.`);
    return;
  }
  const botToken = process.env.DISCORD_BOT_TOKEN;
  const legacyWebhook = process.env.DISCORD_WEBHOOK_URL;
  if (!botToken && !(legacyWebhook && legacyWebhookChannels.has(channel))) {
    console.error(`Discord-Benachrichtigung für ${channel} nicht gesendet: DISCORD_BOT_TOKEN fehlt.`);
    return;
  }

  const endpoint = botToken
    ? `https://discord.com/api/v10/channels/${channelId}/messages`
    : legacyWebhook;
  const headers = { 'Content-Type': 'application/json' };
  if (botToken) headers.Authorization = `Bot ${botToken}`;
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        embeds: [{
          title: discordText(title, 256),
          description: discordText(description, 1800),
          color: 0x2f7258,
          timestamp: new Date().toISOString(),
        }],
        allowed_mentions: { parse: [] },
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) console.error(`Discord-Benachrichtigung für ${channel} fehlgeschlagen (HTTP ${response.status}).`);
  } catch (error) {
    console.error(`Discord-Benachrichtigung für ${channel} fehlgeschlagen: ${error.message}`);
  }
}

function requiredText(value, label, maxLength = 500) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${label} ist erforderlich.`);
  return value.trim().slice(0, maxLength);
}

function workflowActivity(type, title, user) {
  store.workflowActivity.unshift({ id: id(), type, title, by: user.displayName, at: new Date().toISOString() });
  store.workflowActivity = store.workflowActivity.slice(0, 500);
}

function workflowNotification(userId, title, sourceType, sourceId) {
  if (!userId) return;
  store.workflowNotifications.unshift({
    id: id(), userId, title, sourceType, sourceId, createdAt: new Date().toISOString(), readAt: '',
  });
  store.workflowNotifications = store.workflowNotifications.slice(0, 2000);
}

function activeWorkflowStaff(staffId) {
  return store.staff.find((person) => person.id === staffId && person.status === 'Aktiv') || null;
}

function validWorkflowDate(value, label, allowEmpty = false) {
  if (allowEmpty && !value) return '';
  const dateTime = typeof value === 'string'
    ? /^(\d{4})-(\d{2})-(\d{2})(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?)?$/.exec(value)
    : null;
  if (!dateTime || !Number.isFinite(Date.parse(value))) throw new Error(`${label} ist ungültig.`);
  const calendarDate = new Date(`${dateTime[1]}-${dateTime[2]}-${dateTime[3]}T00:00:00Z`);
  if (calendarDate.toISOString().slice(0, 10) !== `${dateTime[1]}-${dateTime[2]}-${dateTime[3]}`) throw new Error(`${label} ist ungültig.`);
  return new Date(value).toISOString();
}

function recordVitals(patient, values, recordedBy, recordRepeat = false) {
  const previousVitals = patient.vitals || {};
  const nextVitals = Object.fromEntries(['bloodPressure', 'pulse', 'temperature', 'oxygen', 'bloodGlucose', 'etco2', 'respiratoryRate'].map((field) => {
    const submitted = String(values[field] ?? '').trim();
    return [field, submitted ? submitted.slice(0, 80) : String(previousVitals[field] || '')];
  }));
  const hasMeasurement = Object.values(nextVitals).some(Boolean);
  const previousMeasurement = patient.vitalsHistory?.[0]?.values;
  const changed = Object.keys(nextVitals).some((field) => nextVitals[field] !== String(patient.vitals?.[field] || ''));
  patient.vitals = nextVitals;
  patient.vitalsHistory ||= [];
  const hasSubmittedMeasurement = Object.keys(nextVitals).some((field) => String(values[field] ?? '').trim());
  if (hasMeasurement && (changed || !previousMeasurement || (recordRepeat && hasSubmittedMeasurement))) {
    patient.vitalsHistory.unshift({ id: id(), at: new Date().toISOString(), recordedBy, values: { ...nextVitals } });
  }
}

async function handleApi(request, response, url) {
  const method = request.method;
  const route = url.pathname;
  const user = currentUser(request);

  if (route === '/api/prearrivals' && method === 'OPTIONS') {
    return sendJson(response, 204, {}, {
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-API-Key, Authorization',
    });
  }

  if (route === '/api/setup' && method === 'GET') {
    return sendJson(response, 200, { setupNeeded: store.users.length === 0 });
  }

  if (route === '/api/setup' && method === 'POST') {
    if (store.users.length > 0) return sendJson(response, 409, { error: 'Die Ersteinrichtung ist bereits abgeschlossen.' });
    const body = await readBody(request);
    const username = requiredText(body.username, 'Benutzername', 40).toLowerCase();
    if (username.length < 3) return sendJson(response, 400, { error: 'Der Benutzername muss mindestens 3 Zeichen lang sein.' });
    if (typeof body.password !== 'string' || body.password.length < 12) {
      return sendJson(response, 400, { error: 'Das Passwort muss mindestens 12 Zeichen lang sein.' });
    }
    const credentials = hashPassword(body.password);
    const admin = {
      id: id(), username, displayName: requiredText(body.displayName, 'Anzeigename', 80), role: 'admin',
      ...credentials, createdAt: new Date().toISOString(),
    };
    store.users.push(admin);
    const expiresAt = Date.now() + SESSION_MAX_AGE;
    const token = crypto.randomBytes(32).toString('hex');
    store.sessions ||= [];
    store.sessions.push({ token, userId: admin.id, expiresAt });
    await persist();
    return sendJson(response, 201, { user: publicUser(admin) }, { 'Set-Cookie': cookie(token, SESSION_MAX_AGE / 1000) });
  }

  if (route === '/api/login' && method === 'POST') {
    const body = await readBody(request);
    const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    const account = store.users.find((entry) => entry.username === username);
    if (!account || typeof body.password !== 'string' || !verifyPassword(body.password, account.salt, account.hash)) {
      return sendJson(response, 401, { error: 'Benutzername oder Passwort ist falsch.' });
    }
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = Date.now() + SESSION_MAX_AGE;
    store.sessions ||= [];
    store.sessions.push({ token, userId: account.id, expiresAt });
    await persist();
    return sendJson(response, 200, { user: publicUser(account) }, { 'Set-Cookie': cookie(token, SESSION_MAX_AGE / 1000) });
  }

  if (route === '/api/logout' && method === 'POST') {
    const token = (request.headers.cookie || '').match(/(?:^|;\s*)ukf_session=([^;]+)/)?.[1];
    if (token) {
      store.sessions = (store.sessions || []).filter((session) => session.token !== token);
      await persist();
    }
    return sendJson(response, 200, { ok: true }, { 'Set-Cookie': cookie('', 0) });
  }

  if (route === '/api/session' && method === 'GET') {
    return sendJson(response, 200, { user: user ? publicUser(user) : null });
  }

  if (route === '/api/applicant/session' && method === 'GET') {
    const account = currentApplicant(request);
    return sendJson(response, 200, { user: account ? publicApplicant(account) : null });
  }

  if (['/api/applicant/register', '/api/applicant/login'].includes(route) && method === 'POST') {
    const body = await readBody(request);
    const username = typeof body?.username === 'string' ? body.username.trim().toLowerCase() : '';
    const password = body?.password;
    store.applicantUsers ||= [];
    let account = store.applicantUsers.find((entry) => entry.username === username);
    if (route.endsWith('/register')) {
      if (!/^[a-z0-9._-]{3,40}$/.test(username)) return sendJson(response, 400, { error: 'Der Benutzername muss 3 bis 40 Zeichen lang sein und darf nur Buchstaben, Zahlen, Punkt, Bindestrich und Unterstrich enthalten.' });
      if (typeof password !== 'string' || password.length < 12 || password.length > 128) return sendJson(response, 400, { error: 'Das Passwort muss 12 bis 128 Zeichen lang sein.' });
      if (account) return sendJson(response, 409, { error: 'Dieser Benutzername ist bereits vergeben.' });
      account = { id: id(), username, ...hashPassword(password), createdAt: new Date().toISOString() };
      store.applicantUsers.push(account);
    } else {
      if (account?.lockedUntil > Date.now()) return sendJson(response, 429, { error: 'Zu viele Anmeldeversuche. Bitte versuche es später erneut.' });
      if (!account || typeof password !== 'string' || password.length > 128 || !verifyPassword(password, account.salt, account.hash)) {
        if (account) {
          recordFailedApplicantLogin(account);
          await persist();
        }
        return sendJson(response, 401, { error: 'Benutzername oder Passwort ist falsch.' });
      }
      account.failedLogins = 0;
      account.lockedUntil = 0;
    }
    const token = crypto.randomBytes(32).toString('hex');
    store.applicantSessions ||= [];
    store.applicantSessions.push({ tokenHash: crypto.createHash('sha256').update(token).digest('hex'), userId: account.id, expiresAt: Date.now() + APPLICANT_SESSION_MAX_AGE });
    await persist();
    return sendJson(response, route.endsWith('/register') ? 201 : 200, { user: publicApplicant(account) }, { 'Set-Cookie': cookie(token, APPLICANT_SESSION_MAX_AGE / 1000, 'ukf_applicant_session') });
  }

  if (route === '/api/applicant/logout' && method === 'POST') {
    const token = requestCookies(request).ukf_applicant_session;
    if (token) {
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
      store.applicantSessions = (store.applicantSessions || []).filter((session) => session.tokenHash !== tokenHash);
      await persist();
    }
    return sendJson(response, 200, { ok: true }, { 'Set-Cookie': cookie('', 0, 'ukf_applicant_session') });
  }

  if (route === '/api/applicant/password' && method === 'POST') {
    const account = currentApplicant(request);
    if (!account) return sendJson(response, 401, { error: 'Bitte melde dich mit deinem öffentlichen Konto an.' });
    if (account.lockedUntil > Date.now()) return sendJson(response, 429, { error: 'Zu viele Anmeldeversuche. Bitte versuche es später erneut.' });
    const body = await readBody(request);
    if (typeof body?.currentPassword !== 'string' || body.currentPassword.length > 128 || !verifyPassword(body.currentPassword, account.salt, account.hash)) {
      recordFailedApplicantLogin(account);
      await persist();
      return sendJson(response, 400, { error: 'Das bisherige Passwort ist falsch.' });
    }
    if (typeof body.newPassword !== 'string' || body.newPassword.length < 12 || body.newPassword.length > 128 || body.newPassword === body.currentPassword) {
      return sendJson(response, 400, { error: 'Das neue Passwort muss 12 bis 128 Zeichen lang und vom bisherigen Passwort verschieden sein.' });
    }
    Object.assign(account, hashPassword(body.newPassword), { passwordChangeRequired: false, failedLogins: 0, lockedUntil: 0 });
    const token = requestCookies(request).ukf_applicant_session;
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    store.applicantSessions = (store.applicantSessions || []).filter((session) => session.userId !== account.id || session.tokenHash === tokenHash);
    await persist();
    return sendJson(response, 200, { user: publicApplicant(account) });
  }

  if (route === '/api/applicant/reset-password' && method === 'POST') {
    if (!isAdmin(user)) return sendJson(response, 403, { error: 'Nur die Administration darf öffentliche Konten zurücksetzen.' });
    const body = await readBody(request);
    if (body?.identityVerified !== true) return sendJson(response, 400, { error: 'Die Identität muss vor dem Zurücksetzen unabhängig geprüft werden.' });
    const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    const account = (store.applicantUsers || []).find((entry) => entry.username === username);
    if (!account) return sendJson(response, 404, { error: 'Öffentliches Konto nicht gefunden.' });
    if (typeof body.password !== 'string' || body.password.length < 12 || body.password.length > 128) return sendJson(response, 400, { error: 'Das vorläufige Passwort muss 12 bis 128 Zeichen lang sein.' });
    Object.assign(account, hashPassword(body.password), { passwordChangeRequired: true, failedLogins: 0, lockedUntil: 0, passwordResetAt: new Date().toISOString(), passwordResetBy: user.id });
    store.applicantSessions = (store.applicantSessions || []).filter((session) => session.userId !== account.id);
    await persist();
    return sendJson(response, 200, { ok: true });
  }

  if (route === '/api/applicant/applications' && method === 'GET') {
    const account = currentApplicant(request);
    if (!account || account.passwordChangeRequired) return sendJson(response, 401, { error: 'Bitte melde dich mit deinem öffentlichen Konto an und ändere gegebenenfalls dein Passwort.' });
    return sendJson(response, 200, store.applications.filter((application) => application.applicantUserId === account.id).map(applicantApplication));
  }

  if ((route === '/api/prearrivals' || route === '/api/prearrivals/status') && method === 'POST') {
    const apiKey = process.env.RETTUNGSDIENST_API_KEY;
    if (!apiKey || !apiKey.trim()) {
      return sendJson(response, 503, { error: 'Die Rettungsdienst-Schnittstelle ist nicht konfiguriert.' });
    }
    const suppliedKey = request.headers['x-api-key'] || request.headers.authorization?.replace(/^Bearer\s+/i, '');
    if (typeof suppliedKey !== 'string' || !crypto.timingSafeEqual(
      crypto.createHash('sha256').update(suppliedKey).digest(),
      crypto.createHash('sha256').update(apiKey).digest(),
    )) {
      return sendJson(response, 401, { error: 'Ungültiger API-Schlüssel.' }, { 'WWW-Authenticate': 'Bearer' });
    }
    const body = await readBody(request);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return sendJson(response, 400, { error: 'Ein JSON-Objekt ist erforderlich.' });
    if (typeof body.externalId !== 'string' || !body.externalId.trim() || body.externalId.trim().length > 160) {
      return sendJson(response, 400, { error: 'Eine eindeutige externalId mit höchstens 160 Zeichen ist erforderlich.' });
    }
    if (route === '/api/prearrivals/status') {
      const externalId = body.externalId.trim();
      if (!/^liora-[a-f0-9-]{36}$/i.test(externalId)) return sendJson(response, 400, { error: 'Ungültige Liora-Referenz.' });
      const entry = store.prearrivals.find((item) => item.externalId === externalId);
      if (!entry) return sendJson(response, 404, { error: 'Voranmeldung nicht gefunden.' });
      return sendJson(response, 200, { ok: true, id: entry.id, status: entry.status });
    }
    if (body.report !== undefined && (typeof body.report !== 'string' || body.report.length > 50000)) {
      return sendJson(response, 400, { error: 'Einsatzbericht darf höchstens 50.000 Zeichen enthalten.' });
    }
    if (body.estimatedAge !== undefined && body.estimatedAge !== null && body.estimatedAge !== '') {
      const age = Number(body.estimatedAge);
      if (!Number.isInteger(age) || age < 0 || age > 130) return sendJson(response, 400, { error: 'Das geschätzte Alter muss eine ganze Zahl zwischen 0 und 130 sein.' });
    }
    if (body.dobUnknown === true && body.dob) return sendJson(response, 400, { error: 'Geburtsdatum und dobUnknown dürfen nicht gleichzeitig angegeben werden.' });
    const externalId = body.externalId.trim();
    const firstName = String(body.firstName || '').trim().slice(0, 80);
    const lastName = String(body.lastName || '').trim().slice(0, 80);
    const codename = String(body.codename || '').trim().slice(0, 80) || (!firstName && !lastName ? 'Unbekannter Patient' : '');
    const prearrival = {
      id: id(),
      externalId,
      status: 'Neu',
      unit: String(body.unit || '').trim().slice(0, 160),
      sender: String(body.sender || '').trim().slice(0, 160),
      contact: String(body.contact || '').trim().slice(0, 160),
      arrivalTime: String(body.arrivalTime || '').trim().slice(0, 80),
      destination: String(body.destination || '').trim().slice(0, 160),
      firstName,
      lastName,
      codename,
      dob: String(body.dob || '').slice(0, 20),
      dobUnknown: body.dobUnknown === true || !body.dob,
      estimatedAge: body.estimatedAge === undefined || body.estimatedAge === null || body.estimatedAge === '' ? null : Number(body.estimatedAge),
      gender: String(body.gender || '').slice(0, 40),
      allergies: String(body.allergies || '').slice(0, 1000),
      diagnosis: String(body.diagnosis || '').slice(0, 1000),
      incident: String(body.incident || '').slice(0, 3000),
      interventions: String(body.interventions || '').slice(0, 3000),
      medications: String(body.medications || '').slice(0, 3000),
      assessment: {
        x: String(body.assessment?.x || '').slice(0, 2000),
        a: String(body.assessment?.a || '').slice(0, 2000),
        b: String(body.assessment?.b || '').slice(0, 2000),
        c: String(body.assessment?.c || '').slice(0, 2000),
        d: String(body.assessment?.d || '').slice(0, 2000),
        e: String(body.assessment?.e || '').slice(0, 2000),
      },
      vitals: {
        bloodPressure: String(body.vitals?.bloodPressure || '').slice(0, 80),
        pulse: String(body.vitals?.pulse || '').slice(0, 80),
        temperature: String(body.vitals?.temperature || '').slice(0, 80),
        oxygen: String(body.vitals?.oxygen || '').slice(0, 80),
        respiratoryRate: String(body.vitals?.respiratoryRate || '').slice(0, 80),
        bloodGlucose: String(body.vitals?.bloodGlucose || '').slice(0, 80),
        etco2: String(body.vitals?.etco2 || '').slice(0, 80),
      },
      note: String(body.note || '').slice(0, 3000),
      ...(body.report ? { report: body.report } : {}),
      createdAt: new Date().toISOString(),
    };
    const { id: ignoredId, status: ignoredStatus, createdAt: ignoredCreatedAt, ...submittedData } = prearrival;
    const payloadHash = crypto.createHash('sha256').update(JSON.stringify(submittedData)).digest('hex');
    const existing = store.prearrivals.find((item) => item.externalId === externalId);
    if (existing) {
      if (existing.payloadHash !== payloadHash) return sendJson(response, 409, { error: 'Diese externalId wurde bereits mit anderen Daten übermittelt. Änderungen müssen im Portal bearbeitet werden.' });
      return sendJson(response, 200, { ok: true, id: existing.id, patientId: existing.patientId, caseId: existing.caseId || '', missionId: existing.rescueMissionId || '', status: existing.status, duplicate: true });
    }
    prearrival.payloadHash = payloadHash;
    const caseId = newCaseId();
    prearrival.caseId = caseId;
    const patient = {
      id: id(), caseId, prearrivalId: prearrival.id,
      prearrivalDiagnosis: prearrival.diagnosis, prearrivalMedications: prearrival.medications,
      firstName, lastName, codename, dob: prearrival.dob, dobUnknown: prearrival.dobUnknown,
      estimatedAge: prearrival.estimatedAge, gender: prearrival.gender, allergies: prearrival.allergies,
      insurance: '', bloodType: '', emergencyName: '', emergencyPhone: '', emergencyRelation: '',
      admissionReason: prearrival.incident, station: '', floor: '', bed: '', bedId: '', roomId: '', destinationCategory: '',
      status: 'Voranmeldung', triageCategory: '', diagnoses: [], vitals: {}, vitalsHistory: [],
      rescueProtocol: { ...prearrival.assessment },
      rescueHandoff: {
        enabled: true, unit: prearrival.unit, team: prearrival.sender, arrival: prearrival.arrivalTime,
        incident: prearrival.incident, interventions: prearrival.interventions, note: prearrival.note,
      },
      rescueMissionIds: [], checklists: [],
      coordination: { responsibleUserId: '', responsibleName: '', nextStep: '', dueAt: '' },
      rescueMedications: [], consults: [], surgeries: [], documents: [],
      events: [{ type: 'Voranmeldung', text: 'Patientenakte aus Rettungsdienst-Voranmeldung erstellt; Bettzuweisung ausstehend.', at: prearrival.createdAt }],
      createdAt: prearrival.createdAt,
    };
    recordVitals(patient, prearrival.vitals, 'Rettungsdienst-Voranmeldung');
    prearrival.patientId = patient.id;
    const missionCreatedAt = new Date().toISOString();
    const mission = {
      id: id(), code: `RD-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      kind: 'Rettungsdienst', caseId, prearrivalId: prearrival.id, patientId: patient.id,
      vehicleId: '', vehicleLabel: prearrival.unit || 'Rettungsmittel unbekannt', crew: prearrival.sender || '',
      destination: prearrival.destination || '', status: 'Transport', createdBy: 'Rettungsdienst-Voranmeldung',
      createdAt: missionCreatedAt, updatedAt: missionCreatedAt, timestamps: { Transport: missionCreatedAt },
      timeline: [{ status: 'Transport', by: 'Rettungsdienst-Voranmeldung', at: missionCreatedAt }],
    };
    prearrival.rescueMissionId = mission.id;
    patient.rescueMissionIds.push(mission.id);
    patient.events.unshift({ type: 'Rettungsdienst-Einsatz verknüpft', text: `${mission.code} · ${caseId}`, at: missionCreatedAt });
    store.prearrivals.unshift(prearrival);
    store.patients.unshift(patient);
    store.rescueMissions.unshift(mission);
    await persist();
    void notifyDiscord(
      'prearrivals',
      'Neue Rettungsdienst-Voranmeldung',
      `Rettungsmittel: ${discordText(prearrival.unit)} · Zielbereich: ${discordText(prearrival.destination)} · Geplante Übergabe: ${discordText(prearrival.arrivalTime)}. Einsatz- und Patientendetails bleiben im geschützten Mitarbeiterportal.`,
    );
    return sendJson(response, 201, { ok: true, id: prearrival.id, patientId: patient.id, caseId, missionId: mission.id, status: prearrival.status, duplicate: false, message: 'Voranmeldung und Patientenakte wurden erstellt.' });
  }

  if (route === '/api/application-departments' && method === 'GET') {
    return sendJson(response, 200, store.openApplicationDepartments === undefined ? applicationDepartments : store.openApplicationDepartments);
  }

  if (route === '/api/application-departments' && method === 'PUT') {
    if (!canManagePersonnel(user)) return sendJson(response, 403, { error: 'Keine Berechtigung.' });
    const body = await readBody(request);
    if (!body || !Array.isArray(body.departments) || body.departments.some((department) => !applicationDepartments.includes(department)) ||
        new Set(body.departments).size !== body.departments.length) {
      return sendJson(response, 400, { error: 'Ungültige Auswahl der Bewerbungsbereiche.' });
    }
    store.openApplicationDepartments = applicationDepartments.filter((department) => body.departments.includes(department));
    await persist();
    return sendJson(response, 200, store.openApplicationDepartments);
  }

  if (route === '/api/applications' && method === 'POST') {
    const account = currentApplicant(request);
    if (!account || account.passwordChangeRequired) return sendJson(response, 401, { error: 'Bitte melde dich mit deinem öffentlichen Konto an und ändere gegebenenfalls dein Passwort.' });
    const body = await readBody(request);
    const submissionType = body.submissionType === 'Antrag' ? 'Antrag' : 'Bewerbung';
    const requestTypes = ['Beschwerde', 'Allgemeiner Antrag', 'Psychologisches Gutachten', 'Sonstiges Anliegen'];
    if (submissionType === 'Bewerbung' && !applicationDepartments.includes(body.department)) {
      return sendJson(response, 400, { error: 'Ungültiger gewünschter Bereich.' });
    }
    const openDepartments = store.openApplicationDepartments === undefined ? applicationDepartments : store.openApplicationDepartments;
    if (submissionType === 'Bewerbung' && !openDepartments.includes(body.department)) {
      return sendJson(response, 400, { error: 'Für diesen Bereich werden aktuell keine Bewerbungen angenommen. Bitte aktualisiere die Seite und wähle einen geöffneten Bereich.' });
    }
    if (submissionType === 'Antrag' && !requestTypes.includes(body.requestType)) {
      return sendJson(response, 400, { error: 'Ungültige Antragsart.' });
    }
    const application = {
      id: id(), firstName: requiredText(body.firstName, 'Vorname', 80),
      lastName: requiredText(body.lastName, 'Nachname', 80),
      submissionType,
      requestType: submissionType === 'Antrag' ? body.requestType : '',
      discord: String(body.discord || '').slice(0, 120), email: '',
      department: submissionType === 'Bewerbung' ? requiredText(body.department, 'Gewünschter Bereich', 100) : '',
      experience: String(body.experience || '').slice(0, 2000),
      motivation: requiredText(submissionType === 'Antrag' ? body.requestText : body.motivation, submissionType === 'Antrag' ? 'Anliegen' : 'Motivation', 4000),
      status: 'Eingegangen', internalNote: '', interviewAt: '', messages: [],
      applicantUserId: account.id,
      createdAt: new Date().toISOString(),
    };
    store.applications.unshift(application);
    await persist();
    const requestChannel = submissionType === 'Antrag' ? 'requests' : 'applications';
    const submissionTitle = submissionType === 'Antrag' ? 'Neuer Antrag eingegangen' : 'Neue Bewerbung eingegangen';
    const submissionSummary = submissionType === 'Antrag'
      ? `Antragsart: ${discordText(application.requestType)} · Vorgang: ${application.id.slice(0, 8)}`
      : `Bereich: ${discordText(application.department)} · Vorgang: ${application.id.slice(0, 8)}`;
    void notifyDiscord(requestChannel, submissionTitle, `${submissionSummary}. Bitte im Mitarbeiterportal prüfen.`);
    return sendJson(response, 201, {
      ok: true,
      id: application.id,
      message: submissionType === 'Antrag' ? 'Dein Antrag wurde an den zuständigen Fachdienst übermittelt.' : 'Deine Bewerbung ist bei der Personalverwaltung eingegangen.',
    });
  }

  const applicationMessagesMatch = route.match(/^\/api\/applications\/([^/]+)\/messages$/);
  if (applicationMessagesMatch && ['GET', 'POST'].includes(method)) {
    const application = store.applications.find((item) => item.id === applicationMessagesMatch[1]);
    if (!application) return sendJson(response, 404, { error: 'Vorgang nicht gefunden.' });
    const applicantAccess = applicantHasAccess(application, request);
    const staffAccess = canManageSubmission(user, application) && !(applicantAccess && request.headers['x-applicant-portal'] === '1');
    if (!staffAccess && !applicantAccess) {
      return sendJson(response, 401, { error: 'Der Zugangscode ist ungültig oder abgelaufen.' });
    }
    if (method === 'GET') {
      return sendJson(response, 200, staffAccess ? safeApplication(application) : applicantApplication(application));
    }
    const body = await readBody(request);
    let attachment;
    if (body.attachment !== undefined) {
      if (application.submissionType !== 'Antrag') return sendJson(response, 400, { error: 'Anhänge sind nur bei Anträgen verfügbar.' });
      const validated = validateAttachment(body.attachment);
      if (validated.error) return sendJson(response, 400, { error: validated.error });
      const attachments = (application.messages || []).filter((item) => item.attachment).map((item) => item.attachment);
      if (attachments.length >= 20 || attachments.reduce((sum, item) => sum + item.size, 0) + validated.attachment.size > 5 * 1024 * 1024) {
        return sendJson(response, 400, { error: 'Das Limit von 20 Dateien bzw. 5 MB pro Antrag ist erreicht.' });
      }
      attachment = validated.attachment;
    }
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    if ((!text && !attachment) || text.length > 2000) return sendJson(response, 400, { error: 'Bitte eine Nachricht oder einen Anhang eingeben (Nachricht maximal 2000 Zeichen).' });
    const message = {
      id: id(),
      author: staffAccess ? user.displayName : `${application.firstName} ${application.lastName}`,
      authorType: staffAccess ? 'staff' : 'applicant',
      text,
      ...(attachment ? { attachment } : {}),
      createdAt: new Date().toISOString(),
    };
    application.messages ||= [];
    application.messages.push(message);
    application.updatedAt = message.createdAt;
    await persist();
    return sendJson(response, 201, safeMessages([message])[0]);
  }

  const attachmentMatch = route.match(/^\/api\/applications\/([^/]+)\/attachments\/([^/]+)$/);
  if (attachmentMatch && method === 'GET') {
    const application = store.applications.find((item) => item.id === attachmentMatch[1]);
    if (!application || application.submissionType !== 'Antrag') return sendJson(response, 404, { error: 'Vorgang nicht gefunden.' });
    if (!canManageSubmission(user, application) && !applicantHasAccess(application, request)) {
      return sendJson(response, 401, { error: 'Der Zugangscode ist ungültig oder abgelaufen.' });
    }
    const attachment = (application.messages || []).find((message) => message.attachment?.id === attachmentMatch[2])?.attachment;
    if (!attachment) return sendJson(response, 404, { error: 'Anhang nicht gefunden.' });
    return sendJson(response, 200, attachment);
  }

  if (!user) return sendJson(response, 401, { error: 'Bitte melde dich zuerst an.' });

  if (route.startsWith('/api/workflows')) {
    if (!hasRole(user, ['admin', 'klinik'])) return sendJson(response, 403, { error: 'Keine Berechtigung.' });

    if (route === '/api/workflows' && method === 'GET') {
      const tasks = store.workflowTasks.map((task) => ({
        ...task,
        assignedName: activeWorkflowStaff(task.assignedStaffId)?.name || '',
      }));
      const shifts = store.workflowShifts.map((shift) => ({
        ...shift,
        staffName: activeWorkflowStaff(shift.staffId)?.name || 'Nicht mehr aktiv',
      }));
      return sendJson(response, 200, {
        tasks,
        handoffs: store.workflowHandoffs,
        checklistTemplates: store.workflowChecklistTemplates,
        checklists: store.workflowChecklists,
        shifts,
        staff: store.staff.filter((person) => person.status === 'Aktiv')
          .map(({ id: staffId, name, department, role }) => ({ id: staffId, name, department, role })),
        notifications: store.workflowNotifications.filter((item) => item.userId === user.id).slice(0, 100),
        activity: store.workflowActivity.slice(0, 100),
      });
    }

    if (route === '/api/workflows/tasks' && method === 'POST') {
      const body = await readBody(request);
      const assignedStaffId = body.assignedStaffId ? requiredText(body.assignedStaffId, 'Zuständigkeit', 80) : '';
      const assignee = assignedStaffId ? activeWorkflowStaff(assignedStaffId) : null;
      if (assignedStaffId && !assignee) return sendJson(response, 400, { error: 'Die zuständige Person ist nicht aktiv oder nicht vorhanden.' });
      const priority = body.priority || 'Mittel';
      if (!['Niedrig', 'Mittel', 'Hoch'].includes(priority)) return sendJson(response, 400, { error: 'Ungültige Priorität.' });
      const task = {
        id: id(), title: requiredText(body.title, 'Titel', 120), description: String(body.description || '').trim().slice(0, 2000),
        assignedStaffId, dueAt: validWorkflowDate(body.dueAt || '', 'Frist', true), priority, status: 'Offen',
        createdBy: user.displayName, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      };
      store.workflowTasks.unshift(task);
      workflowActivity('Aufgabe erstellt', task.title, user);
      if (assignee?.userId) workflowNotification(assignee.userId, `Neue Aufgabe: ${task.title}`, 'task', task.id);
      await persist();
      return sendJson(response, 201, { ...task, assignedName: assignee?.name || '' });
    }

    const taskMatch = route.match(/^\/api\/workflows\/tasks\/([^/]+)$/);
    if (taskMatch && method === 'PATCH') {
      const task = store.workflowTasks.find((item) => item.id === taskMatch[1]);
      if (!task) return sendJson(response, 404, { error: 'Aufgabe nicht gefunden.' });
      const body = await readBody(request);
      if (body.status !== undefined) {
        if (!['Offen', 'In Bearbeitung', 'Erledigt'].includes(body.status)) return sendJson(response, 400, { error: 'Ungültiger Aufgabenstatus.' });
        task.status = body.status;
      }
      if (body.assignedStaffId !== undefined) {
        const assignedStaffId = body.assignedStaffId ? requiredText(body.assignedStaffId, 'Zuständigkeit', 80) : '';
        const assignee = assignedStaffId ? activeWorkflowStaff(assignedStaffId) : null;
        if (assignedStaffId && !assignee) return sendJson(response, 400, { error: 'Die zuständige Person ist nicht aktiv oder nicht vorhanden.' });
        task.assignedStaffId = assignedStaffId;
        if (assignee?.userId) workflowNotification(assignee.userId, `Aufgabe zugewiesen: ${task.title}`, 'task', task.id);
      }
      if (body.dueAt !== undefined) task.dueAt = validWorkflowDate(body.dueAt || '', 'Frist', true);
      task.updatedAt = new Date().toISOString();
      workflowActivity('Aufgabe aktualisiert', task.title, user);
      await persist();
      return sendJson(response, 200, { ...task, assignedName: activeWorkflowStaff(task.assignedStaffId)?.name || '' });
    }

    if (route === '/api/workflows/handoffs' && method === 'POST') {
      const body = await readBody(request);
      const handoff = {
        id: id(), shift: requiredText(body.shift, 'Schicht', 80), title: requiredText(body.title, 'Titel', 120),
        note: requiredText(body.note, 'Übergabenotiz', 4000), createdBy: user.displayName, createdAt: new Date().toISOString(),
        acknowledgements: [],
      };
      store.workflowHandoffs.unshift(handoff);
      workflowActivity('Übergabe erstellt', `${handoff.shift}: ${handoff.title}`, user);
      for (const recipient of store.users) {
        if (recipient.id !== user.id) workflowNotification(recipient.id, `Neue Übergabe: ${handoff.title}`, 'handoff', handoff.id);
      }
      await persist();
      return sendJson(response, 201, handoff);
    }

    const handoffMatch = route.match(/^\/api\/workflows\/handoffs\/([^/]+)\/acknowledge$/);
    if (handoffMatch && method === 'POST') {
      const handoff = store.workflowHandoffs.find((item) => item.id === handoffMatch[1]);
      if (!handoff) return sendJson(response, 404, { error: 'Übergabe nicht gefunden.' });
      handoff.acknowledgements ||= [];
      if (!handoff.acknowledgements.some((entry) => entry.userId === user.id)) {
        handoff.acknowledgements.push({ userId: user.id, name: user.displayName, at: new Date().toISOString() });
        workflowActivity('Übergabe bestätigt', `${handoff.shift}: ${handoff.title}`, user);
        await persist();
      }
      return sendJson(response, 200, handoff);
    }

    if (route === '/api/workflows/checklist-templates' && method === 'POST') {
      const body = await readBody(request);
      if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 20) {
        return sendJson(response, 400, { error: 'Eine Checklisten-Vorlage benötigt 1 bis 20 Schritte.' });
      }
      const template = {
        id: id(), title: requiredText(body.title, 'Vorlagentitel', 120),
        items: body.items.map((item) => requiredText(item, 'Schritt', 160)),
        createdBy: user.displayName, createdAt: new Date().toISOString(),
      };
      store.workflowChecklistTemplates.unshift(template);
      workflowActivity('Checklisten-Vorlage erstellt', template.title, user);
      await persist();
      return sendJson(response, 201, template);
    }

    if (route === '/api/workflows/checklists' && method === 'POST') {
      const body = await readBody(request);
      const template = store.workflowChecklistTemplates.find((item) => item.id === body.templateId);
      if (!template) return sendJson(response, 404, { error: 'Checklisten-Vorlage nicht gefunden.' });
      const checklist = {
        id: id(), templateId: template.id, title: template.title,
        items: template.items.map((label) => ({ id: id(), label, done: false })),
        createdBy: user.displayName, createdAt: new Date().toISOString(),
      };
      store.workflowChecklists.unshift(checklist);
      workflowActivity('Checkliste gestartet', checklist.title, user);
      await persist();
      return sendJson(response, 201, checklist);
    }

    const checklistItemMatch = route.match(/^\/api\/workflows\/checklists\/([^/]+)\/items\/([^/]+)$/);
    if (checklistItemMatch && method === 'PATCH') {
      const checklist = store.workflowChecklists.find((item) => item.id === checklistItemMatch[1]);
      if (!checklist) return sendJson(response, 404, { error: 'Checkliste nicht gefunden.' });
      const item = checklist.items.find((entry) => entry.id === checklistItemMatch[2]);
      if (!item) return sendJson(response, 404, { error: 'Checklisten-Schritt nicht gefunden.' });
      const body = await readBody(request);
      if (typeof body.done !== 'boolean') return sendJson(response, 400, { error: 'Der Schrittstatus ist ungültig.' });
      item.done = body.done;
      item.updatedBy = user.displayName;
      item.updatedAt = new Date().toISOString();
      workflowActivity(body.done ? 'Checklisten-Schritt erledigt' : 'Checklisten-Schritt wieder geöffnet', checklist.title, user);
      await persist();
      return sendJson(response, 200, checklist);
    }

    if (route === '/api/workflows/shifts' && method === 'POST') {
      const body = await readBody(request);
      const date = typeof body.date === 'string' ? body.date.trim() : '';
      const parsedDate = new Date(`${date}T00:00:00Z`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) {
        return sendJson(response, 400, { error: 'Das Dienstplandatum ist ungültig.' });
      }
      if (!['Frühdienst', 'Spätdienst', 'Nachtdienst', 'Sonderdienst'].includes(body.period)) {
        return sendJson(response, 400, { error: 'Ungültiger Diensttyp.' });
      }
      const person = activeWorkflowStaff(requiredText(body.staffId, 'Mitarbeitende Person', 80));
      if (!person) return sendJson(response, 400, { error: 'Die eingeteilte Person ist nicht aktiv oder nicht vorhanden.' });
      const shift = {
        id: id(), date, period: body.period, department: person.department, role: String(body.role || '').trim().slice(0, 100),
        staffId: person.id, staffName: person.name, createdBy: user.displayName, createdAt: new Date().toISOString(),
      };
      store.workflowShifts.push(shift);
      workflowActivity('Dienst eingetragen', `${shift.date} · ${shift.period} · ${person.name}`, user);
      if (person.userId) workflowNotification(person.userId, `Neuer Diensteintrag: ${shift.date} · ${shift.period}`, 'shift', shift.id);
      await persist();
      return sendJson(response, 201, shift);
    }

    const notificationMatch = route.match(/^\/api\/workflows\/notifications\/([^/]+)$/);
    if (notificationMatch && method === 'PATCH') {
      const notification = store.workflowNotifications.find((item) => item.id === notificationMatch[1]);
      if (!notification || notification.userId !== user.id) return sendJson(response, 404, { error: 'Benachrichtigung nicht gefunden.' });
      notification.readAt ||= new Date().toISOString();
      await persist();
      return sendJson(response, 200, notification);
    }

    return sendJson(response, 404, { error: 'Workflow-Endpunkt nicht gefunden.' });
  }

  if (route === '/api/prearrival-alerts' && method === 'GET') {
    if (!hasRole(user, ['admin', 'klinik', 'personal'])) return sendJson(response, 403, { error: 'Keine Berechtigung.' });
    return sendJson(response, 200, store.prearrivals.map((item) => item.id));
  }

  if (route === '/api/prearrivals' && method === 'GET') {
    if (!hasRole(user, ['admin', 'klinik'])) return sendJson(response, 403, { error: 'Keine Berechtigung.' });
    return sendJson(response, 200, store.prearrivals);
  }

  const prearrivalMatch = route.match(/^\/api\/prearrivals\/([^/]+)$/);
  if (prearrivalMatch && method === 'PATCH') {
    if (!hasRole(user, ['admin', 'klinik'])) return sendJson(response, 403, { error: 'Keine Berechtigung.' });
    const prearrival = store.prearrivals.find((item) => item.id === prearrivalMatch[1]);
    if (!prearrival) return sendJson(response, 404, { error: 'Voranmeldung nicht gefunden.' });
    const body = await readBody(request);
    if (!['Neu', 'In Bearbeitung', 'Übernommen', 'Abgelehnt', 'Archiviert'].includes(body.status)) {
      return sendJson(response, 400, { error: 'Ungültiger Status.' });
    }
    if (body.status === 'Abgelehnt' && store.patients.find((patient) => patient.id === prearrival.patientId && patient.status !== 'Voranmeldung')) {
      return sendJson(response, 409, { error: 'Patient wurde bereits aufgenommen; Voranmeldung kann nicht abgelehnt werden.' });
    }
    prearrival.status = body.status;
    prearrival.updatedAt = new Date().toISOString();
    if (body.status === 'Übernommen') {
      const mission = store.rescueMissions.find((item) => item.prearrivalId === prearrival.id);
      if (mission && !['Abgeschlossen', 'Abgebrochen'].includes(mission.status)) {
        const now = new Date().toISOString();
        mission.status = 'Übergeben';
        mission.updatedAt = now;
        mission.timestamps ||= {};
        mission.timestamps.Übergeben = now;
        mission.timeline ||= [];
        mission.timeline.unshift({ status: 'Übergeben', by: user.displayName, at: now });
        const patient = store.patients.find((item) => item.id === mission.patientId);
        if (patient) {
          patient.events ||= [];
          patient.events.unshift({ type: 'Rettungsdienst-Übergabe bestätigt', text: `${mission.code} · ${mission.caseId}`, at: now });
        }
      }
    }
    await persist();
    return sendJson(response, 200, prearrival);
  }

  if (route === '/api/floorplan' && method === 'GET') {
    if (!hasRole(user, ['admin', 'klinik'])) return sendJson(response, 403, { error: 'Keine Berechtigung.' });
    return sendJson(response, 200, floorPlan);
  }

  if (route === '/api/applications' && method === 'GET') {
    if (!hasRole(user, ['admin', 'personal'])) return sendJson(response, 403, { error: 'Keine Berechtigung.' });
    return sendJson(response, 200, store.applications.filter((item) => item.submissionType !== 'Antrag').map(safeApplication));
  }

  if (route === '/api/requests' && method === 'GET') {
    if (!canManageRequests(user)) return sendJson(response, 403, { error: 'Keine Berechtigung.' });
    return sendJson(response, 200, store.applications.filter((item) => item.submissionType === 'Antrag').map(safeApplication));
  }

  if (route === '/api/consults' && method === 'GET') {
    const specialties = consultSpecializationsFor(user);
    if (!specialties.length) return sendJson(response, 403, { error: 'Nur aktive Ärzt:innen mit eingetragener Fachrichtung dürfen Konsile einsehen.' });
    const consults = store.patients.flatMap((patient) => (patient.consults || [])
      .filter((consult) => specialties.includes(consult.specialty))
      .map((consult) => {
        const details = store.consultDetails[consult.id] || {};
        return {
          ...consult,
          patientId: patient.id,
          patientName: patient.codename
            ? `Deckname: ${patient.codename}`
            : [patient.firstName, patient.lastName].filter(Boolean).join(' ') || 'Unbekannter Patient',
          patientStatus: patient.status,
          patientLocation: [patient.station, patient.floor, patient.bed].filter(Boolean).join(' · '),
          response: details.response || '',
          internalNote: details.internalNote || '',
          updatedBy: details.updatedBy || '',
          updatedAt: details.updatedAt || consult.updatedAt || '',
        };
      }));
    return sendJson(response, 200, consults);
  }

  const consultMatch = route.match(/^\/api\/consults\/([^/]+)\/([^/]+)$/);
  if (consultMatch && method === 'PATCH') {
    const specialties = consultSpecializationsFor(user);
    if (!specialties.length) return sendJson(response, 403, { error: 'Nur aktive Ärzt:innen mit eingetragener Fachrichtung dürfen Konsile bearbeiten.' });
    const patient = store.patients.find((item) => item.id === consultMatch[1]);
    if (!patient) return sendJson(response, 404, { error: 'Patient nicht gefunden.' });
    const consult = (patient.consults || []).find((item) => item.id === consultMatch[2]);
    if (!consult) return sendJson(response, 404, { error: 'Konsil nicht gefunden.' });
    if (!specialties.includes(consult.specialty)) return sendJson(response, 403, { error: 'Dieses Konsil gehört nicht zu deinen Fachrichtungen.' });
    const body = await readBody(request);
    const consultStatuses = ['Angefragt', 'Angenommen', 'In Bearbeitung', 'Abgeschlossen', 'Abgelehnt'];
    if (body.status !== undefined && !consultStatuses.includes(body.status)) {
      return sendJson(response, 400, { error: 'Ungültiger Konsilstatus.' });
    }
    if (body.response !== undefined && typeof body.response !== 'string') {
      return sendJson(response, 400, { error: 'Die ärztliche Rückmeldung muss Text sein.' });
    }
    if (body.internalNote !== undefined && typeof body.internalNote !== 'string') {
      return sendJson(response, 400, { error: 'Die interne Notiz muss Text sein.' });
    }
    const now = new Date().toISOString();
    if (body.status !== undefined) consult.status = body.status;
    consult.updatedAt = now;
    const details = store.consultDetails[consult.id] || {};
    if (body.response !== undefined) details.response = body.response.trim().slice(0, 4000);
    if (body.internalNote !== undefined) details.internalNote = body.internalNote.trim().slice(0, 2000);
    details.updatedAt = now;
    details.updatedBy = user.displayName;
    store.consultDetails[consult.id] = details;
    patient.events.unshift({
      type: 'Konsil bearbeitet',
      text: `${consult.specialty} · Status: ${consult.status} · ${user.displayName}`,
      at: now,
    });
    await persist();
    return sendJson(response, 200, {
      ...consult,
      patientId: patient.id,
      patientName: patient.codename
        ? `Deckname: ${patient.codename}`
        : [patient.firstName, patient.lastName].filter(Boolean).join(' ') || 'Unbekannter Patient',
      patientStatus: patient.status,
      patientLocation: [patient.station, patient.floor, patient.bed].filter(Boolean).join(' · '),
      response: details.response || '',
      internalNote: details.internalNote || '',
      updatedBy: details.updatedBy,
      updatedAt: details.updatedAt,
    });
  }

  const applicationMatch = route.match(/^\/api\/applications\/([^/]+)$/);
  if (applicationMatch && method === 'PATCH') {
    const body = await readBody(request);
    const application = store.applications.find((item) => item.id === applicationMatch[1]);
    if (!application) return sendJson(response, 404, { error: 'Vorgang nicht gefunden.' });
    if (!canManageSubmission(user, application)) return sendJson(response, 403, { error: 'Keine Berechtigung.' });
    if (!['Eingegangen', 'In Prüfung', 'Gespräch geplant', 'Angenommen', 'Abgelehnt'].includes(body.status)) {
      if (body.status !== undefined) return sendJson(response, 400, { error: 'Ungültiger Bewerbungsstatus.' });
    }
    const updatedApplication = { ...application };
    if (body.status) updatedApplication.status = body.status;
    updatedApplication.internalNote = typeof body.internalNote === 'string' ? body.internalNote.slice(0, 2000) : application.internalNote;
    const editableFields = { firstName: 80, lastName: 80, discord: 120, email: 160, department: 100, experience: 2000, motivation: 4000, interviewAt: 80 };
    for (const [field, maxLength] of Object.entries(editableFields)) {
      if (typeof body[field] === 'string') updatedApplication[field] = body[field].trim().slice(0, maxLength);
    }
    if (!updatedApplication.firstName || !updatedApplication.lastName || (updatedApplication.submissionType !== 'Antrag' && (!updatedApplication.department || !updatedApplication.motivation))) {
      return sendJson(response, 400, { error: 'Vor- und Nachname sowie alle Bewerbungspflichtfelder müssen ausgefüllt sein.' });
    }
    if (updatedApplication.submissionType !== 'Antrag' && !applicationDepartments.includes(updatedApplication.department)) {
      return sendJson(response, 400, { error: 'Ungültiger gewünschter Bereich.' });
    }
    updatedApplication.updatedAt = new Date().toISOString();
    Object.assign(application, updatedApplication);
    await persist();
    return sendJson(response, 200, safeApplication(application));
  }

  if (route === '/api/patients' && method === 'GET') {
    if (!hasRole(user, ['admin', 'klinik'])) return sendJson(response, 403, { error: 'Keine Berechtigung.' });
    return sendJson(response, 200, store.patients.map(safePatient));
  }

  if (route === '/api/rescue' && method === 'GET') {
    if (!hasRole(user, ['admin', 'klinik'])) return sendJson(response, 403, { error: 'Keine Berechtigung.' });
    return sendJson(response, 200, { missions: store.rescueMissions, vehicles: store.rescueVehicles });
  }

  if (route === '/api/rescue/vehicles' && method === 'POST') {
    if (!hasRole(user, ['admin', 'klinik'])) return sendJson(response, 403, { error: 'Keine Berechtigung.' });
    const body = await readBody(request);
    if (!rescueVehicleTypes.includes(body.type)) return sendJson(response, 400, { error: 'Ungültiger Rettungsmitteltyp.' });
    const label = requiredText(body.label, 'Funkrufname', 80);
    if (store.rescueVehicles.some((vehicle) => vehicle.label.toLowerCase() === label.toLowerCase())) {
      return sendJson(response, 409, { error: 'Dieser Funkrufname ist bereits vergeben.' });
    }
    const vehicle = { id: id(), type: body.type, label, status: 'Verfügbar', createdAt: new Date().toISOString() };
    store.rescueVehicles.unshift(vehicle);
    await persist();
    return sendJson(response, 201, vehicle);
  }

  const rescueVehicleMatch = route.match(/^\/api\/rescue\/vehicles\/([^/]+)$/);
  if (rescueVehicleMatch && method === 'PATCH') {
    if (!hasRole(user, ['admin', 'klinik'])) return sendJson(response, 403, { error: 'Keine Berechtigung.' });
    const vehicle = store.rescueVehicles.find((item) => item.id === rescueVehicleMatch[1]);
    if (!vehicle) return sendJson(response, 404, { error: 'Rettungsmittel nicht gefunden.' });
    if (vehicle.status === 'Einsatz') return sendJson(response, 409, { error: 'Im Einsatz gebundene Rettungsmittel können nicht geändert werden.' });
    const body = await readBody(request);
    if (body.status !== undefined) {
      if (!['Verfügbar', 'Außer Dienst'].includes(body.status)) return sendJson(response, 400, { error: 'Ungültiger Verfügbarkeitsstatus.' });
      vehicle.status = body.status;
    }
    if (body.label !== undefined) {
      const label = requiredText(body.label, 'Funkrufname', 80);
      if (store.rescueVehicles.some((item) => item.id !== vehicle.id && item.label.toLowerCase() === label.toLowerCase())) {
        return sendJson(response, 409, { error: 'Dieser Funkrufname ist bereits vergeben.' });
      }
      vehicle.label = label;
    }
    await persist();
    return sendJson(response, 200, vehicle);
  }

  if (route === '/api/rescue/missions' && method === 'POST') {
    if (!hasRole(user, ['admin', 'klinik'])) return sendJson(response, 403, { error: 'Keine Berechtigung.' });
    const body = await readBody(request);
    if (!['Rettungsdienst', 'Luftrettung'].includes(body.kind)) return sendJson(response, 400, { error: 'Ungültige Einsatzart.' });
    const vehicle = store.rescueVehicles.find((item) => item.id === body.vehicleId);
    if (!vehicle) return sendJson(response, 400, { error: 'Bitte ein registriertes Rettungsmittel auswählen.' });
    if (vehicle.status !== 'Verfügbar') return sendJson(response, 409, { error: 'Dieses Rettungsmittel ist nicht verfügbar.' });
    const suitableTypes = body.kind === 'Luftrettung' ? ['RTH', 'ITH'] : ['RTW', 'NEF', 'KTW'];
    if (!suitableTypes.includes(vehicle.type)) return sendJson(response, 400, { error: 'Rettungsmitteltyp passt nicht zur Einsatzart.' });
    const patient = body.patientId ? store.patients.find((item) => item.id === body.patientId) : null;
    if (body.patientId && !patient) return sendJson(response, 404, { error: 'Verknüpfte Patientenakte nicht gefunden.' });
    const now = new Date().toISOString();
    const mission = {
      id: id(), code: `${body.kind === 'Luftrettung' ? 'LR' : 'RD'}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      kind: body.kind, caseId: patient?.caseId || newCaseId(), patientId: patient?.id || '',
      vehicleId: vehicle.id, vehicleLabel: vehicle.label,
      crew: String(body.crew || '').trim().slice(0, 200),
      destination: String(body.destination || '').trim().slice(0, 160),
      status: 'Alarmiert', createdBy: user.displayName, createdAt: now, updatedAt: now,
      timestamps: { Alarmiert: now }, timeline: [{ status: 'Alarmiert', by: user.displayName, at: now }],
    };
    vehicle.status = 'Einsatz';
    mission.vehicleStatus = vehicle.status;
    if (patient) {
      patient.rescueMissionIds ||= [];
      patient.rescueMissionIds.push(mission.id);
      patient.events ||= [];
      patient.events.unshift({ type: 'Rettungseinsatz verknüpft', text: `${mission.code} · ${mission.caseId}`, at: now });
    }
    store.rescueMissions.unshift(mission);
    await persist();
    return sendJson(response, 201, mission);
  }

  const rescueMissionMatch = route.match(/^\/api\/rescue\/missions\/([^/]+)$/);
  if (rescueMissionMatch && method === 'PATCH') {
    if (!hasRole(user, ['admin', 'klinik'])) return sendJson(response, 403, { error: 'Keine Berechtigung.' });
    const mission = store.rescueMissions.find((item) => item.id === rescueMissionMatch[1]);
    if (!mission) return sendJson(response, 404, { error: 'Einsatz nicht gefunden.' });
    const body = await readBody(request);
    if (!rescueMissionStatuses.includes(body.status)) return sendJson(response, 400, { error: 'Ungültiger Einsatzstatus.' });
    const currentIndex = rescueMissionStatuses.indexOf(mission.status);
    const nextIndex = rescueMissionStatuses.indexOf(body.status);
    const canCancel = body.status === 'Abgebrochen' && !['Abgeschlossen', 'Abgebrochen'].includes(mission.status);
    if (!canCancel && nextIndex !== currentIndex + 1) return sendJson(response, 409, { error: 'Der Einsatzstatus kann nur schrittweise fortgeschrieben werden.' });
    const now = new Date().toISOString();
    mission.status = body.status;
    mission.updatedAt = now;
    mission.timestamps ||= {};
    mission.timestamps[body.status] = now;
    mission.timeline ||= [];
    mission.timeline.unshift({ status: body.status, by: user.displayName, at: now });
    if (body.status === 'Abgeschlossen' || body.status === 'Abgebrochen') {
      const vehicle = store.rescueVehicles.find((item) => item.id === mission.vehicleId);
      if (vehicle?.status === 'Einsatz') vehicle.status = 'Verfügbar';
    }
    if (body.status === 'Übergeben' && mission.prearrivalId) {
      const prearrival = store.prearrivals.find((item) => item.id === mission.prearrivalId);
      if (prearrival && !['Abgelehnt', 'Archiviert'].includes(prearrival.status)) {
        prearrival.status = 'Übernommen';
        prearrival.updatedAt = now;
      }
    }
    if (mission.patientId) {
      const patient = store.patients.find((item) => item.id === mission.patientId);
      if (patient) {
        patient.events ||= [];
        patient.events.unshift({ type: 'Rettungseinsatz aktualisiert', text: `${mission.code} · ${body.status}`, at: now });
      }
    }
    await persist();
    return sendJson(response, 200, mission);
  }

  if (route === '/api/patients' && method === 'POST') {
    if (!hasRole(user, ['admin', 'klinik'])) return sendJson(response, 403, { error: 'Keine Berechtigung.' });
    const body = await readBody(request);
    const admissionKey = String(body.admissionKey || '').trim().slice(0, 100);
    if (admissionKey) {
      const existing = store.patients.find((patient) => patient.admissionKey === admissionKey);
      if (existing) return sendJson(response, 201, safePatient(existing));
    }
    let personId = '';
    if (body.previousPatientId) {
      const previous = store.patients.find((patient) => patient.id === body.previousPatientId);
      if (!previous) return sendJson(response, 404, { error: 'Die ausgewählte Patientenakte wurde nicht gefunden.' });
      if (previous.status !== 'Entlassen') return sendJson(response, 409, { error: 'Nur entlassene Patienten können erneut aufgenommen werden.' });
      personId = previous.personId || previous.id;
      if (store.patients.some((patient) => (patient.personId || patient.id) === personId && patient.status !== 'Entlassen')) {
        return sendJson(response, 409, { error: 'Für diese Person besteht bereits ein offener Fall. Bitte die Patientenliste aktualisieren.' });
      }
    }
    const firstName = String(body.firstName || '').trim();
    const lastName = String(body.lastName || '').trim();
    const codenameMap = { 'Männlich': 'John Doe', 'Weiblich': 'Jane Doe', 'Divers': 'Alex Doe', 'Keine Angabe': 'Unbekannter Patient' };
    const codename = body.codenameUse === 'true'
      ? (String(body.codename || '').trim() || codenameMap[String(body.gender || '')] || 'Unbekannter Patient')
      : String(body.codename || '').trim();
    const dobUnknown = body.dobUnknown === 'true';
    const estimatedAge = dobUnknown ? Math.max(0, Math.min(130, Number.parseInt(body.estimatedAge || '0', 10) || 0)) : null;
    if (dobUnknown && !estimatedAge) return sendJson(response, 400, { error: 'Bitte ein ungefähres Alter in Jahren angeben.' });
    if (!firstName && !lastName && !codename) return sendJson(response, 400, { error: 'Bitte einen Namen oder einen Decknamen angeben.' });
    const destinationCategory = destinationCategoryForRoom(body.roomId);
    const initialRoom = roomForId(body.roomId);
    if (!initialRoom || !initialRoom.room[7] || destinationCategory !== body.destinationCategory) return sendJson(response, 400, { error: 'Bitte einen freien Raum aus dem gewählten Zielbereich auswählen.' });
    if (!bedNumberForRoom(initialRoom.room, body.bedId)) return sendJson(response, 400, { error: 'Bitte einen gültigen Bettplatz auswählen.' });
    if (bedIsOccupied(body.roomId, body.bedId)) return sendJson(response, 409, { error: 'Dieser Bettplatz ist bereits belegt.' });
    if (body.triageCategory && !['SKI', 'SKII', 'SKIII', 'SKIV'].includes(body.triageCategory)) return sendJson(response, 400, { error: 'Ungültige Patientenklasse.' });
    const admissionReason = String(body.admissionReason || '').trim().slice(0, 4000);
    const initialDiagnosis = String(body.initialDiagnosis || '').trim()
      ? { id: id(), classification: 'Verdachtsdiagnose', name: requiredText(body.initialDiagnosis, 'Verdachtsdiagnose', 300), justification: requiredText(body.initialDiagnosisJustification, 'Begründung der Verdachtsdiagnose', 2000), status: 'Offen', at: new Date().toISOString(), by: user.displayName }
      : null;
    const events = [{ type: 'Aufnahme', text: admissionReason || `Aufgenommen durch ${user.displayName}`, at: new Date().toISOString() }];
    if (initialDiagnosis) events.unshift({ type: 'Verdachtsdiagnose aufgenommen', text: `${initialDiagnosis.name} · ${initialDiagnosis.justification}`, at: initialDiagnosis.at });
    const patient = {
      id: id(), caseId: newCaseId(), firstName: firstName.slice(0, 80), lastName: lastName.slice(0, 80), codename: codename.slice(0, 80),
      admissionKey, ...(personId ? { personId } : {}),
      dob: dobUnknown ? '' : String(body.dob || ''), dobUnknown, estimatedAge, gender: String(body.gender || ''), insurance: String(body.insurance || ''),
      bloodType: String(body.bloodType || ''), allergies: String(body.allergies || ''),
      admissionReason,
      emergencyName: String(body.emergencyName || ''), emergencyPhone: String(body.emergencyPhone || ''),
      emergencyRelation: String(body.emergencyRelation || ''),
      station: destinationCategory, floor: initialRoom.floor.shortName,
      bed: bedDisplayName(initialRoom.room, body.bedId), bedId: String(body.bedId),
      roomId: String(body.roomId), destinationCategory, status: 'Stationär', diagnoses: initialDiagnosis ? [initialDiagnosis] : [],
      triageCategory: ['SKI', 'SKII', 'SKIII', 'SKIV'].includes(body.triageCategory) ? body.triageCategory : '',
      vitals: {}, vitalsHistory: [],
      rescueProtocol: Object.fromEntries(['x', 'a', 'b', 'c', 'd', 'e'].map((section) => [section, String(body[`assessment${section.toUpperCase()}`] || '').slice(0, 2000)])),
      rescueHandoff: { enabled: false },
      rescueMissionIds: [], coordination: { responsibleUserId: '', responsibleName: '', nextStep: '', dueAt: '' },
      checklists: [createPatientChecklist('admission', user.displayName)],
      rescueMedications: [], consults: [], surgeries: [], events,
      createdAt: new Date().toISOString(),
    };
    recordVitals(patient, {
      bloodPressure: body.bloodPressure, pulse: body.pulse, temperature: body.temperature, oxygen: body.oxygen,
      bloodGlucose: body.bloodGlucose, etco2: body.etco2, respiratoryRate: body.respiratoryRate,
    }, user.displayName);
    store.patients.unshift(patient);
    await persist();
    void notifyDiscord(
      'patientAdmissions',
      'Neue Patientenaufnahme',
      `Zielbereich: ${discordText(patient.destinationCategory)} · Status: ${discordText(patient.status)}. Identifizierende und medizinische Details bleiben in der geschützten Patientenakte.`,
    );
    return sendJson(response, 201, safePatient(patient));
  }

  if (route === '/api/doctors' && method === 'GET') {
    if (!hasRole(user, ['admin', 'klinik'])) return sendJson(response, 403, { error: 'Keine Berechtigung.' });
    return sendJson(response, 200, store.users.filter((account) => account.role === 'klinik').map(publicUser));
  }

  const patientCoordinationMatch = route.match(/^\/api\/patients\/([^/]+)\/coordination$/);
  if (patientCoordinationMatch && method === 'PATCH') {
    if (!hasRole(user, ['admin', 'klinik'])) return sendJson(response, 403, { error: 'Keine Berechtigung.' });
    const patient = store.patients.find((item) => item.id === patientCoordinationMatch[1]);
    if (!patient) return sendJson(response, 404, { error: 'Patient nicht gefunden.' });
    const body = await readBody(request);
    const dueAt = validWorkflowDate(body.dueAt || '', 'Frist', true);
    patient.coordination = {
      responsibleUserId: '',
      responsibleName: String(body.responsibleName || '').trim().slice(0, 120),
      nextStep: String(body.nextStep || '').trim().slice(0, 500),
      dueAt,
      updatedBy: user.displayName,
      updatedAt: new Date().toISOString(),
    };
    patient.events ||= [];
    patient.events.unshift({ type: 'Fallkoordination aktualisiert', text: patient.caseId, at: patient.coordination.updatedAt });
    await persist();
    return sendJson(response, 200, safePatient(patient));
  }

  const patientChecklistCreateMatch = route.match(/^\/api\/patients\/([^/]+)\/checklists$/);
  if (patientChecklistCreateMatch && method === 'POST') {
    if (!hasRole(user, ['admin', 'klinik'])) return sendJson(response, 403, { error: 'Keine Berechtigung.' });
    const patient = store.patients.find((item) => item.id === patientChecklistCreateMatch[1]);
    if (!patient) return sendJson(response, 404, { error: 'Patient nicht gefunden.' });
    const body = await readBody(request);
    if (body.kind !== 'discharge') return sendJson(response, 400, { error: 'Unbekannter Checklisten-Typ.' });
    if (patient.status !== 'Stationär') return sendJson(response, 409, { error: 'Eine Entlassungs-Checkliste ist nur bei stationären Patienten verfügbar.' });
    patient.checklists ||= [];
    if (patient.checklists.some((checklist) => checklist.kind === 'discharge' && checklist.status !== 'Erledigt')) {
      return sendJson(response, 409, { error: 'Es gibt bereits eine offene Entlassungs-Checkliste.' });
    }
    const checklist = createPatientChecklist('discharge', user.displayName);
    patient.checklists.unshift(checklist);
    patient.events ||= [];
    patient.events.unshift({ type: 'Entlassungs-Checkliste gestartet', text: patient.caseId, at: checklist.createdAt });
    await persist();
    return sendJson(response, 201, safePatient(patient));
  }

  const patientChecklistItemMatch = route.match(/^\/api\/patients\/([^/]+)\/checklists\/([^/]+)\/items\/([^/]+)$/);
  if (patientChecklistItemMatch && method === 'PATCH') {
    if (!hasRole(user, ['admin', 'klinik'])) return sendJson(response, 403, { error: 'Keine Berechtigung.' });
    const patient = store.patients.find((item) => item.id === patientChecklistItemMatch[1]);
    if (!patient) return sendJson(response, 404, { error: 'Patient nicht gefunden.' });
    const checklist = patient.checklists?.find((item) => item.id === patientChecklistItemMatch[2]);
    if (!checklist) return sendJson(response, 404, { error: 'Checkliste nicht gefunden.' });
    const checklistItem = checklist.items.find((item) => item.id === patientChecklistItemMatch[3]);
    if (!checklistItem) return sendJson(response, 404, { error: 'Checklistenpunkt nicht gefunden.' });
    const body = await readBody(request);
    if (typeof body.done !== 'boolean') return sendJson(response, 400, { error: 'Der Checklistenstatus muss als erledigt oder offen übermittelt werden.' });
    checklistItem.done = body.done;
    checklistItem.completedBy = body.done ? user.displayName : '';
    checklistItem.completedAt = body.done ? new Date().toISOString() : '';
    checklist.status = checklist.items.every((item) => item.done) ? 'Erledigt' : 'Offen';
    checklist.updatedAt = new Date().toISOString();
    checklist.updatedBy = user.displayName;
    await persist();
    return sendJson(response, 200, safePatient(patient));
  }

  const documentsRoute = route.match(/^\/api\/patients\/([^/]+)\/documents(?:\/([^/]+)(?:\/(approve|file))?)?$/);
  if (documentsRoute) {
    if (!hasRole(user, ['admin', 'klinik'])) return sendJson(response, 403, { error: 'Keine Berechtigung.' });
    const patient = store.patients.find((item) => item.id === documentsRoute[1]);
    if (!patient) return sendJson(response, 404, { error: 'Patient nicht gefunden.' });
    patient.documents ||= [];
    if (method === 'GET' && !documentsRoute[2]) return sendJson(response, 200, patient.documents.map(safeDocument));
    if (method === 'POST' && !documentsRoute[2]) {
      const body = await readBody(request);
      if (!['Arztbrief', 'Entlassungsbrief', 'OP-Bericht', 'Upload'].includes(body.type)) return sendJson(response, 400, { error: 'Unbekannter Dokumenttyp.' });
      const now = new Date().toISOString();
      if (body.type === 'Upload') {
        const validated = validateAttachment(body.attachment);
        if (validated.error) return sendJson(response, 400, { error: validated.error });
        const attachments = patient.documents.filter((item) => item.attachment).map((item) => item.attachment);
        if (attachments.length >= 20 || attachments.reduce((sum, item) => sum + item.size, 0) + validated.attachment.size > 5 * 1024 * 1024) {
          return sendJson(response, 400, { error: 'Das Limit von 20 Dateien bzw. 5 MB pro Patientenakte ist erreicht.' });
        }
        const document = {
          id: id(), type: 'Upload', title: validated.attachment.name, recipient: 'Patientenakte',
          status: 'Hochgeladen', attachment: validated.attachment,
          createdByUserId: user.id, createdByName: user.displayName, createdAt: now, updatedAt: now,
        };
        patient.documents.unshift(document);
        patient.events ||= [];
        patient.events.unshift({ type: 'Dokument hochgeladen', text: document.title, at: now });
        await persist();
        return sendJson(response, 201, { document: safeDocument(document), patient: safePatient(patient) });
      }
      if (body.type === 'OP-Bericht') {
        if (!requiredText(body.title, 'OP-Bezeichnung', 160)) return sendJson(response, 400, { error: 'Bitte die OP-Bezeichnung angeben.' });
        const surgery = body.surgeryId ? patient.surgeries?.find((item) => item.id === body.surgeryId) : null;
        if (body.completeSurgery === true && !canManageSurgeries(user)) return sendJson(response, 403, { error: 'Nur chirurgische Fachrichtungen dürfen OP-Planungen annehmen oder bearbeiten.' });
        if (body.completeSurgery === true && !surgery) return sendJson(response, 404, { error: 'OP-Eintrag nicht gefunden.' });
        const completionDocumentation = body.completeSurgery === true ? requiredText(body.treatment, 'OP-Dokumentation', 4000) : '';
        const treatingDoctor = user.role === 'klinik'
          ? user
          : store.users.find((account) => account.role === 'klinik');
        const document = {
          id: id(), type: 'OP-Bericht', title: requiredText(body.title, 'OP-Bezeichnung', 160),
          recipient: 'Patientenakte',
          template: String(body.template || 'Sonstige Operation').slice(0, 160),
          performedAt: body.performedAt ? new Date(body.performedAt).toISOString() : now,
          surgeon: String(body.surgeon || user.displayName).slice(0, 160),
          assistant: String(body.assistant || '').slice(0, 160),
          anesthesia: String(body.anesthesia || '').slice(0, 160),
          diagnosis: String(body.diagnosis || '').slice(0, 3000),
          findings: String(body.findings || '').slice(0, 3000),
          treatment: String(body.treatment || '').slice(0, 5000),
          course: String(body.course || '').slice(0, 5000),
          recommendations: '',
          status: 'Freigegeben',
          approvedAt: now, approvedByUserId: user.id, approvedByName: user.displayName,
          createdByUserId: user.id, createdByName: user.displayName,
          treatingDoctorUserId: treatingDoctor?.id || user.id,
          treatingDoctorName: treatingDoctor?.displayName || user.displayName,
          surgeryId: String(body.surgeryId || '').slice(0, 100),
          createdAt: now, updatedAt: now,
        };
        patient.documents.unshift(document);
        if (body.completeSurgery === true) {
          surgery.completedAt = now;
          surgery.completedByUserId = user.id;
          surgery.completedByName = user.displayName;
          patient.events.unshift({ type: 'OP abgeschlossen', text: `${surgery.procedure} · ${user.displayName}`, at: now });
        }
        patient.events.unshift({ type: 'OP-Bericht erstellt', text: `${document.title} · ${document.surgeon}`, at: now });
        if (surgery) {
          surgery.status = 'Dokumentiert';
          surgery.documentation = body.completeSurgery === true ? completionDocumentation : document.treatment;
          surgery.completedAt ||= document.performedAt;
        }
        await persist();
        void notifyDiscord(
          'operationReports',
          'Neuer Operationsbericht',
          `Berichtstyp: OP-Bericht · Status: ${discordText(document.status)} · Dokumentiert: ${discordText(document.performedAt)}. Eingriff und Patientendetails bleiben im geschützten Mitarbeiterportal.`,
        );
        if (document.anesthesia && document.anesthesia !== 'Keine Angabe') {
          void notifyDiscord(
            'anesthesiaReports',
            'Neue Anästhesiedokumentation',
            `Anästhesieangaben wurden am ${discordText(document.performedAt)} in einem OP-Bericht gespeichert. Patientenspezifische Details bleiben im geschützten Mitarbeiterportal.`,
          );
        }
        return sendJson(response, 201, document);
      }
      const treatingDoctor = store.users.find((account) => account.id === body.treatingDoctorUserId && account.role === 'klinik');
      if (!treatingDoctor) return sendJson(response, 400, { error: 'Bitte einen behandelnden Arzt aus dem Klinikteam zuweisen.' });
      const documentType = body.type === 'Entlassungsbrief' ? 'Entlassungsbrief' : 'Arztbrief';
      const document = {
        id: id(), type: documentType, title: requiredText(body.title, 'Betreff', 160),
        recipient: requiredText(body.recipient, 'Empfänger', 160),
        diagnosis: String(body.diagnosis || '').slice(0, 3000), findings: String(body.findings || '').slice(0, 3000),
        treatment: String(body.treatment || '').slice(0, 5000), course: String(body.course || '').slice(0, 5000),
        recommendations: String(body.recommendations || '').slice(0, 4000), status: 'Entwurf',
        createdByUserId: user.id, createdByName: user.displayName,
        treatingDoctorUserId: treatingDoctor.id, treatingDoctorName: treatingDoctor.displayName,
        createdAt: now, updatedAt: now,
      };
      patient.documents.unshift(document);
      patient.events.unshift({ type: `${documentType} erstellt`, text: `${document.title} · Entwurf für ${document.recipient}`, at: now });
      await persist();
      return sendJson(response, 201, document);
    }
    const document = patient.documents.find((item) => item.id === documentsRoute[2]);
    if (!document) return sendJson(response, 404, { error: 'Dokument nicht gefunden.' });
    if (method === 'GET' && documentsRoute[3] === 'file') {
      if (!document.attachment) return sendJson(response, 404, { error: 'Datei nicht gefunden.' });
      return sendJson(response, 200, document.attachment);
    }
    if (method === 'PATCH' && !documentsRoute[3]) {
      if (document.status !== 'Entwurf' || document.archivedAt) return sendJson(response, 409, { error: 'Nur aktive Entwürfe können bearbeitet werden.' });
      if (user.id !== document.createdByUserId && user.id !== document.treatingDoctorUserId) return sendJson(response, 403, { error: 'Nur Verfasser oder behandelnder Arzt dürfen diesen Entwurf bearbeiten.' });
      const body = await readBody(request);
      const updatedDocument = { ...document };
      for (const [field, label, maxLength] of [['title', 'Betreff', 160], ['recipient', 'Empfänger', 160]]) {
        if (typeof body[field] === 'string') updatedDocument[field] = requiredText(body[field], label, maxLength);
      }
      for (const [field, maxLength] of Object.entries({ diagnosis: 3000, findings: 3000, treatment: 5000, course: 5000, recommendations: 4000 })) {
        if (typeof body[field] === 'string') updatedDocument[field] = body[field].slice(0, maxLength);
      }
      if (body.treatingDoctorUserId) {
        const treatingDoctor = store.users.find((account) => account.id === body.treatingDoctorUserId && account.role === 'klinik');
        if (!treatingDoctor) return sendJson(response, 400, { error: 'Ungültiger behandelnder Arzt.' });
        updatedDocument.treatingDoctorUserId = treatingDoctor.id;
        updatedDocument.treatingDoctorName = treatingDoctor.displayName;
      }
      updatedDocument.updatedAt = new Date().toISOString();
      Object.assign(document, updatedDocument);
      await persist();
      return sendJson(response, 200, document);
    }
    if (method === 'POST' && documentsRoute[3] === 'approve') {
      if (user.role !== 'klinik' || user.id !== document.treatingDoctorUserId) {
        return sendJson(response, 403, { error: 'Nur der zugewiesene behandelnde Arzt darf den Brief freigeben.' });
      }
      if (document.status !== 'Entwurf' || document.archivedAt) return sendJson(response, 409, { error: 'Nur aktive Entwürfe können freigegeben werden.' });
      document.status = 'Freigegeben';
      document.approvedAt = new Date().toISOString();
      document.approvedByUserId = user.id;
      document.approvedByName = user.displayName;
      document.updatedAt = document.approvedAt;
      patient.events.unshift({ type: 'Arztbrief freigegeben', text: `${document.title} · ${user.displayName}`, at: document.approvedAt });
      await persist();
      return sendJson(response, 200, document);
    }
    return sendJson(response, 405, { error: 'Aktion für dieses Dokument nicht zulässig.' });
  }

  const diagnosesRoute = route.match(/^\/api\/patients\/([^/]+)\/diagnoses$/);
  if (diagnosesRoute && method === 'POST') {
    if (!hasRole(user, ['admin', 'klinik'])) return sendJson(response, 403, { error: 'Keine Berechtigung.' });
    const patient = store.patients.find((item) => item.id === diagnosesRoute[1]);
    if (!patient) return sendJson(response, 404, { error: 'Patient nicht gefunden.' });
    const body = await readBody(request);
    if (!['Diagnose', 'Verdachtsdiagnose'].includes(body.classification)) return sendJson(response, 400, { error: 'Bitte Diagnose oder Verdachtsdiagnose auswählen.' });
    const diagnosis = {
      id: id(), classification: body.classification,
      name: requiredText(body.name, 'Diagnose', 300),
      justification: requiredText(body.justification, 'Begründung', 2000),
      status: body.classification === 'Verdachtsdiagnose' ? 'Offen' : 'Gesichert',
      at: new Date().toISOString(), by: user.displayName, userId: user.id,
    };
    patient.diagnoses ||= [];
    patient.diagnoses.unshift(diagnosis);
    patient.events.unshift({ type: `${diagnosis.classification} dokumentiert`, text: `${diagnosis.name} · ${diagnosis.justification}`, at: diagnosis.at });
    await persist();
    return sendJson(response, 201, { patient: safePatient(patient), diagnosis });
  }

  const rescueMedicationRoute = route.match(/^\/api\/patients\/([^/]+)\/rescue-medications$/);
  if (rescueMedicationRoute && method === 'POST') {
    if (!hasRole(user, ['admin', 'klinik'])) return sendJson(response, 403, { error: 'Keine Berechtigung.' });
    const patient = store.patients.find((item) => item.id === rescueMedicationRoute[1]);
    if (!patient) return sendJson(response, 404, { error: 'Patient nicht gefunden.' });
    const body = await readBody(request);
    const givenAt = body.givenAt ? new Date(body.givenAt).toISOString() : new Date().toISOString();
    const medication = {
      id: id(), name: requiredText(body.name, 'Medikament', 160), dose: requiredText(body.dose, 'Dosierung', 120),
      route: String(body.route || '').slice(0, 120), givenAt,
      givenBy: String(body.givenBy || user.displayName).slice(0, 120), source: 'Rettungsdienst',
      note: String(body.note || '').slice(0, 1000), recordedAt: new Date().toISOString(),
    };
    patient.rescueMedications ||= [];
    patient.rescueMedications.unshift(medication);
    patient.events.unshift({ type: 'Rettungsdienstmedikament dokumentiert', text: `${medication.name} ${medication.dose}`, at: medication.recordedAt });
    await persist();
    return sendJson(response, 201, { patient: safePatient(patient), medication });
  }

  const patientMatch = route.match(/^\/api\/patients\/([^/]+)(?:\/(actions))?$/);
  if (patientMatch && method === 'PATCH') {
    if (!hasRole(user, ['admin', 'klinik'])) return sendJson(response, 403, { error: 'Keine Berechtigung.' });
    const patient = store.patients.find((item) => item.id === patientMatch[1]);
    if (!patient) return sendJson(response, 404, { error: 'Patient nicht gefunden.' });
    const body = await readBody(request);
    const previousDestinationCategory = patientMatch[2] && body.type === 'transfer' ? patient.destinationCategory : '';
    const admissionFromPrearrival = patientMatch[2] && body.type === 'transfer' && patient.status === 'Voranmeldung';
    if (!patientMatch[2]) {
      if (body.triageCategory !== undefined && !['', 'SKI', 'SKII', 'SKIII', 'SKIV'].includes(body.triageCategory)) {
        return sendJson(response, 400, { error: 'Ungültige Patientenklasse.' });
      }
      const nameFields = ['firstName', 'lastName', 'codename'].map((field) => typeof body[field] === 'string' ? body[field].slice(0, 1000) : patient[field]);
      if (!nameFields.some((value) => String(value || '').trim())) {
        return sendJson(response, 400, { error: 'Bitte einen Namen oder einen Decknamen angeben.' });
      }
      for (const field of ['firstName', 'lastName', 'codename', 'dob', 'gender', 'insurance', 'bloodType', 'allergies', 'admissionReason', 'emergencyName', 'emergencyPhone', 'emergencyRelation', 'triageCategory']) {
        if (typeof body[field] === 'string') patient[field] = body[field].slice(0, 1000);
      }
      if (typeof body.dobUnknown === 'boolean') {
        patient.dobUnknown = body.dobUnknown;
        if (body.dobUnknown) patient.dob = '';
      }
      if (body.estimatedAge !== undefined) {
        patient.estimatedAge = body.estimatedAge === null ? null : Math.max(0, Math.min(130, Number.parseInt(body.estimatedAge, 10) || 0));
      }
      if (body.vitals && typeof body.vitals === 'object') {
        recordVitals(patient, body.vitals, user.displayName, true);
      }
      if (body.rescueProtocol && typeof body.rescueProtocol === 'object') {
        patient.rescueProtocol ||= {};
        for (const section of ['x', 'a', 'b', 'c', 'd', 'e']) {
          if (typeof body.rescueProtocol[section] === 'string') patient.rescueProtocol[section] = body.rescueProtocol[section].slice(0, 2000);
        }
      }
      if (body.rescueHandoff && typeof body.rescueHandoff === 'object') {
        patient.rescueHandoff = {
          enabled: Boolean(body.rescueHandoff.enabled),
          unit: String(body.rescueHandoff.unit || '').slice(0, 160),
          team: String(body.rescueHandoff.team || '').slice(0, 160),
          arrival: String(body.rescueHandoff.arrival || '').slice(0, 80),
          incident: String(body.rescueHandoff.incident || '').slice(0, 2000),
          interventions: String(body.rescueHandoff.interventions || '').slice(0, 3000),
          note: String(body.rescueHandoff.note || '').slice(0, 2000),
        };
      }
      const xabcdeOnly = Object.keys(body).length === 1 && body.rescueProtocol && typeof body.rescueProtocol === 'object';
      patient.events.unshift({
        type: xabcdeOnly ? 'xABCDE aktualisiert' : 'Akte aktualisiert',
        text: `${xabcdeOnly ? 'xABCDE' : 'Stammdaten'} aktualisiert durch ${user.displayName}`,
        at: new Date().toISOString(),
      });
    } else {
      const now = new Date().toISOString();
      if (body.type === 'transfer') {
        const destinationCategory = destinationCategoryForRoom(body.roomId);
        const target = roomForId(body.roomId);
        if (!target || !target.room[7] || destinationCategory !== body.destinationCategory) return sendJson(response, 400, { error: 'Dieser Raum gehört nicht zum ausgewählten Zielbereich.' });
        if (!bedNumberForRoom(target.room, body.bedId)) return sendJson(response, 400, { error: 'Bitte einen gültigen Bettplatz auswählen.' });
        if (bedIsOccupied(body.roomId, body.bedId, patient.id)) return sendJson(response, 409, { error: 'Dieser Bettplatz ist bereits belegt.' });
        if (patient.roomId === String(body.roomId) && String(patient.bedId || `${patient.roomId}-1`) === String(body.bedId)) return sendJson(response, 400, { error: 'Der Patient befindet sich bereits auf diesem Bettplatz.' });
        patient.station = destinationCategory;
        patient.floor = target.floor.shortName;
        patient.bed = bedDisplayName(target.room, body.bedId);
        patient.bedId = String(body.bedId);
        patient.roomId = String(body.roomId);
        patient.destinationCategory = destinationCategory;
        if (admissionFromPrearrival) {
          patient.status = 'Stationär';
          patient.checklists ||= [];
          patient.checklists.push(createPatientChecklist('admission', user.displayName));
          patient.events.unshift({ type: 'Aufnahme-Checkliste gestartet', text: patient.caseId, at: now });
        }
        patient.events.unshift({ type: admissionFromPrearrival ? 'Aufnahme' : 'Verlegung', text: `${admissionFromPrearrival ? 'Aufgenommen' : 'Verlegt'} nach ${patient.station}, Raum ${patient.bed}`, at: now });
      } else if (body.type === 'consult') {
        const consult = {
          id: id(), specialty: requiredText(body.specialty, 'Fachbereich', 100),
          reason: requiredText(body.reason, 'Fragestellung', 1000), status: 'Angefragt',
          requestedBy: user.displayName, at: now,
        };
        if (!medicalSpecializations.includes(consult.specialty)) return sendJson(response, 400, { error: 'Ungültiger Fachbereich für das Konsil.' });
        patient.consults.unshift(consult);
        patient.events.unshift({ type: 'Konsil', text: `Konsil ${consult.specialty}: ${consult.reason}`, at: now });
      } else if (body.type === 'surgery') {
        const surgery = { id: id(), procedure: requiredText(body.procedure, 'Eingriff', 150), scheduledAt: requiredText(body.scheduledAt, 'OP-Termin', 80), status: 'Geplant', documentation: '', at: now };
        patient.surgeries.unshift(surgery);
        patient.events.unshift({ type: 'OP geplant', text: `${surgery.procedure} · ${surgery.scheduledAt}`, at: now });
      } else if (body.type === 'accept-surgery' || body.type === 'start-surgery' || body.type === 'update-surgery' || body.type === 'complete-surgery') {
        if (!canManageSurgeries(user)) return sendJson(response, 403, { error: 'Nur chirurgische Fachrichtungen dürfen OP-Planungen annehmen oder bearbeiten.' });
        const surgery = patient.surgeries.find((item) => item.id === body.surgeryId);
        if (!surgery) return sendJson(response, 404, { error: 'OP-Eintrag nicht gefunden.' });
        if (body.type === 'accept-surgery') {
          surgery.status = 'Angenommen';
          surgery.assignedUserId = user.id;
          surgery.assignedName = user.displayName;
          surgery.acceptedAt = now;
          patient.events.unshift({ type: 'OP angenommen', text: `${surgery.procedure} · ${user.displayName}`, at: now });
        } else if (body.type === 'start-surgery') {
          surgery.status = 'In Durchführung';
          surgery.startedAt = now;
          patient.events.unshift({ type: 'OP gestartet', text: surgery.procedure, at: now });
        } else if (body.type === 'update-surgery') {
          const procedure = requiredText(body.procedure, 'Eingriff', 150);
          const scheduledAt = requiredText(body.scheduledAt, 'OP-Termin', 80);
          surgery.procedure = procedure;
          surgery.scheduledAt = scheduledAt;
          surgery.documentation = String(body.documentation || surgery.documentation || '').slice(0, 4000);
          surgery.updatedAt = now;
          patient.events.unshift({ type: 'OP bearbeitet', text: `${surgery.procedure} · ${user.displayName}`, at: now });
        } else if (body.type === 'complete-surgery') {
          const documentation = requiredText(body.documentation, 'OP-Dokumentation', 4000);
          surgery.status = 'Abgeschlossen';
          surgery.documentation = documentation;
          surgery.completedAt = now;
          surgery.completedByUserId = user.id;
          surgery.completedByName = user.displayName;
          patient.events.unshift({ type: 'OP abgeschlossen', text: `${surgery.procedure} · ${user.displayName}`, at: now });
        }
      } else if (body.type === 'document-surgery') {
        const surgery = patient.surgeries.find((item) => item.id === body.surgeryId);
        if (!surgery) return sendJson(response, 404, { error: 'OP-Eintrag nicht gefunden.' });
        const documentation = requiredText(body.documentation, 'OP-Dokumentation', 4000);
        surgery.status = 'Dokumentiert';
        surgery.documentation = documentation;
        surgery.completedAt = now;
        patient.events.unshift({ type: 'OP dokumentiert', text: surgery.procedure, at: now });
      } else if (body.type === 'discharge') {
        if (patient.status !== 'Stationär') return sendJson(response, 409, { error: 'Der Patient ist bereits entlassen.' });
        const dischargeTypes = ['Nach Hause', 'Verlegung', 'Gegen ärztlichen Rat', 'Verstorben', 'Sonstige'];
        const dischargeType = String(body.dischargeType || '').trim();
        if (!dischargeTypes.includes(dischargeType)) return sendJson(response, 400, { error: 'Bitte die Entlassungsart auswählen.' });
        patient.status = 'Entlassen';
        patient.dischargedAt = now;
        patient.dischargeType = dischargeType;
        patient.dischargeNote = String(body.note || '').slice(0, 2000);
        patient.documents ||= [];
        let dischargeLetter = patient.documents.find((document) => document.type === 'Entlassungsbrief' && document.status === 'Entwurf');
        if (dischargeLetter) {
          dischargeLetter.status = 'Freigegeben';
          dischargeLetter.approvedAt = now;
          dischargeLetter.approvedByUserId = user.id;
          dischargeLetter.approvedByName = user.displayName;
          dischargeLetter.updatedAt = now;
          dischargeLetter.dischargeType = dischargeType;
          if (patient.dischargeNote) {
            dischargeLetter.course = [dischargeLetter.course, `Entlassung: ${dischargeType}. ${patient.dischargeNote}`].filter(Boolean).join('\n');
          }
          patient.events.unshift({ type: 'Entlassungsbrief freigegeben', text: `${dischargeLetter.title} · ${dischargeType}`, at: now });
        } else {
          const latestDiagnoses = patient.diagnoses?.map((diagnosis) => `${diagnosis.classification}: ${diagnosis.name}`).join('\n') || '';
          dischargeLetter = {
            id: id(), type: 'Entlassungsbrief', title: `Entlassungsbrief · ${patient.lastName || patient.codename || 'Unbekannter Patient'}, ${patient.firstName}`,
            recipient: 'Weiterbehandelnde Stelle', diagnosis: latestDiagnoses,
            findings: '', treatment: '', course: `Entlassung: ${dischargeType}${patient.dischargeNote ? `. ${patient.dischargeNote}` : ''}`,
            recommendations: '', status: 'Freigegeben', dischargeType,
            createdByUserId: user.id, createdByName: user.displayName,
            treatingDoctorUserId: user.id, treatingDoctorName: user.displayName,
            approvedAt: now, approvedByUserId: user.id, approvedByName: user.displayName,
            createdAt: now, updatedAt: now,
          };
          patient.documents.unshift(dischargeLetter);
          patient.events.unshift({ type: 'Entlassungsbrief erstellt und freigegeben', text: `${dischargeLetter.title} · ${dischargeType}`, at: now });
        }
        patient.events.unshift({ type: 'Entlassung', text: `${dischargeType}${patient.dischargeNote ? ` · ${patient.dischargeNote}` : ''}`, at: now });
      } else {
        return sendJson(response, 400, { error: 'Unbekannte Patientenaktion.' });
      }
    }
    patient.updatedAt = new Date().toISOString();
    await persist();
    if (patientMatch[2] && body.type === 'transfer') {
      const transferSummary = `Bereich: ${discordText(previousDestinationCategory)} → ${discordText(patient.destinationCategory)} · Status: ${discordText(patient.status)}.`;
      if (admissionFromPrearrival) {
        void notifyDiscord('patientAdmissions', 'Patientenaufnahme aus Voranmeldung', `Zielbereich: ${discordText(patient.destinationCategory)} · Status: ${discordText(patient.status)}. Details bleiben im geschützten Mitarbeiterportal.`);
      } else {
        void notifyDiscord('patientTransfers', 'Patientenverlegung erfasst', `${transferSummary} Patientenidentität und Zimmer bleiben im geschützten Mitarbeiterportal.`);
        if (patient.destinationCategory === 'Intensivstation') {
          void notifyDiscord('icuTransfers', 'Verlegung auf die Intensivstation', `${transferSummary} Details bitte im geschützten Mitarbeiterportal prüfen.`);
        }
      }
    } else if (patientMatch[2] && body.type === 'consult') {
      void notifyDiscord('consults', 'Neue Konsilanfrage', `Fachbereich: ${discordText(body.specialty)}. Fragestellung und Patientenidentität bleiben im geschützten Mitarbeiterportal.`);
    } else if (patientMatch[2] && body.type === 'discharge') {
      void notifyDiscord('discharges', 'Entlassungsmanagement', `Status: ${discordText(patient.status)} · Entlassungsbrief: freigegeben · Entlassungsart: ${discordText(patient.dischargeType)} · Zeitpunkt: ${discordText(patient.dischargedAt)}. Patientendetails bleiben im geschützten Mitarbeiterportal.`);
    } else if (patientMatch[2] && body.type === 'surgery') {
      const surgery = patient.surgeries[0];
      void notifyDiscord(
        'surgeryPlanning',
        'Neue OP-Planung',
        `Geplant für: ${discordText(surgery.scheduledAt)} · Status: ${discordText(surgery.status)}. Eingriffs- und Patientendetails bleiben im geschützten Mitarbeiterportal.`,
      );
    }
    return sendJson(response, 200, safePatient(patient));
  }

  if (route === '/api/staff' && method === 'GET') {
    if (!hasRole(user, ['admin', 'personal'])) return sendJson(response, 403, { error: 'Keine Berechtigung.' });
    if (isAdmin(user)) return sendJson(response, 200, store.staff);
    return sendJson(response, 200, store.staff.map(({ userId, ...person }) => ({ ...person, accountLinked: Boolean(userId) })));
  }

  if (route === '/api/staff' && method === 'POST') {
    if (!hasRole(user, ['admin', 'personal'])) return sendJson(response, 403, { error: 'Keine Berechtigung.' });
    const body = await readBody(request);
    if (body.userId !== undefined && typeof body.userId !== 'string') return sendJson(response, 400, { error: 'Ungültige Kontozuordnung.' });
    if (body.userId && !isAdmin(user)) return sendJson(response, 403, { error: 'Nur die Administration darf Konten zuordnen.' });
    if (body.personnelManagement !== undefined && typeof body.personnelManagement !== 'boolean') return sendJson(response, 400, { error: 'Ungültige Zusatzrolle Personalverwaltung.' });
    if (body.personnelManagement && !isAdmin(user)) return sendJson(response, 403, { error: 'Nur die Administration darf die Zusatzrolle Personalverwaltung vergeben.' });
    if (body.department === 'Klinikleitung' && !isAdmin(user)) return sendJson(response, 403, { error: 'Nur die Administration darf Personal der Klinikleitung zuordnen.' });
    const linkedAccount = body.userId ? store.users.find((account) => account.id === body.userId) : null;
    if (body.userId && !linkedAccount) return sendJson(response, 404, { error: 'Benutzerkonto nicht gefunden.' });
    if (linkedAccount && store.staff.some((person) => person.userId === linkedAccount.id)) {
      return sendJson(response, 409, { error: 'Dieses Benutzerkonto ist bereits einer Personalakte zugeordnet.' });
    }
    if (!departments.includes(body.department)) return sendJson(response, 400, { error: 'Ungültige Abteilung.' });
    if (!departmentRoles[body.department]?.includes(body.role)) return sendJson(response, 400, { error: 'Die Position passt nicht zur Abteilung.' });
    const specializations = submittedSpecializations(body);
    if (!specializations) return sendJson(response, 400, { error: 'Ungültige Fachrichtung.' });
    if (specializations.length && (!specializationEligibleRoles.includes(body.role) || body.department !== 'Ärztlicher Dienst')) {
      return sendJson(response, 400, { error: 'Eine Fachrichtung ist ab Facharzt im Ärztlichen Dienst möglich.' });
    }
    if (body.airRescueRole && !airRescueRoles.includes(body.airRescueRole)) return sendJson(response, 400, { error: 'Ungültige Zusatzrolle Luftrettung.' });
    const person = {
      id: id(), name: requiredText(body.name, 'Name', 120), role: requiredText(body.role, 'Position', 100),
      department: requiredText(body.department, 'Abteilung', 100), discord: String(body.discord || ''), status: 'Aktiv',
      specialization: specializations[0] || '', specializations,
      airRescueRole: String(body.airRescueRole || ''),
      personnelManagement: body.personnelManagement === true,
      userId: linkedAccount?.id || '',
      actions: [{ type: 'Einstellung', text: 'In die Personalliste aufgenommen.', at: new Date().toISOString(), by: user.displayName }],
    };
    store.staff.unshift(person);
    await persist();
    return sendJson(response, 201, person);
  }

  const staffAccountMatch = route.match(/^\/api\/staff\/([^/]+)\/account$/);
  if (staffAccountMatch && method === 'PATCH') {
    if (!isAdmin(user)) return sendJson(response, 403, { error: 'Nur die Administration darf Konten zuordnen.' });
    const person = store.staff.find((item) => item.id === staffAccountMatch[1]);
    if (!person) return sendJson(response, 404, { error: 'Personalakte nicht gefunden.' });
    const body = await readBody(request);
    if (typeof body.userId !== 'string') return sendJson(response, 400, { error: 'Bitte ein Benutzerkonto oder „Kein Konto“ auswählen.' });
    const linkedAccount = body.userId ? store.users.find((account) => account.id === body.userId) : null;
    if (body.userId && !linkedAccount) return sendJson(response, 404, { error: 'Benutzerkonto nicht gefunden.' });
    if (linkedAccount && store.staff.some((item) => item.id !== person.id && item.userId === linkedAccount.id)) {
      return sendJson(response, 409, { error: 'Dieses Benutzerkonto ist bereits einer anderen Personalakte zugeordnet.' });
    }
    person.userId = linkedAccount?.id || '';
    await persist();
    return sendJson(response, 200, person);
  }

  const staffMatch = route.match(/^\/api\/staff\/([^/]+)\/actions$/);
  if (staffMatch && method === 'POST') {
    if (!hasRole(user, ['admin', 'personal'])) return sendJson(response, 403, { error: 'Keine Berechtigung.' });
    const person = store.staff.find((item) => item.id === staffMatch[1]);
    if (!person) return sendJson(response, 404, { error: 'Personalakte nicht gefunden.' });
    const body = await readBody(request);
    if (!['Beförderung', 'Ernennung', 'Abmahnung', 'Entlassung', 'Versetzung'].includes(body.type)) return sendJson(response, 400, { error: 'Ungültige Personalmaßnahme.' });
    if (body.personnelManagement !== undefined && typeof body.personnelManagement !== 'boolean') return sendJson(response, 400, { error: 'Ungültige Zusatzrolle Personalverwaltung.' });
    if (body.personnelManagement !== undefined && !isAdmin(user)) return sendJson(response, 403, { error: 'Nur die Administration darf die Zusatzrolle Personalverwaltung ändern.' });
    if (!isAdmin(user) && (body.department === 'Klinikleitung'
      || (person.department === 'Klinikleitung' && ['Beförderung', 'Ernennung', 'Versetzung', 'Entlassung'].includes(body.type)))) {
      return sendJson(response, 403, { error: 'Nur die Administration darf die Zuordnung zur Klinikleitung ändern.' });
    }
    if (body.type === 'Entlassung' && person.status === 'Ausgeschieden') {
      return sendJson(response, 400, { error: 'Diese Person wurde bereits entlassen.' });
    }
    const updatedPerson = { ...person };
    if (body.type === 'Beförderung' || body.type === 'Ernennung' || body.type === 'Versetzung') {
      updatedPerson.role = requiredText(body.role, 'Neue Position', 100);
      if (body.department) updatedPerson.department = String(body.department).slice(0, 100);
      if (!departments.includes(updatedPerson.department)) return sendJson(response, 400, { error: 'Ungültige Abteilung.' });
      if (!departmentRoles[updatedPerson.department]?.includes(updatedPerson.role)) return sendJson(response, 400, { error: 'Die Position passt nicht zur Abteilung.' });
      if (body.specializations !== undefined || body.specialization !== undefined) {
        const specializations = submittedSpecializations(body);
        if (!specializations) return sendJson(response, 400, { error: 'Ungültige Fachrichtung.' });
        if (specializations.length && (!specializationEligibleRoles.includes(updatedPerson.role) || updatedPerson.department !== 'Ärztlicher Dienst')) {
          return sendJson(response, 400, { error: 'Eine Fachrichtung ist ab Facharzt im Ärztlichen Dienst möglich.' });
        }
        updatedPerson.specialization = specializations[0] || '';
        updatedPerson.specializations = specializations;
      } else if (updatedPerson.department !== 'Ärztlicher Dienst' || !specializationEligibleRoles.includes(updatedPerson.role)) {
        updatedPerson.specialization = '';
        updatedPerson.specializations = [];
      }
      if (body.airRescueRole !== undefined) {
        if (body.airRescueRole && !airRescueRoles.includes(body.airRescueRole)) return sendJson(response, 400, { error: 'Ungültige Zusatzrolle Luftrettung.' });
        updatedPerson.airRescueRole = String(body.airRescueRole || '');
      }
      if (body.personnelManagement !== undefined) updatedPerson.personnelManagement = body.personnelManagement;
    }
    const note = requiredText(body.note, 'Begründung / Vermerk', 2000);
    if (body.type === 'Entlassung') updatedPerson.status = 'Ausgeschieden';
    Object.assign(person, updatedPerson);
    person.actions.unshift({ type: body.type, text: note, at: new Date().toISOString(), by: user.displayName });
    await persist();
    const staffNotification = {
      Beförderung: ['promotions', 'Mitarbeiterbeförderung'],
      Ernennung: ['appointments', 'Mitarbeiterernennung'],
      Versetzung: ['staffTransfers', 'Personalversetzung'],
    }[body.type];
    if (staffNotification) {
      void notifyDiscord(staffNotification[0], staffNotification[1], `${discordText(person.name)} · ${discordText(person.role)} · ${discordText(person.department)}. Bitte Vermerk im Mitarbeiterportal prüfen.`);
    }
    return sendJson(response, 200, person);
  }

  if (route === '/api/users' && method === 'GET') {
    if (!isAdmin(user)) return sendJson(response, 403, { error: 'Nur die Administration darf Benutzerkonten verwalten.' });
    return sendJson(response, 200, store.users.map(publicUser));
  }

  if (route === '/api/users' && method === 'POST') {
    if (!isAdmin(user)) return sendJson(response, 403, { error: 'Nur die Administration darf Benutzerkonten verwalten.' });
    const body = await readBody(request);
    const username = requiredText(body.username, 'Benutzername', 40).toLowerCase();
    if (username.length < 3 || store.users.some((entry) => entry.username === username)) {
      return sendJson(response, 400, { error: 'Benutzername muss mindestens 3 Zeichen lang und eindeutig sein.' });
    }
    if (typeof body.password !== 'string' || body.password.length < 12) return sendJson(response, 400, { error: 'Das Passwort muss mindestens 12 Zeichen lang sein.' });
    if (body.role !== undefined && body.role !== 'klinik') return sendJson(response, 400, { error: 'Ungültige Rolle.' });
    const account = {
      id: id(), username, displayName: requiredText(body.displayName, 'Anzeigename', 80), role: 'klinik',
      ...hashPassword(body.password), createdAt: new Date().toISOString(),
    };
    store.users.push(account);
    await persist();
    return sendJson(response, 201, publicUser(account));
  }

  return sendJson(response, 404, { error: 'API-Endpunkt nicht gefunden.' });
}

const mimeTypes = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png' };

async function initialize() {
  if (!initializationPromise) {
    initializationPromise = (async () => {
      await loadStore();
      if (databasePool) {
        await runWithDatabaseState(() => archiveExpiredDocuments());
      } else {
        await archiveExpiredDocuments();
      }
    })();
  }
  return initializationPromise;
}

async function handleRequest(request, response) {
  try {
    await initialize();
  } catch (error) {
    console.error('Portal-Daten konnten nicht initialisiert werden:', error);
    return sendJson(response, 500, { error: 'Portal-Daten konnten nicht geladen werden.' });
  }
  try {
    const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
    if (url.pathname.startsWith('/api/')) {
      if (databasePool) return await runWithDatabaseState(() => handleApi(request, response, url), response);
      await pruneExpiredSessions();
      return await handleApi(request, response, url);
    }
    const requestedPath = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
    if (requestedPath === '/floorplans.json') return sendJson(response, 404, { error: 'Seite nicht gefunden.' });
    const filePath = path.resolve(PUBLIC_DIR, `.${requestedPath}`);
    if (!filePath.startsWith(`${PUBLIC_DIR}${path.sep}`)) return sendJson(response, 403, { error: 'Zugriff verweigert.' });
    const contents = await fs.readFile(filePath);
    response.writeHead(200, { 'Content-Type': mimeTypes[path.extname(filePath)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' });
    return response.end(contents);
  } catch (error) {
    console.error(error);
    const status = error.code === 'ENOENT' ? 404 : error.statusCode || (error.code ? 500 : 400);
    const message = status >= 500 ? 'Die Anfrage konnte nicht verarbeitet werden.' : error.message || 'Die Anfrage konnte nicht verarbeitet werden.';
    return sendJson(response, status, { error: status === 404 ? 'Seite nicht gefunden.' : message });
  }
}

module.exports = { handleRequest, initialize };

function startServer() {
  initialize().then(() => {
    const server = http.createServer(handleRequest);
    server.listen(PORT, HOST, () => {
      console.log(`UKF Fichtenried läuft auf http://${HOST}:${PORT}`);
      if (!process.env.DISCORD_BOT_TOKEN) {
        console.log('DISCORD_BOT_TOKEN ist nicht gesetzt; Discord-Benachrichtigungen an die konfigurierten Channels sind deaktiviert.');
        if (process.env.DISCORD_WEBHOOK_URL) console.log('DISCORD_WEBHOOK_URL bleibt nur als Einzel-Webhook-Fallback für Bewerbungen, Anträge und Voranmeldungen aktiv.');
      } else console.log('Discord-Bot-Token ist gesetzt; Channel-Benachrichtigungen sind aktiviert.');
    });
    const archiveTimer = setInterval(() => {
      const task = databasePool
        ? runWithDatabaseState(() => archiveExpiredDocuments())
        : archiveExpiredDocuments();
      task.catch((error) => console.error('Dokumentenarchivierung fehlgeschlagen:', error));
    }, 60_000);
    archiveTimer.unref();
  }).catch((error) => {
    console.error('Datenbank konnte nicht geladen werden:', error);
    process.exitCode = 1;
  });
}

module.exports.startServer = startServer;

if (require.main === module) startServer();