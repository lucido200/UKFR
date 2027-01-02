const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function createPortal() {
  const listeners = {};
  const allListeners = {};
  const app = {
    addEventListener(type, listener) {
      listeners[type] = listener;
      (allListeners[type] ||= []).push(listener);
    },
  };
  const modalRoot = { innerHTML: '' };
  const input = {
    focus() { this.focused = true; },
    setSelectionRange(start, end) { this.selection = [start, end]; },
  };
  const document = {
    documentElement: { dataset: {}, style: {} },
    querySelector(selector) {
      if (selector === '#app') return app;
      if (selector === '#toast') return {};
      if (selector === '#modal-root') return modalRoot;
      if (selector.startsWith('[data-submission-query=')) return input;
      return null;
    },
    addEventListener() {},
  };
  const storage = new Map();
  const context = vm.createContext({
    document,
    localStorage: { getItem(key) { return storage.get(key) ?? null; }, setItem(key, value) { storage.set(key, String(value)); } },
    Intl,
  });
  const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  vm.runInContext(source.replace(/\nstart\(\);\s*$/, '\n'), context);
  return { context, listeners, allListeners, app, modalRoot, input, storage };
}

test('Medikamenten-Wiki findet Indikationen und verwandte Anwendungsbereiche ohne Warnhinweise als Treffer', () => {
  const { context, listeners, app } = createPortal();
  vm.runInContext("state.user = { role: 'klinik', displayName: 'Test' }; state.view = 'wiki'", context);
  const search = (value) => {
    listeners.input({ target: { value, matches: (selector) => selector === '[data-wiki-query]' } });
    return app.innerHTML;
  };

  let markup = search('Hypotonie');
  assert.match(markup, /data-wiki-medication="Akrinor"/);
  assert.match(markup, /Anwendung: Hypotonie/);
  assert.doesNotMatch(markup, /data-wiki-medication="Nitroglycerin"/);

  markup = search('HYPERTONIE');
  assert.match(markup, /data-wiki-medication="Metoprolol"/);
  assert.match(markup, /data-wiki-medication="Urapidil"/);
  assert.doesNotMatch(markup, /data-wiki-medication="Akrinor"/);

  markup = search('Tachykardie');
  assert.match(markup, /data-wiki-medication="Amiodaron"/);
  assert.match(markup, /data-wiki-medication="Metoprolol"/);
  assert.doesNotMatch(markup, /data-wiki-medication="Butylscopolamin"/);
  assert.doesNotMatch(markup, /data-wiki-medication="Salbutamol"/);

  markup = search('Bradykardie');
  assert.match(markup, /data-wiki-medication="Atropin"/);
  assert.match(markup, /data-wiki-medication="Isoprenalin"/);
  assert.doesNotMatch(markup, /data-wiki-medication="Metoprolol"/);

  assert.match(search('keine passende Indikation'), /Kein Medikament gefunden/);
  assert.match(search('constructor'), /Kein Medikament gefunden/);
  assert.match(search('fieber'), /data-wiki-medication="Ibuprofen"/);
  assert.match(search('Betablocker'), /data-wiki-medication="Metoprolol"/);
  assert.match(search('Akrinor'), /data-wiki-medication="Akrinor"/);
  assert.match(search(''), /data-wiki-medication="Adrenalin"/);

  vm.runInContext("state.wikiActive = 'Akrinor'; state.wikiQuery = 'Bradykardie'", context);
  markup = vm.runInContext('wikiView()', context);
  assert.doesNotMatch(markup, /<h2 class="serif">Akrinor<\/h2>/);
  assert.match(markup, /<h2 class="serif">Atropin<\/h2>/);
});

test('Wiederaufnahme sucht nach Namen, unterscheidet Fälle und übernimmt nur Stammdaten', async () => {
  const { context, listeners, allListeners } = createPortal();
  vm.runInContext(`
    state.patients = [
      { id: 'old', caseId: 'UKF-ALT', firstName: 'Alex', lastName: 'Beispiel', dob: '1990-01-02',
        status: 'Entlassen', insurance: 'Versicherung', emergencyName: 'Kontakt', allergies: 'Altbefund' },
      { id: 'other', caseId: 'UKF-ANDERS', firstName: 'Alex', lastName: 'Beispiel', dob: '1980-01-02', status: 'Entlassen' },
    ];
    globalThis.inputs = Object.fromEntries(['previousPatientId', 'firstName', 'lastName', 'gender', 'insurance',
      'emergencyName', 'emergencyRelation', 'emergencyPhone', 'codenameUse', 'codename', 'dobUnknown', 'dob',
      'estimatedAge', 'allergies'].map((name) => [name, { value: '' }]));
    globalThis.ageField = { style: {} };
    globalThis.selectedLabel = {};
    globalThis.form = {
      elements: inputs,
      querySelector: (selector) => selector === '#estimated-age-field' ? ageField : selectedLabel,
    };
  `, context);
  const results = vm.runInContext("admissionSearchResults('Beispiel')", context);
  assert.match(results, /UKF-ALT/);
  assert.match(results, /UKF-ANDERS/);
  assert.match(results, /data-select-previous-patient="old"/);
  const resultsContainer = {};
  listeners.input({ target: {
    value: 'Beispiel',
    matches: (selector) => selector === '[data-admission-patient-search]',
    closest: () => ({ querySelector: () => resultsContainer }),
  } });
  assert.match(resultsContainer.innerHTML, /data-select-previous-patient="old"/);
  const choice = { dataset: { selectPreviousPatient: 'old' }, closest: () => context.form };
  await allListeners.click[0]({ target: { closest: (selector) => selector === '[data-select-previous-patient]' ? choice : null } });
  assert.equal(context.inputs.previousPatientId.value, 'old');
  assert.equal(context.inputs.dob.value, '1990-01-02');
  assert.equal(context.inputs.insurance.value, 'Versicherung');
  assert.equal(context.inputs.emergencyName.value, 'Kontakt');
  assert.equal(context.inputs.allergies.value, '');
  assert.match(context.selectedLabel.textContent, /Identität/);
  vm.runInContext("state.patients.unshift({ id: 'new', personId: 'old', status: 'Stationär' })", context);
  const activeResults = vm.runInContext("admissionSearchResults('Beispiel')", context);
  assert.doesNotMatch(activeResults, /data-select-previous-patient="old"/);
  assert.match(activeResults, /data-select-previous-patient="other"/);
  assert.match(vm.runInContext('priorPatientCasesMarkup(state.patients[0])', context), /data-open-patient="old"/);
});

test('Patientenübersicht trennt Entlassene und erhält die Suche nach früheren Akten', async () => {
  const { context, listeners, allListeners, app } = createPortal();
  vm.runInContext(`
    state.user = { id: 'arzt', role: 'klinik', displayName: 'Test' };
    state.view = 'patients';
    state.patients = [
      { id: 'active', firstName: 'Aktuell', lastName: 'Muster', caseId: 'UKF-A', status: 'Stationär', coordination: { nextStep: 'Röntgen' } },
      { id: 'prearrival', firstName: 'Vor', lastName: 'Muster', caseId: 'UKF-V', status: 'Voranmeldung' },
      { id: 'old', firstName: 'Früher', lastName: 'Muster', caseId: 'UKF-E', status: 'Entlassen', dob: '1990-01-02' }
    ];
  `, context);
  let markup = vm.runInContext('patientsView()', context);
  assert.match(markup, /data-open-patient="active"/);
  assert.match(markup, /data-open-patient="prearrival"/);
  assert.doesNotMatch(markup, /data-open-patient="old"/);
  assert.match(markup, /Entlassene Patienten \(1\)/);
  assert.match(vm.runInContext("admissionSearchResults('Früher')", context), /data-select-previous-patient="old"/);

  const results = { innerHTML: '' };
  const tabFocus = { focus() { this.focused = true; } };
  const originalQuery = context.document.querySelector;
  context.document.querySelector = (selector) => selector === '#patient-list-results' ? results
    : selector === '[data-patient-list-tab="discharged"]' ? tabFocus : originalQuery(selector);
  const button = { dataset: { patientListTab: 'discharged' } };
  await allListeners.click[0]({ target: { closest: (selector) => selector === '[data-patient-list-tab]' ? button : null } });
  assert.match(app.innerHTML, /data-open-patient="old"/);
  assert.doesNotMatch(app.innerHTML, /data-open-patient="active"/);
  assert.doesNotMatch(app.innerHTML, /data-status-filter/);
  assert.equal(tabFocus.focused, true);

  const input = {
    value: 'kein Treffer', selectionStart: 12,
    matches: (selector) => selector === '[data-search]',
    focus() {}, setSelectionRange() {},
  };
  listeners.input({ target: input });
  assert.match(results.innerHTML, /Keine Patienten gefunden/);
  input.value = 'UKF-E';
  listeners.input({ target: input });
  assert.match(results.innerHTML, /data-open-patient="old"/);
  input.value = '';
  listeners.input({ target: input });
  assert.match(results.innerHTML, /data-open-patient="old"/);

  vm.runInContext("state.patientListTab = 'active'; state.statusFilter = 'Stationär'; state.query = 'Röntgen';", context);
  markup = vm.runInContext('patientsView()', context);
  assert.match(markup, /data-open-patient="active"/);
  assert.doesNotMatch(markup, /data-open-patient="prearrival"/);
  vm.runInContext("state.patientListTab = 'discharged'; state.query = '';", context);
  assert.match(vm.runInContext('patientsView()', context), /data-open-patient="old"/);
  assert.match(vm.runInContext("admissionSearchResults('Früher')", context), /data-select-previous-patient="old"/);
  vm.runInContext(`
    state.statusFilter = 'Voranmeldung';
    formData = () => ({ roomId: '7', bedId: '7-1', destinationCategory: 'Schockraum', firstName: 'Neu', admissionReason: 'Test' });
    api = async () => ({ id: 'new', status: 'Stationär' });
    loadView = async () => {};
    patientDetail = () => {};
    showToast = () => {};
  `, context);
  await vm.runInContext("submitForm({ id: 'admission-form', dataset: {} })", context);
  assert.equal(vm.runInContext('state.patientListTab', context), 'active');
  assert.equal(vm.runInContext('state.statusFilter', context), 'Alle');
});

test('Sichtungskategorien werden in Liste, Akte und Auswahl einheitlich gekennzeichnet', async () => {
  const { context, listeners, modalRoot } = createPortal();
  vm.runInContext("state.user = { id: 'arzt', role: 'klinik' }; state.patientDetailTab = 'uebersicht';", context);
  for (const [category, label] of [['SKI', 'SK I · Rot'], ['SKII', 'SK II · Gelb'], ['SKIII', 'SK III · Grün'], ['SKIV', 'SK IV · Blau']]) {
    context.category = category;
    const table = vm.runInContext("patientTable([{ id: 'p', triageCategory: category }])", context);
    assert.ok(table.includes(`data-triage-category="${category}">${label}</span>`));
    vm.runInContext("patientDetail({ id: 'p', triageCategory: category })", context);
    assert.ok(modalRoot.innerHTML.includes(`data-triage-category="${category}"><strong>Patientenklasse</strong><span>${label}</span>`));
    const select = vm.runInContext("field('Patientenklasse', 'triageCategory', { choices: ['SKI', 'SKII', 'SKIII', 'SKIV'], value: category })", context);
    assert.ok(select.includes(`value="${category}" data-triage-category="${category}" selected>${label}</option>`));
  }
  const select = { value: 'SKIV', dataset: {}, matches: (selector) => selector === 'select[data-triage-category]' };
  await listeners.change({ target: select });
  assert.equal(select.dataset.triageCategory, 'SKIV');
  const noCategory = vm.runInContext("patientTable([{ id: 'p' }])", context);
  assert.match(noCategory, /Nicht gesetzt/);
});

test('Bewerbungsformular und Verwaltung zeigen nur freigegebene Bereiche', () => {
  const { context } = createPortal();
  vm.runInContext("state.applicantUser = { username: 'test' }; state.openApplicationDepartments = ['Pflegedienst', 'Rettungsdienst'];", context);
  const publicForm = vm.runInContext('publicApplicationPanel()', context);
  assert.match(publicForm, /<option>Pflegedienst<\/option>/);
  assert.match(publicForm, /<option>Rettungsdienst<\/option>/);
  assert.doesNotMatch(publicForm, /<option>Ärztlicher Dienst<\/option>/);
  const settings = vm.runInContext('applicationsView()', context);
  assert.match(settings, /value="Pflegedienst" checked/);
  assert.match(settings, /value="Ärztlicher Dienst" >/);
  vm.runInContext("state.openApplicationDepartments = [];", context);
  const closed = vm.runInContext('publicApplicationPanel()', context);
  assert.match(closed, /Zurzeit werden keine Bewerbungen angenommen/);
  assert.match(closed, /type="submit" disabled/);
  vm.runInContext("state.publicSubmissionType = 'Antrag';", context);
  assert.doesNotMatch(vm.runInContext('publicApplicationPanel()', context), /type="submit" disabled/);
  vm.runInContext("state.user = { role: 'klinik', canManagePersonnel: true };", context);
  assert.doesNotMatch(vm.runInContext('applicationsView()', context), /applicant-reset-form/);
  vm.runInContext("state.user = { role: 'admin' };", context);
  assert.match(vm.runInContext('applicationsView()', context), /applicant-reset-form/);
});

test('Personalverwaltung erscheint nur mit Zusatzrolle oder Administratorrechten', () => {
  const { context, modalRoot } = createPortal();
  vm.runInContext("state.user = { role: 'klinik', canManagePersonnel: false };", context);
  assert.equal(vm.runInContext("navigationForCurrentUser().some((item) => item.id === 'staff')", context), false);
  vm.runInContext('state.user.canManagePersonnel = true;', context);
  assert.equal(vm.runInContext("navigationForCurrentUser().some((item) => item.id === 'staff')", context), true);
  assert.equal(vm.runInContext("navigationForCurrentUser().some((item) => item.id === 'patients')", context), true);
  vm.runInContext("state.user = { role: 'admin' }; state.users = []; state.staff = []; addStaffForm();", context);
  assert.match(modalRoot.innerHTML, /Zusatzrolle Personalverwaltung/);
  vm.runInContext('addUserForm();', context);
  assert.doesNotMatch(modalRoot.innerHTML, /Zugriffsbereich/);
  vm.runInContext("state.user = { id: 'leader', role: 'admin', isClinicAccount: true };", context);
  const documents = vm.runInContext("patientDocumentsMarkup({ documents: [{ id: 'doc', type: 'Arztbrief', status: 'Entwurf', treatingDoctorUserId: 'leader' }] })", context);
  assert.match(documents, /data-approve-document="doc"/);
});

test('Personalformular zeigt mehrere Fachrichtungen und übernimmt vorhandene Einträge', () => {
  const { context, modalRoot } = createPortal();
  vm.runInContext(`
    state.user = { role: 'admin' };
    state.users = [];
    state.staff = [];
    staffDetail({ id: 'staff-1', name: 'Test', role: 'Facharzt/-in', department: 'Ärztlicher Dienst',
      status: 'Aktiv', specialization: 'Kardiologie', actions: [] });
  `, context);
  assert.match(modalRoot.innerHTML, /value="Kardiologie" checked/);
  vm.runInContext(`
    staffDetail({ id: 'staff-1', name: 'Test', role: 'Facharzt/-in', department: 'Ärztlicher Dienst',
      status: 'Aktiv', specializations: ['Kardiologie', 'Neurologie'], actions: [] });
    globalThis.FormData = class {
      entries() { return [['specializations', 'Kardiologie'], ['specializations', 'Neurologie']][Symbol.iterator](); }
      getAll() { return ['Kardiologie', 'Neurologie']; }
    };
    globalThis.submitted = formData({ id: 'staff-form', querySelectorAll: () => [] });
  `, context);
  assert.match(modalRoot.innerHTML, /value="Kardiologie" checked/);
  assert.match(modalRoot.innerHTML, /value="Neurologie" checked/);
  assert.deepEqual(Array.from(context.submitted.specializations), ['Kardiologie', 'Neurologie']);
});

test('Voranmeldungsalarm meldet nur neue IDs und läuft nicht nach Abmeldung weiter', async () => {
  const { context } = createPortal();
  vm.runInContext(`
    state.user = { id: 'employee', role: 'klinik', canManagePersonnel: true };
    globalThis.ids = ['old'];
    globalThis.messages = [];
    globalThis.notifications = [];
    globalThis.sounds = 0;
    globalThis.window = { Notification: class {
      static permission = 'granted';
      constructor(title, options) { notifications.push({ title, options }); }
    } };
    api = async () => ids;
    showToast = (message) => messages.push(message);
    playPrearrivalAlarm = () => { sounds++; return true; };
  `, context);
  await vm.runInContext('checkPrearrivalAlerts(prearrivalAlerts.generation)', context);
  assert.equal(context.sounds, 0);
  vm.runInContext("ids = ['new', 'old']", context);
  await vm.runInContext('checkPrearrivalAlerts(prearrivalAlerts.generation)', context);
  await vm.runInContext('checkPrearrivalAlerts(prearrivalAlerts.generation)', context);
  assert.equal(context.sounds, 1);
  assert.equal(context.messages.length, 1);
  assert.equal(context.notifications.length, 1);
  assert.doesNotMatch(context.notifications[0].options.body, /old|new/);
  vm.runInContext("state.user = null; ids = ['another', 'new', 'old']", context);
  await vm.runInContext('checkPrearrivalAlerts(prearrivalAlerts.generation)', context);
  assert.equal(context.sounds, 1);
});

test('Voranmeldungsalarm ist kurz und meldet fehlenden oder blockierten Ton', () => {
  const { context } = createPortal();
  assert.equal(vm.runInContext('playPrearrivalAlarm()', context), false);
  vm.runInContext(`
    globalThis.scheduled = [];
    prearrivalAlerts.audio = {
      state: 'running', currentTime: 10, destination: {},
      createOscillator() {
        return { frequency: {}, connect() {}, start(at) { scheduled.push(['start', at]); }, stop(at) { scheduled.push(['stop', at]); } };
      },
      createGain() {
        return { gain: { setValueAtTime() {}, linearRampToValueAtTime() {} }, connect() {} };
      }
    };
  `, context);
  assert.equal(vm.runInContext('playPrearrivalAlarm()', context), true);
  const times = context.scheduled.map((entry) => entry[1]);
  assert.equal(times.length, 6);
  assert.ok(Math.max(...times) - Math.min(...times) <= 4);
  vm.runInContext("prearrivalAlerts.audio.state = 'suspended'", context);
  assert.equal(vm.runInContext('playPrearrivalAlarm()', context), false);
});

test('Theme-Wechsel erhält Login und geöffnete Akte ohne Neurendern', async () => {
  const { context, allListeners, app, modalRoot, storage } = createPortal();
  vm.runInContext('render = () => { globalThis.rerenders = (globalThis.rerenders || 0) + 1; }', context);
  const button = {
    dataset: { action: 'theme-toggle' },
    classList: { contains(name) { return name === 'public-theme-toggle'; } },
    hasAttribute() { return false; },
  };
  const click = () => allListeners.click[0]({ target: { closest(selector) { return selector === '[data-action]' ? button : null; } } });
  app.innerHTML = 'Login mit nicht gespeicherter Eingabe';
  await click();
  assert.equal(app.innerHTML, 'Login mit nicht gespeicherter Eingabe');
  assert.equal(button.textContent, '☀ Helles Design');
  assert.equal(storage.get('ukf-theme'), 'dark');
  assert.equal(context.rerenders, undefined);

  vm.runInContext("state.user = { role: 'admin' }; state.view = 'patients'; state.patientDetailTab = 'versorgung'", context);
  modalRoot.innerHTML = 'Geöffnete Akte mit nicht gespeicherter Eingabe';
  button.classList.contains = () => false;
  button.hasAttribute = (name) => name === 'title';
  await click();
  assert.equal(modalRoot.innerHTML, 'Geöffnete Akte mit nicht gespeicherter Eingabe');
  assert.equal(button.textContent, '☾');
  assert.equal(button.title, 'Dunkles Design');
  assert.equal(storage.get('ukf-theme'), 'light');
  assert.equal(vm.runInContext('state.view', context), 'patients');
  assert.equal(vm.runInContext('state.patientDetailTab', context), 'versorgung');
  assert.equal(context.rerenders, undefined);
});

test('Mehrere lokale Zugänge einschließlich altem Zugang lassen sich auswählen', async () => {
  const { context, storage } = createPortal();
  storage.set('ukf-application-access', JSON.stringify({ id: 'legacy-123456', token: 'old-token' }));
  storage.set('ukf-application-accesses', JSON.stringify([{ id: 'new-123456', token: 'new-token', label: 'Beschwerde' }]));
  vm.runInContext(`api = async (path, options) => ({
    id: path.includes('legacy-123456') ? 'legacy-123456' : 'new-123456',
    submissionType: 'Antrag', requestType: 'Beschwerde', status: 'Eingegangen', messages: [],
    createdAt: '2026-01-01', tokenUsed: options.headers.Authorization
  })`, context);
  await vm.runInContext("loadApplicantPortal('new-123456')", context);
  assert.equal(vm.runInContext('state.applicantAccesses.length', context), 2);
  assert.equal(vm.runInContext('state.trackedApplication.application.tokenUsed', context), 'Bearer new-token');
  assert.match(vm.runInContext('renderApplicantPortal()', context), /data-applicant-select/);
  await vm.runInContext("loadApplicantPortal('legacy-123456')", context);
  assert.equal(vm.runInContext('state.trackedApplication.application.tokenUsed', context), 'Bearer old-token');
  assert.equal(storage.get('ukf-application-selected'), 'legacy-123456');
  assert.equal(JSON.parse(storage.get('ukf-application-accesses')).length, 2);
  assert.match(vm.runInContext('renderApplicantPortal()', context), /name="attachment"/);
  await vm.runInContext('loadApplicantPortal()', context);
  assert.equal(vm.runInContext('state.trackedApplication.id', context), 'legacy-123456');
});

test('Vitaldiagramm zeigt passende Skalenwerte und maßstabsgetreue Uhrzeiten', () => {
  const { context } = createPortal();
  vm.runInContext(`
    globalThis.patient = { vitalsHistory: [
      { at: '2026-01-01T10:00:00', values: { pulse: '60', bloodPressure: '120/80' } },
      { at: '2026-01-01T10:30:00', values: { pulse: '80', bloodPressure: '130/85' } },
      { at: '2026-01-01T12:00:00', values: { pulse: '100', bloodPressure: '140/90' } }
    ] };
  `, context);
  const chart = vm.runInContext("vitalChart(patient, { key: 'pulse', label: 'Puls', unit: 'bpm' })", context);
  assert.match(chart, /y="20" text-anchor="end" dominant-baseline="middle">106,4<\/text>/);
  assert.match(chart, /y="40" text-anchor="end" dominant-baseline="middle">93,2<\/text>/);
  assert.match(chart, /y="60" text-anchor="end" dominant-baseline="middle">80<\/text>/);
  assert.match(chart, /cx="119\.5" cy="60\.0"/);
  for (const time of ['10:00', '11:00', '12:00']) assert.match(chart, new RegExp(`>${time}<tspan`));
  assert.match(chart, /01\.01\.26/);
  const pressure = vm.runInContext("vitalChart(patient, { key: 'bloodPressure', label: 'Blutdruck', unit: 'mmHg' })", context);
  assert.match(pressure, /Systolisch/);
  assert.match(pressure, /Diastolisch/);
  assert.equal((pressure.match(/<circle /g) || []).length, 6);
});

test('Vitaldiagramm behandelt einzelne, datumsübergreifende und ungültige Messzeiten', () => {
  const { context } = createPortal();
  const metric = "{ key: 'temperature', label: 'Temperatur', unit: '°C' }";
  const single = vm.runInContext(`vitalChart({ vitalsHistory: [{ at: '2026-01-01T23:30:00', values: { temperature: '37.1' } }] }, ${metric})`, context);
  assert.match(single, /cx="48"/);
  assert.equal((single.match(/>23:30<tspan/g) || []).length, 1);
  assert.match(single, />37,1<\/text>/);
  const acrossDays = vm.runInContext(`vitalChart({ vitalsHistory: [
    { at: '2026-01-01T23:30:00', values: { temperature: '37' } },
    { at: '2026-01-02T00:30:00', values: { temperature: '38' } }
  ] }, ${metric})`, context);
  assert.match(acrossDays, /01\.01\.26/);
  assert.match(acrossDays, /02\.01\.26/);
  const invalid = vm.runInContext(`vitalChart({ vitalsHistory: [{ at: '', values: { temperature: '37' } }] }, ${metric})`, context);
  assert.match(invalid, /Zeit unbekannt/);
  assert.match(invalid, /nicht maßstabsgetreu/);
  assert.match(invalid, /cx="48"/);
});

test('Bewerbungen und Anträge zeigen die Discord-Kurz-ID und finden passende Vorgänge', () => {
  const { context, modalRoot } = createPortal();
  vm.runInContext(`
    state.applications = [
      { id: 'a1b2c3d4-1111-4000-8000-000000000001', firstName: 'Anna', lastName: 'A', department: 'Pflege', status: 'Eingegangen', messages: [] },
      { id: 'a1b2c3d4-2222-4000-8000-000000000002', firstName: 'Ben', lastName: 'B', department: 'Pflege', status: 'Eingegangen', messages: [] },
      { id: 'bbbbbbbb-3333-4000-8000-000000000003', firstName: 'Clara', lastName: 'C', department: 'Pflege', status: 'Eingegangen', messages: [] },
    ];
    state.requests = [
      { id: 'f1234567-4444-4000-8000-000000000004', firstName: 'Dora', lastName: 'D', submissionType: 'Antrag', requestType: 'Beschwerde', motivation: 'Text', status: 'Eingegangen', messages: [] },
    ];
  `, context);

  vm.runInContext("state.submissionQueries.applications = ' A1B2C3D4 '", context);
  const applications = vm.runInContext('applicationsView()', context);
  assert.match(applications, /<th>Vorgangs-ID<\/th>/);
  assert.match(applications, /a1b2c3d4/);
  assert.match(applications, /Anna/);
  assert.match(applications, /Ben/);
  assert.doesNotMatch(applications, /Clara/);

  vm.runInContext("state.submissionQueries.applications = 'a1b2c3d4-2222-4000-8000-000000000002'", context);
  const fullIdSearch = vm.runInContext('applicationsView()', context);
  assert.match(fullIdSearch, /Ben/);
  assert.doesNotMatch(fullIdSearch, /Anna/);

  vm.runInContext("state.submissionQueries.requests = 'F1234567'", context);
  assert.match(vm.runInContext('requestsView()', context), /f1234567/);
  vm.runInContext('applicationDetail(state.requests[0])', context);
  assert.match(modalRoot.innerHTML, /Vorgangs-ID<\/small><strong>f1234567<\/strong>/);

  vm.runInContext("state.submissionQueries.requests = 'nicht-vorhanden'", context);
  assert.match(vm.runInContext('requestsView()', context), /Keine passenden Anträge/);
});

test('Eingaben filtern die richtige Liste und behalten den Fokus', () => {
  const { context, listeners, input } = createPortal();
  vm.runInContext(`
    state.requests = [{ id: 'abcd1234-0000-4000-8000-000000000001', firstName: 'Dora', lastName: 'D', status: 'Eingegangen', messages: [] }];
    render = () => { globalThis.rendered = requestsView(); };
  `, context);
  listeners.input({
    target: {
      value: 'ABCD1234',
      selectionStart: 4,
      dataset: { submissionQuery: 'requests' },
      matches(selector) { return selector === '[data-submission-query]'; },
    },
  });
  assert.match(context.rendered, /Dora/);
  assert.match(context.rendered, /abcd1234/);
  assert.equal(input.focused, true);
  assert.deepEqual(input.selection, [4, 4]);
  assert.equal(vm.runInContext('state.submissionQueries.applications', context), '');
});

test('Voranmeldungen verlinken die Akte und zeigen die ausstehende Bettzuweisung', () => {
  const { context, modalRoot } = createPortal();
  vm.runInContext(`
    state.user = { displayName: 'Test', role: 'admin' };
    state.prearrivals = [{ id: 'vor-1', patientId: 'patient-1', status: 'Neu', codename: 'Unbekannter Patient', report: '<script>alert(1)</script>' }];
    state.patients = [{
      id: 'patient-1', prearrivalId: 'vor-1', codename: 'Unbekannter Patient',
      status: 'Voranmeldung', station: '', floor: '', bed: '', createdAt: new Date().toISOString(),
      prearrivalDiagnosis: 'Verdacht', prearrivalMedications: 'Medikament',
      vitals: {}, vitalsHistory: [], diagnoses: [], rescueProtocol: {}, rescueHandoff: { enabled: false },
      rescueMedications: [], consults: [], surgeries: [], documents: [], events: []
    }];
  `, context);
  const prearrivals = vm.runInContext('prearrivalsView()', context);
  assert.match(prearrivals, /data-open-patient="patient-1"/);
  assert.match(prearrivals, />Abgelehnt<\/option>/);
  vm.runInContext('prearrivalDetail(state.prearrivals[0])', context);
  assert.match(modalRoot.innerHTML, /Vollständiger Einsatzbericht/);
  assert.match(modalRoot.innerHTML, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(modalRoot.innerHTML, /<script>/);
  assert.match(vm.runInContext('patientsView()', context), /Voranmeldung/);
  vm.runInContext('patientDetail(state.patients[0])', context);
  assert.match(modalRoot.innerHTML, /Bettzuweisung steht aus/);
  assert.match(modalRoot.innerHTML, /data-patient-action="transfer"/);
  assert.match(modalRoot.innerHTML, /data-prearrival-detail="vor-1"/);
  assert.match(modalRoot.innerHTML, /Verdacht/);
  assert.match(modalRoot.innerHTML, /Medikament/);
  assert.match(modalRoot.innerHTML, /data-patient-detail-tab="versorgung"/);
  assert.doesNotMatch(modalRoot.innerHTML, /Vitalwerte<\/h3>/);
  vm.runInContext("state.patientDetailTab = 'versorgung'", context);
  vm.runInContext('patientDetail(state.patients[0])', context);
  assert.match(modalRoot.innerHTML, /Vitalwerte<\/h3>/);
  assert.match(modalRoot.innerHTML, /<h3 class="section-title">xABCDE<\/h3>/);
  assert.match(modalRoot.innerHTML, /data-action="edit-xabcde"/);
  assert.match(modalRoot.innerHTML, /data-action="download-rescue-protocol"/);
  assert.match(modalRoot.innerHTML, /data-action="add-rescue-medication"/);
  assert.doesNotMatch(modalRoot.innerHTML, /Rettungsdienstprotokoll · xABCDE/);
  assert.doesNotMatch(modalRoot.innerHTML, /id="patient-edit-form"/);
  vm.runInContext("state.patientDetailTab = 'bearbeiten'", context);
  vm.runInContext('patientDetail(state.patients[0])', context);
  assert.match(modalRoot.innerHTML, /<h3>Stammdaten<\/h3>/);
  assert.match(modalRoot.innerHTML, /<h3>Medizinische Angaben<\/h3>/);
  assert.match(modalRoot.innerHTML, /<h3>Notfallkontakte und Angehörige<\/h3>/);
  assert.doesNotMatch(modalRoot.innerHTML, /name="(?:pulse|bloodPressure|rescueX)"/);
  assert.doesNotMatch(modalRoot.innerHTML, /data-xabcde-field/);
  vm.runInContext(`state.patientDetailTab = 'verlauf'; state.patients[0].documents = [{
    id: 'doc-1', title: '<test>.pdf', status: 'Hochgeladen', createdAt: new Date().toISOString(), attachment: { name: '<test>.pdf' }
  }]`, context);
  vm.runInContext('patientDetail(state.patients[0])', context);
  assert.match(modalRoot.innerHTML, /id="patient-document-upload-form"/);
  assert.match(modalRoot.innerHTML, /data-download-patient-document="doc-1"/);
  assert.match(modalRoot.innerHTML, /&lt;test&gt;\.pdf/);
  assert.doesNotMatch(modalRoot.innerHTML, /data-print-document="doc-1"/);
});

test('xABCDE-Bearbeitung übernimmt vorhandene Angaben und sendet nur xABCDE', async () => {
  const { context, modalRoot } = createPortal();
  vm.runInContext(`
    state.user = { displayName: 'Test', role: 'admin' };
    state.patientDetailTab = 'versorgung';
    state.patients = [{ id: 'patient-1', rescueProtocol: { a: 'Atemweg frei\\nZusätzlicher Befund' }, rescueHandoff: { enabled: true, unit: 'RTW 1' }, vitals: { pulse: '80' } }];
    state.activePatient = 'patient-1';
    xABCDEEditForm(state.patients[0]);
  `, context);
  assert.match(modalRoot.innerHTML, /id="xabcde-edit-form"/);
  assert.match(modalRoot.innerHTML, /value="Atemweg frei" checked/);
  assert.match(modalRoot.innerHTML, /Zusätzlicher Befund/);
  assert.equal((modalRoot.innerHTML.match(/data-xabcde-field=/g) || []).length, 6);
  vm.runInContext(`
    formData = () => ({ rescueX: '', rescueA: 'Patient intubiert', rescueB: '', rescueC: '', rescueD: '', rescueE: '' });
    api = async (path, options) => { globalThis.sent = { path, options }; return { ...state.patients[0], rescueProtocol: options.body.rescueProtocol }; };
    render = () => {};
    patientDetail = (patient) => { globalThis.updatedPatient = patient; };
    showToast = () => {};
  `, context);
  await vm.runInContext("submitForm({ id: 'xabcde-edit-form' })", context);
  assert.equal(context.sent.path, '/api/patients/patient-1');
  assert.deepEqual(Object.keys(context.sent.options.body), ['rescueProtocol']);
  assert.equal(context.sent.options.body.rescueProtocol.a, 'Patient intubiert');
  assert.equal(context.updatedPatient.rescueHandoff.unit, 'RTW 1');
  assert.equal(context.updatedPatient.vitals.pulse, '80');
  assert.equal(vm.runInContext('state.patientDetailTab', context), 'versorgung');
  vm.runInContext("formData = () => ({ rescueX: 'x'.repeat(2001), rescueA: '', rescueB: '', rescueC: '', rescueD: '', rescueE: '' })", context);
  await assert.rejects(vm.runInContext("submitForm({ id: 'xabcde-edit-form' })", context), /höchstens 2000 Zeichen/);
});

test('Patienten-Upload aktualisiert die geöffnete Akte und nutzt den geschützten Download', async () => {
  const { context, allListeners } = createPortal();
  vm.runInContext(`
    state.user = { role: 'admin' };
    state.patientDetailTab = 'verlauf';
    state.activePatient = 'patient-1';
    state.patients = [{ id: 'patient-1', documents: [], events: [] }];
    formData = () => ({});
    messageData = async () => ({ attachment: { name: 'test.pdf', data: 'JVBERi0=' } });
    api = async (path, options) => {
      globalThis.lastRequest = { path, options };
      return options ? { patient: { id: 'patient-1', documents: [{ id: 'doc-1' }], events: [] } } : { name: 'test.pdf', data: 'JVBERi0=' };
    };
    render = () => {};
    patientDetail = (patient) => { globalThis.updatedPatient = patient; };
    showToast = () => {};
    saveAttachment = (attachment) => { globalThis.savedAttachment = attachment; };
  `, context);
  await vm.runInContext("submitForm({ id: 'patient-document-upload-form' })", context);
  assert.equal(context.lastRequest.path, '/api/patients/patient-1/documents');
  assert.equal(context.lastRequest.options.body.type, 'Upload');
  assert.equal(context.updatedPatient.documents[0].id, 'doc-1');
  const handler = allListeners.click[allListeners.click.length - 1];
  await handler({ target: { closest(selector) {
    return selector === '[data-download-patient-document]' ? { dataset: { downloadPatientDocument: 'doc-1' } } : null;
  } } });
  assert.equal(context.lastRequest.path, '/api/patients/patient-1/documents/doc-1/file');
  assert.equal(context.savedAttachment.name, 'test.pdf');
  assert.equal(vm.runInContext('state.patientDetailTab', context), 'verlauf');
});

test('Arztbrief-Freigabe zeigt sofort den richtigen Titel im Verlauf', async () => {
  const { context, allListeners } = createPortal();
  vm.runInContext(`
    state.user = { id: 'arzt', role: 'klinik' };
    state.activePatient = 'patient-1';
    state.patients = [{ id: 'patient-1', documents: [{ id: 'doc-1', title: 'Testbrief' }], events: [] }];
    api = async () => ({ status: 'Freigegeben', approvedByName: 'Testarzt', approvedAt: '2026-01-01' });
    render = () => {};
    patientDetail = () => {};
    showToast = () => {};
  `, context);
  const handler = allListeners.click[allListeners.click.length - 1];
  await handler({ target: { closest(selector) {
    return selector === '[data-approve-document]' ? { dataset: { approveDocument: 'doc-1' } } : null;
  } } });
  assert.equal(vm.runInContext('state.patients[0].events[0].text', context), 'Testbrief · Testarzt');
});

test('Patientenakte zeigt Konsilrückmeldungen als Text im Verlauf', () => {
  const { context, modalRoot } = createPortal();
  vm.runInContext(`
    state.user = { role: 'admin' };
    state.patientDetailTab = 'verlauf';
    patientDetail({
      id: 'patient-1', firstName: 'Test', lastName: 'Patient', vitals: {}, vitalsHistory: [],
      consults: [{ specialty: 'Kardiologie', status: 'Abgeschlossen', reason: 'Testfrage', response: '<Testantwort>', at: '2026-01-01' }],
      diagnoses: [], surgeries: [], documents: [], events: []
    });
  `, context);
  assert.match(modalRoot.innerHTML, /Ärztliche Rückmeldung: &lt;Testantwort&gt;/);
});

test('Patientenaktionen stehen unter Versorgung statt unter Kontakte', () => {
  const { context, modalRoot } = createPortal();
  vm.runInContext(`
    state.user = { role: 'admin' };
    state.patients = [{ id: 'patient-1', firstName: 'Test', lastName: 'Patient', status: 'Stationär',
      vitals: {}, vitalsHistory: [], diagnoses: [], consults: [], surgeries: [], documents: [], events: [] }];
    state.patientDetailTab = 'versorgung';
    patientDetail(state.patients[0]);
  `, context);
  assert.match(modalRoot.innerHTML, /data-patient-action="transfer"/);
  assert.match(modalRoot.innerHTML, /data-patient-action="consult"/);
  assert.match(modalRoot.innerHTML, /data-patient-action="surgery"/);
  assert.match(modalRoot.innerHTML, /data-patient-action="discharge"/);
  vm.runInContext("state.patientDetailTab = 'kontakte'; patientDetail(state.patients[0]);", context);
  assert.doesNotMatch(modalRoot.innerHTML, /data-patient-action=/);
});

test('OP-Abschluss sendet Bericht und Abschluss gemeinsam und lässt bei Fehlern den Zustand unverändert', async () => {
  const { context } = createPortal();
  vm.runInContext(`
    state.user = { id: 'arzt', displayName: 'Testarzt', role: 'klinik' };
    state.view = 'surgeries';
    state.patients = [{ id: 'patient-1', surgeries: [{ id: 'op-1', procedure: 'Test-OP', status: 'In Durchführung' }], documents: [], events: [] }];
    formData = () => ({ title: 'Testbericht', treatment: 'Durchführung' });
    globalThis.requests = [];
    api = async (path, options) => {
      globalThis.requests.push({ path, options });
      if (globalThis.failUpload) throw new Error('Speichern fehlgeschlagen');
      return { id: 'doc-1', title: 'Testbericht', surgeon: 'Testarzt', createdAt: '2026-01-01' };
    };
    render = () => {};
    loadView = async () => {};
    showToast = () => {};
  `, context);
  const form = "{ id: 'complete-surgery-report-form', dataset: { patientId: 'patient-1', surgeryId: 'op-1' } }";
  context.failUpload = true;
  await assert.rejects(vm.runInContext(`submitForm(${form})`, context), /Speichern fehlgeschlagen/);
  assert.equal(vm.runInContext('state.patients[0].surgeries[0].status', context), 'In Durchführung');
  context.failUpload = false;
  await vm.runInContext(`submitForm(${form})`, context);
  assert.equal(context.requests.length, 2);
  assert.equal(context.requests[1].path, '/api/patients/patient-1/documents');
  assert.equal(context.requests[1].options.body.completeSurgery, true);
  assert.equal(vm.runInContext('state.patients[0].surgeries[0].status', context), 'Dokumentiert');
});

test('OP-Vorlagen erfordern eine passende Auswahl und funktionieren auch beim Abschluss', async () => {
  const { context, allListeners, modalRoot } = createPortal();
  vm.runInContext(`
    state.user = { displayName: 'Testarzt', role: 'admin' };
    openOpReportForm({ id: 'patient-1' }, { id: 'op-1', procedure: 'Fiktiver Eingriff' }, true);
  `, context);
  assert.match(modalRoot.innerHTML, /<option value="">Bitte Vorlage auswählen<\/option>/);
  assert.match(modalRoot.innerHTML, /name="title"[^>]*value="Fiktiver Eingriff"/);
  assert.match(modalRoot.innerHTML, /name="diagnosis"[^>]*><\/textarea>/);
  assert.match(vm.runInContext("opTemplateOptionsMarkup('Sonstige Eingriffe')", context), /Sonstige Operation/);
  vm.runInContext(`
    globalThis.templateForm = { elements: {
      title: {}, diagnosis: {}, findings: {}, treatment: {}, course: {}
    } };
    updateOpTemplateOptions = () => { globalThis.filterCalls = (globalThis.filterCalls || 0) + 1; };
  `, context);
  const target = {
    name: 'opCategory',
    matches() { return false; },
    closest(selector) {
      if (selector === '#op-report-form, #complete-surgery-report-form' || selector === 'form') return context.templateForm;
      return null;
    },
  };
  await allListeners.change[0]({ target });
  assert.equal(context.filterCalls, 1);
  target.name = 'templateSearch';
  allListeners.input[0]({ target });
  assert.equal(context.filterCalls, 2);
  target.name = 'template';
  target.value = 'Osteosynthese';
  await allListeners.change[0]({ target });
  assert.equal(context.templateForm.elements.title.value, 'Osteosynthese');
});

test('Aufnahmeformular bietet ankreuzbares xABCDE ohne manuellen Übergabeanhang', async () => {
  const { context, modalRoot } = createPortal();
  vm.runInContext(`
    ensureFloorPlan = async () => {};
    destinationSelectorMarkup = () => '<div id="destination-selector"></div>';
    api = async () => [];
  `, context);

  await vm.runInContext('admissionForm()', context);
  const form = modalRoot.innerHTML;
  assert.match(form, /xABCDE · strukturierte Ersteinschätzung/);
  assert.match(form, /Patient intubiert/);
  assert.match(form, /O₂ über Nasenbrille/);
  assert.match(form, /O₂ über Maske/);
  assert.match(form, /REA laufend/);
  assert.match(form, /REA – ROSC erreicht/);
  assert.doesNotMatch(form, /Rettungsdienstübergabeprotokoll anhängen/);
  const xabcde = form.slice(form.indexOf('xABCDE · strukturierte Ersteinschätzung'), form.indexOf('Vitalwerte bei Aufnahme'));
  assert.ok(xabcde.length > 0);
  assert.doesNotMatch(xabcde, /name="(?:bloodPressure|pulse|temperature|oxygen|bloodGlucose|etco2|respiratoryRate)"/);
  assert.match(form, /name="bloodPressure"/);
  assert.match(form, /name="oxygen"/);
});

test('xABCDE-Auswahl und Zusatzbefund werden gemeinsam gespeichert und beim Bearbeiten erkannt', () => {
  const { context } = createPortal();
  const groups = [{
    dataset: { xabcdeField: 'assessmentA' },
    querySelectorAll() { return [{ value: 'Patient intubiert' }]; },
    querySelector() { return { value: 'Zusätzlicher Atemwegsbefund' }; },
  }];
  context.testGroups = groups;
  assert.equal(
    vm.runInContext('xABCDEFormValues({ querySelectorAll: () => testGroups }).assessmentA', context),
    'Patient intubiert\nZusätzlicher Atemwegsbefund',
  );
  const markup = vm.runInContext("xABCDESectionMarkup('a', 'rescueA', 'Patient intubiert\\nVorhandene Notiz')", context);
  assert.match(markup, /value="Patient intubiert" checked/);
  assert.match(markup, /Vorhandene Notiz/);
});

test('Interne Navigation gruppiert Anwendungen und stellt auf Mobilgeräten Unterbereiche bereit', () => {
  const { context } = createPortal();
  vm.runInContext(`
    state.user = { role: 'admin', displayName: 'Test', canManageRequests: true };
    state.view = 'patients';
  `, context);

  const layout = vm.runInContext("layout('<div>Inhalt</div>')", context);
  assert.match(layout, /Patientenversorgung/);
  assert.match(layout, /Personal & Verwaltung/);
  assert.match(layout, /data-nav-group="versorgung"/);
  assert.match(layout, /aria-label="Patientenversorgung"/);
  assert.match(layout, /data-view="patients"/);
  assert.match(layout, /data-view="floorplan"/);
});
