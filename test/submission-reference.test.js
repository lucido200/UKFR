const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function createPortal() {
  const listeners = {};
  const app = {
    addEventListener(type, listener) { listeners[type] = listener; },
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
  const context = vm.createContext({
    document,
    localStorage: { getItem() { return null; }, setItem() {} },
    Intl,
  });
  const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  vm.runInContext(source.replace(/\nstart\(\);\s*$/, '\n'), context);
  return { context, listeners, modalRoot, input };
}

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
  assert.doesNotMatch(modalRoot.innerHTML, /id="patient-edit-form"/);
});

test('Aufnahmeformular bietet ankreuzbares xABCDE ohne manuellen Übergabeanhang', async () => {
  const { context, modalRoot } = createPortal();
  vm.runInContext(`
    ensureFloorPlan = async () => {};
    destinationSelectorMarkup = () => '<div id="destination-selector"></div>';
    state.patients = [{}];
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
