const app = document.querySelector('#app');
const toast = document.querySelector('#toast');

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#111915' : '#153f30');
  localStorage.setItem('ukf-theme', theme);
}

applyTheme(localStorage.getItem('ukf-theme') === 'dark' ? 'dark' : 'light');

const state = {
  user: null,
  view: 'dashboard',
  patients: [],
  applications: [],
  openApplicationDepartments: null,
  requests: [],
  consults: [],
  prearrivals: [],
  rescue: { missions: [], vehicles: [] },
  staff: [],
  users: [],
  workflows: { tasks: [], handoffs: [], checklistTemplates: [], checklists: [], shifts: [], notifications: [], activity: [], staff: [] },
  floorPlan: null,
  floorId: 'eg',
  selectedRoomId: null,
  selectedBedId: null,
  destinationCategory: '',
  doctors: null,
  activePatient: null,
  query: '',
  submissionQueries: { applications: '', requests: '' },
  statusFilter: 'Alle',
  patientListTab: 'active',
  consultStatusFilter: 'Angefragt',
  patientDetailTab: 'uebersicht',
  wikiQuery: '',
  wikiActive: null,
  publicTab: 'start',
  publicSubmissionType: 'Bewerbung',
  applicantUser: null,
  applicantAuthMode: 'login',
  applicantPasswordMode: false,
  trackedApplication: null,
  applicantAccesses: [],
};

const roleLabels = { admin: 'Klinikleitung', klinik: 'Klinikteam' };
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
    'Chefarzt/-in',
    'Stellv. Chefarzt/-in',
    'Oberarzt/-in',
    'Facharzt/-in',
    'Assistenzarzt/-in',
    'Medizinstudent/-in',
  ],
  'Pflegedienst': [
    'Pflegedienstleitung',
    'Stationsleitung NS 1',
    'Stationsleitung NS 2',
    'Stationsleitung ITS 1',
    'Intensivpflegefachkraft',
    'Pflegefachkraft',
    'Pflegehelfer/-in',
    'Pflegeauszubildende/-r',
  ],
  'Medizinisch-Technischer Dienst': [
    'Operationstechnische/-r Assistent/-in',
    'Anästhesietechnische/-r Assist/-in',
    'Medizinische/-r Technolog/-in für Radiologie',
    'Medizinische/-r Fachangestellte/-r',
  ],
};
const airRescueRoles = [
  'Leitung Luftrettung',
  'TC-NVIS',
  'TC-HEMS',
  'Pilot',
  'Flugnotarzt',
];
const medicalSpecializations = [
  'Anästhesie',
  'Intensivmedizin',
  'Allgemeinchirurgie',
  'Unfallchirurgie',
  'Herzchirurgie',
  'Neurochirurgie',
  'Kardiologie',
  'Innere Medizin',
  'Neurologie',
  'Radiologie',
  'Palliativmedizin',
  'Psychologie und Psychiatrie',
];
const consultStatuses = ['Angefragt', 'Angenommen', 'In Bearbeitung', 'Abgeschlossen', 'Abgelehnt'];
const specializationEligibleRoles = [
  'Chefarzt/-in',
  'Stellv. Chefarzt/-in',
  'Oberarzt/-in',
  'Facharzt/-in',
];
const medicationWiki = {
  'Acetylsalicylsäure': { class: 'Thrombozytenaggregationshemmer / Analgetikum', use: 'Akutes Koronarsyndrom, antithrombotische Therapie, analgetische Anwendung', effect: 'Hemmt Cyclooxygenase und die Thrombozytenaggregation.', note: 'Achtung bei Blutungsneigung, aktiver Blutung, Ulkusvorgeschichte und Allergien.' },
  'Adrenalin': { class: 'Sympathomimetikum', use: 'Kardiopulmonale Reanimation, anaphylaktische Reaktion, Schock', effect: 'Alpha- und beta-adrenerge Wirkung mit Vasokonstriktion und Steigerung der Herzleistung.', note: 'Nur gemäß Notfallprotokoll und engmaschiger Überwachung anwenden.' },
  'Akrinor': { class: 'Kombination aus Cafedrin und Theodrenalin', use: 'Hypotonie, insbesondere perioperativ', effect: 'Erhöht Blutdruck und unterstützt die kardiale Funktion.', note: 'Herzrhythmusstörungen und die Hämodynamik eng überwachen.' },
  'Amiodaron': { class: 'Klasse-III-Antiarrhythmikum', use: 'Ventrikuläre und supraventrikuläre Tachyarrhythmien', effect: 'Verlängert Aktionspotential und Refraktärzeit.', note: 'QT-Verlängerung, Schilddrüsen- und Lungenwirkung beachten.' },
  'Atropin': { class: 'Parasympathikolytikum', use: 'Symptomatische Bradykardie, Antidot bei bestimmten Vergiftungen', effect: 'Blockiert muskarinerge Rezeptoren und hebt vagale Hemmung auf.', note: 'Klarstellung der Ursache und engmaschige Kontrolle der Herzfrequenz.' },
  'Butylscopolamin': { class: 'Spasmolytikum', use: 'Akute krampfartige abdominale Schmerzen, diagnostische/operative Entspannung', effect: 'Hemmung glatter Muskulatur im Magen-Darm- und Harntrakt.', note: 'Bei Tachykardie, Engwinkelglaukom, Ileus oder Harnverhaltung vorsichtig einsetzen.' },
  'Dimetinden': { class: 'Antihistaminikum', use: 'Allergische Reaktionen, Juckreiz, Urtikaria', effect: 'Antagonisiert H1-Rezeptoren.', note: 'Kann Müdigkeit und Kreislaufreaktionen verursachen.' },
  'Esketamin': { class: 'NMDA-Rezeptorantagonist', use: 'Anästhesie, Analgesie, therapieresistente Depression', effect: 'Wirkt dissoziativ analgetisch und anästhetisch.', note: 'Überwachung von Atemweg, Kreislauf und Wachzustand erforderlich.' },
  'Fentanyl': { class: 'Starkes Opioid-Analgetikum', use: 'Starke akute und perioperative Schmerzen', effect: 'Agonist an Opioidrezeptoren.', note: 'Risiko für Atemdepression, Muskelrigidität und ZNS-Dämpfung; Monitoring erforderlich.' },
  'Heparin': { class: 'Antikoagulans', use: 'Thromboseprophylaxe, Therapie venöser Thrombosen und akuter Koronarsyndrome', effect: 'Potenziert die antithrombotische Wirkung von Antithrombin.', note: 'Blutungsrisiko; Thrombozytenzahl und Gerinnungsparameter kontrollieren.' },
  'Ibuprofen': { class: 'Nichtsteroidales Antirheumatikum', use: 'Schmerz, Entzündung, Fieber', effect: 'Hemmung der Cyclooxygenasen und daraus verringerte Prostaglandinsynthese.', note: 'GI-Blutung, Nierenfunktion, Blutdruck und Flüssigkeitsstatus beachten.' },
  'Isoprenalin': { class: 'Nichtselektives Beta-Sympathomimetikum', use: 'Bradykardie oder Bradyarrhythmie in ausgewählten Situationen', effect: 'Erhöht Herzfrequenz und Kontraktilität durch Beta-Rezeptorstimulation.', note: 'Engmaschiges Rhythmus- und Blutdruckmonitoring erforderlich.' },
  'Lidocain': { class: 'Lokalanästhetikum / Klasse-I-Antiarrhythmikum', use: 'Lokalanästhesie, ventrikuläre Arrhythmien', effect: 'Blockiert spannungsabhängige Natriumkanäle.', note: 'Neurotoxische und kardiale Nebenwirkungen beachten.' },
  'Metamizol': { class: 'Nichtopioides Analgetikum / Antipyretikum', use: 'Starke akute Schmerzen, Kolikschmerzen, Fieber', effect: 'Wirkt zentral und peripher analgetisch und spasmolytisch.', note: 'Agranulozytose möglich; Blutdruckabfall und Allergien beachten.' },
  'Metoprolol': { class: 'Beta-1-selektiver Betablocker', use: 'Hypertonie, KHK, Tachyarrhythmien, Herzinsuffizienz', effect: 'Senkt Herzfrequenz, Kontraktilität und Blutdruck.', note: 'Nicht abrupt absetzen; bei Bradykardie, AV-Block oder Asthma zurückhaltend anwenden.' },
  'Midazolam': { class: 'Kurz wirksames Benzodiazepin', use: 'Prämedikation, Sedierung, Anxiolyse, Status epilepticus', effect: 'Potenziert GABA-A-vermittelte hemmende Neurotransmission.', note: 'Atemdepression, insbesondere in Kombination mit Opioiden; Monitoring erforderlich.' },
  'Morphin': { class: 'Starkes Opioid-Analgetikum', use: 'Starke akute oder tumorbedingte Schmerzen', effect: 'Agonist an Opioidrezeptoren.', note: 'Atemdepression, Sedierung, Obstipation und Kreislaufreaktionen möglich.' },
  'Naloxon': { class: 'Opioidantagonist', use: 'Verdacht auf Opioidüberdosierung', effect: 'Verdrängt Opioide von Rezeptoren und hebt deren Wirkung auf.', note: 'Wachheitskontrolle; bei lang wirkenden Opioiden kann Nachbeobachtung nötig sein.' },
  'Nitroglycerin': { class: 'Organisches Nitrat', use: 'Angina pectoris, akutes Koronarsyndrom, hypertensive Herzinsuffizienz', effect: 'Erzeugt vasodilatative Wirkung, besonders venös.', note: 'Blutdruckabfall und Wechselwirkung mit PDE-5-Hemmern beachten.' },
  'Paracetamol': { class: 'Analgetikum / Antipyretikum', use: 'Leichte bis mäßige Schmerzen, Fieber', effect: 'Wirkt zentral schmerzlindernd und fiebersenkend.', note: 'Hepatotoxisches Überdosierungsrisiko; Einnahme anderer paracetamolhaltiger Präparate berücksichtigen.' },
  'Prednisolon': { class: 'Glukokortikoid', use: 'Entzündliche, allergische und autoimmunologische Erkrankungen', effect: 'Unterdrückt inflammatorische und immunologische Prozesse.', note: 'Infektionsrisiko, Stoffwechsel- und Blutdruckwirkung; kurzfristige Notfalldosen unterscheiden.' },
  'Propofol': { class: 'Intravenöses Anästhetikum', use: 'Einleitung und Aufrechterhaltung einer Allgemeinanästhesie oder Sedierung', effect: 'Wirkt über verstärkte GABA-A-vermittelte Inhibition.', note: 'Atemdepression und Kreislaufdepression; nur mit Überwachungsmöglichkeiten anwenden.' },
  'Salbutamol': { class: 'Kurz wirksames Beta-2-Sympathomimetikum', use: 'Bronchospastik bei Asthma und COPD', effect: 'Entspannt die Bronchialmuskulatur durch Beta-2-Stimulation.', note: 'Tachykardie, Tremor und Elektrolytverschiebungen möglich.' },
  'Tramadol': { class: 'Opioid-Analgetikum', use: 'Mittlere bis starke akute oder chronische Schmerzen', effect: 'Opioidwirkung und Hemmung der Wiederaufnahme von Noradrenalin und Serotonin.', note: 'Krampf-, Serotoninsyndrom- und Atemdepressionsrisiko; Wechselwirkungen beachten.' },
  'Tranexamsäure': { class: 'Antifibrinolytikum', use: 'Blutungen oder erhöhtes Blutungsrisiko durch verstärkte Fibrinolyse', effect: 'Hemmt die Aktivierung von Plasminogen und stabilisiert Fibrin.', note: 'Kontraindikation bei relevanter Thrombose-/Thromboembolierisikokonstellation prüfen.' },
  'Urapidil': { class: 'Zentral und peripher wirkender Antihypertensivum', use: 'Hypertensive Entgleisung, perioperative Hypertonie', effect: 'Senkt Gefäßwiderstand und Blutdruck über Alpha-1-Blockade und zentrale Wirkung.', note: 'Blutdrucksturz und Orthostase vermeiden; Hämodynamik eng überwachen.' },
};
const opReportTemplates = {
  'Thoraxdrainage': {
    title: 'Thoraxdrainage',
    diagnosis: 'Pneumothorax / Hamatothorax',
    findings: 'Indikation: ...\nLokalisation: ...\nZugang: Monaldi-/Basiserhebung',
    treatment: 'Aseptische Vorbereitung und Lokalanästhesie.\nEinbringen der Thoraxdrainage unter sicherer Technik.\nPositionierung und Anschluss an das Drainagesystem.',
    course: 'Unauffällige Entlastung. Kontrollierte Lage. Keine akuten Komplikationen.',
  },
  'Osteosynthese': {
    title: 'Osteosynthese',
    diagnosis: 'Fraktur',
    findings: 'Betroffener Knochen:\nFrakturtyp:\nRepositionszustand:',
    treatment: 'Offene Reposition und anatomische Osteosynthese.\nImplantat: ...\nDurchblutung, Sensibilität und Beweglichkeit geprüft.',
    course: 'Stabile Osteosynthese. Keine akute Komplikation. Bildkontrolle empfohlen.',
  },
  'Appendektomie': {
    title: 'Appendektomie',
    diagnosis: 'Akute Appendizitis',
    findings: 'Zugangsweg: ...\nAppendixbefund:\nPeritoneale Auffälligkeiten:',
    treatment: 'Offene/laparoskopische Appendektomie.\nMesenteriale Gefäße kontrolliert versorgt.\nWund-/Portlavage und Verschluss.',
    course: 'Regulärer perioperativer Verlauf. Keine akute Komplikation.',
  },
  'Cholezystektomie': {
    title: 'Cholezystektomie',
    diagnosis: 'Symptomatische Cholezystolithiasis',
    findings: 'Gallenblasenbefund:\nAuffälligkeiten am Gallengang:\nZugangsweg:',
    treatment: 'Laparoskopische/offene Cholezystektomie.\nKritische Ansicht dokumentiert.\nResekttate geborgen und Wunde verschlossen.',
    course: 'Unauffälliger OP-Verlauf. Keine akute Komplikation.',
  },
  'Wundrevision / Débridement': {
    title: 'Wundrevision / Débridement',
    diagnosis: 'Wunde / infiziertes Weichgewebe',
    findings: 'Lokalisation:\nTiefe:\nInfektzeichen:\nGewebequalität:',
    treatment: 'Anästhesie: ...\nAseptische Reinigung, Débridement devitalen Gewebes und Spülung.\nDrainage/Verband: ...',
    course: 'Revisionsbedürftige Wunde. Nachkontrolle vorgesehen.',
  },
  'Explorative Laparotomie': {
    title: 'Explorative Laparotomie',
    diagnosis: 'Akutes Abdomen',
    findings: 'Befund Cavitas:\nLeber:\nMilz:\nDarm:\nKleinbecken:\nSonstige Auffälligkeiten:',
    treatment: 'Zugang:\nIntraabdominelle Befunderhebung.\nDurchgeführte Maßnahmen:\nAbschlusslavage und Verschluss.',
    course: 'Perioperativ stabil. Nachsorge und Kontrollen vorgesehen.',
  },
  'Kreuzbandplastik': {
    title: 'Kreuzbandplastik',
    diagnosis: 'Kreuzbandruptur',
    findings: 'Betroffene Seite:\nBegleitverletzungen:\nArthroskopischer Befund:',
    treatment: 'Arthroskopische Kreuzbandplastik.\nGraft:\nFixation femoral/tibial:\nPrüfung der Führung.',
    course: 'Stabile Führung. Keine akute Komplikation. Bewegungsschema beachten.',
  },
  'Sonstige Operation': {
    title: 'OP-Bericht',
    diagnosis: '',
    findings: 'Indikation:\nLagerung:\nZugang:\nIntraoperativer Befund:',
    treatment: 'Anästhesie:\nOperatives Vorgehen:\nVerwendete Materialien:\nDrainagen:',
    course: 'Perioperativ stabil.\nOperateur:\nErstversorgung/Nachsorge:',
  },
};
const opReportTemplateCatalog = {
  'Allgemein- und Viszeralchirurgie': [
    'Appendektomie (Blinddarmentfernung)', 'Cholezystektomie (Gallenblasenentfernung)', 'Hemikolektomie',
    'Sigmaresektion', 'Rektumresektion', 'Gastrektomie', 'Magenbypass', 'Sleeve-Gastrektomie',
    'Hernienoperation', 'Leistenhernienversorgung', 'Narbenhernienversorgung', 'Adhäsiolyse',
    'Ileostomaanlage', 'Kolostomaanlage', 'Pankreatektomie', 'Whipple-Operation', 'Splenektomie',
    'Leberteilresektion', 'Laparotomie', 'Bauchdeckenverschluss',
  ],
  'Unfallchirurgie und Orthopädie': [
    'Osteosynthese', 'Plattenosteosynthese', 'Marknagelosteosynthese', 'Schraubenosteosynthese',
    'Hüft-TEP', 'Knie-TEP', 'Schulter-TEP', 'Hüftarthroskopie', 'Kniearthroskopie',
    'Kreuzbandrekonstruktion', 'Meniskusteilresektion', 'Meniskusnaht', 'Femurfrakturversorgung',
    'Tibiafrakturversorgung', 'Radiusfrakturversorgung', 'Sprunggelenksosteosynthese', 'Amputation',
    'Prothesenwechsel', 'Sehnenrekonstruktion', 'Wirbelsäulenstabilisierung',
  ],
  'Herz- und Gefäßchirurgie': [
    'Koronare Bypassoperation (CABG)', 'Aortenklappenersatz', 'Mitralklappenrekonstruktion',
    'Mitralklappenersatz', 'Trikuspidalklappenrekonstruktion', 'Aortenwurzelersatz', 'Bentall-Operation',
    'Aortendissektionsversorgung', 'Herztransplantation', 'Implantation eines Kunstherzens (LVAD)',
    'Perikardfensterung', 'Perikardektomie', 'Carotis-Thrombendarteriektomie',
    'Femoralis-Thrombendarteriektomie', 'Bypassoperation der unteren Extremität', 'Aneurysmaausschaltung',
    'Anlage eines Dialyseshunts', 'Varizenoperation', 'Embolektomie', 'Gefäßrekonstruktion',
  ],
  'Thoraxchirurgie': [
    'Lobektomie', 'Pneumonektomie', 'Segmentresektion der Lunge', 'Keilresektion der Lunge',
    'Thorakotomie', 'Videoassistierte Thorakoskopie (VATS)', 'Pleurektomie', 'Dekortikation',
    'Thoraxdrainagenanlage', 'Mediastinoskopie', 'Mediastinaltumorresektion', 'Trachearesektion',
    'Tracheostomie', 'Lungenvolumenreduktionsoperation', 'Sympathektomie',
  ],
  'Neurochirurgie': [
    'Kraniotomie', 'Dekompressive Kraniektomie', 'Aneurysma-Clipping', 'Tumorresektion am Gehirn',
    'Ventrikeldrainage (EVD)', 'VP-Shunt-Anlage', 'Diskektomie', 'Laminektomie', 'Spondylodese',
    'Bandscheibenprothesenimplantation', 'Wirbelkörperaugmentation', 'Hämatomausräumung intrakraniell',
    'Mikrovaskuläre Dekompression', 'Entfernung eines Meningeoms', 'Epilepsiechirurgischer Eingriff',
  ],
  'Urologie': [
    'TUR-P', 'TUR-B', 'Radikale Prostatektomie', 'Zystektomie', 'Nephrektomie', 'Teilnephrektomie',
    'Ureterorenoskopie', 'Ureterolithotomie', 'Zystoskopie', 'DJ-Katheter-Anlage',
    'PCNL (perkutane Nephrolithotomie)', 'Orchiektomie', 'Hydrozelektomie', 'Vasektomie',
    'Zirkumzision', 'Urethroplastik', 'Nierenzystenresektion', 'Harnableitung',
  ],
  'Gynäkologie': [
    'Hysterektomie', 'Laparoskopische Hysterektomie', 'Adnektomie', 'Ovarektomie', 'Sectio caesarea',
    'Myomektomie', 'Konisation', 'Abrasio', 'diagnostische Hysteroskopie', 'operative Hysteroskopie',
    'Endometrioseexzision', 'Tubenligatur', 'Vulvektomie', 'Mammachirurgische Tumorresektion',
    'Beckenbodenrekonstruktion',
  ],
  'Hals-Nasen-Ohren-Heilkunde': [
    'Tonsillektomie', 'Adenotomie', 'Septumplastik', 'Rhinoplastik', 'Tympanoplastik',
    'Mastoidektomie', 'Cochlea-Implantation', 'Parotidektomie', 'Thyreoidektomie', 'Tracheotomie',
    'Laryngektomie', 'Sinusoperation', 'Polypektomie', 'Neck Dissection',
  ],
  'Plastische und ästhetische Chirurgie': [
    'Hauttransplantation', 'Spalthauttransplantation', 'Vollhauttransplantation', 'Wunddebridement',
    'Verbrennungschirurgie', 'Narbenkorrektur', 'Mikrochirurgische Lappenplastik',
    'Brustrekonstruktion', 'Brustverkleinerung', 'Brustvergrößerung', 'Bauchdeckenstraffung',
    'Handrekonstruktion', 'Replantation',
  ],
  'Augenheilkunde': [
    'Kataraktoperation', 'Vitrektomie', 'Glaukomoperation', 'Hornhauttransplantation',
    'Netzhautablösung-Operation', 'Laser-Iridotomie', 'Strabismusoperation', 'Lidkorrektur',
    'Enukleation', 'DMEK',
  ],
  'Mund-, Kiefer- und Gesichtschirurgie': [
    'Unterkieferosteosynthese', 'Oberkieferosteotomie', 'Weisheitszahnentfernung',
    'Kieferzystenentfernung', 'Kieferrekonstruktion', 'Gesichtsschädelrekonstruktion',
    'Tumorresektion im Mundbereich', 'Kiefergelenksoperation', 'Lippen-Kiefer-Gaumenspaltenkorrektur',
    'Gesichtsnervenrekonstruktion',
  ],
  'Anästhesiologie und interventionelle Eingriffe': [
    'Periduralkatheteranlage', 'Spinalanästhesie', 'Zentralvenöser Katheter (ZVK)',
    'Arterieller Katheter', 'Portimplantation', 'Tracheotomie unter besonderen Bedingungen',
    'Bronchoskopie', 'Ösophagogastroduodenoskopie (ÖGD)', 'Koloskopie', 'ERCP', 'PEG-Anlage', 'PTCD-Anlage',
  ],
  'Notfall- und Traumachirurgie': [
    'Notfalllaparotomie', 'Notfallthorakotomie', 'Damage-Control-Chirurgie',
    'Splenektomie bei Milzruptur', 'Leberpacking', 'Notfallmäßige Gefäßrekonstruktion',
    'Fasziotomie', 'Notfallamputation', 'Perikardfensterung', 'Hämatomausräumung',
    'Notfallmäßige Kraniotomie', 'Dekompressive Kraniektomie', 'Thoraxdrainagenanlage',
    'Externe Fixateuranlage', 'Notfallmäßige Osteosynthese',
  ],
  'Sonstige Eingriffe': ['Sonstige Operation'],
};
for (const [category, names] of Object.entries(opReportTemplateCatalog)) {
  for (const name of names) {
    if (opReportTemplates[name]) continue;
    opReportTemplates[name] = {
      title: name,
      diagnosis: `Indikation für ${name}`,
      findings: `Fachgebiet: ${category}\nIndikation:\nIntraoperativer Befund:\nBeteiligte Strukturen:`,
      treatment: `Lagerung:\nZugang:\nOperatives Vorgehen:\nVerwendete Materialien:\nWundverschluss:\nDrainagen:`,
      course: `Perioperativ stabil.\nAkute Komplikationen:\nNachsorge und Kontrollen:\nOperateur/-in:`,
    };
  }
}
const navigation = [
  { id: 'dashboard', label: 'Übersicht', symbol: 'ÜB', roles: ['admin', 'klinik'] },
  { id: 'patients', label: 'Patienten', symbol: 'PA', roles: ['admin', 'klinik'] },
  { id: 'floorplan', label: 'Belegung', symbol: 'PL', roles: ['admin', 'klinik'] },
  { id: 'surgeries', label: 'OP-Plan', symbol: 'OP', roles: ['admin', 'klinik'] },
  { id: 'prearrivals', label: 'Voranmeldungen', symbol: 'RD', roles: ['admin', 'klinik'] },
  { id: 'rescue', label: 'Einsätze', symbol: 'LR', roles: ['admin', 'klinik'] },
  { id: 'consults', label: 'Konsile', symbol: 'KO', roles: ['klinik'], permission: 'canManageConsults' },
  { id: 'applications', label: 'Bewerbungen', symbol: 'BW', roles: ['admin', 'klinik'], permission: 'canManagePersonnel' },
  { id: 'requests', label: 'Anträge', symbol: 'AN', roles: ['admin', 'klinik'], permission: 'canManageRequests' },
  { id: 'staff', label: 'Personal', symbol: 'PE', roles: ['admin', 'klinik'], permission: 'canManagePersonnel' },
  { id: 'workflows', label: 'Abläufe', symbol: 'AB', roles: ['admin', 'klinik'] },
  { id: 'users', label: 'Benutzerkonten', symbol: 'BK', roles: ['admin'] },
  { id: 'wiki', label: 'Medikamenten-Wiki', symbol: 'WI', roles: ['admin', 'klinik'] },
];
const navigationSections = [
  { id: 'start', label: 'Arbeitsplatz', shortLabel: 'Start', items: ['dashboard', 'workflows'] },
  { id: 'versorgung', label: 'Patientenversorgung', shortLabel: 'Versorgung', items: ['patients', 'floorplan', 'surgeries', 'prearrivals', 'rescue', 'consults'] },
  { id: 'verwaltung', label: 'Personal & Verwaltung', shortLabel: 'Verwaltung', items: ['applications', 'requests', 'staff', 'users'] },
  { id: 'wissen', label: 'Fachwissen', shortLabel: 'Wissen', items: ['wiki'] },
];
function navigationForCurrentUser() {
  return navigation.filter((item) => item.roles.includes(state.user.role)
    && (!item.permission || state.user[item.permission]
      || (item.permission === 'canManagePersonnel' && state.user.role === 'admin')));
}

function navigationSectionsForCurrentUser() {
  const availableItems = navigationForCurrentUser();
  return navigationSections.map((section) => ({
    ...section,
    items: availableItems.filter((item) => section.items.includes(item.id)),
  })).filter((section) => section.items.length);
}

function canReviewPsychologicalRequests() {
  return Boolean(state.user?.canManageRequests);
}

function canManagePersonnel() {
  return Boolean(state.user?.role === 'admin' || state.user?.canManagePersonnel);
}

function staffSpecializations(person) {
  if (Array.isArray(person?.specializations)) return person.specializations;
  return person?.specialization ? [person.specialization] : [];
}

function specializationChoices(person = null) {
  const selected = staffSpecializations(person);
  return `<fieldset class="specialization-group"><legend>Fachrichtungen</legend><div class="specialization-options">${medicalSpecializations.map((specialization) => `<label class="check-label"><input type="checkbox" name="specializations" value="${escapeHtml(specialization)}" ${selected.includes(specialization) ? 'checked' : ''}> ${escapeHtml(specialization)}</label>`).join('')}</div></fieldset>`;
}

const destinationOptions = [
  { id: 'Schockraum', label: 'Schockraum' },
  { id: 'Notaufnahme', label: 'Notaufnahme' },
  { id: 'Diagnostik', label: 'Diagnostik · CT, MRT, Röntgen, Sprechzimmer' },
  { id: 'Intensivstation', label: 'Intensivstation' },
  { id: 'Normalstation', label: 'Normalstation' },
  { id: 'OP', label: 'Operationssaal' },
];

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

function patientDisplayName(patient) {
  const realName = [patient.lastName, patient.firstName].filter(Boolean).join(', ');
  if (realName) return realName;
  return patient.codename ? `Deckname: ${patient.codename}` : 'Unbekannter Patient';
}

function triageLabel(category) {
  return ({ SKI: 'SK I · Rot', SKII: 'SK II · Gelb', SKIII: 'SK III · Grün', SKIV: 'SK IV · Blau' })[category] || category;
}

function initials(value = '') {
  return value.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'UK';
}

function formatDate(value, includeTime = false) {
  if (!value) return 'Nicht angegeben';
  const date = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T12:00:00`)
    : new Date(value);
  if (Number.isNaN(date.getTime())) return escapeHtml(value);
  return new Intl.DateTimeFormat('de-DE', includeTime
    ? { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }
    : { day: '2-digit', month: '2-digit', year: 'numeric' }).format(date);
}

function showToast(message, error = false) {
  toast.textContent = message;
  toast.classList.toggle('error', error);
  toast.classList.add('visible');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove('visible'), 3600);
}

const prearrivalAlerts = { timer: null, generation: 0, checking: false, seen: null, failed: false, audio: null };

function stopPrearrivalAlerts() {
  clearInterval(prearrivalAlerts.timer);
  prearrivalAlerts.timer = null;
  prearrivalAlerts.generation++;
  prearrivalAlerts.checking = false;
  prearrivalAlerts.seen = null;
  prearrivalAlerts.failed = false;
}

function playPrearrivalAlarm() {
  const audio = prearrivalAlerts.audio;
  if (!audio || audio.state !== 'running') return false;
  for (let index = 0; index < 3; index++) {
    const start = audio.currentTime + index * 0.8;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = 740;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.18, start + 0.05);
    gain.gain.setValueAtTime(0.18, start + 0.45);
    gain.gain.linearRampToValueAtTime(0, start + 0.5);
    oscillator.connect(gain);
    gain.connect(audio.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.5);
  }
  return true;
}

async function enablePrearrivalAlarm(button) {
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) throw new Error('Dieser Browser unterstützt den Alarmton nicht.');
  prearrivalAlerts.audio ||= new AudioContext();
  const notificationPermission = window.Notification?.permission === 'default'
    ? window.Notification.requestPermission()
    : null;
  await prearrivalAlerts.audio.resume();
  if (prearrivalAlerts.audio.state !== 'running') throw new Error('Der Alarmton wurde vom Browser blockiert.');
  button.textContent = '🔔';
  button.title = 'Alarmton für Voranmeldungen aktiviert';
  button.setAttribute('aria-label', button.title);
  document.querySelector('[data-prearrival-alarm-hint]')?.remove();
  if (notificationPermission) await notificationPermission;
  showToast('Alarmton aktiviert. Das Portal muss geöffnet bleiben.');
}

async function checkPrearrivalAlerts(generation) {
  if (prearrivalAlerts.checking || !state.user || generation !== prearrivalAlerts.generation) return;
  prearrivalAlerts.checking = true;
  try {
    const ids = await api('/api/prearrival-alerts', { cache: 'no-store' });
    if (!state.user || generation !== prearrivalAlerts.generation) return;
    if (prearrivalAlerts.seen && ids.some((id) => !prearrivalAlerts.seen.has(id))) {
      const soundPlayed = playPrearrivalAlarm();
      showToast(soundPlayed
        ? 'Neue Rettungsdienst-Voranmeldung eingegangen.'
        : 'Neue Rettungsdienst-Voranmeldung. Alarmton über die Glocke aktivieren.');
      if (window.Notification?.permission === 'granted') {
        try {
          new window.Notification('Neue Rettungsdienst-Voranmeldung', { body: 'Eine neue Voranmeldung ist im Klinikportal eingegangen.' });
        } catch (error) {
          console.warn('Browser-Benachrichtigung konnte nicht angezeigt werden:', error);
        }
      }
    }
    prearrivalAlerts.seen = new Set(ids);
    prearrivalAlerts.failed = false;
  } catch (error) {
    if (generation === prearrivalAlerts.generation && !prearrivalAlerts.failed) {
      prearrivalAlerts.failed = true;
      showToast(`Voranmeldungen können nicht überwacht werden: ${error.message}`, true);
    }
  } finally {
    if (generation === prearrivalAlerts.generation) prearrivalAlerts.checking = false;
  }
}

function startPrearrivalAlerts() {
  stopPrearrivalAlerts();
  const generation = prearrivalAlerts.generation;
  void checkPrearrivalAlerts(generation);
  prearrivalAlerts.timer = setInterval(() => checkPrearrivalAlerts(generation), 30000);
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers },
    body: options.body ? JSON.stringify(options.body) : undefined,
    signal: options.signal || AbortSignal.timeout(15000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Die Anfrage ist fehlgeschlagen.');
  return data;
}

function brand(className = '') {
  return `<a class="brand ${className}" href="#" aria-label="Universitätsklinikum Fichtenried"><img class="brand-logo" src="/ukf-logo.svg" alt=""><span class="brand-name">Universitätsklinikum<small>Fichtenried · FiveM</small></span></a>`;
}

const publicNavigation = [
  { id: 'start', label: 'Startseite' },
  { id: 'clinic', label: 'Klinikum' },
  { id: 'air', label: 'Luftrettung' },
  { id: 'rescue', label: 'Rettungsdienst' },
  { id: 'apply', label: 'Bewerbung & Anträge' },
];

function publicPanel(id, title, content) {
  const active = state.publicTab === id;
  return `<section id="public-panel-${id}" class="public-panel public-panel-${id}" role="tabpanel" aria-label="${title}" ${active ? '' : 'hidden'}>${content}</section>`;
}

function publicInfoPanel(id, index, eyebrow, title, description, image, alt, facts, secondaryImage = '') {
  const supportingPhoto = secondaryImage ? `<figure class="public-info-photo public-info-photo-secondary"><img src="/images/${secondaryImage}" alt="Empfangsbereich des Klinikums"><figcaption>Willkommen am UKF</figcaption></figure>` : '';
  return publicPanel(id, title, `<div class="public-info-layout"><div class="public-info-images"><figure class="public-info-photo"><img src="/images/${image}" alt="${alt}"><figcaption><span>${index} / 03</span> Universitätsklinikum Fichtenried</figcaption></figure>${supportingPhoto}</div><div class="public-info-copy"><div class="eyebrow">${eyebrow}</div><h1 class="serif">${title}</h1><p>${description}</p><ul class="public-facts">${facts.map((fact) => `<li><span aria-hidden="true">＋</span>${fact}</li>`).join('')}</ul><button class="button public-cta" type="button" data-public-tab="apply">Bewerbung & Anträge <span aria-hidden="true">→</span></button></div></div>`);
}

function publicApplicationPanel() {
  const isApplication = state.publicSubmissionType === 'Bewerbung';
  const canSubmit = state.applicantUser && !state.applicantUser.passwordChangeRequired && !state.applicantPasswordMode;
  const openDepartments = state.openApplicationDepartments;
  const departmentHint = openDepartments === null
    ? 'Die Bewerbungsbereiche konnten nicht geladen werden. Bitte aktualisiere die Seite.'
    : openDepartments.length ? '' : 'Zurzeit werden keine Bewerbungen angenommen. Anträge können weiterhin eingereicht werden.';
  return publicPanel('apply', 'Bewerbung und Anträge', `<div class="public-join"><div class="join-heading"><div class="eyebrow">Dein nächster Schritt</div><h1 class="serif">Hier beginnt dein<br><em>Weg am UKF.</em></h1><p>Bewirb dich bei uns oder reiche ein Anliegen ein – ganz ohne E-Mail-Adresse. Rückfragen beantwortest du direkt in deinem geschützten Portal.</p><div class="join-assurance"><span aria-hidden="true">✳</span> Geschützter Nachrichtenbereich <span aria-hidden="true">·</span> Keine E-Mail nötig</div></div>
    <div class="join-form-card">${state.applicantUser ? `<div class="notice-strip">Öffentliches Konto: ${escapeHtml(state.applicantUser.username)} · <button class="text-button" type="button" data-action="applicant-logout">Abmelden</button>${state.applicantUser.passwordChangeRequired ? '' : ' · <button class="text-button" type="button" data-action="applicant-change-password">Passwort ändern</button>'}</div>` : ''}
      ${canSubmit ? `<div class="submission-tabs" role="tablist" aria-label="Anliegen wählen"><button type="button" role="tab" aria-selected="${isApplication}" class="${isApplication ? 'active' : ''}" data-submission-type="Bewerbung"><span>01</span> Bewerbung</button><button type="button" role="tab" aria-selected="${!isApplication}" class="${!isApplication ? 'active' : ''}" data-submission-type="Antrag"><span>02</span> Antrag stellen</button></div>
      <form id="application-form" class="join-form">
        <input type="hidden" name="submissionType" value="${isApplication ? 'Bewerbung' : 'Antrag'}">
        <div class="form-grid">
          <div class="field"><label for="firstName">Vorname *</label><input id="firstName" name="firstName" autocomplete="given-name" required maxlength="80" placeholder="Vorname"></div>
          <div class="field"><label for="lastName">Nachname *</label><input id="lastName" name="lastName" autocomplete="family-name" required maxlength="80" placeholder="Nachname"></div>
          <div class="field full"><label for="discord">Discord-Name <span class="optional">(optional)</span></label><input id="discord" name="discord" maxlength="120" placeholder="Dein Discord-Name"></div>
          <div class="field full" data-application-field ${isApplication ? '' : 'hidden'}><label for="department">Gewünschter Bereich *</label><select id="department" name="department" ${isApplication ? 'required' : ''} ${openDepartments?.length ? '' : 'disabled'}><option value="">Bitte auswählen</option>${(openDepartments || []).map((department) => `<option>${escapeHtml(department)}</option>`).join('')}</select>${departmentHint ? `<span class="hint">${departmentHint}</span>` : ''}</div>
          <div class="field full" data-application-field ${isApplication ? '' : 'hidden'}><label for="experience">Erfahrung und Qualifikationen <span class="optional">(optional)</span></label><textarea id="experience" name="experience" maxlength="2000" placeholder="Welche Erfahrungen bringst du mit?"></textarea></div>
          <div class="field full" data-application-field ${isApplication ? '' : 'hidden'}><label for="motivation">Deine Motivation *</label><textarea id="motivation" name="motivation" ${isApplication ? 'required' : ''} maxlength="4000" placeholder="Was möchtest du bei uns bewegen?"></textarea></div>
          <div class="field full" data-request-field ${isApplication ? 'hidden' : ''}><label for="requestType">Art des Antrags *</label><select id="requestType" name="requestType" ${isApplication ? '' : 'required'}><option value="">Bitte auswählen</option><option>Beschwerde</option><option>Allgemeiner Antrag</option><option>Psychologisches Gutachten</option><option>Sonstiges Anliegen</option></select></div>
          <div class="field full" data-request-field ${isApplication ? 'hidden' : ''}><label for="requestText">Worum geht es? *</label><textarea id="requestText" name="requestText" ${isApplication ? '' : 'required'} maxlength="4000" placeholder="Beschreibe dein Anliegen. Bitte teile hier keine echten Gesundheitsdaten."></textarea></div>
        </div>
        <div id="application-result"></div>
        <div class="join-form-footer"><p>Bitte keine echten medizinischen oder besonders sensiblen Daten eintragen.</p><button class="button" type="submit" ${isApplication && !openDepartments?.length ? 'disabled' : ''}>${isApplication ? 'Bewerbung absenden' : 'Antrag einreichen'} <span aria-hidden="true">→</span></button></div>
      </form>
      ` : state.applicantUser ? `<form id="applicant-password-form" class="login-form"><h3>Passwort ändern</h3><p>${state.applicantUser.passwordChangeRequired ? 'Bitte ändere das vorläufige Passwort, bevor du deine Vorgänge öffnest.' : 'Wähle ein neues Passwort.'}</p><div class="field"><label for="applicant-current-password">Bisheriges Passwort</label><input id="applicant-current-password" name="currentPassword" type="password" autocomplete="current-password" maxlength="128" required></div><div class="field"><label for="applicant-new-password">Neues Passwort (mind. 12 Zeichen)</label><input id="applicant-new-password" name="newPassword" type="password" autocomplete="new-password" minlength="12" maxlength="128" required></div><button class="button" type="submit">Passwort ändern</button>${state.applicantUser.passwordChangeRequired ? '' : '<button class="text-button" type="button" data-action="applicant-cancel-password">Abbrechen</button>'}</form>`
        : `<form id="applicant-auth-form" class="login-form"><h3>${state.applicantAuthMode === 'register' ? 'Öffentliches Konto erstellen' : 'Öffentliches Konto anmelden'}</h3><p>Für neue Bewerbungen und Anträge benötigst du ein öffentliches Konto. Es berechtigt nicht zum Mitarbeiterbereich.</p><div class="field"><label for="applicant-username">Benutzername</label><input id="applicant-username" name="username" autocomplete="username" minlength="3" maxlength="40" required>${state.applicantAuthMode === 'register' ? '<span class="hint">3 bis 40 Zeichen: Buchstaben A–Z, Zahlen, Punkt, Bindestrich oder Unterstrich.</span>' : ''}</div><div class="field"><label for="applicant-password">Passwort ${state.applicantAuthMode === 'register' ? '(mind. 12 Zeichen)' : ''}</label><input id="applicant-password" name="password" type="password" autocomplete="${state.applicantAuthMode === 'register' ? 'new-password' : 'current-password'}" ${state.applicantAuthMode === 'register' ? 'minlength="12"' : ''} maxlength="128" required></div><button class="button" type="submit">${state.applicantAuthMode === 'register' ? 'Konto erstellen' : 'Anmelden'}</button><button class="text-button" type="button" data-action="applicant-toggle-auth">${state.applicantAuthMode === 'register' ? 'Schon registriert? Anmelden' : 'Noch kein Konto? Registrieren'}</button><p class="hint">Passwort vergessen? Wende dich an die Klinikleitung. Deine Identität muss vor einem Zurücksetzen unabhängig geprüft werden.</p></form>`}
      <div id="applicant-portal">${renderApplicantPortal()}</div>
    </div>
  </div>`);
}

function publicApplication() {
  const active = (id) => state.publicTab === id;
  const home = publicPanel('start', 'Startseite', `<section class="public-hero"><img class="public-hero-image" src="/images/clinic-campus.jpg" alt=""><div class="public-hero-shade"></div>
    <div class="public-hero-content"><div class="eyebrow">Universitätsklinikum Fichtenried <span class="public-live-dot"></span> Für die Region da</div><h1 class="serif">Gemeinsam für<br><em>ein gesundes Morgen.</em></h1><p>Ein Haus. Viele Möglichkeiten. Entdecke unsere Teams in der Klinik, im Rettungsdienst und in der Luftrettung.</p><div class="public-hero-actions"><button class="button public-cta" type="button" data-public-tab="apply">Jetzt bewerben <span aria-hidden="true">→</span></button></div></div>
    <div class="hero-caption"><span class="hero-caption-mark">UKF</span><span>Universitätsklinikum<br><strong>Fichtenried</strong></span><span class="hero-caption-divider"></span><span>Standort Fichtenried<br><strong>Rund um die Uhr im Einsatz</strong></span></div>
    <nav class="public-home-shortcuts" aria-label="Einrichtungen entdecken"><button type="button" data-public-tab="clinic"><span>01</span> Klinikum <strong>→</strong></button><button type="button" data-public-tab="air"><span>02</span> Luftrettung <strong>→</strong></button><button type="button" data-public-tab="rescue"><span>03</span> Rettungsdienst <strong>→</strong></button></nav>
  </section>`);
  const pages = [
    home,
    publicInfoPanel('clinic', '01', 'Medizin mit Haltung', 'Ein Krankenhaus.<br><em>Ein starkes Miteinander.</em>', 'Im Universitätsklinikum Fichtenried verbinden wir moderne Akutversorgung mit einem Team, das füreinander einsteht. Ob im Schockraum, auf Station oder am Empfang – jede Rolle trägt dazu bei, dass Menschen gut versorgt werden.', 'clinic-trauma.jpg', 'Behandlungsraum in der Notfallversorgung', ['Notaufnahme und Schockraum', 'Stationäre Versorgung', 'Medizinische und pflegerische Teams']),
    publicInfoPanel('air', '02', 'Schnelle Hilfe aus der Luft', 'Wenn jede Minute<br><em>entscheidet.</em>', 'Unsere hauseigene Luftrettung ergänzt die Versorgung am Boden. Pilot:innen und medizinisches Fachpersonal arbeiten Hand in Hand, um schnelle Hilfe dorthin zu bringen, wo sie gebraucht wird.', 'air-rescue.jpg', 'Rettungshubschrauber der Fichtenrieder Luftrettung', ['Pilot:innen und Flugnotärzt:innen', 'Koordinierte Luftrettung', 'Direkte Übergabe an die Klinik']),
    publicInfoPanel('rescue', '03', 'Hilfe vor Ort', 'Nah dran, wenn es<br><em>darauf ankommt.</em>', 'Der hauseigene Rettungsdienst begleitet Menschen vom Einsatzort bis zur Übergabe im Klinikum. Einsatzteams, Fahrzeuge und Klinikpersonal arbeiten dafür eng zusammen.', 'rescue-fleet.jpg', 'Einsatzfahrzeuge des hauseigenen Rettungsdienstes', ['Präklinische Versorgung', 'Eng abgestimmte Übergaben', 'Teil eines gemeinsamen Teams']),
    publicApplicationPanel(),
  ].join('');
  return `<div class="public-site">
    <header class="public-header">${brand('public-brand')}
      <nav class="public-nav" role="tablist" aria-label="Klinikportal">${publicNavigation.map((tab) => `<button class="${active(tab.id) ? 'active' : ''}" type="button" role="tab" aria-selected="${active(tab.id)}" aria-controls="public-panel-${tab.id}" data-public-tab="${tab.id}">${tab.label}</button>`).join('')}</nav>
      <div class="public-header-actions"><button class="public-login" type="button" data-action="login"><span aria-hidden="true">♙</span> Mitarbeiterbereich</button><button class="theme-toggle" type="button" data-action="theme-toggle" aria-label="Farbschema wechseln">${document.documentElement.dataset.theme === 'dark' ? '☀' : '☾'}</button></div>
    </header>
    <main class="public-main">${pages}</main>
    <footer class="public-bottom"><span>Universitätsklinikum Fichtenried <small>· Für die Region. Für die Menschen.</small></span><a href="/impressum.html">Impressum</a></footer>
  </div>`;
}

function renderApplicantPortal() {
  const tracked = state.trackedApplication;
  if (!tracked) return '';
  const selector = state.applicantAccesses.length > 1 ? `<label class="portal-selector">Vorgang auswählen<select data-applicant-select>${state.applicantAccesses.map((entry) => `<option value="${escapeHtml(entry.id)}" ${entry.id === tracked.id ? 'selected' : ''}>${escapeHtml(entry.label || `Vorgang ${entry.id.slice(0, 8)}`)}</option>`).join('')}</select></label>` : '';
  if (tracked.error) return `<div class="applicant-portal">${selector}<strong>Dein Portal konnte nicht geladen werden.</strong><p>${escapeHtml(tracked.error)}</p></div>`;
  if (!tracked.application) return `<div class="applicant-portal">${selector}<strong>Dein geschützter Nachrichtenbereich wird geladen …</strong></div>`;
  const item = tracked.application;
  const interview = item.interviewAt ? ` <span>·</span> Gesprächstermin: ${formatDate(item.interviewAt, true)}` : '';
  const contactTeam = item.submissionType === 'Antrag' ? 'den zuständigen Fachdienst' : 'die Personalverwaltung';
  const contactTeamDative = item.submissionType === 'Antrag' ? 'dem zuständigen Fachdienst' : 'der Personalverwaltung';
  return `<section class="applicant-portal">${selector}<div class="portal-heading"><div><span class="eyebrow">Dein persönlicher Bereich</span><h3 class="serif">${escapeHtml(item.submissionType === 'Antrag' ? 'Dein Antrag' : 'Deine Bewerbung')}</h3></div><span class="portal-status">${escapeHtml(item.status)}</span></div><p class="portal-summary">${escapeHtml(item.submissionType === 'Antrag' ? item.requestType : item.department)} <span>·</span> Eingereicht am ${formatDate(item.createdAt)}${interview}</p><div class="message-list">${(item.messages || []).length ? item.messages.map((message) => renderSubmissionMessage(message, item.id, 'applicant')).join('') : `<p class="message-empty">Hier kannst du direkt mit ${contactTeamDative} schreiben.</p>`}</div><form id="applicant-message-form" class="message-form"><label class="sr-only" for="applicant-message">Nachricht an ${contactTeam}</label><textarea id="applicant-message" name="text" ${item.submissionType === 'Antrag' ? '' : 'required'} maxlength="2000" placeholder="Schreibe eine Nachricht …"></textarea>${item.submissionType === 'Antrag' ? attachmentInput('applicant') : ''}<button class="button" type="submit">Senden <span aria-hidden="true">→</span></button></form><p class="portal-footnote">${tracked.token ? 'Dieser ältere Zugang ist nur in diesem Browser gespeichert. ' : 'Dieser Vorgang ist in deinem öffentlichen Konto gespeichert. '}Bitte keine echten medizinischen oder besonders sensiblen Daten hochladen.</p></section>`;
}

function attachmentInput(prefix) {
  return `<label class="attachment-input" for="${prefix}-attachment">Dokument (PDF, PNG, JPEG; max. 512 KB, 20 Dateien und 5 MB pro Antrag)<input id="${prefix}-attachment" name="attachment" type="file" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"></label>`;
}

function renderSubmissionMessage(message, applicationId, ownType) {
  const attachment = message.attachment ? `<button type="button" class="text-button attachment-download" data-download-attachment="${escapeHtml(message.attachment.id)}" data-application-id="${escapeHtml(applicationId)}">${escapeHtml(message.attachment.name)} herunterladen</button>` : '';
  return `<article class="message-bubble ${message.authorType === ownType ? 'from-applicant' : ''}"><strong>${escapeHtml(message.author)}</strong>${message.text ? `<p>${escapeHtml(message.text)}</p>` : ''}${attachment}<time>${formatDate(message.createdAt, true)}</time></article>`;
}

function readApplicantAccesses() {
  const saved = localStorage.getItem('ukf-application-accesses');
  const entries = saved ? JSON.parse(saved) : [];
  if (!Array.isArray(entries)) throw new Error('Die gespeicherten Zugänge sind ungültig.');
  const legacy = localStorage.getItem('ukf-application-access');
  if (legacy) {
    const entry = JSON.parse(legacy);
    if (entry?.id && entry?.token && !entries.some((item) => item.id === entry.id)) entries.push(entry);
  }
  if (entries.some((entry) => !entry || typeof entry.id !== 'string' || typeof entry.token !== 'string')) throw new Error('Die gespeicherten Zugänge sind ungültig.');
  return entries.map(({ id, token, label }) => ({ id, token, label }));
}

async function loadApplicantPortal(selectedId) {
  let tracked;
  try {
    const legacy = readApplicantAccesses().map((entry) => ({ ...entry, label: `${entry.label || `Vorgang ${entry.id.slice(0, 8)}`} (älterer Browserzugang)` }));
    const accountItems = state.applicantUser && !state.applicantUser.passwordChangeRequired
      ? await api('/api/applicant/applications') : [];
    state.applicantAccesses = [...legacy, ...accountItems.map((item) => ({
      id: item.id, label: `${item.submissionType === 'Antrag' ? item.requestType : 'Bewerbung'} · ${item.id.slice(0, 8)}`,
    }))];
    state.trackedApplication = null;
    if (!state.applicantAccesses.length) return;
    const selected = state.applicantAccesses.find((entry) => entry.id === selectedId)
      || state.applicantAccesses.find((entry) => entry.id === localStorage.getItem('ukf-application-selected'))
      || state.applicantAccesses[state.applicantAccesses.length - 1];
    localStorage.setItem('ukf-application-selected', selected.id);
    tracked = { ...selected };
    state.trackedApplication = tracked;
    const item = await api(`/api/applications/${encodeURIComponent(tracked.id)}/messages`, {
      headers: applicantHeaders(tracked),
    });
    tracked.application = item;
    if (selected.token) {
      const entries = readApplicantAccesses();
      const stored = entries.find((entry) => entry.id === selected.id);
      if (stored) stored.label = `${item.submissionType === 'Antrag' ? item.requestType : 'Bewerbung'} · ${item.id.slice(0, 8)}`;
      localStorage.setItem('ukf-application-accesses', JSON.stringify(entries));
    }
  } catch (error) {
    if (tracked) tracked.error = error.message;
    else state.trackedApplication = { error: error.message };
  }
}

function applicantHeaders(tracked) {
  return { 'X-Applicant-Portal': '1', ...(tracked?.token ? { Authorization: `Bearer ${tracked.token}` } : {}) };
}

async function messageData(form, data) {
  const file = form.elements.attachment?.files[0];
  delete data.attachment;
  if (file) {
    if (!file.size || file.size > 512 * 1024) throw new Error('Die Datei muss zwischen 1 Byte und 512 KB groß sein.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 8192) binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
    data.attachment = { name: file.name, data: btoa(binary) };
  }
  return data;
}

function loginPage(setupNeeded = false) {
  const setupFields = setupNeeded ? `<div class="field"><label for="displayName">Anzeigename</label><input id="displayName" name="displayName" required maxlength="80" placeholder="Vor- und Nachname"></div>` : '';
  return `<main class="login-page"><section class="login-card">
    ${brand()}
    <h1 class="serif">${setupNeeded ? 'Klinik einrichten' : 'Willkommen zurück'}</h1>
    <p>${setupNeeded ? 'Lege das erste Administrationskonto für dein Klinikportal an.' : 'Melde dich mit deinem persönlichen Klinikzugang an.'}</p>
    ${setupNeeded ? '<div class="notice-strip" style="margin-bottom:18px">Das Passwort muss mindestens 12 Zeichen lang sein. Weitere Konten legst du nach dem Login im Bereich Benutzer an.</div>' : ''}
    <form id="login-form" class="login-form" data-setup="${setupNeeded}">
      ${setupFields}
      <div class="field"><label for="username">Benutzername</label><input id="username" name="username" autocomplete="username" required minlength="3" maxlength="40"></div>
      <div class="field"><label for="password">Passwort</label><input id="password" name="password" type="password" autocomplete="${setupNeeded ? 'new-password' : 'current-password'}" required minlength="${setupNeeded ? '12' : '1'}"></div>
      <button class="button wide" type="submit">${setupNeeded ? 'Administration einrichten' : 'Anmelden'} <span aria-hidden="true">→</span></button>
    </form>
    <div class="back-link"><button class="text-button" type="button" data-action="public">← Zur Bewerbungsseite</button></div>
    <button class="theme-toggle public-theme-toggle" type="button" data-action="theme-toggle" aria-label="Farbschema wechseln">${document.documentElement.dataset.theme === 'dark' ? '☀ Helles Design' : '☾ Dunkles Design'}</button>
    <footer class="public-legal"><a href="/impressum.html">Impressum</a></footer>
  </section></main>`;
}

function pageHeading(eyebrow, title, description, action = '') {
  return `<header class="page-heading"><div><div class="eyebrow">${eyebrow}</div><h1 class="serif">${title}</h1><p>${description}</p></div>${action ? `<div class="heading-actions">${action}</div>` : ''}</header>`;
}

function button(label, action, icon = '+', style = '') {
  return `<button class="button ${style}" type="button" data-action="${action}"><span aria-hidden="true">${icon}</span>${label}</button>`;
}

function layout(content) {
  const sections = navigationSectionsForCurrentUser();
  const activeSection = sections.find((section) => section.items.some((item) => item.id === state.view)) || sections[0];
  const active = activeSection?.items.find((item) => item.id === state.view);
  const now = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
  const desktopNavigation = sections.map((section) => `<section class="nav-section"><h2 class="nav-label">${section.label}</h2><div class="nav-list">${section.items.map((item) => `<button class="nav-item ${state.view === item.id ? 'active' : ''}" type="button" data-view="${item.id}" ${state.view === item.id ? 'aria-current="page"' : ''}><span class="nav-symbol" aria-hidden="true">${item.symbol}</span><span>${item.label}</span></button>`).join('')}</div></section>`).join('');
  const mobileSections = sections.map((section) => `<button class="mobile-group-tab ${section.id === activeSection?.id ? 'active' : ''}" type="button" data-nav-group="${section.id}" aria-current="${section.id === activeSection?.id ? 'page' : 'false'}"><span class="mobile-group-symbol" aria-hidden="true">${section.id === activeSection?.id ? '•' : '·'}</span>${section.shortLabel}</button>`).join('');
  const mobileSubnavigation = activeSection?.items.length > 1
    ? `<nav class="mobile-subnav" aria-label="${activeSection.label}">${activeSection.items.map((item) => `<button class="mobile-subnav-item ${state.view === item.id ? 'active' : ''}" type="button" data-view="${item.id}" ${state.view === item.id ? 'aria-current="page"' : ''}>${item.label}</button>`).join('')}</nav>`
    : '';
  return `<div class="app-layout"><aside class="sidebar">
    ${brand()}
    <nav class="nav-groups" aria-label="Hauptnavigation">${desktopNavigation}</nav>
    <nav class="mobile-group-nav" aria-label="Arbeitsbereiche">${mobileSections}</nav>
    <div class="sidebar-bottom"><div class="user-block"><span class="avatar">${escapeHtml(initials(state.user.displayName))}</span><span class="user-meta"><strong>${escapeHtml(state.user.displayName)}</strong><small>${roleLabels[state.user.role]}</small></span></div><button class="logout-button" type="button" data-action="logout" title="Abmelden">⏻&nbsp; Abmelden</button></div>
  </aside><main class="main"><header class="topbar"><div class="window-controls" aria-hidden="true"><span></span><span></span><span></span></div><span class="crumb">${active?.label || 'Desktop'} <small>${activeSection?.label || 'UKF Fichtenried'}</small></span><span class="topbar-date">${now}</span><div class="topbar-actions"><button class="theme-toggle" type="button" data-action="enable-prearrival-alarm" title="${prearrivalAlerts.audio?.state === 'running' ? 'Alarmton für Voranmeldungen aktiviert' : 'Alarmton für Voranmeldungen aktivieren'}" aria-label="${prearrivalAlerts.audio?.state === 'running' ? 'Alarmton für Voranmeldungen aktiviert' : 'Alarmton für Voranmeldungen aktivieren'}">${prearrivalAlerts.audio?.state === 'running' ? '🔔' : '🔕'}</button><button class="theme-toggle" type="button" data-action="theme-toggle" title="${document.documentElement.dataset.theme === 'dark' ? 'Helles Design' : 'Dunkles Design'}" aria-label="Farbschema wechseln">${document.documentElement.dataset.theme === 'dark' ? '☀' : '☾'}</button><button class="topbar-logout" type="button" data-action="logout" title="Abmelden" aria-label="Abmelden">⏻</button></div></header>${mobileSubnavigation}<div class="content">${content}</div></main></div><div id="modal-root"></div>`;
}

function stat(label, value, tone = '') {
  return `<article class="stat"><div class="stat-top"><span>${label}</span><span class="stat-mark ${tone}"></span></div><div class="stat-value">${value}</div></article>`;
}

function dashboardView() {
  const activePatients = state.patients.filter((patient) => patient.status === 'Stationär');
  const pendingApplications = state.applications.filter((application) => !['Angenommen', 'Abgelehnt'].includes(application.status));
  const pendingRequests = state.requests.filter((item) => !['Angenommen', 'Abgelehnt'].includes(item.status));
  const newPrearrivals = state.prearrivals.filter((item) => item.status === 'Neu');
  const plannedSurgeries = state.patients.flatMap((patient) => patient.surgeries.map((surgery) => ({ ...surgery, patient })));
  const recent = state.patients.flatMap((patient) => patient.events.map((event) => ({ ...event, name: patientDisplayName(patient) })))
    .sort((left, right) => new Date(right.at) - new Date(left.at)).slice(0, 5);
  const canMedical = ['admin', 'klinik'].includes(state.user.role);
  const canPersonnel = canManagePersonnel();
  const stats = [
    canMedical ? stat('Stationäre Patienten', activePatients.length) : '',
    canPersonnel ? stat('Offene Bewerbungen', pendingApplications.length, pendingApplications.length ? 'amber' : '') : '',
    canReviewPsychologicalRequests() ? stat('Offene Anträge', pendingRequests.length, pendingRequests.length ? 'amber' : '') : '',
    canPersonnel ? stat('Personal im Verzeichnis', state.staff.filter((person) => person.status === 'Aktiv').length) : '',
    canMedical ? stat('Geplante Eingriffe', plannedSurgeries.filter((surgery) => surgery.status === 'Geplant').length, 'coral') : '',
    canMedical ? stat('Neue Voranmeldungen', newPrearrivals.length, newPrearrivals.length ? 'coral' : '') : '',
  ].filter(Boolean).join('');
  const quickLinks = [
    canMedical ? ['Patient aufnehmen', 'patients', '＋'] : null,
    canPersonnel ? ['Bewerbungen sichten', 'applications', '→'] : null,
    canReviewPsychologicalRequests() ? ['Anträge prüfen', 'requests', '→'] : null,
    canMedical ? ['OP-Plan öffnen', 'surgeries', '→'] : null,
    canMedical ? ['Voranmeldungen öffnen', 'prearrivals', '→'] : null,
    canPersonnel ? ['Personalübersicht', 'staff', '→'] : null,
  ].filter(Boolean);
  const availableApps = navigationForCurrentUser();
  const appDescriptions = {
    dashboard: 'Übersicht',
    workflows: 'Aufgaben, Übergaben, Dienstplan',
    patients: 'Akten & Aufnahme',
    floorplan: 'Gebäude & Belegung',
    surgeries: 'Eingriffe',
    prearrivals: 'Rettungsdienst',
    rescue: 'Einsatzstatus & Rettungsmittel',
    wiki: 'Medikamenten-Wiki',
    applications: 'Bewerbungen',
    requests: 'Antragsbearbeitung',
    consults: 'Konsil-Postfach',
    staff: 'Personalakten',
    users: 'Zugriffe',
  };
  return `${pageHeading('Desktop', `Guten Tag, ${escapeHtml(state.user.displayName.split(' ')[0])}.`, 'Wähle eine Anwendung für deinen Arbeitsbereich.')}
    ${prearrivalAlerts.audio?.state === 'running' ? '' : '<div class="notice-strip" data-prearrival-alarm-hint style="margin-bottom:14px">Für neue Rettungsdienst-Voranmeldungen den Alarmton über die Glocke oben aktivieren. Das Portal muss geöffnet bleiben.</div>'}
    <section class="desktop-app-grid" aria-label="UKF Anwendungen">${availableApps.map((item) => `<button type="button" class="desktop-app ${state.view === item.id ? 'active' : ''}" data-view="${item.id}"><span class="desktop-app-icon" aria-hidden="true">${item.symbol}</span><span class="desktop-app-name">${item.label}</span><small>${appDescriptions[item.id]}</small><span class="desktop-app-arrow" aria-hidden="true">→</span></button>`).join('')}</section>
    <section class="stats-grid">${stats || stat('Klinikportal', 'Bereit')}</section>
    <div class="dashboard-grid"><section class="panel"><header class="panel-head"><h2>Aktuelle Patientenbewegungen</h2><small>Letzte Änderungen</small></header><div class="panel-body">${recent.length ? `<div class="history-list">${recent.map((event) => `<div class="history-row"><span class="history-pin"></span><div class="history-text"><strong>${escapeHtml(event.type)} · ${escapeHtml(event.name)}</strong><span>${escapeHtml(event.text)}</span><small>${formatDate(event.at, true)}</small></div></div>`).join('')}</div>` : '<div class="empty-state"><strong>Noch keine Einträge</strong>Aktivitäten in Patientenakten erscheinen hier.</div>'}</div></section>
    <section class="panel"><header class="panel-head"><h2>Schnellzugriff</h2><small>Direkt zu den Arbeitsbereichen</small></header><div class="panel-body quick-links">${quickLinks.map(([label, view, symbol]) => `<a class="quick-link" href="#" data-view="${view}"><span>${label}</span><span aria-hidden="true">${symbol}</span></a>`).join('')}</div></section></div>`;
}

function patientTable(patients) {
  if (!patients.length) return '<div class="empty-state"><strong>Keine Patienten gefunden</strong>Ändere die Suche oder wähle einen anderen Reiter.</div>';
  return `<div class="table-wrap"><table><thead><tr><th>Patient / Fall</th><th>Klasse</th><th>Zielbereich / Raum</th><th>Nächster Schritt</th><th>Status</th><th></th></tr></thead><tbody>${patients.map((patient) => {
    const patientName = patientDisplayName(patient);
    return `<tr><td><strong>${escapeHtml(patientName)}</strong><span class="subline">${escapeHtml(patient.caseId || 'Fall-ID fehlt')}</span></td><td>${patient.triageCategory ? `<span class="badge triage-badge" data-triage-category="${escapeHtml(patient.triageCategory)}">${escapeHtml(triageLabel(patient.triageCategory))}</span>` : '<span class="hint">Nicht gesetzt</span>'}</td><td>${escapeHtml(patient.station || 'Noch nicht zugewiesen')}<span class="subline">${patient.floor ? `${escapeHtml(patient.floor)} · ` : ''}${escapeHtml(patient.bed)}</span></td><td>${escapeHtml(patient.coordination?.nextStep || 'Noch nicht festgelegt')}${patient.coordination?.dueAt ? `<span class="subline">Frist: ${formatDate(patient.coordination.dueAt, true)}</span>` : ''}</td><td><span class="badge ${patient.status === 'Entlassen' ? 'warn' : ''}">${escapeHtml(patient.status)}</span></td><td><button class="table-action" type="button" data-open-patient="${patient.id}">Akte öffnen →</button></td></tr>`;
  }).join('')}</tbody></table></div>`;
}

function filteredPatients() {
  const query = state.query.toLowerCase();
  return state.patients.filter((patient) => {
    const discharged = patient.status === 'Entlassen';
    const matchesTab = state.patientListTab === 'discharged' ? discharged : !discharged;
    const matchesQuery = `${patient.caseId || ''} ${patient.firstName || ''} ${patient.lastName || ''} ${patient.codename || ''} ${patient.station || ''} ${patient.bed || ''} ${patient.coordination?.nextStep || ''}`.toLowerCase().includes(query);
    return matchesTab && matchesQuery && (discharged || state.statusFilter === 'Alle' || patient.status === state.statusFilter);
  });
}

function patientsView() {
  const discharged = state.patientListTab === 'discharged';
  const activeCount = state.patients.filter((patient) => patient.status !== 'Entlassen').length;
  const dischargedCount = state.patients.length - activeCount;
  const statusFilter = discharged ? '' : `<select class="filter-select" data-status-filter aria-label="Status filtern"><option ${state.statusFilter === 'Alle' ? 'selected' : ''}>Alle</option><option ${state.statusFilter === 'Voranmeldung' ? 'selected' : ''}>Voranmeldung</option><option ${state.statusFilter === 'Stationär' ? 'selected' : ''}>Stationär</option></select>`;
  return `${pageHeading('Versorgung', 'Patienten', 'Aufnahmen, Belegungen und Patientenakten.', button('Patient aufnehmen', 'admit-patient', '+'))}
    <div class="floor-tabs patient-list-tabs" role="tablist" aria-label="Patientenübersicht">
      <button id="patient-list-tab-active" class="floor-tab ${discharged ? '' : 'active'}" type="button" role="tab" aria-selected="${!discharged}" aria-controls="patient-list-panel" tabindex="${discharged ? '-1' : '0'}" data-patient-list-tab="active">Aktuelle Patienten (${activeCount})</button>
      <button id="patient-list-tab-discharged" class="floor-tab ${discharged ? 'active' : ''}" type="button" role="tab" aria-selected="${discharged}" aria-controls="patient-list-panel" tabindex="${discharged ? '0' : '-1'}" data-patient-list-tab="discharged">Entlassene Patienten (${dischargedCount})</button>
    </div>
    <div id="patient-list-panel" role="tabpanel" aria-labelledby="patient-list-tab-${state.patientListTab}">
      <div class="search-row"><input class="search-input" type="search" data-search aria-label="Patienten suchen" placeholder="Nach Name, Fall-ID, Station oder Bett suchen" value="${escapeHtml(state.query)}">${statusFilter}</div>
      <div id="patient-list-results">${patientTable(filteredPatients())}</div>
    </div>`;
}

function rescueView() {
  const { missions, vehicles } = state.rescue;
  const availableVehicles = vehicles.filter((vehicle) => vehicle.status === 'Verfügbar');
  const patients = state.patients.filter((patient) => patient.status !== 'Entlassen');
  const missionRows = missions.length ? `<div class="table-wrap"><table><thead><tr><th>Einsatz</th><th>Fall</th><th>Rettungsmittel</th><th>Besatzung / Ziel</th><th>Status</th><th>Zeit</th><th></th></tr></thead><tbody>${missions.map((mission) => {
    const timeline = ['Alarmiert', 'Ausgerückt', 'Vor Ort', 'Transport', 'Übergeben', 'Abgeschlossen'];
    const nextStatus = ['Abgeschlossen', 'Abgebrochen'].includes(mission.status)
      ? ''
      : mission.kind === 'Rettungsdienst' && mission.prearrivalId && mission.status === 'Transport'
        ? 'Übergeben'
        : timeline[timeline.indexOf(mission.status) + 1] || '';
    const timeHistory = (mission.timeline || []).slice().reverse().map((entry) => `${entry.status}: ${formatDate(entry.at, true)}`).join(' · ');
    return `<tr><td><strong>${escapeHtml(mission.code)}</strong><span class="subline">${escapeHtml(mission.kind)}</span></td><td>${escapeHtml(mission.caseId || 'Noch nicht verknüpft')}</td><td>${escapeHtml(mission.vehicleLabel || 'Nicht zugeordnet')}</td><td>${escapeHtml([mission.crew, mission.destination].filter(Boolean).join(' · ') || 'Keine Details')}</td><td><span class="badge ${mission.status === 'Abgebrochen' ? 'alert' : mission.status === 'Abgeschlossen' ? '' : 'warn'}">${escapeHtml(mission.status)}</span><span class="subline mission-time-history">${escapeHtml(timeHistory)}</span></td><td>${formatDate(mission.updatedAt || mission.createdAt, true)}</td><td>${nextStatus ? `<button class="table-action" type="button" data-rescue-mission="${escapeHtml(mission.id)}" data-rescue-status="${escapeHtml(nextStatus)}">→ ${escapeHtml(nextStatus)}</button>` : ''}${!['Abgeschlossen', 'Abgebrochen'].includes(mission.status) ? `<button class="table-action danger-link" type="button" data-rescue-mission="${escapeHtml(mission.id)}" data-rescue-status="Abgebrochen">Abbrechen</button>` : ''}</td></tr>`;
  }).join('')}</tbody></table></div>` : '<div class="empty-state"><strong>Noch keine Einsätze</strong>Lege einen Rettungsdienst- oder Luftrettungseinsatz an.</div>';
  const vehicleRows = vehicles.length ? `<div class="table-wrap"><table><thead><tr><th>Funkrufname</th><th>Typ</th><th>Verfügbarkeit</th><th></th></tr></thead><tbody>${vehicles.map((vehicle) => `<tr><td><strong>${escapeHtml(vehicle.label)}</strong></td><td>${escapeHtml(vehicle.type)}</td><td><span class="badge ${vehicle.status === 'Einsatz' ? 'warn' : vehicle.status === 'Außer Dienst' ? 'alert' : ''}">${escapeHtml(vehicle.status)}</span></td><td>${vehicle.status !== 'Einsatz' ? `<button class="table-action" type="button" data-rescue-vehicle="${escapeHtml(vehicle.id)}" data-vehicle-status="${vehicle.status === 'Verfügbar' ? 'Außer Dienst' : 'Verfügbar'}">${vehicle.status === 'Verfügbar' ? 'Außer Dienst melden' : 'Verfügbar melden'}</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty-state"><strong>Keine Rettungsmittel registriert</strong>Füge Fahrzeuge oder Luftrettungsmittel hinzu.</div>';
  const vehicleChoices = availableVehicles.map((vehicle) => ({ value: vehicle.id, label: `${vehicle.label} · ${vehicle.type}` }));
  const patientChoices = patients.map((patient) => ({ value: patient.id, label: `${patient.caseId} · ${patientDisplayName(patient)}` }));
  return `${pageHeading('Rettungsdienst & Luftrettung', 'Einsatzübersicht', 'Einsatzstatus, Zeitpunkte und Verfügbarkeit der Rettungsmittel.')}
    <div class="rescue-summary">${stat('Aktive Einsätze', missions.filter((mission) => !['Abgeschlossen', 'Abgebrochen'].includes(mission.status)).length, 'amber')}${stat('Verfügbare Rettungsmittel', availableVehicles.length)}${stat('Außer Dienst', vehicles.filter((vehicle) => vehicle.status === 'Außer Dienst').length, 'coral')}</div>
    <section class="panel rescue-panel"><header class="panel-head"><h2>Einsatz anlegen</h2><small>Rettungsmittel wird bis zum Abschluss reserviert</small></header><div class="panel-body"><form id="rescue-mission-form" class="workflow-form">${field('Einsatzart', 'kind', { required: true, choices: ['Rettungsdienst', 'Luftrettung'] })}${field('Verfügbares Rettungsmittel', 'vehicleId', { required: true, choices: vehicleChoices })}${field('Patientenakte verknüpfen', 'patientId', { choices: patientChoices })}${field('Besatzung', 'crew', { maxLength: 200 })}${field('Ziel / Übergabeort', 'destination', { maxLength: 160 })}<button class="button small" type="submit" ${availableVehicles.length ? '' : 'disabled'}>Einsatz alarmieren</button></form></div></section>
    <section class="panel rescue-panel"><header class="panel-head"><h2>Laufende und abgeschlossene Einsätze</h2><small>Chronologische Statusführung</small></header><div class="panel-body">${missionRows}</div></section>
    <section class="panel rescue-panel"><header class="panel-head"><h2>Rettungsmittel</h2><small>Verfügbarkeit wird durch Einsätze verwaltet</small></header><div class="panel-body"><form id="rescue-vehicle-form" class="workflow-form">${field('Typ', 'type', { required: true, choices: ['RTW', 'NEF', 'KTW', 'RTH', 'ITH'] })}${field('Funkrufname', 'label', { required: true, maxLength: 80 })}<button class="button small" type="submit">Rettungsmittel hinzufügen</button></form>${vehicleRows}</div></section>`;
}

function roomOccupant(room) {
  const occupants = state.patients.filter((patient) => patient.status === 'Stationär' && String(patient.roomId) === String(room[0]));
  const capacity = Number(room[9] || 1);
  return occupants.length >= capacity ? occupants[0] : null;
}

function roomOccupants(room) {
  return state.patients.filter((patient) => patient.status === 'Stationär' && String(patient.roomId) === String(room[0]));
}

function destinationSelectorMarkup(mode) {
  const patient = mode === 'transfer' ? state.patients.find((item) => item.id === state.activePatient) : null;
  const allowedRoomIds = state.floorPlan?.destinationCategories?.[state.destinationCategory] || [];
  const options = state.floorPlan?.floors.flatMap((floor) => floor.rooms
    .filter((room) => allowedRoomIds.includes(room[0]))
    .map((room) => ({ floor, room }))) || [];
  const selectedRoom = options.find(({ room }) => String(room[0]) === String(state.selectedRoomId));
  const roomSelectOptions = options.map(({ floor, room }) => {
    const occupants = roomOccupants(room);
    const capacity = Number(room[9] || 1);
    const full = occupants.length >= capacity;
    const label = room[8] || room[0];
    return `<option value="${escapeHtml(room[0])}" ${String(state.selectedRoomId) === String(room[0]) ? 'selected' : ''} ${full ? 'disabled' : ''}>${escapeHtml(`${label} · ${room[1]} · ${floor.shortName}`)}${full ? ' · Belegt' : ''}</option>`;
  }).join('');
  let bedSelect = '';
  if (selectedRoom) {
    const occupants = roomOccupants(selectedRoom.room);
    const capacity = Number(selectedRoom.room[9] || 1);
    if (capacity > 1) {
      bedSelect = `<div class="field"><label for="destination-bed-select">Bettplatz</label><select id="destination-bed-select" class="filter-select destination-bed-select" data-destination-bed-select>${Array.from({ length: capacity }, (_, index) => {
        const bedId = `${selectedRoom.room[0]}-${index + 1}`;
        const occupied = occupants.some((item) => String(item.bedId || `${selectedRoom.room[0]}-1`) === bedId);
        return `<option value="${escapeHtml(bedId)}" ${state.selectedBedId === bedId ? 'selected' : ''} ${occupied ? 'disabled' : ''}>Bett ${index + 1}${occupied ? ' · Belegt' : ' · Frei'}</option>`;
      }).join('')}</select></div>`;
    }
  }
  const roomsMarkup = options.map(({ floor, room }) => {
    const occupants = roomOccupants(room);
    const capacity = Number(room[9] || 1);
    const currentRoom = patient && String(patient.roomId) === String(room[0]);
    const full = occupants.length >= capacity;
    const unavailable = (full && !currentRoom) || (capacity === 1 && Boolean(currentRoom));
    const label = room[8] || room[0];
    const roomName = `${label} · ${room[1]}`;
    const occupancy = capacity > 1 ? `${occupants.length}/${capacity} Betten belegt` : full ? `Belegt: ${occupants[0]?.firstName || ''} ${occupants[0]?.lastName || ''}` : 'Frei';
    const bedSlots = capacity > 1 ? `<div class="destination-bed-slots">${Array.from({ length: capacity }, (_, index) => {
      const bedId = `${room[0]}-${index + 1}`;
      const occupant = occupants.find((item) => String(item.bedId || `${room[0]}-1`) === bedId);
      const currentBed = Boolean(patient && occupant?.id === patient.id);
      const bedUnavailable = Boolean(occupant && !currentBed) || currentBed;
      const selected = String(state.selectedRoomId) === String(room[0]) && state.selectedBedId === bedId;
      const bedStatus = currentBed ? 'Aktueller Ort' : occupant ? 'Belegt' : 'Frei';
      return `<button class="bed-slot ${selected ? 'selected' : ''} ${bedUnavailable ? 'unavailable' : ''}" type="button" data-destination-bed="${bedId}" data-room-id="${room[0]}" ${bedUnavailable ? 'disabled' : ''}><strong>Bett ${index + 1}</strong><small>${bedStatus}</small></button>`;
    }).join('')}</div>` : '';
    const roomClass = `destination-option ${String(state.selectedRoomId) === String(room[0]) ? 'selected' : ''} ${unavailable ? 'unavailable' : ''} ${capacity > 1 ? 'multi-bed' : ''}`;
    const roomContent = `<span class="destination-room-name"><strong>${escapeHtml(roomName)}</strong><small>${escapeHtml(floor.name)} · ${escapeHtml(room[2])} · ${escapeHtml(occupancy)}</small></span>${bedSlots}<span class="destination-room-status">${capacity > 1 ? '' : escapeHtml(currentRoom ? 'Aktueller Aufenthaltsort' : occupancy)}</span>`;
    return capacity > 1
      ? `<article class="${roomClass}">${roomContent}</article>`
      : `<button class="${roomClass}" type="button" data-destination-room="${escapeHtml(room[0])}" data-destination-bed="${escapeHtml(`${room[0]}-1`)}" data-room-id="${escapeHtml(room[0])}" ${unavailable ? 'disabled' : ''}>${roomContent}</button>`;
  }).join('');
  const roomList = !state.destinationCategory
    ? '<div class="destination-empty">Wähle zuerst einen Zielbereich.</div>'
    : roomsMarkup || '<div class="destination-empty">In diesem Zielbereich sind keine Räume hinterlegt.</div>';
  const selectedSlot = selectedRoom && Number(selectedRoom.room[9] || 1) > 1 ? ` · Bett ${String(state.selectedBedId).split('-').at(-1)}/${selectedRoom.room[9]}` : '';
  const selectedName = selectedRoom ? `${selectedRoom.room[8] || selectedRoom.room[0]} · ${selectedRoom.room[1]} · ${selectedRoom.floor.shortName}${selectedSlot}` : 'Noch kein Zielraum ausgewählt';
  const nativeRoomSelect = state.destinationCategory
    ? `<div class="field full"><label for="destination-room-select">Raum auswählen</label><select id="destination-room-select" class="filter-select destination-room-select" data-destination-room-select required><option value="">Bitte Raum auswählen</option>${roomSelectOptions}</select></div>${bedSelect}`
    : '';
  return `<div class="destination-selector" id="destination-selector" data-destination-mode="${mode}"><select class="filter-select destination-category" name="destinationCategory" aria-label="Zielbereich auswählen" data-destination-category required><option value="">Zielbereich auswählen</option>${destinationOptions.map((option) => `<option value="${option.id}" ${state.destinationCategory === option.id ? 'selected' : ''}>${option.label}</option>`).join('')}</select>${nativeRoomSelect}<div class="destination-options">${roomList}</div><div class="selected-room-summary"><strong>${escapeHtml(selectedName)}</strong></div><input type="hidden" name="roomId" value="${escapeHtml(state.selectedRoomId ?? '')}"><input type="hidden" name="bedId" value="${escapeHtml(state.selectedBedId ?? '')}"></div>`;
}

function updateDestinationSelector(mode) {
  const selector = document.querySelector('#destination-selector');
  if (!selector) return;
  const replacement = document.createElement('div');
  replacement.innerHTML = destinationSelectorMarkup(mode);
  selector.replaceWith(replacement.firstElementChild);
}

function floorPlanMarkup(mode = 'overview') {
  if (!state.floorPlan) return '<div class="empty-state">Der Gebäudeplan konnte nicht geladen werden.</div>';
  const floor = state.floorPlan.floors.find((item) => item.id === state.floorId) || state.floorPlan.floors[0];
  const selectedRoom = floor.rooms.find((room) => String(room[0]) === String(state.selectedRoomId));
  const selectedOccupants = selectedRoom ? roomOccupants(selectedRoom) : [];
  const patient = mode === 'transfer' ? state.patients.find((item) => item.id === state.activePatient) : null;
  const [, , width, height] = floor.viewBox.split(' ').map(Number);
  const roomMarkup = floor.rooms.map((room) => {
    const [number, name, category, x, y, roomWidth, roomHeight, transferAllowed] = room;
    const mapLabel = room[8] || number;
    const occupants = roomOccupants(room);
    const capacity = Number(room[9] || 1);
    const occupant = occupants.length >= capacity ? occupants[0] : null;
    const occupancy = capacity > 1 ? `${occupants.length}/${capacity} Betten belegt` : occupant ? `Belegt: ${occupant.firstName} ${occupant.lastName}` : '';
    const unavailable = mode !== 'overview' && (!transferAllowed || occupants.length >= capacity);
    const selected = String(state.selectedRoomId) === String(number);
    const fontSize = roomWidth < 35 ? 12 : roomWidth < 52 ? 18 : 24;
    return `<g class="map-room ${transferAllowed ? 'target' : ''} ${occupant ? 'occupied' : ''} ${selected ? 'selected' : ''} ${unavailable ? 'unavailable' : ''}" data-room-id="${escapeHtml(number)}" role="button" tabindex="${unavailable ? '-1' : '0'}" aria-label="${escapeHtml(mapLabel)}: ${escapeHtml(name)}${occupancy ? `, ${occupancy}` : ''}" aria-disabled="${unavailable}"><title>${escapeHtml(mapLabel)} · ${escapeHtml(name)} · ${escapeHtml(category)}${occupancy ? ` · ${occupancy}` : ''}</title><rect x="${x}" y="${y}" width="${roomWidth}" height="${roomHeight}" rx="2"></rect><text x="${x + roomWidth / 2}" y="${y + roomHeight / 2 - (capacity > 1 ? 8 : 0)}" font-size="${fontSize}">${escapeHtml(mapLabel)}</text>${capacity > 1 ? `<text class="map-room-count" x="${x + roomWidth / 2}" y="${y + roomHeight / 2 + 13}">${occupants.length}/${capacity}</text>` : ''}</g>`;
  }).join('');
  const corridors = floor.corridors.map(([x, y, corridorWidth, corridorHeight, label]) => `<g><rect class="map-corridor" x="${x}" y="${y}" width="${corridorWidth}" height="${corridorHeight}"></rect>${label ? `<text class="map-corridor-label" x="${x + corridorWidth / 2}" y="${y + corridorHeight / 2}">${escapeHtml(label)}</text>` : ''}</g>`).join('');
  let detail = '<strong>Raum auf dem Plan auswählen</strong><small>Plankürzel und Nummern stehen im Raumverzeichnis.</small>';
  if (selectedRoom) {
    const [number, name, category, , , , , transferAllowed] = selectedRoom;
    const mapLabel = selectedRoom[8] || number;
    const selectedCapacity = Number(selectedRoom[9] || 1);
    const status = selectedCapacity > 1
      ? `${selectedOccupants.length}/${selectedCapacity} Betten belegt`
      : selectedOccupants[0] ? `Belegt: ${selectedOccupants[0].firstName} ${selectedOccupants[0].lastName}`
        : transferAllowed ? 'Frei · als Patientenziel geeignet' : 'Kein Patientenziel';
    detail = `<strong>${escapeHtml(mapLabel)} · ${escapeHtml(name)}</strong><small>${escapeHtml(floor.name)} · ${escapeHtml(category)}</small><span>${escapeHtml(status)}</span>`;
  }
  const roomDirectory = floor.rooms.map((room) => {
    const occupants = roomOccupants(room);
    const capacity = Number(room[9] || 1);
    const occupant = occupants.length >= capacity;
    const unavailable = mode !== 'overview' && (!room[7] || occupant);
    const mapLabel = room[8] || room[0];
    const roomStatus = capacity > 1 ? `${occupants.length}/${capacity} belegt` : occupant ? 'Belegt' : room[7] ? 'Zielraum' : 'Raum';
    return `<button class="room-list-item ${room[7] ? 'target' : ''} ${occupant ? 'occupied' : ''} ${String(state.selectedRoomId) === String(room[0]) ? 'selected' : ''}" type="button" data-room-id="${escapeHtml(room[0])}" ${unavailable ? 'disabled' : ''}><span class="room-list-number">${escapeHtml(mapLabel)}</span><span class="room-list-name">${escapeHtml(room[1])}<small>${escapeHtml(room[2])}</small></span><span class="room-list-state">${roomStatus}</span></button>`;
  }).join('');
  const hiddenRoomId = mode === 'overview' ? '' : `<input id="selected-room-id" type="hidden" name="roomId" value="${state.selectedRoomId ?? ''}">`;
  const unassignedCount = state.patients.filter((item) => item.status === 'Stationär' && !item.roomId).length;
  const unassignedNotice = mode === 'overview' && unassignedCount
    ? `<div class="notice-strip">${unassignedCount} stationäre ${unassignedCount === 1 ? 'Aufnahme ist' : 'Aufnahmen sind'} noch keiner Planraum-Nummer zugeordnet. Öffne die Patientenakte und weise sie über „Verlegen“ einem freien Zielraum zu.</div>`
    : '';
  return `<div class="room-picker" id="room-picker" data-map-mode="${mode}">${unassignedNotice}<div class="floor-tabs" role="tablist" aria-label="Etage wählen">${state.floorPlan.floors.map((item) => `<button class="floor-tab ${floor.id === item.id ? 'active' : ''}" type="button" role="tab" aria-selected="${floor.id === item.id}" data-floor-id="${item.id}">${item.shortName}</button>`).join('')}</div><div class="floor-map-scroll"><svg class="floor-map" viewBox="${floor.viewBox}" role="img" aria-label="Gebäudeplan ${escapeHtml(floor.name)}"><rect class="map-background" x="0" y="0" width="${width}" height="${height}"></rect>${corridors}${roomMarkup}</svg></div><div class="map-legend"><span><i class="legend-target"></i> Patientenziel</span><span><i class="legend-occupied"></i> Belegt</span><span><i class="legend-room"></i> Kein Patientenziel</span></div><div class="selected-room-summary">${detail}</div><details class="room-directory"><summary>Raumverzeichnis · ${floor.rooms.length} Räume</summary><div class="room-directory-list">${roomDirectory}</div></details>${hiddenRoomId}${mode !== 'overview' ? `<p class="map-help">${patient ? `Ziel für ${escapeHtml(patient.firstName)} ${escapeHtml(patient.lastName)} auswählen.` : 'Freien Aufnahmeort auswählen.'} Belegte Räume und reine Nebenräume sind nicht auswählbar.</p>` : ''}</div>`;
}

function floorPlanView() {
  return `${pageHeading('Standortübersicht', 'Gebäudeplan', 'Räume, Etagen und aktuelle Belegung im Überblick.')}<section class="panel floorplan-panel"><header class="panel-head"><h2>Universitätsklinikum Fichtenried</h2><small>Raumplan · 3 Etagen</small></header><div class="panel-body">${floorPlanMarkup('overview')}</div></section>`;
}

async function ensureFloorPlan() {
  if (!state.floorPlan) state.floorPlan = await api('/api/floorplan');
}

function updateRoomPicker(mode) {
  const picker = document.querySelector('#room-picker');
  if (!picker) return;
  const replacement = document.createElement('div');
  replacement.innerHTML = floorPlanMarkup(mode);
  picker.replaceWith(replacement.firstElementChild);
}

function openSurgeryManageForm(patient, surgery, mode) {
  if (mode === 'complete') {
    openOpReportForm(patient, surgery, true);
  } else {
    modal('OP bearbeiten', `<form id="surgery-manage-form" class="inline-form" data-surgery-action="edit" data-surgery-id="${surgery.id}" data-patient-id="${patient.id}">${field('Eingriff', 'procedure', { required: true, value: surgery.procedure })}${field('Termin', 'scheduledAt', { required: true, value: surgery.scheduledAt, type: 'datetime-local' })}${field('Notizen / OP-Dokumentation', 'documentation', { value: surgery.documentation, type: 'textarea', full: true })}<div class="modal-actions"><button class="button" type="submit">Änderungen speichern</button></div></form>`, true, 'Operationsbereich');
  }
}

function surgeriesView() {
  const rows = state.patients.flatMap((patient) => patient.surgeries.map((surgery) => ({ ...surgery, patient })))
    .sort((left, right) => new Date(left.scheduledAt) - new Date(right.scheduledAt));
  const canManage = state.user.role === 'admin' || state.user.isSurgical;
  const content = rows.length ? `<div class="table-wrap"><table><thead><tr><th>Termin</th><th>Patient</th><th>Eingriff</th><th>Zuständig</th><th>Status</th><th></th></tr></thead><tbody>${rows.map((surgery) => {
    const actions = canManage ? [
      surgery.status === 'Geplant' ? `<button class="table-action" type="button" data-surgery-action="accept" data-surgery-id="${surgery.id}" data-patient-id="${surgery.patient.id}">Annehmen</button>` : '',
      surgery.status === 'Angenommen' ? `<button class="table-action" type="button" data-surgery-action="start" data-surgery-id="${surgery.id}" data-patient-id="${surgery.patient.id}">Starten</button>` : '',
      ['Geplant', 'Angenommen', 'In Durchführung'].includes(surgery.status) ? `<button class="table-action" type="button" data-surgery-action="edit" data-surgery-id="${surgery.id}" data-patient-id="${surgery.patient.id}">Bearbeiten</button>` : '',
      surgery.status === 'In Durchführung' ? `<button class="table-action" type="button" data-surgery-action="complete" data-surgery-id="${surgery.id}" data-patient-id="${surgery.patient.id}">Abschließen</button>` : '',
    ].filter(Boolean).join('') : '';
    return `<tr><td>${formatDate(surgery.scheduledAt, true)}</td><td><strong>${escapeHtml(surgery.patient.lastName)}, ${escapeHtml(surgery.patient.firstName)}</strong><span class="subline">${escapeHtml(surgery.patient.station)} · ${escapeHtml(surgery.patient.bed)}</span></td><td>${escapeHtml(surgery.procedure)}</td><td>${escapeHtml(surgery.assignedName || 'Noch offen')}</td><td><span class="badge ${['Geplant', 'Angenommen'].includes(surgery.status) ? 'warn' : ''}">${escapeHtml(surgery.status)}</span></td><td>${actions}<button class="table-action" type="button" data-open-patient="${surgery.patient.id}">Akte öffnen →</button></td></tr>`;
  }).join('')}</tbody></table></div>` : '<div class="panel"><div class="empty-state"><strong>Der OP-Plan ist noch leer</strong>Geplante Eingriffe werden hier patientenübergreifend gesammelt.</div></div>';
  return `${pageHeading('Operationsbereich', 'OP-Plan', 'Geplante Eingriffe und Dokumentation aus allen Patientenakten.')}${content}`;
}

function submissionReference(item) {
  return item.id.slice(0, 8);
}

function filterSubmissions(items, query) {
  const search = query.trim().toLowerCase();
  return items.filter((item) => item.id.toLowerCase().includes(search));
}

function submissionSearch(view) {
  return `<div class="search-row"><input class="search-input" type="search" data-submission-query="${view}" aria-label="Nach Vorgangs-ID suchen" placeholder="Nach Vorgangs-ID suchen" value="${escapeHtml(state.submissionQueries[view])}"></div>`;
}

function applicationsView() {
  const statuses = ['Eingegangen', 'In Prüfung', 'Gespräch geplant', 'Angenommen', 'Abgelehnt'];
  const visible = filterSubmissions(state.applications, state.submissionQueries.applications);
  const rows = visible.length ? `<div class="table-wrap"><table><thead><tr><th>Vorgangs-ID</th><th>Eingang</th><th>Person</th><th>Bereich</th><th>Kontakt</th><th>Status</th><th>Aktion</th></tr></thead><tbody>${visible.map((item) => `<tr><td>${escapeHtml(submissionReference(item))}</td><td>${formatDate(item.createdAt)}</td><td><strong>${escapeHtml(item.firstName)} ${escapeHtml(item.lastName)}</strong></td><td>${escapeHtml(item.department)}</td><td>${escapeHtml(item.discord || 'Kein Discord angegeben')}<span class="subline">${(item.messages || []).length} Nachrichten</span></td><td><select class="filter-select application-status" data-application-status="${item.id}">${statuses.map((status) => `<option ${item.status === status ? 'selected' : ''}>${status}</option>`).join('')}</select></td><td><button class="table-action" type="button" data-application-detail="${item.id}">Öffnen →</button></td></tr>`).join('')}</tbody></table></div>` : `<div class="panel"><div class="empty-state"><strong>${state.applications.length ? 'Keine passenden Bewerbungen' : 'Noch keine Bewerbungen'}</strong>${state.applications.length ? 'Für diese Vorgangs-ID wurde keine Bewerbung gefunden.' : 'Bewerbungen erscheinen hier, sobald sie eingereicht wurden.'}</div></div>`;
  const settings = state.openApplicationDepartments === null ? '' : `<section class="panel"><div class="panel-body"><form id="application-departments-form"><fieldset class="specialization-group"><legend>Für Bewerbungen geöffnete Bereiche</legend><div class="specialization-options">${applicationDepartments.map((department) => `<label class="check-label"><input type="checkbox" name="departments" value="${escapeHtml(department)}" ${state.openApplicationDepartments.includes(department) ? 'checked' : ''}> ${escapeHtml(department)}</label>`).join('')}</div></fieldset><div class="form-actions"><span class="hint">Nur ausgewählte Bereiche stehen für neue Bewerbungen zur Verfügung.</span><button class="button small" type="submit">Bereiche speichern</button></div></form></div></section>`;
  const reset = state.user?.role === 'admin' ? `<details class="panel"><summary class="panel-body">Passwort eines öffentlichen Kontos zurücksetzen</summary><div class="panel-body"><p class="hint">Prüfe die Identität unabhängig vom Benutzernamen und übermittle das vorläufige Passwort über einen sicheren Kanal. Das Portal kann die Identität nicht selbst überprüfen.</p><form id="applicant-reset-form" class="inline-form">${field('Benutzername des öffentlichen Kontos', 'username', { required: true })}<div class="field"><label for="reset-applicant-password">Vorläufiges Passwort (12 bis 128 Zeichen)</label><input id="reset-applicant-password" name="password" type="password" autocomplete="new-password" minlength="12" maxlength="128" required></div><label class="check-label"><input name="identityVerified" type="checkbox" required> Identität unabhängig geprüft</label><button class="button small" type="submit">Passwort zurücksetzen</button></form></div></details>` : '';
  return `${pageHeading('Personalverwaltung', 'Bewerbungen', 'Bewerbungen prüfen, Gespräche vereinbaren und direkt im Portal antworten.')}<div class="notice-strip" style="margin-bottom:14px">Bewerber:innen benötigen keine E-Mail-Adresse. Antworten und Gesprächstermine erscheinen in ihrem geschützten Nachrichtenbereich.</div>${settings}${reset}${submissionSearch('applications')}${rows}`;
}

function requestsView() {
  const statuses = ['Eingegangen', 'In Prüfung', 'Gespräch geplant', 'Angenommen', 'Abgelehnt'];
  const visible = filterSubmissions(state.requests, state.submissionQueries.requests);
  const rows = visible.length
    ? `<div class="table-wrap"><table><thead><tr><th>Vorgangs-ID</th><th>Eingang</th><th>Person</th><th>Antragsart</th><th>Kontakt</th><th>Status</th><th>Aktion</th></tr></thead><tbody>${visible.map((item) => `<tr><td>${escapeHtml(submissionReference(item))}</td><td>${formatDate(item.createdAt)}</td><td><strong>${escapeHtml(item.firstName)} ${escapeHtml(item.lastName)}</strong></td><td>${escapeHtml(item.requestType || 'Antrag')}</td><td>${escapeHtml(item.discord || 'Kein Discord angegeben')}<span class="subline">${(item.messages || []).length} Nachrichten</span></td><td><select class="filter-select application-status" data-application-status="${item.id}">${statuses.map((status) => `<option ${item.status === status ? 'selected' : ''}>${status}</option>`).join('')}</select></td><td><button class="table-action" type="button" data-application-detail="${item.id}">Öffnen →</button></td></tr>`).join('')}</tbody></table></div>`
    : `<div class="panel"><div class="empty-state"><strong>${state.requests.length ? 'Keine passenden Anträge' : 'Noch keine Anträge'}</strong>${state.requests.length ? 'Für diese Vorgangs-ID wurde kein Antrag gefunden.' : 'Neue Anträge erscheinen hier und können im geschützten Nachrichtenbereich bearbeitet werden.'}</div></div>`;
  return `${pageHeading('Fachdienst Psychologie und Psychiatrie', 'Anträge', 'Anträge prüfen, Rückfragen stellen und den Bearbeitungsstand direkt im Portal aktualisieren.')}<div class="notice-strip" style="margin-bottom:14px">Nur Mitarbeitende mit der Fachrichtung Psychologie und Psychiatrie sehen diese Eingänge.</div>${submissionSearch('requests')}${rows}`;
}

function consultsView() {
  const filters = ['Angefragt', 'Angenommen', 'In Bearbeitung', 'Abgeschlossen', 'Abgelehnt', 'Alle'];
  const visibleConsults = state.consults.filter((consult) => state.consultStatusFilter === 'Alle' || consult.status === state.consultStatusFilter);
  const rows = visibleConsults.length
    ? `<div class="consult-list">${visibleConsults.map((consult) => `<article class="panel consult-card"><header class="panel-head"><h2>${escapeHtml(consult.patientName)}</h2><span class="badge">${escapeHtml(consult.status)}</span></header><div class="panel-body"><div class="consult-card-meta"><strong>${escapeHtml(consult.patientLocation || 'Kein Aufenthaltsort angegeben')}</strong><span>${formatDate(consult.at, true)}${consult.requestedBy ? ` · Angefragt von ${escapeHtml(consult.requestedBy)}` : ''}</span></div><p class="consult-card-question">${escapeHtml(consult.reason)}</p><button class="button small secondary" type="button" data-consult-open="${escapeHtml(consult.id)}">Konsil öffnen</button></div></article>`).join('')}</div>`
    : `<div class="panel"><div class="empty-state"><strong>${state.consults.length ? 'Keine Konsile in diesem Reiter' : 'Keine Konsile vorhanden'}</strong>${state.consults.length ? 'Wähle einen anderen Status, um weitere Konsile zu sehen.' : 'Anfragen deiner Fachrichtung erscheinen hier.'}</div></div>`;
  const tabs = `<div class="floor-tabs consult-status-tabs" role="tablist" aria-label="Konsilstatus">${filters.map((status) => `<button class="floor-tab ${state.consultStatusFilter === status ? 'active' : ''}" type="button" role="tab" aria-selected="${state.consultStatusFilter === status}" data-consult-status="${status}">${status}</button>`).join('')}</div>`;
  return `${pageHeading('Ärztlicher Dienst', 'Konsile', 'Fachkonsile deiner Fachrichtungen sichten, beantworten und dokumentieren.')}<div class="notice-strip" style="margin-bottom:14px">Angezeigt werden ausschließlich Konsile für ${escapeHtml(staffSpecializations(state.user).join(', '))}. Interne Notizen sind nur im jeweiligen Fachbereich sichtbar.</div>${tabs}${rows}`;
}

function openConsultDetail(consult) {
  const patientInfo = `<div class="record-grid"><div class="info-cell"><small>Patient:in</small><strong>${escapeHtml(consult.patientName)}</strong></div><div class="info-cell"><small>Aufenthaltsort</small><strong>${escapeHtml(consult.patientLocation || 'Nicht angegeben')}</strong></div><div class="info-cell"><small>Angefragt am</small><strong>${formatDate(consult.at, true)}</strong></div><div class="info-cell"><small>Angefragt von</small><strong>${escapeHtml(consult.requestedBy || 'Klinikteam')}</strong></div></div><h3 class="section-title">Fragestellung</h3><p class="consult-request">${escapeHtml(consult.reason).replace(/\n/g, '<br>')}</p>`;
  const form = `<form id="consult-form" class="inline-form" data-consult-id="${escapeHtml(consult.id)}" data-patient-id="${escapeHtml(consult.patientId)}">${field('Status', 'status', { required: true, value: consult.status, choices: consultStatuses })}${field('Ärztliche Rückmeldung / Empfehlung', 'response', { type: 'textarea', full: true, maxLength: 4000, value: consult.response || '', placeholder: 'Befund, Einschätzung und Empfehlungen für das behandelnde Team' })}${field('Interne Notiz', 'internalNote', { type: 'textarea', full: true, maxLength: 2000, value: consult.internalNote || '', placeholder: 'Nur für Ärzt:innen derselben Fachrichtung sichtbar' })}<div class="consult-card-meta">${consult.updatedBy ? `Zuletzt bearbeitet von ${escapeHtml(consult.updatedBy)} · ${formatDate(consult.updatedAt, true)}` : 'Noch nicht bearbeitet'}</div><div class="modal-actions"><button class="button" type="submit">Änderungen speichern</button><button class="button secondary" type="button" data-action="close-modal">Schließen</button></div></form>`;
  modal(`Konsil · ${escapeHtml(consult.specialty)}`, `${patientInfo}${form}`, false, 'Konsil-Postfach');
}

function prearrivalsView() {
  const statuses = ['Neu', 'In Bearbeitung', 'Übernommen', 'Abgelehnt', 'Archiviert'];
  const rows = state.prearrivals.length
    ? `<div class="table-wrap"><table><thead><tr><th>Patient</th><th>Rettungsmittel</th><th>Zielbereich</th><th>Übergabe</th><th>Status</th><th></th></tr></thead><tbody>${state.prearrivals.map((item) => {
        const identity = item.codename || [item.firstName, item.lastName].filter(Boolean).join(' ') || 'Unbekannter Patient';
        return `<tr><td><strong>${escapeHtml(identity)}</strong><span class="subline">${escapeHtml(item.caseId || 'Fall-ID fehlt')} · ${escapeHtml(item.sender || 'Rettungsdienst')}</span></td><td>${escapeHtml(item.unit || 'Nicht angegeben')}</td><td>${escapeHtml(item.destination || 'Nicht angegeben')}</td><td>${formatDate(item.arrivalTime, true)}</td><td><select class="filter-select prearrival-status" data-prearrival-status="${item.id}">${statuses.map((status) => `<option ${item.status === status ? 'selected' : ''}>${status}</option>`).join('')}</select></td><td><button class="table-action" type="button" data-prearrival-detail="${item.id}">Details →</button>${item.patientId ? `<button class="table-action" type="button" data-open-patient="${escapeHtml(item.patientId)}">Akte öffnen →</button>` : ''}</td></tr>`;
      }).join('')}</tbody></table></div>`
    : '<div class="panel"><div class="empty-state"><strong>Keine Voranmeldungen vorhanden</strong>Eingehende Meldungen des Rettungsdienstes erscheinen hier.</div></div>';
  return `${pageHeading('Rettungsdienst', 'Voranmeldungen', 'Übergabeprotokolle aus der externen Rettungsdienst-Website.')}<div class="notice-strip" style="margin-bottom:14px">Neue Meldungen werden zusätzlich per konfiguriertem Discord-Webhook angekündigt.</div>${rows}`;
}

function prearrivalDetail(item) {
  const identity = item.codename || [item.firstName, item.lastName].filter(Boolean).join(' ') || 'Unbekannter Patient';
  const age = item.dobUnknown ? `Unbekannt · ca. ${item.estimatedAge || '?'} Jahre` : (item.dob ? formatDate(item.dob) : 'Nicht angegeben');
  const vitalItems = Object.entries({
    bloodPressure: 'RR', pulse: 'Puls', temperature: 'Temperatur', oxygen: 'SpO₂',
    respiratoryRate: 'Atemfrequenz', bloodGlucose: 'BZ', etco2: 'ETCO₂',
  }).map(([key, label]) => `<div class="info-cell"><small>${label}</small><strong>${escapeHtml(item.vitals?.[key] || 'Nicht angegeben')}</strong></div>`).join('');
  const assessment = ['x', 'a', 'b', 'c', 'd', 'e'].map((key) => {
    const labels = { x: 'X · Kritische Blutung', a: 'A · Atemweg', b: 'B · Atmung', c: 'C · Kreislauf', d: 'D · Neurologie', e: 'E · Umgebung / Untersuchung' };
    return `<div class="abcde-item"><strong>${labels[key]}</strong><span>${escapeHtml(item.assessment?.[key] || 'Nicht dokumentiert')}</span></div>`;
  }).join('');
  const reportSection = item.report
    ? `<h3 class="section-title">Vollständiger Einsatzbericht</h3><div class="prearrival-full-report">${escapeHtml(item.report)}</div>`
    : '';
  modal(identity, `<div class="record-grid"><div class="info-cell"><small>Fall-ID</small><strong>${escapeHtml(item.caseId || 'Nicht zugeordnet')}</strong></div><div class="info-cell"><small>Status</small><strong>${escapeHtml(item.status)}</strong></div><div class="info-cell"><small>Rettungsmittel</small><strong>${escapeHtml(item.unit || 'Nicht angegeben')}</strong></div><div class="info-cell"><small>Melder/-in</small><strong>${escapeHtml(item.sender || 'Nicht angegeben')}</strong></div><div class="info-cell"><small>Kontakt</small><strong>${escapeHtml(item.contact || 'Nicht angegeben')}</strong></div><div class="info-cell"><small>Zielbereich</small><strong>${escapeHtml(item.destination || 'Nicht angegeben')}</strong></div><div class="info-cell"><small>Übergabezeit</small><strong>${formatDate(item.arrivalTime, true)}</strong></div><div class="info-cell"><small>Geschlecht</small><strong>${escapeHtml(item.gender || 'Nicht angegeben')}</strong></div><div class="info-cell"><small>Geburtsdatum / Alter</small><strong>${escapeHtml(age)}</strong></div></div><h3 class="section-title">Einsatz / Anamnese</h3><p>${escapeHtml(item.incident || 'Nicht angegeben').replace(/\n/g, '<br>')}</p><h3 class="section-title">Diagnose</h3><p>${escapeHtml(item.diagnosis || 'Nicht angegeben')}</p><h3 class="section-title">Maßnahmen</h3><p>${escapeHtml(item.interventions || 'Nicht angegeben').replace(/\n/g, '<br>')}</p><h3 class="section-title">Medikamente</h3><p>${escapeHtml(item.medications || 'Keine angegeben').replace(/\n/g, '<br>')}</p><h3 class="section-title">Allergien</h3><p>${escapeHtml(item.allergies || 'Nicht angegeben')}</p><h3 class="section-title">Vitalwerte</h3><div class="record-grid">${vitalItems}</div><h3 class="section-title">xABCDE</h3><div class="abcde-list">${assessment}</div><h3 class="section-title">Zusatznotiz</h3><p>${escapeHtml(item.note || 'Keine Zusatznotiz')}</p>${reportSection}`, false, 'Rettungsdienst-Voranmeldung');
}

function staffView() {
  const rows = state.staff.length ? `<div class="table-wrap"><table><thead><tr><th>Mitarbeiter:in</th><th>Position</th><th>Bereich</th><th>Fachrichtungen</th><th>Luftrettung</th><th>Konto</th><th>Status</th><th></th></tr></thead><tbody>${state.staff.map((person) => `<tr><td><strong>${escapeHtml(person.name)}</strong><span class="subline">${escapeHtml(person.discord || 'Kein Discord-Kontakt')}</span></td><td>${escapeHtml(person.role)}</td><td>${escapeHtml(person.department)}</td><td>${escapeHtml(staffSpecializations(person).join(', ') || '—')}</td><td>${escapeHtml(person.airRescueRole || '—')}</td><td><span class="badge ${(person.userId || person.accountLinked) ? '' : 'warn'}">${(person.userId || person.accountLinked) ? 'Verknüpft' : 'Kein Konto'}</span></td><td><span class="badge ${person.status === 'Aktiv' ? '' : 'alert'}">${escapeHtml(person.status)}</span></td><td><button class="table-action" type="button" data-staff-detail="${escapeHtml(person.id)}">Personalakte →</button></td></tr>`).join('')}</tbody></table></div>` : '<div class="panel"><div class="empty-state"><strong>Das Personalverzeichnis ist noch leer</strong>Lege den ersten Personaleintrag an.</div></div>';
  return `${pageHeading('Personalverwaltung', 'Personal', 'Mitarbeitende, Positionen und dokumentierte Personalmaßnahmen.', button('Personal aufnehmen', 'add-staff', '+'))}${rows}`;
}

function usersView() {
  const rows = state.users.length ? `<div class="table-wrap"><table><thead><tr><th>Anzeigename</th><th>Benutzername</th><th>Zugriffsbereich</th><th>Personalliste</th></tr></thead><tbody>${state.users.map((user) => `<tr><td><strong>${escapeHtml(user.displayName)}</strong></td><td>${escapeHtml(user.username)}</td><td><span class="badge">${roleLabels[user.role]}</span></td><td>${escapeHtml(user.staffName || 'Nicht verknüpft')}</td></tr>`).join('')}</tbody></table></div>` : '';
  return `${pageHeading('Administration', 'Benutzerkonten', 'Zugriff auf sensible Patienten- und Personaldaten vergeben.', button('Konto anlegen', 'add-user', '+'))}<div class="notice-strip" style="margin-bottom:14px">Konten werden in der jeweiligen Personalakte ausdrücklich zugeordnet. Ein Konto kann höchstens einer Personalakte zugeordnet werden.</div>${rows}`;
}

function workflowPanel(title, hint, content, className = '') {
  return `<section class="panel workflow-panel ${className}"><header class="panel-head"><h2>${title}</h2><small>${hint}</small></header><div class="panel-body">${content}</div></section>`;
}

function workflowsView() {
  const workflows = state.workflows;
  const activeStaff = workflows.staff.map((person) => ({
    value: person.id,
    label: `${person.name} · ${person.department}`,
  }));
  const tasks = workflows.tasks.map((task) => {
    const overdue = task.dueAt && Date.parse(task.dueAt) < Date.now() && task.status !== 'Erledigt';
    return `<article class="workflow-item"><div class="workflow-item-head"><div><strong>${escapeHtml(task.title)}</strong><small>${escapeHtml(task.description || 'Keine Zusatzdetails')}</small></div><span class="badge ${task.priority === 'Hoch' ? 'alert' : task.priority === 'Niedrig' ? 'warn' : ''}">${escapeHtml(task.priority)}</span></div><div class="workflow-meta"><span>${task.assignedName ? `Zuständig: ${escapeHtml(task.assignedName)}` : 'Noch nicht zugewiesen'}</span><span class="${overdue ? 'workflow-overdue' : ''}">${task.dueAt ? `Frist: ${formatDate(task.dueAt, true)}` : 'Keine Frist'}</span></div><label class="workflow-status">Status<select data-workflow-task-status="${escapeHtml(task.id)}"><option ${task.status === 'Offen' ? 'selected' : ''}>Offen</option><option ${task.status === 'In Bearbeitung' ? 'selected' : ''}>In Bearbeitung</option><option ${task.status === 'Erledigt' ? 'selected' : ''}>Erledigt</option></select></label></article>`;
  }).join('') || '<div class="empty-state"><strong>Keine offenen Aufgaben</strong>Neue Aufgaben erscheinen hier.</div>';
  const handoffs = workflows.handoffs.map((handoff) => {
    const acknowledged = handoff.acknowledgements?.some((entry) => entry.userId === state.user.id);
    return `<article class="workflow-item"><div class="workflow-item-head"><div><strong>${escapeHtml(handoff.title)}</strong><small>${escapeHtml(handoff.shift)} · von ${escapeHtml(handoff.createdBy)} · ${formatDate(handoff.createdAt, true)}</small></div><span class="badge">${handoff.acknowledgements?.length || 0} bestätigt</span></div><p class="workflow-note">${escapeHtml(handoff.note)}</p>${acknowledged ? '<span class="workflow-confirmed">Übergabe von dir bestätigt</span>' : `<button class="button secondary small" type="button" data-workflow-ack="${escapeHtml(handoff.id)}">Übergabe bestätigen</button>`}</article>`;
  }).join('') || '<div class="empty-state"><strong>Noch keine Übergaben</strong>Erfasse offene Punkte für die nächste Schicht.</div>';
  const templates = workflows.checklistTemplates.map((template) => `<article class="workflow-item"><div class="workflow-item-head"><div><strong>${escapeHtml(template.title)}</strong><small>${template.items.length} Schritte · erstellt von ${escapeHtml(template.createdBy)}</small></div><button class="button secondary small" type="button" data-workflow-start-checklist="${escapeHtml(template.id)}">Starten</button></div><ul class="workflow-template-steps">${template.items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul></article>`).join('') || '<div class="empty-state"><strong>Keine Vorlagen vorhanden</strong>Erstelle eine wiederverwendbare Checkliste.</div>';
  const checklists = workflows.checklists.map((checklist) => {
    const complete = checklist.items.filter((item) => item.done).length;
    return `<article class="workflow-item"><div class="workflow-item-head"><div><strong>${escapeHtml(checklist.title)}</strong><small>Gestartet von ${escapeHtml(checklist.createdBy)} · ${complete}/${checklist.items.length} erledigt</small></div><span class="badge">${Math.round((complete / checklist.items.length) * 100)}%</span></div><div class="workflow-checklist">${checklist.items.map((item) => `<label class="check-label"><input type="checkbox" data-workflow-checklist="${escapeHtml(checklist.id)}" data-workflow-checklist-item="${escapeHtml(item.id)}" ${item.done ? 'checked' : ''}> <span class="${item.done ? 'workflow-done' : ''}">${escapeHtml(item.label)}</span></label>`).join('')}</div></article>`;
  }).join('') || '<div class="empty-state"><strong>Keine aktiven Checklisten</strong>Starte eine Vorlage, um Schritte abzuarbeiten.</div>';
  const shifts = [...workflows.shifts].sort((left, right) => left.date.localeCompare(right.date) || left.period.localeCompare(right.period)).map((shift) => `<article class="workflow-item workflow-shift"><div><strong>${formatDate(shift.date)} · ${escapeHtml(shift.period)}</strong><small>${escapeHtml(shift.staffName)} · ${escapeHtml(shift.department)}${shift.role ? ` · ${escapeHtml(shift.role)}` : ''}</small></div></article>`).join('') || '<div class="empty-state"><strong>Noch keine Dienste geplant</strong>Trage Dienste für aktive Mitarbeitende ein.</div>';
  const notifications = workflows.notifications.map((notification) => `<article class="workflow-notification ${notification.readAt ? '' : 'unread'}"><div><strong>${escapeHtml(notification.title)}</strong><small>${formatDate(notification.createdAt, true)}</small></div>${notification.readAt ? '<span class="workflow-confirmed">Gelesen</span>' : `<button class="text-button" type="button" data-workflow-read="${escapeHtml(notification.id)}">Als gelesen markieren</button>`}</article>`).join('') || '<div class="empty-state"><strong>Keine Benachrichtigungen</strong>Zuweisungen und Übergaben erscheinen hier.</div>';
  const activity = workflows.activity.map((entry) => `<div class="history-row"><span class="history-pin"></span><div class="history-text"><strong>${escapeHtml(entry.type)} · ${escapeHtml(entry.title)}</strong><span>${escapeHtml(entry.by)}</span><small>${formatDate(entry.at, true)}</small></div></div>`).join('') || '<div class="empty-state"><strong>Noch keine Aktivitäten</strong>Änderungen an Abläufen werden hier protokolliert.</div>';
  const openTasks = workflows.tasks.filter((task) => task.status !== 'Erledigt').length;
  const unreadNotifications = workflows.notifications.filter((notification) => !notification.readAt).length;
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return `${pageHeading('Arbeitsplatz', 'Arbeitsabläufe', 'Aufgaben, Schichtübergaben, Checklisten, Dienste und persönliche Meldungen an einem Ort.')}
    <div class="notice-strip" style="margin-bottom:14px">Abläufe sind für Mitarbeitende sichtbar. Bitte keine Patientennamen, Diagnosen oder sonstigen medizinischen Angaben in Aufgaben, Übergaben oder Checklisten eintragen.</div>
    <div class="workflow-summary">${stat('Offene Aufgaben', openTasks, openTasks ? 'amber' : '')}${stat('Ungelesene Meldungen', unreadNotifications, unreadNotifications ? 'coral' : '')}${stat('Aktive Checklisten', workflows.checklists.length)}</div>
    <div class="workflow-grid">
      ${workflowPanel('Aufgaben & Wiedervorlagen', 'Zuständigkeit und Frist im Blick', `<form id="workflow-task-form" class="workflow-form">${field('Aufgabe', 'title', { id: 'workflow-task-title', required: true, maxLength: 120 })}${field('Zuständig', 'assignedStaffId', { type: 'select', choices: activeStaff })}${field('Frist', 'dueAt', { type: 'datetime-local' })}${field('Priorität', 'priority', { choices: ['Niedrig', 'Mittel', 'Hoch'] })}${field('Zusatzdetails', 'description', { type: 'textarea', full: true, maxLength: 2000 })}<button class="button small" type="submit">Aufgabe anlegen</button></form><div class="workflow-list">${tasks}</div>`, 'workflow-wide')}
      ${workflowPanel('Schichtübergabe', 'Offene Punkte nachvollziehbar übergeben', `<form id="workflow-handoff-form" class="workflow-form">${field('Schicht', 'shift', { required: true, choices: ['Frühdienst', 'Spätdienst', 'Nachtdienst', 'Sonderdienst'] })}${field('Überschrift', 'title', { id: 'workflow-handoff-title', required: true, maxLength: 120 })}${field('Übergabenotiz', 'note', { type: 'textarea', required: true, full: true, maxLength: 4000 })}<button class="button small" type="submit">Übergabe veröffentlichen</button></form><div class="workflow-list">${handoffs}</div>`)}
      ${workflowPanel('Checklisten & SOPs', 'Vorlagen wiederverwenden, Schritte abhaken', `<form id="workflow-template-form" class="workflow-form">${field('Vorlagenname', 'title', { id: 'workflow-template-title', required: true, maxLength: 120 })}${field('Schritte (eine Zeile pro Schritt)', 'steps', { type: 'textarea', required: true, full: true, maxLength: 3200, placeholder: 'z. B. Übergabe dokumentieren' })}<button class="button small" type="submit">Vorlage speichern</button></form><h3 class="section-title">Vorlagen</h3><div class="workflow-list">${templates}</div><h3 class="section-title">Aktive Checklisten</h3><div class="workflow-list">${checklists}</div>`)}
      ${workflowPanel('Dienstplanung', 'Dienste aktiver Mitarbeitender', `<form id="workflow-shift-form" class="workflow-form">${field('Datum', 'date', { type: 'date', required: true, value: today })}${field('Dienst', 'period', { required: true, choices: ['Frühdienst', 'Spätdienst', 'Nachtdienst', 'Sonderdienst'] })}${field('Mitarbeitende Person', 'staffId', { type: 'select', required: true, choices: activeStaff })}${field('Funktion im Dienst', 'role', { maxLength: 100 })}<button class="button small" type="submit" ${activeStaff.length ? '' : 'disabled'}>Dienst eintragen</button></form><div class="workflow-list">${shifts}</div>`)}
      ${workflowPanel('Meine Meldungen', `${unreadNotifications} ungelesen`, `<div class="workflow-list">${notifications}</div>`)}
      ${workflowPanel('Aktivitätsverlauf', 'Letzte 100 Ablaufänderungen', `<div class="history-list">${activity}</div>`)}
    </div>`;
}

function wikiView() {
  const query = state.wikiQuery.trim().toLowerCase();
  const relatedIndications = new Map([
    ['hypertonie', ['hypertensiv']],
    ['tachykardie', ['tachyarrhythm']],
    ['bradykardie', ['bradyarrhythm']],
  ]);
  const names = Object.keys(medicationWiki).filter((name) => {
    if (!query) return true;
    const medication = medicationWiki[name];
    return `${name} ${medication.class} ${medication.use}`.toLowerCase().includes(query)
      || (relatedIndications.get(query) || []).some((term) => medication.use.toLowerCase().includes(term));
  });
  const activeName = names.includes(state.wikiActive) ? state.wikiActive : names[0];
  const active = activeName ? medicationWiki[activeName] : null;
  const list = names.length
    ? names.map((name) => `<button type="button" class="wiki-list-item ${name === activeName ? 'active' : ''}" data-wiki-medication="${escapeHtml(name)}"><strong>${escapeHtml(name)}</strong><small>${escapeHtml(medicationWiki[name].class)}</small>${query ? `<small class="wiki-list-use">Anwendung: ${escapeHtml(medicationWiki[name].use)}</small>` : ''}</button>`).join('')
    : '<div class="empty-state"><strong>Kein Medikament gefunden</strong>Ändere den Suchbegriff.</div>';
  const detail = active
    ? `<article class="wiki-detail"><div class="eyebrow">Medikamentenprofil</div><h2 class="serif">${escapeHtml(activeName)}</h2><div class="wiki-detail-grid"><section><h3>Wirkstoffklasse</h3><p>${escapeHtml(active.class)}</p></section><section><h3>Anwendungsbereiche</h3><p>${escapeHtml(active.use)}</p></section><section><h3>Wirkmechanismus</h3><p>${escapeHtml(active.effect)}</p></section><section class="wiki-warning"><h3>Wichtige Hinweise</h3><p>${escapeHtml(active.note)}</p></section></div><div class="notice-strip">Übersicht für das klinische Rollenspiel. Dosierungen, Kontraindikationen und Behandlungspflege sind nach aktuellem Standard, Fachvorgaben und ärztlicher Indikation zu prüfen.</div></article>`
    : '';
  return `${pageHeading('Nachschlagewerk', 'Medikamenten-Wiki', 'Suche nach Medikament, Wirkstoffklasse oder Indikation. Verwandte Anwendungsbereiche können ebenfalls erscheinen.')}<div class="wiki-layout"><aside class="wiki-sidebar"><input class="search-input wiki-search" type="search" data-wiki-query aria-label="Medikament, Klasse oder Indikation suchen" placeholder="Medikament oder Indikation suchen" value="${escapeHtml(state.wikiQuery)}"><div class="wiki-list">${list}</div></aside>${detail}</div>`;
}

function render() {
  if (!state.user) {
    app.innerHTML = publicApplication();
    return;
  }
  const content = ({ dashboard: dashboardView, patients: patientsView, floorplan: floorPlanView, surgeries: surgeriesView, wiki: wikiView, applications: applicationsView, requests: requestsView, consults: consultsView, prearrivals: prearrivalsView, rescue: rescueView, staff: staffView, workflows: workflowsView, users: usersView }[state.view] || dashboardView)();
  app.innerHTML = layout(content);
}

async function loadView(view = state.view) {
  state.view = view;
  state.query = '';
  try {
    if (view === 'dashboard') {
      const requests = [];
      if (['admin', 'klinik'].includes(state.user.role)) requests.push(api('/api/patients').then((data) => { state.patients = data; }), api('/api/prearrivals').then((data) => { state.prearrivals = data; }));
      if (canManagePersonnel()) requests.push(api('/api/applications').then((data) => { state.applications = data; }), api('/api/staff').then((data) => { state.staff = data; }));
      if (canReviewPsychologicalRequests()) requests.push(api('/api/requests').then((data) => { state.requests = data; }));
      await Promise.all(requests);
    } else if (view === 'patients' || view === 'floorplan') {
      [state.patients, state.floorPlan, state.prearrivals] = await Promise.all([api('/api/patients'), api('/api/floorplan'), api('/api/prearrivals')]);
      state.selectedRoomId = null;
      state.floorId = 'eg';
    } else if (view === 'surgeries') {
      state.patients = await api('/api/patients');
    } else if (view === 'applications') {
      [state.applications, state.openApplicationDepartments] = await Promise.all([api('/api/applications'), api('/api/application-departments')]);
    } else if (view === 'requests') {
      state.requests = await api('/api/requests');
    } else if (view === 'consults') {
      state.consults = await api('/api/consults');
    } else if (view === 'prearrivals') {
      [state.prearrivals, state.patients] = await Promise.all([api('/api/prearrivals'), api('/api/patients')]);
    } else if (view === 'rescue') {
      [state.rescue, state.patients] = await Promise.all([api('/api/rescue'), api('/api/patients')]);
    } else if (view === 'staff') {
      if (state.user.role === 'admin') {
        [state.staff, state.users] = await Promise.all([api('/api/staff'), api('/api/users')]);
      } else {
        state.staff = await api('/api/staff');
      }
    } else if (view === 'workflows') {
      state.workflows = await api('/api/workflows');
    } else if (view === 'users') {
      state.users = await api('/api/users');
    }
    render();
  } catch (error) {
    showToast(error.message, true);
    render();
  }
}

function modal(title, content, narrow = false, eyebrow = 'Klinikportal') {
  const root = document.querySelector('#modal-root');
  if (!root) return;
  root.innerHTML = `<div class="modal-backdrop" data-close-modal><section class="modal ${narrow ? 'narrow' : ''}" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}"><header class="modal-head"><div><div class="eyebrow">${eyebrow}</div><h2 class="serif">${title}</h2></div><button type="button" class="modal-close" data-action="close-modal" aria-label="Schließen">×</button></header><div class="modal-body">${content}</div></section></div>`;
}

function field(label, name, options = {}) {
  const { type = 'text', required = false, value = '', placeholder = '', full = false, choices = [], min = '', step = '', maxLength = '' } = options;
  const controlId = options.id || `field-${name}`;
  const xabcdeField = /^rescue([XABCDE])$/.exec(name);
  if (xabcdeField) return xABCDESectionMarkup(xabcdeField[1].toLowerCase(), name, value);
  const resolvedStep = step || (type === 'datetime-local' ? '60' : '');
  const common = `lang="de" id="${escapeHtml(controlId)}" name="${name}" ${required ? 'required' : ''} ${min ? `min="${min}"` : ''} ${resolvedStep ? `step="${resolvedStep}"` : ''} ${maxLength ? `maxlength="${maxLength}"` : ''}`;
  let control;
  const triageSelect = name === 'triageCategory';
  if (choices.length || type === 'select') control = `<select ${common}${triageSelect ? ` data-triage-category="${escapeHtml(value)}"` : ''}><option value="">Bitte auswählen</option>${choices.map((choice) => {
    const optionValue = typeof choice === 'string' ? choice : choice.value;
    const optionLabel = triageSelect ? triageLabel(optionValue) : typeof choice === 'string' ? choice : choice.label;
    return `<option value="${escapeHtml(optionValue)}"${triageSelect ? ` data-triage-category="${escapeHtml(optionValue)}"` : ''} ${String(optionValue) === String(value) ? 'selected' : ''}>${escapeHtml(optionLabel)}</option>`;
  }).join('')}</select>`;
  else if (type === 'textarea') control = `<textarea ${common} placeholder="${escapeHtml(placeholder)}">${escapeHtml(value)}</textarea>`;
  else control = `<input ${common} type="${type}" value="${escapeHtml(value)}" placeholder="${escapeHtml(placeholder)}">`;
  return `<div class="field ${full ? 'full' : ''}"><label for="${escapeHtml(controlId)}">${label}${required ? ' *' : ''}</label>${control}</div>`;
}

function formSection(title, fields) {
  return `<section class="form-section full"><h3>${escapeHtml(title)}</h3><div class="form-grid">${fields}</div></section>`;
}

const xABCDECriteria = {
  x: { label: 'Kritische Blutung', options: ['Keine kritische Blutung sichtbar', 'Kritische Blutung vorhanden'] },
  a: { label: 'Atemweg', options: ['Atemweg frei', 'Patient spricht', 'Mundraum kontrolliert', 'Atemweg bedroht oder verlegt', 'Patient intubiert', 'Atemwegshilfe eingesetzt', 'HWS-Schutz erforderlich'] },
  b: { label: 'Atmung', options: ['Atemarbeit unauffällig', 'Atemnot oder erhöhte Atemarbeit', 'Zyanose', 'Atemgeräusche auffällig', 'O₂ über Nasenbrille', 'O₂ über Maske', 'Beatmung unterstützt'] },
  c: { label: 'Kreislauf', options: ['Periphere Pulse tastbar', 'Periphere Pulse nicht tastbar', 'Zentraler Puls tastbar', 'Rekapillarisierungszeit verlängert', 'Blässe / kaltschweißig / marmoriert', 'Schockzeichen', 'Weitere Blutung vermutet', 'REA laufend', 'REA – ROSC erreicht'] },
  d: { label: 'Neurologie', options: ['Wach / spontan ansprechbar', 'Reaktion auf Ansprache', 'Reaktion auf Schmerzreiz', 'Keine Reaktion', 'Orientiert', 'Desorientiert', 'Neurologische Auffälligkeit', 'Krampfanfall'] },
  e: { label: 'Umgebung / Untersuchung', options: ['Ganzkörperuntersuchung erfolgt', 'Verletzung oder Auffälligkeit festgestellt', 'Unterkühlung / Wärmeverlust droht', 'Wärmeerhalt durchgeführt'] },
};

function xABCDESectionMarkup(section, fieldName, value = '') {
  const criteria = xABCDECriteria[section];
  const lines = String(value || '').split('\n').map((line) => line.trim()).filter(Boolean);
  const selected = new Set(lines);
  const notes = lines.filter((line) => !criteria.options.includes(line));
  const checkboxes = criteria.options.map((option) => `<label class="check-label"><input type="checkbox" data-xabcde-option value="${escapeHtml(option)}" ${selected.has(option) ? 'checked' : ''}> ${escapeHtml(option)}</label>`).join('');
  return `<fieldset class="xabcde-group full" data-xabcde-field="${fieldName}"><legend><strong>${section.toUpperCase()} · ${criteria.label}</strong></legend><div class="xabcde-options">${checkboxes}</div>${field('Zusätzlicher Befund', `${fieldName}Note`, { type: 'textarea', value: notes.join('\n'), full: true, maxLength: 2000 })}</fieldset>`;
}

function xABCDEFormValues(form) {
  return Object.fromEntries([...form.querySelectorAll('[data-xabcde-field]')].map((group) => {
    const checked = [...group.querySelectorAll('[data-xabcde-option]:checked')].map((input) => input.value);
    const note = group.querySelector('textarea').value.trim();
    return [group.dataset.xabcdeField, [...checked, ...(note ? [note] : [])].join('\n')];
  }));
}

function diagnosisForm() {
  modal('Diagnose dokumentieren', `<form id="diagnosis-form" class="inline-form">${field('Art', 'classification', { required: true, choices: ['Diagnose', 'Verdachtsdiagnose'] })}${field('Diagnose / Verdacht', 'name', { required: true, placeholder: 'Bezeichnung' })}${field('Begründung', 'justification', { required: true, type: 'textarea', full: true, placeholder: 'Befunde, Beschwerden oder Kriterien, auf denen die Einschätzung beruht' })}<div class="modal-actions"><button class="button" type="submit">Diagnose speichern</button><button class="button secondary" type="button" data-action="patient-detail">Zurück zur Akte</button></div></form>`, true, 'Patientenakte');
}

function rescueProtocolMarkup(patient) {
  const sections = [
    ['X', 'Kritische Blutung', patient.rescueProtocol?.x],
    ['A', 'Atemweg', patient.rescueProtocol?.a],
    ['B', 'Atmung', patient.rescueProtocol?.b],
    ['C', 'Kreislauf', patient.rescueProtocol?.c],
    ['D', 'Neurologie', patient.rescueProtocol?.d],
    ['E', 'Umgebung / Untersuchung', patient.rescueProtocol?.e],
  ];
  const hasAssessment = sections.some(([, , value]) => value);
  const assessment = sections.map(([letter, label, value]) => `<div class="abcde-item"><strong>${letter} · ${label}</strong><span>${escapeHtml(value || 'Nicht dokumentiert')}</span></div>`).join('');
  const medications = (patient.rescueMedications || []).map((medication) => `<div class="history-row"><span class="history-pin"></span><div class="history-text"><strong>${escapeHtml(medication.name)} · ${escapeHtml(medication.dose)}</strong><span>${escapeHtml([medication.route, medication.note].filter(Boolean).join(' · ') || 'Keine Zusatzangabe')}</span><small>Gegeben ${formatDate(medication.givenAt, true)} · ${escapeHtml(medication.givenBy)} · Rettungsdienst</small></div></div>`).join('') || '<div class="hint">Noch keine Rettungsdienstmedikamente dokumentiert.</div>';
  const handoff = patient.rescueHandoff?.enabled
    ? `<h4>Rettungsdienstübergabe</h4><div class="record-grid"><div class="info-cell"><small>Rettungsmittel</small><strong>${escapeHtml(patient.rescueHandoff.unit || 'Nicht angegeben')}</strong></div><div class="info-cell"><small>Übergabende Person</small><strong>${escapeHtml(patient.rescueHandoff.team || 'Nicht angegeben')}</strong></div><div class="info-cell"><small>Übergabezeit</small><strong>${escapeHtml(formatDate(patient.rescueHandoff.arrival, true))}</strong></div><div class="info-cell"><small>Einsatzgrund</small><strong>${escapeHtml(patient.rescueHandoff.incident || 'Nicht angegeben')}</strong></div><div class="info-cell full"><small>Maßnahmen</small><strong>${escapeHtml(patient.rescueHandoff.interventions || 'Nicht angegeben')}</strong></div><div class="info-cell full"><small>Übergabenotiz</small><strong>${escapeHtml(patient.rescueHandoff.note || 'Nicht angegeben')}</strong></div></div>`
    : '<div class="hint">Keine Rettungsdienstübergabe angehängt.</div>';
  return `<div class="rescue-protocol"><div class="abcde-list">${assessment}</div>${!hasAssessment ? '<div class="hint">xABCDE noch nicht dokumentiert.</div>' : ''}<div><button class="button small secondary" type="button" data-action="edit-xabcde">xABCDE bearbeiten</button></div>${handoff}<h4>Gegebene Medikamente</h4><div class="history-list">${medications}</div><div class="modal-actions"><button class="button small secondary" type="button" data-action="add-rescue-medication">Medikament dokumentieren</button><button class="button small secondary" type="button" data-action="download-rescue-protocol">Protokoll herunterladen</button></div></div>`;
}

function xABCDEEditForm(patient) {
  const fields = ['x', 'a', 'b', 'c', 'd', 'e'].map((section) => xABCDESectionMarkup(section, `rescue${section.toUpperCase()}`, patient.rescueProtocol?.[section])).join('');
  modal('xABCDE bearbeiten', `<form id="xabcde-edit-form" class="form-grid">${fields}<div class="modal-actions"><button class="button" type="submit">xABCDE speichern</button><button class="button secondary" type="button" data-action="patient-detail">Zurück zur Akte</button></div></form>`, false, 'Patientenakte');
}

function rescueMedicationForm() {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  const givenAt = now.toISOString().slice(0, 16);
  modal('Rettungsdienstmedikament dokumentieren', `<form id="rescue-medication-form" class="form-grid">${formSection('Medikamentengabe', `${field('Medikament', 'name', { required: true })}${field('Dosierung', 'dose', { required: true, placeholder: 'z. B. 5 mg' })}${field('Verabreichungsweg', 'route', { choices: ['i.v.', 'i.o.', 'i.m.', 's.c.', 'oral', 'inhalativ', 'intranasal', 'sonstiger'] })}${field('Gegeben am', 'givenAt', { type: 'datetime-local', value: givenAt })}${field('Gegeben durch', 'givenBy', { value: state.user.displayName })}${field('Zusatzvermerk', 'note', { type: 'textarea', full: true })}`)}<div class="modal-actions"><button class="button" type="submit">Medikament speichern</button><button class="button secondary" type="button" data-action="patient-detail">Zurück zur Akte</button></div></form>`, false, 'Rettungsdienstprotokoll');
}

function vitalEntryForm(patient) {
  const fields = `${field('Blutdruck', 'bloodPressure', { value: patient.vitals?.bloodPressure, placeholder: '120/80 mmHg' })}${field('Puls', 'pulse', { value: patient.vitals?.pulse, placeholder: 'Schläge/min' })}${field('Temperatur', 'temperature', { value: patient.vitals?.temperature, placeholder: '°C' })}${field('Sauerstoffsättigung', 'oxygen', { value: patient.vitals?.oxygen, placeholder: '%' })}${field('Blutzucker', 'bloodGlucose', { value: patient.vitals?.bloodGlucose, placeholder: 'mg/dL' })}${field('ETCO₂', 'etco2', { value: patient.vitals?.etco2, placeholder: 'mmHg' })}${field('Atemfrequenz', 'respiratoryRate', { value: patient.vitals?.respiratoryRate, placeholder: 'Atemzüge/min' })}`;
  modal('Vitalwerte erfassen', `<form id="vital-entry-form" class="form-grid">${fields}<div class="form-actions"><span class="hint">Die Messung wird mit Datum und Uhrzeit in der Verlaufskurve gespeichert.</span><button class="button" type="submit">Messung speichern</button></div></form>`, false, 'Patientenakte');
}

function downloadRescueProtocol(patient) {
  const assessment = [
    ['X · Kritische Blutung', patient.rescueProtocol?.x], ['A · Atemweg', patient.rescueProtocol?.a],
    ['B · Atmung', patient.rescueProtocol?.b], ['C · Kreislauf', patient.rescueProtocol?.c],
    ['D · Neurologie', patient.rescueProtocol?.d], ['E · Umgebung / Untersuchung', patient.rescueProtocol?.e],
  ].map(([label, value]) => `<section><h2>${label}</h2><p>${escapeHtml(value || 'Nicht dokumentiert').replace(/\n/g, '<br>')}</p></section>`).join('');
  const medicationRows = (patient.rescueMedications || []).map((medication) => `<tr><td>${formatDate(medication.givenAt, true)}</td><td>${escapeHtml(medication.name)}</td><td>${escapeHtml(medication.dose)}</td><td>${escapeHtml(medication.route || 'Nicht angegeben')}</td><td>${escapeHtml(medication.givenBy)}</td><td>${escapeHtml(medication.note || '')}</td></tr>`).join('');
  const vitals = patient.vitals || {};
  const handoff = patient.rescueHandoff?.enabled ? `<section><h2>Rettungsdienstübergabe</h2><p><strong>Rettungsmittel:</strong> ${escapeHtml(patient.rescueHandoff.unit || 'Nicht angegeben')}<br><strong>Übergabende Person:</strong> ${escapeHtml(patient.rescueHandoff.team || 'Nicht angegeben')}<br><strong>Übergabezeit:</strong> ${formatDate(patient.rescueHandoff.arrival, true)}<br><strong>Einsatzgrund:</strong> ${escapeHtml(patient.rescueHandoff.incident || 'Nicht angegeben')}<br><strong>Maßnahmen:</strong> ${escapeHtml(patient.rescueHandoff.interventions || 'Nicht angegeben')}<br><strong>Notiz:</strong> ${escapeHtml(patient.rescueHandoff.note || 'Nicht angegeben')}</p></section>` : '';
  const identity = patient.dobUnknown
    ? `Geburtsdatum unbekannt · ungefähres Alter ${patient.estimatedAge || '?'} Jahre`
    : (patient.dob || 'Nicht angegeben');
  const html = `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Rettungsdienstprotokoll · ${escapeHtml(patient.lastName || patient.codename)}</title><style>body{max-width:900px;margin:40px auto;padding:0 28px;color:#1c2921;font:14px/1.55 Arial,sans-serif}header{border-bottom:3px solid #168153;margin-bottom:24px;padding-bottom:14px}h1{margin:0 0 8px;font-size:24px}h2{font-size:14px;border-bottom:1px solid #d7e2d7;padding-bottom:5px}section{margin:20px 0}p{white-space:pre-wrap}.meta{color:#607065;font-size:12px}.patient{display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:14px;background:#f1f6f1}table{width:100%;border-collapse:collapse;font-size:12px}th,td{text-align:left;padding:8px;border-bottom:1px solid #dce5dc;vertical-align:top}th{background:#f1f6f1}@media print{body{margin:0 auto;padding:16mm}}</style></head><body><header><div class="meta">Universitätsklinikum Fichtenried · Rettungsdienst</div><h1>Rettungsdienst- und Übergabeprotokoll</h1><div class="meta">Erstellt ${formatDate(new Date(), true)}</div></header><div class="patient"><div><strong>Patient</strong><br>${escapeHtml(patientDisplayName(patient))}</div><div><strong>Geburtsdatum / Alter</strong><br>${escapeHtml(identity)}</div><div><strong>Aufnahmegrund</strong><br>${escapeHtml(patient.admissionReason || 'Nicht dokumentiert')}</div><div><strong>Ziel / Aufenthaltsort</strong><br>${escapeHtml([patient.station, patient.floor, patient.bed].filter(Boolean).join(' · ') || 'Nicht dokumentiert')}</div><div><strong>Allergien</strong><br>${escapeHtml(patient.allergies || 'Keine dokumentiert')}</div><div><strong>Vitalwerte</strong><br>RR ${escapeHtml(vitals.bloodPressure || '–')} · Puls ${escapeHtml(vitals.pulse || '–')} · AF ${escapeHtml(vitals.respiratoryRate || '–')} · SpO₂ ${escapeHtml(vitals.oxygen || '–')} · BZ ${escapeHtml(vitals.bloodGlucose || '–')} · ETCO₂ ${escapeHtml(vitals.etco2 || '–')} · Temp. ${escapeHtml(vitals.temperature || '–')}</div></div>${assessment}${handoff}<section><h2>Vom Rettungsdienst gegebene Medikamente</h2>${medicationRows ? `<table><thead><tr><th>Zeitpunkt</th><th>Medikament</th><th>Dosierung</th><th>Weg</th><th>Gegeben durch</th><th>Vermerk</th></tr></thead><tbody>${medicationRows}</tbody></table>` : '<p>Keine Medikamente dokumentiert.</p>'}</section><p class="meta">Dokumentiert durch ${escapeHtml(state.user.displayName)} · Fiktive Rollenspiel-Daten</p></body></html>`;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Rettungsdienstprotokoll-${patient.lastName}-${patient.firstName}.html`.replace(/[^a-zA-Z0-9äöüÄÖÜß.-]/g, '-');
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function patientFlowMarkup(patient) {
  const coordination = patient.coordination || {};
  const missions = patient.rescueMissions || [];
  const checklists = patient.checklists || [];
  const hasOpenDischarge = checklists.some((checklist) => checklist.kind === 'discharge' && checklist.status !== 'Erledigt');
  const missionMarkup = missions.length
    ? `<div class="history-list">${missions.map((mission) => `<div class="history-row"><span class="history-pin"></span><div class="history-text"><strong>${escapeHtml(mission.code)} · ${escapeHtml(mission.kind)} · ${escapeHtml(mission.status)}</strong><span>${escapeHtml(mission.vehicleLabel || 'Rettungsmittel unbekannt')}${mission.crew ? ` · ${escapeHtml(mission.crew)}` : ''}${mission.destination ? ` · Ziel: ${escapeHtml(mission.destination)}` : ''}</span><small>${(mission.timeline || []).slice().reverse().map((entry) => `${escapeHtml(entry.status)}: ${formatDate(entry.at, true)}`).join(' · ') || formatDate(mission.createdAt, true)}</small></div></div>`).join('')}</div>`
    : '<div class="hint">Noch keine Rettungsdiensteinsätze mit diesem Fall verknüpft.</div>';
  const checklistMarkup = checklists.length
    ? checklists.map((checklist) => `<article class="patient-checklist"><header><strong>${escapeHtml(checklist.title)}</strong><span class="badge ${checklist.status === 'Erledigt' ? '' : 'warn'}">${escapeHtml(checklist.status)}</span></header><div class="patient-checklist-items">${checklist.items.map((item) => `<label class="patient-checklist-item"><input type="checkbox" data-patient-checklist="${escapeHtml(patient.id)}" data-checklist-id="${escapeHtml(checklist.id)}" data-checklist-item="${escapeHtml(item.id)}" ${item.done ? 'checked' : ''}><span>${escapeHtml(item.label)}</span></label>`).join('')}</div></article>`).join('')
    : '<div class="hint">Noch keine Checkliste angelegt.</div>';
  return `<h3 class="section-title">Fallkoordination</h3><div class="record-grid"><div class="info-cell"><small>Gemeinsame Fall-ID</small><strong>${escapeHtml(patient.caseId || 'Noch nicht vergeben')}</strong></div><div class="info-cell"><small>Fallverantwortung</small><strong>${escapeHtml(coordination.responsibleName || 'Noch nicht festgelegt')}</strong></div></div><form id="patient-coordination-form" class="workflow-form" data-patient-id="${escapeHtml(patient.id)}">${field('Fallverantwortliche Person', 'responsibleName', { value: coordination.responsibleName || '', maxLength: 120 })}${field('Frist für nächsten Schritt', 'dueAt', { type: 'datetime-local', value: toLocalDateTime(coordination.dueAt) })}${field('Nächster Schritt / Wiedervorlage', 'nextStep', { type: 'textarea', value: coordination.nextStep || '', full: true, maxLength: 500 })}<button class="button small" type="submit">Koordination speichern</button></form><h3 class="section-title">Verknüpfte Rettungseinsätze</h3>${missionMarkup}<h3 class="section-title">Aufnahme- und Entlassungschecklisten</h3>${checklistMarkup}${patient.status === 'Stationär' && !hasOpenDischarge ? `<button class="button small secondary" type="button" data-patient-checklist-start="${escapeHtml(patient.id)}">Entlassungs-Checkliste starten</button>` : ''}`;
}

function relatedPatientCases(patient) {
  const personId = patient.personId || patient.id;
  return state.patients.filter((item) => item.id !== patient.id && (item.personId || item.id) === personId);
}

function priorPatientCasesMarkup(patient) {
  const cases = relatedPatientCases(patient);
  if (!cases.length) return '<div class="hint">Keine weiteren verknüpften Aufenthalte.</div>';
  return `<div class="history-list">${cases.map((item) => `<div class="history-row"><span class="history-pin"></span><div class="history-text"><strong>${escapeHtml(item.caseId || 'Fall-ID fehlt')} · ${escapeHtml(item.status)}</strong><small>Aufnahme: ${formatDate(item.createdAt)} · Entlassung: ${formatDate(item.dischargedAt)}</small><button class="table-action" type="button" data-open-patient="${escapeHtml(item.id)}">Fall und Vorgeschichte öffnen →</button></div></div>`).join('')}</div>`;
}

function patientDetail(patient) {
  state.activePatient = patient.id;
  const events = [...(patient.events || [])].sort((left, right) => new Date(right.at) - new Date(left.at));
  const allergy = patient.allergies ? `<div class="allergy-banner"><strong>Allergien / Unverträglichkeiten:</strong> ${escapeHtml(patient.allergies)}</div>` : '<div class="allergy-banner no-allergies"><strong>Keine Allergien dokumentiert</strong></div>';
  const triageBanner = patient.triageCategory
    ? `<div class="triage-banner" data-triage-category="${escapeHtml(patient.triageCategory)}"><strong>Patientenklasse</strong><span>${escapeHtml(triageLabel(patient.triageCategory))}</span></div>`
    : '<div class="triage-banner unassigned"><strong>Patientenklasse</strong><span>Nicht gesetzt</span></div>';
  const medicalItems = `<div class="record-grid"><div class="info-cell"><small>Blutdruck</small><strong>${escapeHtml(patient.vitals?.bloodPressure || 'Nicht erhoben')}</strong></div><div class="info-cell"><small>Puls</small><strong>${escapeHtml(patient.vitals?.pulse || 'Nicht erhoben')}</strong></div><div class="info-cell"><small>Temperatur</small><strong>${escapeHtml(patient.vitals?.temperature || 'Nicht erhoben')}</strong></div><div class="info-cell"><small>Sauerstoffsättigung</small><strong>${escapeHtml(patient.vitals?.oxygen || 'Nicht erhoben')}</strong></div><div class="info-cell"><small>Blutzucker</small><strong>${escapeHtml(patient.vitals?.bloodGlucose || 'Nicht erhoben')}</strong></div><div class="info-cell"><small>ETCO₂</small><strong>${escapeHtml(patient.vitals?.etco2 || 'Nicht erhoben')}</strong></div><div class="info-cell"><small>Atemfrequenz</small><strong>${escapeHtml(patient.vitals?.respiratoryRate || 'Nicht erhoben')}</strong></div></div>`;
  const vitalTrend = vitalsHistoryMarkup(patient);
  const documents = patientDocumentsMarkup(patient);
  const diagnoses = (patient.diagnoses || []).map((diagnosis) => `<div class="history-row"><span class="history-pin"></span><div class="history-text"><strong>${escapeHtml(diagnosis.classification)} · ${escapeHtml(diagnosis.name)}</strong><span>${escapeHtml(diagnosis.justification)}</span><small>${escapeHtml(diagnosis.status || '')} · ${escapeHtml(diagnosis.by || '')} · ${formatDate(diagnosis.at, true)}</small></div></div>`).join('') || '<div class="hint">Noch keine Diagnosen dokumentiert.</div>';
  const consults = (patient.consults || []).map((consult) => `<div class="history-row"><span class="history-pin"></span><div class="history-text"><strong>${escapeHtml(consult.specialty)} · ${escapeHtml(consult.status)}</strong><span>${escapeHtml(consult.reason)}</span>${consult.response ? `<span>Ärztliche Rückmeldung: ${escapeHtml(consult.response)}</span>` : ''}<small>${formatDate(consult.at, true)}</small></div></div>`).join('') || '<div class="hint">Noch keine Konsile angefragt.</div>';
  const surgeries = (patient.surgeries || []).map((surgery) => `<div class="history-row"><span class="history-pin"></span><div class="history-text"><strong>${escapeHtml(surgery.procedure)} · ${escapeHtml(surgery.status)}</strong><span>${formatDate(surgery.scheduledAt, true)}${surgery.assignedName ? ` · Zuständig: ${escapeHtml(surgery.assignedName)}` : ''}${surgery.documentation ? ` · ${escapeHtml(surgery.documentation)}` : ''}</span></div></div>`).join('') || '<div class="hint">Noch keine Eingriffe geplant.</div>';
  const editCodename = patient.codename ? 'checked' : '';
  const editDobUnknown = patient.dobUnknown ? 'checked' : '';
  const editForm = `<form id="patient-edit-form" class="inline-form">${formSection('Stammdaten', `${field('Vorname', 'firstName', { value: patient.firstName })}${field('Nachname', 'lastName', { value: patient.lastName })}<div class="field full"><label class="check-label"><input type="checkbox" name="codenameUse" value="true" ${editCodename}> Deckname verwenden</label></div><input type="hidden" name="codename" value="${escapeHtml(patient.codename || '')}">${field('Ungefähres Alter in Jahren', 'estimatedAge', { value: patient.estimatedAge || '', type: 'number', min: '0', step: '1', full: true })}<div class="field full"><label class="check-label"><input type="checkbox" name="dobUnknown" value="true" ${editDobUnknown}> Geburtsdatum unbekannt</label></div>${field('Geburtsdatum', 'dob', { value: patient.dob, type: 'date' })}${field('Geschlecht', 'gender', { value: patient.gender, choices: ['Weiblich', 'Männlich', 'Divers', 'Keine Angabe'] })}${field('Patientenklasse', 'triageCategory', { value: patient.triageCategory || '', choices: ['SKI', 'SKII', 'SKIII', 'SKIV'] })}`)}${formSection('Medizinische Angaben', `${field('Versicherung', 'insurance', { value: patient.insurance })}${field('Blutgruppe', 'bloodType', { value: patient.bloodType, choices: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', '0+', '0-', 'Unbekannt'] })}${field('Allergien / Unverträglichkeiten', 'allergies', { value: patient.allergies, full: true, placeholder: 'Keine bekannt oder Details eintragen' })}`)}${formSection('Notfallkontakte und Angehörige', `${field('Kontaktperson', 'emergencyName', { value: patient.emergencyName })}${field('Beziehung', 'emergencyRelation', { value: patient.emergencyRelation })}${field('Telefon', 'emergencyPhone', { value: patient.emergencyPhone, type: 'tel' })}`)}<button class="button small" type="submit">Akte speichern</button></form>`;
  const location = [patient.station, patient.floor, patient.bed].filter(Boolean).join(' · ');
  const admissionContext = patient.admissionReason ? `<div class="admission-reason">${escapeHtml(patient.admissionReason)}</div>` : '<div class="hint">Kein Aufnahmegrund dokumentiert.</div>';
  const content = `<div class="record-grid"><div class="info-cell"><small>Aufenthalt</small><strong>${escapeHtml(location)}</strong></div><div class="info-cell"><small>Status</small><strong>${escapeHtml(patient.status)}${patient.dischargedAt ? ` · ${formatDate(patient.dischargedAt)}` : ''}</strong></div></div>${triageBanner}${allergy}<h3 class="section-title">Aufnahmegrund</h3>${admissionContext}<h3 class="section-title">Diagnosen und Verdachtsdiagnosen</h3><div class="history-list">${diagnoses}</div><button class="button small secondary" type="button" data-action="add-diagnosis">Diagnose dokumentieren</button><h3 class="section-title">Vitalwerte</h3>${medicalItems}<button class="button small secondary" type="button" data-action="add-vitals">Neue Vitalmessung erfassen</button><h3 class="section-title">Vitalverlauf</h3>${vitalTrend}<h3 class="section-title">Notfallkontakte und Angehörige</h3><div class="record-grid"><div class="info-cell"><small>Kontaktperson</small><strong>${escapeHtml(patient.emergencyName || 'Nicht angegeben')}</strong></div><div class="info-cell"><small>Beziehung und Telefon</small><strong>${escapeHtml([patient.emergencyRelation, patient.emergencyPhone].filter(Boolean).join(' · ') || 'Nicht angegeben')}</strong></div></div><div class="modal-actions">${patient.status === 'Stationär' ? `<button class="button small" type="button" data-patient-action="transfer">Verlegen</button><button class="button small secondary" type="button" data-patient-action="consult">Konsil anfragen</button><button class="button small secondary" type="button" data-patient-action="surgery">OP planen</button><button class="button small secondary" type="button" data-action="create-discharge-letter">Entlassungsbrief vorbereiten</button><button class="button small danger" type="button" data-patient-action="discharge">Entlassen</button>` : ''}<button class="button small secondary" type="button" data-action="create-letter">Arztbrief erstellen</button></div><h3 class="section-title">Akte bearbeiten</h3>${editForm}<h3 class="section-title">Konsile</h3><div class="history-list">${consults}</div><h3 class="section-title">Operationen</h3><div class="history-list">${surgeries}</div><h3 class="section-title">Dokumente</h3>${documents}<h3 class="section-title">Akte · Verlauf</h3><div class="history-list">${events.map((event) => `<div class="history-row"><span class="history-pin"></span><div class="history-text"><strong>${escapeHtml(event.type)}</strong><span>${escapeHtml(event.text)}</span><small>${formatDate(event.at, true)}</small></div></div>`).join('')}</div>`;
  const rescueSection = `<h3 class="section-title">xABCDE</h3>${rescueProtocolMarkup(patient)}`;
  const patientFlow = patientFlowMarkup(patient);
  const prearrivalNotice = patient.prearrivalId
    ? `<div class="notice-strip">Aus Rettungsdienst-Voranmeldung erstellt.${patient.status === 'Voranmeldung' ? ' Bettzuweisung steht aus.' : ''} <button class="table-action" type="button" data-prearrival-detail="${escapeHtml(patient.prearrivalId)}">Voranmeldung öffnen →</button></div><div class="record-grid"><div class="info-cell"><small>Gemeldete Diagnose</small><strong>${escapeHtml(patient.prearrivalDiagnosis || 'Nicht angegeben')}</strong></div><div class="info-cell"><small>Gemeldete Medikamente</small><strong>${escapeHtml(patient.prearrivalMedications || 'Nicht angegeben')}</strong></div></div>`
    : '';
  const assignment = patient.status === 'Voranmeldung'
    ? '<div class="modal-actions"><button class="button small" type="button" data-patient-action="transfer">Bett zuweisen und aufnehmen</button></div>'
    : '';
  const contentWithRescue = `${prearrivalNotice}${assignment}${content
    .replace('<div class="modal-actions">', '<h3 class="section-title">Versorgungsaktionen</h3><div class="modal-actions">')
    .replace('<h3 class="section-title">Notfallkontakte und Angehörige</h3>', `${rescueSection}<h3 class="section-title">Notfallkontakte und Angehörige</h3>`)
    .replace('<h3 class="section-title">Aufnahmegrund</h3>', `${patientFlow}<h3 class="section-title">Weitere Aufenthalte</h3>${priorPatientCasesMarkup(patient)}<h3 class="section-title">Aufnahmegrund</h3>`)}`;
  const patientSections = contentWithRescue.split(/(?=<h3 class="section-title">)/);
  const patientTabs = [
    { id: 'uebersicht', label: 'Übersicht', sections: ['Weitere Aufenthalte', 'Aufnahmegrund', 'Diagnosen und Verdachtsdiagnosen'] },
    { id: 'versorgung', label: 'Versorgung', sections: ['Vitalwerte', 'Vitalverlauf', 'xABCDE', 'Versorgungsaktionen'] },
    { id: 'kontakte', label: 'Kontakte', sections: ['Notfallkontakte und Angehörige'] },
    { id: 'bearbeiten', label: 'Akte bearbeiten', sections: ['Akte bearbeiten'] },
    { id: 'fall', label: 'Fall & Einsatz', sections: ['Fallkoordination', 'Verknüpfte Rettungseinsätze', 'Aufnahme- und Entlassungschecklisten'] },
    { id: 'verlauf', label: 'Verlauf & Dokumente', sections: ['Konsile', 'Operationen', 'Dokumente', 'Akte · Verlauf'] },
  ];
  const activeTab = patientTabs.some((tab) => tab.id === state.patientDetailTab) ? state.patientDetailTab : 'uebersicht';
  const selectedTab = patientTabs.find((tab) => tab.id === activeTab);
  const tabBar = `<div class="floor-tabs patient-detail-tabs" role="tablist" aria-label="Patientenakte">${patientTabs.map((tab) => `<button type="button" id="patient-tab-${tab.id}" class="floor-tab ${activeTab === tab.id ? 'active' : ''}" data-patient-detail-tab="${tab.id}" role="tab" aria-selected="${activeTab === tab.id}" aria-controls="patient-detail-tab-content">${tab.label}</button>`).join('')}</div>`;
  const tabContent = patientSections.filter((section) => {
    const heading = section.match(/^<h3 class="section-title">([^<]+)<\/h3>/);
    return heading ? selectedTab.sections.includes(heading[1]) : activeTab === 'uebersicht';
  }).join('');
  modal(escapeHtml(patientDisplayName(patient)), `${tabBar}<div id="patient-detail-tab-content" class="patient-detail-content" role="tabpanel" aria-labelledby="patient-tab-${activeTab}">${tabContent}</div>`, false, 'Patientenakte');
}

function vitalChart(patient, metric) {
  const points = (patient.vitalsHistory || []).map((item) => {
    const raw = item.values?.[metric.key] || '';
    const readings = metric.key === 'bloodPressure'
      ? raw.split('/').map((value) => Number.parseFloat(value.trim())).filter(Number.isFinite).slice(0, 2)
      : [Number.parseFloat(raw)].filter(Number.isFinite);
    return { at: item.at, time: item.at ? new Date(item.at).getTime() : NaN, readings };
  }).filter((point) => point.readings.length).sort((left, right) => (Number.isFinite(left.time) ? left.time : Infinity) - (Number.isFinite(right.time) ? right.time : Infinity)).slice(-12);
  const seriesCount = metric.key === 'bloodPressure' ? 2 : 1;
  if (!points.length) return `<article class="vital-chart"><header><strong>${metric.label}</strong><small>${metric.unit}</small></header><div class="empty-chart">Noch keine Messwerte</div></article>`;
  const allValues = points.flatMap((point) => point.readings);
  const minimum = Math.min(...allValues);
  const maximum = Math.max(...allValues);
  const padding = Math.max((maximum - minimum) * 0.16, metric.key === 'temperature' ? 0.2 : 1);
  const low = minimum - padding;
  const high = maximum + padding;
  const validTimes = points.every((point) => Number.isFinite(point.time));
  const firstTime = points[0].time;
  const lastTime = points.at(-1).time;
  const timeSpan = lastTime - firstTime;
  const pointX = (index) => {
    if (points.length === 1 || (validTimes && timeSpan === 0)) return 48;
    return 48 + (validTimes ? (points[index].time - firstTime) / timeSpan : index / (points.length - 1)) * 286;
  };
  const pointY = (value) => 100 - ((value - low) / (high - low)) * 80;
  const decimals = Math.max(2, Math.min(6, Math.ceil(-Math.log10((high - low) / 4)) + 2));
  const numberFormat = new Intl.NumberFormat('de-DE', { maximumFractionDigits: decimals });
  const grid = Array.from({ length: 5 }, (_, index) => {
    const y = 20 + index * 20;
    const value = high - index * (high - low) / 4;
    return `<path class="chart-gridline" d="M 48 ${y} H 334"></path><text class="chart-axis" x="42" y="${y}" text-anchor="end" dominant-baseline="middle">${escapeHtml(numberFormat.format(value))}</text>`;
  }).join('');
  const series = Array.from({ length: seriesCount }, (_, seriesIndex) => {
    const values = points.map((point, index) => ({ x: pointX(index), y: pointY(point.readings[seriesIndex]), at: point.at, value: point.readings[seriesIndex] })).filter((point) => Number.isFinite(point.y));
    if (!values.length) return '';
    const color = seriesIndex === 1 ? '#ce7959' : '#168153';
    const path = values.map((point, index) => `${index ? 'L' : 'M'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ');
    return `<path class="chart-line" d="${path}" stroke="${color}"></path>${values.map((point) => `<circle cx="${point.x}" cy="${point.y.toFixed(1)}" r="3.5" fill="${color}"><title>${escapeHtml(formatDate(point.at, true))} · ${point.value} ${metric.unit}</title></circle>`).join('')}`;
  }).join('');
  const legend = metric.key === 'bloodPressure' ? '<span><i class="chart-systolic"></i>Systolisch</span><span><i class="chart-diastolic"></i>Diastolisch</span>' : '';
  const timeFormat = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', ...(validTimes && timeSpan > 0 && timeSpan < 60_000 ? { second: '2-digit' } : {}), hour12: false });
  const dateFormat = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' });
  const ticks = validTimes
    ? (timeSpan > 0 ? [0, 0.5, 1].map((fraction) => ({ x: 48 + fraction * 286, time: firstTime + fraction * timeSpan })) : [{ x: 48, time: firstTime }])
    : [...new Set([0, Math.floor((points.length - 1) / 2), points.length - 1])].map((index) => ({ x: pointX(index), time: points[index].time }));
  const timeLabels = ticks.map((tick, index) => {
    const anchor = index === 0 ? 'start' : index === ticks.length - 1 ? 'end' : 'middle';
    const time = Number.isFinite(tick.time) ? timeFormat.format(new Date(tick.time)) : 'Zeit unbekannt';
    const date = Number.isFinite(tick.time) ? dateFormat.format(new Date(tick.time)) : '';
    return `<text class="chart-axis" x="${tick.x}" y="118" text-anchor="${anchor}">${escapeHtml(time)}<tspan x="${tick.x}" dy="12">${escapeHtml(date)}</tspan></text>`;
  }).join('');
  const timeWarning = validTimes ? '' : '<div class="chart-warning">Mindestens eine Messzeit ist ungültig; die Zeitabstände sind nicht maßstabsgetreu.</div>';
  return `<article class="vital-chart"><header><strong>${metric.label}</strong><small>${metric.unit}</small></header><svg viewBox="0 0 360 140" role="img" aria-label="${metric.label} Verlauf mit ${points.length} Messpunkten">${grid}${series}${timeLabels}</svg>${timeWarning}${legend ? `<div class="chart-legend">${legend}</div>` : ''}</article>`;
}

function vitalsHistoryMarkup(patient) {
  const metrics = [
    { key: 'bloodPressure', label: 'Blutdruck', unit: 'mmHg' },
    { key: 'pulse', label: 'Puls', unit: 'bpm' },
    { key: 'temperature', label: 'Temperatur', unit: '°C' },
    { key: 'oxygen', label: 'SpO₂', unit: '%' },
    { key: 'bloodGlucose', label: 'Blutzucker', unit: 'mg/dL' },
    { key: 'etco2', label: 'ETCO₂', unit: 'mmHg' },
    { key: 'respiratoryRate', label: 'Atemfrequenz', unit: '/min' },
  ];
  return `<div class="vitals-chart-grid">${metrics.map((metric) => vitalChart(patient, metric)).join('')}</div>`;
}

function patientDocumentsMarkup(patient) {
  const documents = patient.documents || [];
  const actions = `<div class="modal-actions" style="margin-bottom:12px"><button class="button small secondary" type="button" data-action="create-discharge-letter">Entlassungsbrief vorbereiten</button><button class="button small secondary" type="button" data-action="create-letter">Arztbrief erstellen</button></div><form id="patient-document-upload-form" class="patient-document-upload"><label class="attachment-input" for="patient-document-attachment">Dokument hochladen (PDF, PNG, JPEG; max. 512 KB pro Datei, 20 Dateien und 5 MB pro Patientenakte)<input id="patient-document-attachment" name="attachment" type="file" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg" required></label><button class="button small" type="submit">Dokument hochladen</button><small>Bitte keine echten medizinischen oder besonders sensiblen Daten hochladen.</small></form>`;
  if (!documents.length) return `${actions}<div class="hint">Noch keine Dokumente in dieser Patientenakte.</div>`;
  return `${actions}<div class="patient-document-list">${documents.map((document) => {
    const canEdit = document.status === 'Entwurf' && !document.archivedAt && [document.createdByUserId, document.treatingDoctorUserId].includes(state.user.id);
    const canApprove = document.status === 'Entwurf' && !document.archivedAt && (state.user.role === 'klinik' || state.user.isClinicAccount) && document.treatingDoctorUserId === state.user.id;
    const canPrint = document.type === 'OP-Bericht' || document.status === 'Freigegeben' || (document.status === 'Archiviert' && document.statusBeforeArchive === 'Freigegeben');
    const deleteDate = document.archivedAt ? new Date(document.archivedAt) : null;
    if (deleteDate) deleteDate.setMonth(deleteDate.getMonth() + 4);
    const retention = document.status === 'Archiviert' ? `<small>Archiviert ${formatDate(document.archivedAt)} · Löschung am ${formatDate(deleteDate)}</small>` : `<small>${document.treatingDoctorName ? `Behandelnd: ${escapeHtml(document.treatingDoctorName)} · ` : ''}Erstellt ${formatDate(document.createdAt, true)}</small>`;
    const statusClass = document.status === 'Entwurf' ? 'doc-draft' : document.status === 'Archiviert' ? 'doc-archived' : 'doc-approved';
    return `<article class="patient-document"><div class="patient-document-heading"><div><strong>${escapeHtml(document.title)}</strong><small>${escapeHtml(document.recipient || '')}</small></div><span class="badge ${statusClass}">${escapeHtml(document.status)}</span></div>${retention}<div class="document-actions">${document.attachment ? `<button class="table-action" type="button" data-download-patient-document="${escapeHtml(document.id)}">Datei herunterladen</button>` : ''}${canEdit ? `<button class="table-action" type="button" data-edit-document="${document.id}">Entwurf bearbeiten</button>` : ''}${canApprove ? `<button class="table-action" type="button" data-approve-document="${document.id}">Freigeben</button>` : ''}${canPrint ? `<button class="table-action" type="button" data-print-document="${document.id}">PDF drucken</button>` : ''}</div></article>`;
  }).join('')}</div>`;
}

async function openDocumentForm(patient, document = null, documentType = 'Arztbrief') {
  state.doctors = await api('/api/doctors');
  if (!state.doctors.length) {
    modal('Arztbrief erstellen', '<div class="notice-strip">Lege zuerst unter „Benutzer“ ein Konto mit Klinikteam-Zugriff an und ordne diesem Patienten einen behandelnden Arzt zu.</div>', true, 'Patientendokument');
    return;
  }
  const assignedDoctor = state.doctors.find((doctor) => doctor.id === document?.treatingDoctorUserId)
    || state.doctors.find((doctor) => doctor.id === state.user.id)
    || state.doctors[0];
  const formId = document ? 'document-edit-form' : 'document-form';
  const defaultRecipient = documentType === 'Entlassungsbrief' ? 'Weiterbehandelnde Stelle' : 'Justiz / Staatsanwaltschaft';
  const fields = `${field('Betreff', 'title', { value: document?.title || `${documentType} · ${patient.lastName}, ${patient.firstName}`, required: true })}${field('Empfänger', 'recipient', { value: document?.recipient || defaultRecipient, required: true })}${field('Behandelnder Arzt', 'treatingDoctorUserId', { value: assignedDoctor.id, required: true, choices: state.doctors.map((doctor) => ({ value: doctor.id, label: doctor.displayName })) })}${field('Diagnose(n)', 'diagnosis', { value: document?.diagnosis, type: 'textarea', full: true })}${field('Befunde', 'findings', { value: document?.findings, type: 'textarea', full: true })}${field('Behandlungen und Maßnahmen', 'treatment', { value: document?.treatment, type: 'textarea', full: true })}${field('Verlauf', 'course', { value: document?.course, type: 'textarea', full: true })}${field('Empfehlungen', 'recommendations', { value: document?.recommendations, type: 'textarea', full: true })}`;
  modal(document ? `${documentType}-Entwurf bearbeiten` : `${documentType} erstellen`, `<form id="${formId}" class="inline-form" data-document-type="${escapeHtml(documentType)}" ${document ? `data-document-id="${document.id}"` : ''}>${fields}<div class="notice-strip">Der Bericht wird als Entwurf gespeichert. Erst der zugewiesene Arzt kann ihn freigeben. Danach kann er über den Browser als PDF gespeichert oder gedruckt werden.</div><div class="modal-actions"><button class="button" type="submit">${document ? 'Entwurf speichern' : 'Entwurf anlegen'}</button></div></form>`, false, 'Patientendokument');
}

function openOpReportForm(patient, surgery = null, completeSurgery = false) {
  const templateNames = Object.values(opReportTemplateCatalog).flat();
  const initialName = surgery ? templateNames.find((name) => name.toLowerCase() === surgery.procedure.trim().toLowerCase()) || '' : '';
  const initial = opReportTemplates[initialName] || { title: '', diagnosis: '', findings: '', treatment: '', course: '' };
  const initialCategory = Object.keys(opReportTemplateCatalog).find((category) => opReportTemplateCatalog[category].includes(initialName)) || 'Alle Fachbereiche';
  const templatePicker = `<section class="form-section full"><h3>Vorlage auswählen</h3><div class="form-grid op-template-picker"><div class="field"><label for="op-category">Überkategorie</label><select id="op-category" name="opCategory"><option value="Alle Fachbereiche">Alle Fachbereiche</option>${Object.keys(opReportTemplateCatalog).map((category) => `<option ${category === initialCategory ? 'selected' : ''}>${escapeHtml(category)}</option>`).join('')}</select></div><div class="field"><label for="op-template-search">Eingriff suchen</label><input id="op-template-search" name="templateSearch" type="search" placeholder="z. B. Osteosynthese" autocomplete="off"></div><div class="field full"><label for="field-template">Vorlage / Eingriff *</label><select id="field-template" name="template" required>${opTemplateOptionsMarkup(initialCategory, '', initialName)}</select></div></div></section>`;
  const fields = `${templatePicker}${field('OP-Bezeichnung', 'title', { required: true, value: surgery?.procedure || initial.title })}${field('Datum und Uhrzeit', 'performedAt', { type: 'datetime-local', value: toLocalDateTime(surgery?.completedAt || surgery?.scheduledAt) })}${field('Operateur/-in', 'surgeon', { value: state.user.displayName })}${field('Assistenz', 'assistant')}${field('Anästhesie', 'anesthesia', { choices: ['Allgemeinanästhesie', 'Spinalanästhesie', 'Lokalanästhesie', 'Regionalanästhesie', 'Keine Angabe'] })}${field('Diagnose / Indikation', 'diagnosis', { value: initial.diagnosis, required: true, type: 'textarea', full: true })}${field('Operationsbefund', 'findings', { value: initial.findings, type: 'textarea', full: true })}${field('Durchführung', 'treatment', { value: initial.treatment, required: true, type: 'textarea', full: true })}${field('Verlauf / Nachsorge', 'course', { value: initial.course, type: 'textarea', full: true })}`;
  modal(completeSurgery ? 'OP-Bericht erstellen und OP abschließen' : 'OP-Bericht erstellen', `<form id="${completeSurgery ? 'complete-surgery-report-form' : 'op-report-form'}" class="inline-form" ${surgery ? `data-surgery-id="${surgery.id}"` : ''} ${completeSurgery ? `data-patient-id="${patient.id}"` : ''}>${fields}<div class="notice-strip">${completeSurgery ? 'Beim Speichern wird die OP abgeschlossen und der Bericht als Patientendokument angelegt.' : 'Der Bericht wird im Dokumentenbereich der Patientenakte gespeichert und kann direkt als PDF gedruckt werden.'}</div><div class="modal-actions"><button class="button" type="submit">${completeSurgery ? 'OP-Bericht speichern und OP abschließen' : 'OP-Bericht speichern'}</button></div></form>`, false, 'Operationsbericht');
}

function toLocalDateTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const timezoneOffset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - timezoneOffset).toISOString().slice(0, 16);
}

function opTemplateOptionsMarkup(category = 'Alle Fachbereiche', query = '', selected = '') {
  const normalizedQuery = query.trim().toLowerCase();
  const catalogCategories = category === 'Alle Fachbereiche'
    ? Object.entries(opReportTemplateCatalog)
    : [[category, opReportTemplateCatalog[category] || []]];
  const groups = catalogCategories.map(([catalogCategory, names]) => {
    const filteredNames = names.filter((name) => !normalizedQuery || name.toLowerCase().includes(normalizedQuery));
    if (!filteredNames.length) return '';
    return `<optgroup label="${escapeHtml(catalogCategory)}">${filteredNames.map((name) => `<option value="${escapeHtml(name)}" ${name === selected ? 'selected' : ''}>${escapeHtml(name)}</option>`).join('')}</optgroup>`;
  }).filter(Boolean).join('');
  if (groups) return `<option value="">Bitte Vorlage auswählen</option>${groups}`;
  return '<option value="">Keine passenden Vorlagen gefunden</option>';
}

function updateOpTemplateOptions(form) {
  const category = form.elements.opCategory?.value || 'Alle Fachbereiche';
  const query = form.elements.templateSearch?.value || '';
  const templateSelect = form.elements.template;
  const previous = templateSelect?.value || '';
  if (!templateSelect) return;
  templateSelect.innerHTML = opTemplateOptionsMarkup(category, query, previous);
}

function printPatientDocument(patient, document) {
  if (!(document.status === 'Freigegeben' || (document.status === 'Archiviert' && document.statusBeforeArchive === 'Freigegeben'))) {
    showToast('Als PDF kann nur ein freigegebenes Dokument ausgegeben werden.', true);
    return;
  }
  const printWindow = window.open('', '_blank');
  if (!printWindow) { showToast('Bitte Pop-ups für den PDF-Druck erlauben.', true); return; }
  const section = (title, text) => text ? `<section><h2>${title}</h2><p>${escapeHtml(text).replace(/\n/g, '<br>')}</p></section>` : '';
  const vitals = patient.vitals || {};
  const opMeta = document.type === 'OP-Bericht'
    ? `<div class="meta">Vorlage: ${escapeHtml(document.template)} · Durchführung: ${formatDate(document.performedAt, true)} · Operateur/-in: ${escapeHtml(document.surgeon)} · Assistenz: ${escapeHtml(document.assistant || 'Nicht angegeben')} · Anästhesie: ${escapeHtml(document.anesthesia || 'Nicht angegeben')}</div>`
    : `<div class="meta">An: ${escapeHtml(document.recipient)} · Freigegeben am ${formatDate(document.approvedAt, true)}</div>`;
  printWindow.document.write(`<!doctype html><html lang="de"><head><meta charset="utf-8"><title>${escapeHtml(document.title)}</title><style>body{max-width:780px;margin:48px auto;padding:0 36px;color:#1c2921;font:14px/1.55 Arial,sans-serif}header{border-bottom:2px solid #168153;padding-bottom:18px;margin-bottom:28px}h1{font-size:26px;margin:0 0 8px}h2{font:700 13px Arial,sans-serif;border-bottom:1px solid #dce5dd;padding-bottom:5px;margin:24px 0 8px}.meta{color:#5e6d62;font:12px Arial,sans-serif}.patient{display:grid;grid-template-columns:1fr 1fr;gap:6px 24px;padding:14px;background:#f2f6f1}.signature{margin-top:50px;border-top:1px solid #65756a;width:260px;padding-top:8px;font:12px Arial,sans-serif}@media print{body{margin:0 auto;padding:20mm 12mm}.no-print{display:none}}</style></head><body><header><div class="meta">Universitätsklinikum Fichtenried · ${document.type === 'OP-Bericht' ? 'Operationsbericht' : document.type === 'Entlassungsbrief' ? 'Entlassungsbrief' : 'Ärztlicher Bericht'}</div><h1>${escapeHtml(document.title)}</h1>${opMeta}</header><div class="patient"><div><strong>Patient</strong><br>${escapeHtml(patient.firstName)} ${escapeHtml(patient.lastName)}</div><div><strong>Geburtsdatum</strong><br>${escapeHtml(patient.dob || 'Nicht angegeben')}</div><div><strong>Blutgruppe</strong><br>${escapeHtml(patient.bloodType || 'Nicht angegeben')}</div><div><strong>Allergien</strong><br>${escapeHtml(patient.allergies || 'Keine dokumentiert')}</div><div><strong>Vitalwerte</strong><br>RR ${escapeHtml(vitals.bloodPressure || '–')} · Puls ${escapeHtml(vitals.pulse || '–')} · Temp. ${escapeHtml(vitals.temperature || '–')} · SpO₂ ${escapeHtml(vitals.oxygen || '–')}</div></div>${section(document.type === 'OP-Bericht' ? 'Diagnose / Indikation' : 'Diagnose(n)', document.diagnosis)}${section(document.type === 'OP-Bericht' ? 'Operationsbefund' : 'Befunde', document.findings)}${section(document.type === 'OP-Bericht' ? 'Durchführung' : 'Behandlungen und Maßnahmen', document.treatment)}${section(document.type === 'OP-Bericht' ? 'Verlauf und Nachsorge' : 'Klinischer Verlauf', document.course)}${section('Empfehlungen und Nachsorge', document.recommendations)}<div class="signature">${escapeHtml(document.treatingDoctorName || document.surgeon || document.createdByName)}<br>${document.type === 'OP-Bericht' ? 'Operateur/-in · elektronisch dokumentiert' : 'Behandelnder Arzt · elektronisch freigegeben'}</div><p class="meta">Erstellt am ${formatDate(document.createdAt, true)} · Dieses Dokument enthält vertrauliche Patientendaten.</p><script>window.addEventListener('load',()=>setTimeout(()=>window.print(),200));</script></body></html>`);
  printWindow.document.close();
  printWindow.focus();
}

async function patientActionForm(type) {
  if (type === 'transfer') {
    await ensureFloorPlan();
    if (!state.patients.length) state.patients = await api('/api/patients');
    state.destinationCategory = '';
    state.selectedRoomId = null;
    state.selectedBedId = null;
  }
  const title = { transfer: 'Patient verlegen', consult: 'Konsil anfragen', surgery: 'Operation planen', discharge: 'Entlassung dokumentieren' }[type];
  let fields = '';
  if (type === 'transfer') fields = `<div class="field full"><label>Verlegungsziel</label>${destinationSelectorMarkup('transfer')}</div>`;
  if (type === 'consult') {
    fields = `${field('Fachbereich', 'specialty', { required: true, choices: medicalSpecializations })}${field('Fragestellung', 'reason', { required: true, type: 'textarea', full: true })}`;
  }
  if (type === 'surgery') fields = `${field('Geplanter Eingriff', 'procedure', { required: true, full: true })}${field('Termin', 'scheduledAt', { required: true, type: 'datetime-local' })}`;
  if (type === 'discharge') {
    fields = `${field('Entlassungsart', 'dischargeType', { required: true, choices: ['Nach Hause', 'Verlegung', 'Gegen ärztlichen Rat', 'Verstorben', 'Sonstige'] })}${field('Kurzer Entlassungsvermerk', 'note', { type: 'textarea', full: true, placeholder: 'Optional; das Detail geht in den Entlassungsbericht' })}<div class="notice-strip">Der Entlassungsbericht wird aus der bereits dokumentierten Patientenakte erstellt und freigegeben. Falls noch kein Entlassungsbrief angelegt wurde, wird ein Bericht aus den vorhandenen Daten erzeugt.</div>`;
  }
  const disabled = type === 'transfer';
  modal(title, `<form class="inline-form" id="patient-action-form" data-patient-action-form="${type}">${fields}<div class="modal-actions"><button class="button ${type === 'discharge' ? 'danger' : ''}" type="submit" ${disabled ? 'disabled' : ''}>${type === 'discharge' ? 'Entlassen und Bericht abschließen' : type === 'transfer' ? 'In ausgewählten Raum verlegen' : 'Speichern'}</button><button class="button secondary" type="button" data-action="patient-detail">Zurück zur Akte</button></div></form>`, type !== 'transfer', 'Patientenakte');
}

function admissionSearchResults(query) {
  const search = query.trim().toLocaleLowerCase('de');
  if (search.length < 2) return '<div class="hint">Mindestens zwei Zeichen eingeben.</div>';
  const matches = state.patients.filter((patient) =>
    `${patient.firstName || ''} ${patient.lastName || ''} ${patient.codename || ''} ${patient.caseId || ''}`.toLocaleLowerCase('de').includes(search)
    || `${patient.lastName || ''} ${patient.firstName || ''}`.toLocaleLowerCase('de').includes(search));
  if (!matches.length) return '<div class="hint">Keine passende Akte gefunden.</div>';
  return `${matches.slice(0, 25).map((patient) => {
    const active = patient.status !== 'Entlassen' || state.patients.some((item) =>
      (item.personId || item.id) === (patient.personId || patient.id) && item.status !== 'Entlassen');
    return `<div class="history-row"><div class="history-text"><strong>${escapeHtml(patientDisplayName(patient))}</strong><small>Geburtsdatum: ${formatDate(patient.dob)} · Fall: ${escapeHtml(patient.caseId || 'Nicht angegeben')} · ${escapeHtml(patient.status)} · Aufnahme: ${formatDate(patient.createdAt)}</small>${active ? '<span>Für diese Person besteht ein offener Fall.</span>' : `<button class="table-action" type="button" data-select-previous-patient="${escapeHtml(patient.id)}">Diese Akte für Wiederaufnahme auswählen</button>`}</div></div>`;
  }).join('')}${matches.length > 25 ? '<div class="hint">Weitere Treffer: Bitte die Suche verfeinern.</div>' : ''}`;
}

function selectPreviousPatient(form, patient) {
  form.elements.previousPatientId.value = patient.id;
  for (const name of ['firstName', 'lastName', 'gender', 'insurance', 'emergencyName', 'emergencyRelation', 'emergencyPhone']) {
    form.elements[name].value = patient[name] || '';
  }
  form.elements.codenameUse.checked = Boolean(patient.codename);
  form.elements.codename.value = patient.codename || '';
  form.elements.dobUnknown.checked = Boolean(patient.dobUnknown);
  form.elements.dob.disabled = Boolean(patient.dobUnknown);
  form.elements.dob.value = patient.dobUnknown ? '' : patient.dob || '';
  form.elements.estimatedAge.value = patient.dobUnknown && patient.estimatedAge ? String(patient.estimatedAge) : '';
  form.querySelector('#estimated-age-field').style.display = patient.dobUnknown ? 'grid' : 'none';
  form.querySelector('[data-selected-previous-patient]').textContent = `Ausgewählt: ${patientDisplayName(patient)} · ${patient.caseId || 'Fall-ID fehlt'}. Bitte Identität und übernommene Daten prüfen.`;
}

async function admissionForm() {
  await ensureFloorPlan();
  state.patients = await api('/api/patients');
  state.destinationCategory = '';
  state.selectedRoomId = null;
  state.selectedBedId = null;

  const sections = [
    formSection('Frühere Patientenakte suchen', `
      <div class="field full"><label for="admission-patient-search">Name oder Fall-ID</label><input id="admission-patient-search" type="search" data-admission-patient-search autocomplete="off" placeholder="Name oder Fall-ID eingeben"></div>
      <div class="full"><p class="hint">Bei Wiederaufnahme eine Akte auswählen und die Identität anhand der Angaben bestätigen. Es wird ein neuer Fall angelegt.</p><div data-admission-patient-results aria-live="polite"></div><p data-selected-previous-patient class="hint">Keine frühere Akte ausgewählt.</p><button class="button small secondary" type="button" data-clear-previous-patient>Verknüpfung entfernen</button></div>
      <input type="hidden" name="previousPatientId" value="">
    `),
    formSection('Stammdaten', `
      ${field('Vorname', 'firstName', { placeholder: 'Wenn bekannt' })}
      ${field('Nachname', 'lastName', { placeholder: 'Wenn bekannt' })}
      <div class="field full"><label class="check-label"><input type="checkbox" name="codenameUse" value="true"> Deckname verwenden</label></div>
      <input type="hidden" name="codename" value="">
      <div id="estimated-age-field" style="display:none">${field('Ungefähres Alter in Jahren', 'estimatedAge', { type: 'number', min: '0', step: '1', placeholder: 'z. B. 45' })}</div>
      <div class="field full"><label class="check-label"><input type="checkbox" name="dobUnknown" value="true"> Geburtsdatum unbekannt</label></div>
      ${field('Geburtsdatum', 'dob', { type: 'date', full: true })}
      ${field('Geschlecht', 'gender', { choices: ['Weiblich', 'Männlich', 'Divers', 'Keine Angabe'] })}
      ${field('Patientenklasse', 'triageCategory', { choices: ['SKI', 'SKII', 'SKIII', 'SKIV'] })}
    `),
    formSection('Aufnahmegrund und Diagnosen', `
      ${field('Aufnahmegrund / Beschwerden', 'admissionReason', { required: true, type: 'textarea', full: true, placeholder: 'Beschwerden, Verlauf und Anlass der Vorstellung' })}
      ${field('Verdachtsdiagnose bei Aufnahme', 'initialDiagnosis', { full: true, placeholder: 'Optional' })}
      ${field('Begründung der Verdachtsdiagnose', 'initialDiagnosisJustification', { type: 'textarea', full: true, placeholder: 'Befunde oder Symptome, auf denen der Verdacht beruht' })}
    `),
    formSection('Aufnahmeziel', `<div class="field full"><label>Zielbereich und Bettplatz</label>${destinationSelectorMarkup('admission')}</div>`),
    formSection('Medizinische Angaben', `
      ${field('Versicherung', 'insurance')}
      ${field('Blutgruppe', 'bloodType', { choices: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', '0+', '0-', 'Unbekannt'] })}
      ${field('Allergien / Unverträglichkeiten', 'allergies', { full: true, placeholder: 'Keine bekannt oder Details eintragen' })}
    `),
    formSection('Notfallkontakte und Angehörige', `
      ${field('Kontaktperson', 'emergencyName')}
      ${field('Beziehung', 'emergencyRelation')}
      ${field('Telefon', 'emergencyPhone', { type: 'tel' })}
    `),
    formSection('xABCDE · strukturierte Ersteinschätzung', `<p class="hint full">Befunde und Maßnahmen dokumentieren; Vitalwerte werden separat erfasst.</p>${['x', 'a', 'b', 'c', 'd', 'e'].map((section) => xABCDESectionMarkup(section, `assessment${section.toUpperCase()}`)).join('')}`),
    formSection('Vitalwerte bei Aufnahme', `
      ${field('Blutdruck', 'bloodPressure', { placeholder: '120/80 mmHg' })}
      ${field('Puls', 'pulse', { placeholder: 'Schläge/min' })}
      ${field('Temperatur', 'temperature', { placeholder: '°C' })}
      ${field('Sauerstoffsättigung', 'oxygen', { placeholder: '%' })}
      ${field('Blutzucker', 'bloodGlucose', { placeholder: 'mg/dL' })}
      ${field('ETCO₂', 'etco2', { placeholder: 'mmHg' })}
      ${field('Atemfrequenz', 'respiratoryRate', { placeholder: 'Atemzüge/min' })}
    `),
    '<div class="form-actions"><span class="hint">Nur fiktive Daten für das FiveM-Rollenspiel eintragen.</span><button class="button" type="submit" disabled>Aufnahme speichern</button></div>',
  ];
  const submissionKey = globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `admission-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  modal('Neue Aufnahme', `<form id="admission-form" class="form-grid" data-submission-key="${escapeHtml(submissionKey)}">${sections.join('')}</form>`, false, 'Patientenaufnahme');
}
function addStaffForm() {
  const allRoles = Object.values(departmentRoles).flat();
  const accountField = state.user.role === 'admin' ? staffAccountSelect() : '';
  const personnelRole = state.user.role === 'admin' ? personnelRoleField() : '';
  modal('Personal aufnehmen', `<form id="staff-form" class="form-grid">${field('Vollständiger Name', 'name', { required: true })}${field('Discord-Name', 'discord')}${field('Abteilung', 'department', { required: true, choices: departments })}${field('Position / Dienstgrad', 'role', { required: true, choices: allRoles })}<div id="staff-specialization-field" class="full" style="display:none">${specializationChoices()}</div>${field('Zusatzrolle Luftrettung', 'airRescueRole', { choices: airRescueRoles })}${personnelRole}${accountField}<div class="form-actions"><span class="hint">Personalmaßnahmen werden in der Personalakte protokolliert.</span><button class="button" type="submit">Eintrag anlegen</button></div></form>`, true, 'Personalverwaltung');
}

function personnelRoleField(person = null) {
  return `<div class="full"><label class="check-label"><input type="checkbox" name="personnelManagement" value="true" ${person?.personnelManagement ? 'checked' : ''}> Zusatzrolle Personalverwaltung</label></div>`;
}

function staffAccountSelect(person = null) {
  const accounts = state.users.filter((account) => !state.staff.some((item) => item.id !== person?.id && item.userId === account.id));
  const controlId = person ? `staff-account-${person.id}` : 'staff-account-new';
  return `<div class="field full"><label for="${escapeHtml(controlId)}">Benutzerkonto</label><select id="${escapeHtml(controlId)}" name="userId"><option value="" ${person?.userId ? '' : 'selected'}>Kein Konto verknüpfen</option>${accounts.map((account) => `<option value="${escapeHtml(account.id)}" ${person?.userId === account.id ? 'selected' : ''}>${escapeHtml(account.username)} · ${escapeHtml(account.displayName)}</option>`).join('')}</select><small class="hint">Ein Benutzerkonto kann nur einer Personalakte zugeordnet werden.</small></div>`;
}

function addUserForm() {
  modal('Benutzerkonto anlegen', `<form id="user-form" class="inline-form">${field('Anzeigename', 'displayName', { required: true })}${field('Benutzername', 'username', { required: true })}${field('Startpasswort (mind. 12 Zeichen)', 'password', { required: true, type: 'password', min: 12 })}<div class="hint">Berechtigungen für Klinikleitung und Personalverwaltung werden über die verknüpfte Personalakte vergeben. Das Startpasswort muss sicher übermittelt werden; eine Passwortänderung in der Anwendung ist derzeit noch nicht enthalten.</div><div class="modal-actions"><button class="button" type="submit">Konto anlegen</button></div></form>`, true, 'Administration');
}

function staffDetail(person) {
  const history = (person.actions || []).map((item) => `<div class="history-row"><span class="history-pin"></span><div class="history-text"><strong>${escapeHtml(item.type)} · ${escapeHtml(item.by || '')}</strong><span>${escapeHtml(item.text)}</span><small>${formatDate(item.at, true)}</small></div></div>`).join('');
  const options = person.status === 'Ausgeschieden'
    ? ['Beförderung', 'Abmahnung', 'Versetzung']
    : ['Beförderung', 'Ernennung', 'Abmahnung', 'Versetzung', 'Entlassung'];
  const roles = departmentRoles[person.department] || Object.values(departmentRoles).flat();
  const specializations = staffSpecializations(person);
  const specializationInfo = specializations.length ? `<div class="info-cell"><small>Fachrichtungen</small><strong>${escapeHtml(specializations.join(', '))}</strong></div>` : '';
  const airRescueInfo = person.airRescueRole ? `<div class="info-cell"><small>Luftrettung</small><strong>${escapeHtml(person.airRescueRole)}</strong></div>` : '';
  const personnelInfo = person.personnelManagement ? '<div class="info-cell"><small>Zusatzrolle</small><strong>Personalverwaltung</strong></div>' : '';
  const personnelRole = state.user.role === 'admin' ? personnelRoleField(person) : '';
  const accountInfo = person.userId
    ? `<div class="info-cell"><small>Benutzerkonto</small><strong>${escapeHtml(state.users.find((account) => account.id === person.userId)?.username || 'Verknüpft')}</strong></div>`
    : `<div class="info-cell"><small>Benutzerkonto</small><strong>${person.accountLinked ? 'Verknüpft' : 'Kein Konto verknüpft'}</strong></div>`;
  const accountLinkForm = state.user.role === 'admin'
    ? `<h3 class="section-title">Kontoverknüpfung</h3><form id="staff-account-form" class="inline-form" data-staff-id="${escapeHtml(person.id)}">${staffAccountSelect(person)}<button class="button small" type="submit">Zuordnung speichern</button></form>`
    : '';
  modal(escapeHtml(person.name), `<div class="record-grid"><div class="info-cell"><small>Position</small><strong>${escapeHtml(person.role)}</strong></div><div class="info-cell"><small>Abteilung</small><strong>${escapeHtml(person.department)}</strong></div><div class="info-cell"><small>Status</small><strong>${escapeHtml(person.status)}</strong></div><div class="info-cell"><small>Discord</small><strong>${escapeHtml(person.discord || 'Nicht angegeben')}</strong></div>${specializationInfo}${airRescueInfo}${personnelInfo}${accountInfo}</div>${accountLinkForm}<h3 class="section-title">Maßnahme dokumentieren</h3><form id="staff-action-form" class="inline-form" data-staff-id="${person.id}">${field('Maßnahme', 'type', { required: true, choices: options })}<div id="staff-role-fields" class="record-grid" style="display:none">${field('Neue Abteilung', 'department', { value: person.department, choices: departments })}${field('Neue Position', 'role', { value: person.role, choices: roles })}<div id="staff-specialization-action-field" class="full" ${person.department === 'Ärztlicher Dienst' && specializationEligibleRoles.includes(person.role) ? '' : 'style="display:none"'}>${specializationChoices(person)}</div>${field('Zusatzrolle Luftrettung', 'airRescueRole', { value: person.airRescueRole || '', choices: airRescueRoles })}${personnelRole}</div>${field('Begründung / Vermerk', 'note', { type: 'textarea', required: true, full: true })}<button class="button small" type="submit">Maßnahme protokollieren</button></form><h3 class="section-title">Personalhistorie</h3><div class="history-list">${history || '<div class="hint">Noch keine Personalmaßnahmen dokumentiert.</div>'}</div>`, false, 'Personalakte');
}

function managedSubmissionById(id) {
  return state.applications.find((application) => application.id === id)
    || state.requests.find((application) => application.id === id);
}

function applicationDetail(item) {
  const statuses = ['Eingegangen', 'In Prüfung', 'Gespräch geplant', 'Angenommen', 'Abgelehnt'];
  const isRequest = item.submissionType === 'Antrag';
  const appointmentField = isRequest ? '' : field('Gesprächstermin', 'interviewAt', { value: item.interviewAt, type: 'datetime-local' });
  const details = isRequest
    ? `<div class="application-submission"><span class="badge">${escapeHtml(item.requestType || 'Antrag')}</span><p>${escapeHtml(item.motivation)}</p></div>`
    : `${field('Gewünschter Bereich', 'department', { value: item.department, required: true, choices: [...departments, 'Luftrettung', 'Rettungsdienst'] })}${field('Erfahrung und Qualifikationen', 'experience', { type: 'textarea', value: item.experience, full: true })}${field('Motivation', 'motivation', { type: 'textarea', value: item.motivation, required: true, full: true })}`;
  const form = `<form id="application-note-form" class="form-grid" data-application-id="${item.id}" data-submission-type="${isRequest ? 'Antrag' : 'Bewerbung'}">${field('Vorname', 'firstName', { value: item.firstName, required: true })}${field('Nachname', 'lastName', { value: item.lastName, required: true })}${field('Discord-Name', 'discord', { value: item.discord })}${details}${field('Status', 'status', { value: item.status, choices: statuses })}${appointmentField}${field('Interne Notiz', 'internalNote', { type: 'textarea', value: item.internalNote, full: true })}<div class="form-actions"><span class="hint">Eingang: ${formatDate(item.createdAt, true)}</span><button class="button" type="submit">Vorgang speichern</button></div></form>`;
  const recipientLabel = isRequest ? 'antragstellende Person' : 'Bewerber:in';
  const messages = `<section class="staff-messages"><div class="eyebrow">Direkter Austausch</div><h3 class="serif">Nachrichten</h3><div class="message-list">${(item.messages || []).length ? item.messages.map((message) => renderSubmissionMessage(message, item.id, 'staff')).join('') : '<p class="message-empty">Noch keine Nachrichten. Hier kannst du direkt antworten.</p>'}</div><form id="staff-application-message-form" class="message-form" data-application-id="${item.id}"><label class="sr-only" for="staff-application-message">Nachricht an ${recipientLabel}</label><textarea id="staff-application-message" name="text" ${isRequest ? '' : 'required'} maxlength="2000" placeholder="Nachricht an ${recipientLabel} …"></textarea>${isRequest ? attachmentInput('staff') : ''}<button class="button" type="submit">Nachricht senden <span aria-hidden="true">→</span></button></form></section>`;
  const reference = `<div class="record-grid"><div class="info-cell"><small>Vorgangs-ID</small><strong>${escapeHtml(submissionReference(item))}</strong></div></div>`;
  modal(`${escapeHtml(item.firstName)} ${escapeHtml(item.lastName)}`, `${reference}${form}${messages}`, false, isRequest ? 'Antragseingang' : 'Bewerbungsakte');
}

function formData(form) {
  const values = new FormData(form);
  const data = Object.fromEntries(values.entries());
  if (form.id === 'staff-form' || form.id === 'staff-action-form') data.specializations = values.getAll('specializations');
  if (form.id === 'application-departments-form') data.departments = values.getAll('departments');
  if (form.id === 'applicant-reset-form') data.identityVerified = values.has('identityVerified');
  if ((form.id === 'staff-form' || form.id === 'staff-action-form') && form.querySelector?.('[name="personnelManagement"]')) {
    data.personnelManagement = values.get('personnelManagement') === 'true';
  }
  for (const [fieldName, value] of Object.entries(xABCDEFormValues(form))) {
    data[fieldName] = value;
    delete data[`${fieldName}Note`];
  }
  return data;
}

async function submitForm(form) {
  const data = formData(form);
  if (form.id === 'application-departments-form') {
    state.openApplicationDepartments = await api('/api/application-departments', { method: 'PUT', body: data });
    render();
    showToast('Bewerbungsbereiche gespeichert.');
  } else if (form.id === 'applicant-reset-form') {
    await api('/api/applicant/reset-password', { method: 'POST', body: data });
    form.reset();
    showToast('Passwort zurückgesetzt. Das öffentliche Konto muss es bei der Anmeldung ändern.');
  } else if (form.id === 'applicant-auth-form') {
    const result = await api(`/api/applicant/${state.applicantAuthMode}`, { method: 'POST', body: data });
    state.applicantUser = result.user;
    await loadApplicantPortal();
    render();
    showToast('Öffentliches Konto angemeldet.');
  } else if (form.id === 'applicant-password-form') {
    const result = await api('/api/applicant/password', { method: 'POST', body: data });
    state.applicantUser = result.user;
    state.applicantPasswordMode = false;
    await loadApplicantPortal();
    render();
    showToast('Passwort geändert.');
  } else if (form.id === 'application-form') {
    const response = await api('/api/applications', { method: 'POST', body: data });
    localStorage.setItem('ukf-application-selected', response.id);
    form.reset();
    form.elements.submissionType.value = state.publicSubmissionType;
    document.querySelector('#application-result').innerHTML = `<div class="success-panel"><strong>${data.submissionType === 'Antrag' ? 'Antrag eingegangen' : 'Bewerbung eingegangen'}</strong>${escapeHtml(response.message)} Dein geschützter Nachrichtenbereich ist jetzt unten verfügbar.</div>`;
    await loadApplicantPortal(response.id);
    document.querySelector('#applicant-portal').innerHTML = renderApplicantPortal();
    document.querySelector('#applicant-portal').scrollIntoView({ behavior: 'smooth', block: 'center' });
    showToast(`${data.submissionType === 'Antrag' ? 'Dein Antrag' : 'Deine Bewerbung'} wurde übermittelt.`);
  } else if (form.id === 'applicant-message-form') {
    const tracked = state.trackedApplication;
    if (!tracked) throw new Error('Der geschützte Bewerbungszugang ist nicht verfügbar.');
    await api(`/api/applications/${encodeURIComponent(tracked.id)}/messages`, {
      method: 'POST',
      headers: applicantHeaders(tracked),
      body: await messageData(form, data),
    });
    await loadApplicantPortal(tracked.id);
    document.querySelector('#applicant-portal').innerHTML = renderApplicantPortal();
    showToast('Deine Nachricht wurde gesendet.');
  } else if (form.id === 'staff-application-message-form') {
    const item = managedSubmissionById(form.dataset.applicationId);
    if (!item) throw new Error('Der Vorgang wurde nicht gefunden.');
    const message = await api(`/api/applications/${item.id}/messages`, { method: 'POST', body: await messageData(form, data) });
    item.messages ||= [];
    item.messages.push(message);
    applicationDetail(item);
    showToast(item.submissionType === 'Antrag'
      ? 'Nachricht wurde an die antragstellende Person gesendet.'
      : 'Nachricht wurde an die bewerbende Person gesendet.');
  } else if (form.id === 'login-form') {
    const endpoint = form.dataset.setup === 'true' ? '/api/setup' : '/api/login';
    const result = await api(endpoint, { method: 'POST', body: data });
    state.user = result.user;
    startPrearrivalAlerts();
    await loadView('dashboard');
  } else if (form.id === 'admission-form') {
    if (!data.roomId || !data.bedId || !data.destinationCategory) throw new Error('Bitte Zielbereich, Raum und Bett auswählen.');
    if (!data.firstName?.trim() && !data.lastName?.trim() && !data.codename?.trim()) throw new Error('Bitte einen Namen oder einen Decknamen angeben.');
    if (!data.admissionReason?.trim()) throw new Error('Bitte den Aufnahmegrund oder die Beschwerden eintragen.');
    if (data.initialDiagnosis?.trim() && !data.initialDiagnosisJustification?.trim()) throw new Error('Bitte die Verdachtsdiagnose begründen.');
    const patient = await api('/api/patients', { method: 'POST', body: { ...data, admissionKey: form.dataset.submissionKey || '' } });
    document.querySelector('#modal-root').innerHTML = '';
    state.patientListTab = 'active';
    state.statusFilter = 'Alle';
    await loadView('patients');
    patientDetail(patient);
    showToast('Patient wurde aufgenommen.');
  } else if (form.id === 'vital-entry-form') {
    const patient = state.patients.find((item) => item.id === state.activePatient);
    if (!patient) throw new Error('Patient nicht gefunden.');
    const hasMeasurement = Object.values({
      bloodPressure: data.bloodPressure,
      pulse: data.pulse,
      temperature: data.temperature,
      oxygen: data.oxygen,
      bloodGlucose: data.bloodGlucose,
      etco2: data.etco2,
      respiratoryRate: data.respiratoryRate,
    }).some((value) => String(value || '').trim());
    if (!hasMeasurement) throw new Error('Bitte mindestens einen Vitalwert eingeben.');
    const updated = await api(`/api/patients/${patient.id}`, {
      method: 'PATCH',
      body: {
        vitals: {
          bloodPressure: data.bloodPressure,
          pulse: data.pulse,
          temperature: data.temperature,
          oxygen: data.oxygen,
          bloodGlucose: data.bloodGlucose,
          etco2: data.etco2,
          respiratoryRate: data.respiratoryRate,
        },
      },
    });
    const index = state.patients.findIndex((item) => item.id === updated.id);
    if (index >= 0) state.patients[index] = updated;
    document.querySelector('#modal-root').innerHTML = '';
    render();
    patientDetail(updated);
    showToast('Vitalwerte wurden mit Zeitstempel gespeichert.');
  } else if (form.id === 'xabcde-edit-form') {
    const patient = state.patients.find((item) => item.id === state.activePatient);
    if (!patient) throw new Error('Patient nicht gefunden.');
    const rescueProtocol = Object.fromEntries(['x', 'a', 'b', 'c', 'd', 'e'].map((section) => [section, data[`rescue${section.toUpperCase()}`]]));
    if (Object.values(rescueProtocol).some((value) => typeof value !== 'string' || value.length > 2000)) {
      throw new Error('Jeder xABCDE-Abschnitt darf höchstens 2000 Zeichen enthalten.');
    }
    const updated = await api(`/api/patients/${patient.id}`, { method: 'PATCH', body: { rescueProtocol } });
    state.patients = state.patients.map((item) => item.id === updated.id ? updated : item);
    render();
    patientDetail(updated);
    showToast('xABCDE wurde gespeichert.');
  } else if (form.id === 'patient-edit-form') {
    const patient = state.patients.find((item) => item.id === state.activePatient);
    if (!data.firstName?.trim() && !data.lastName?.trim() && !data.codename?.trim()) throw new Error('Bitte einen Namen oder einen Decknamen angeben.');
    if (data.codenameUse === 'true') {
      const codenameMap = { 'Männlich': 'John Doe', 'Weiblich': 'Jane Doe', 'Divers': 'Alex Doe', 'Keine Angabe': 'Unbekannter Patient' };
      data.codename = codenameMap[data.gender] || 'Unbekannter Patient';
    } else {
      data.codename = '';
    }
    data.dobUnknown = data.dobUnknown === 'true';
    data.estimatedAge = data.dobUnknown && data.estimatedAge !== '' ? Number.parseInt(data.estimatedAge, 10) || 0 : null;
    if (data.dobUnknown && !data.estimatedAge && !patient.prearrivalId) throw new Error('Bitte ein ungefähres Alter in Jahren angeben.');
    if (data.dobUnknown) data.dob = '';
    const updated = await api(`/api/patients/${patient.id}`, { method: 'PATCH', body: data });
    state.patients = state.patients.map((item) => item.id === updated.id ? updated : item);
    render();
    patientDetail(updated);
    showToast('Patientenakte gespeichert.');
  } else if (form.id === 'patient-action-form') {
    const patientId = state.activePatient;
    const body = { ...data, type: form.dataset.patientActionForm };
    if (body.type === 'transfer' && (!body.roomId || !body.bedId || !body.destinationCategory)) throw new Error('Bitte Zielbereich, Raum und Bett auswählen.');
    const updated = await api(`/api/patients/${patientId}/actions`, { method: 'PATCH', body });
    state.patients = state.patients.map((item) => item.id === updated.id ? updated : item);
    render();
    patientDetail(updated);
    showToast(body.type === 'discharge' ? 'Entlassung wurde dokumentiert.' : 'Aktion wurde in der Patientenakte dokumentiert.');
  } else if (form.id === 'diagnosis-form') {
    const patient = state.patients.find((item) => item.id === state.activePatient);
    const result = await api(`/api/patients/${patient.id}/diagnoses`, { method: 'POST', body: data });
    Object.assign(patient, result.patient);
    render();
    patientDetail(patient);
    showToast(`${result.diagnosis.classification} wurde mit Begründung dokumentiert.`);
  } else if (form.id === 'rescue-medication-form') {
    const patient = state.patients.find((item) => item.id === state.activePatient);
    const result = await api(`/api/patients/${patient.id}/rescue-medications`, { method: 'POST', body: data });
    Object.assign(patient, result.patient);
    render();
    patientDetail(patient);
    showToast('Rettungsdienstmedikament wurde protokolliert.');
  } else if (form.id === 'patient-document-upload-form') {
    const patient = state.patients.find((item) => item.id === state.activePatient);
    if (!patient) throw new Error('Patient nicht gefunden.');
    const upload = await messageData(form, data);
    if (!upload.attachment) throw new Error('Bitte eine Datei auswählen.');
    const result = await api(`/api/patients/${encodeURIComponent(patient.id)}/documents`, { method: 'POST', body: { ...upload, type: 'Upload' } });
    Object.assign(patient, result.patient);
    render();
    patientDetail(patient);
    showToast('Dokument wurde hochgeladen.');
  } else if (form.id === 'document-form') {
    const patient = state.patients.find((item) => item.id === state.activePatient);
    const documentType = form.dataset.documentType || 'Arztbrief';
    const patientDocument = await api(`/api/patients/${patient.id}/documents`, { method: 'POST', body: { ...data, type: documentType } });
    patient.documents ||= [];
    patient.documents.unshift(patientDocument);
    patient.events.unshift({ type: `${documentType} erstellt`, text: `${patientDocument.title} · Entwurf für ${patientDocument.recipient}`, at: patientDocument.createdAt });
    render();
    patientDetail(patient);
    showToast(`${documentType} wurde als Entwurf gespeichert.`);
  } else if (form.id === 'complete-surgery-report-form') {
    const patient = state.patients.find((item) => item.id === form.dataset.patientId);
    if (!patient) throw new Error('Patient nicht gefunden.');
    const surgeryId = form.dataset.surgeryId;
    const surgery = patient.surgeries.find((item) => item.id === surgeryId);
    if (!surgery) throw new Error('OP-Eintrag nicht gefunden.');
    const opDocument = await api(`/api/patients/${patient.id}/documents`, {
      method: 'POST',
      body: { ...data, type: 'OP-Bericht', surgeryId, completeSurgery: true },
    });
    patient.documents ||= [];
    patient.documents.unshift(opDocument);
    surgery.status = 'Dokumentiert';
    surgery.documentation = data.treatment.trim().slice(0, 4000);
    surgery.completedAt = opDocument.createdAt;
    surgery.completedByUserId = state.user.id;
    surgery.completedByName = state.user.displayName;
    patient.events.unshift({ type: 'OP abgeschlossen', text: `${surgery.procedure} · ${state.user.displayName}`, at: opDocument.createdAt });
    patient.events.unshift({ type: 'OP-Bericht erstellt', text: `${opDocument.title} · ${opDocument.surgeon}`, at: opDocument.createdAt });
    document.querySelector('#modal-root').innerHTML = '';
    render();
    if (state.view === 'surgeries') await loadView('surgeries');
    showToast('OP-Bericht wurde gespeichert und die OP abgeschlossen.');
  } else if (form.id === 'op-report-form') {
    const patient = state.patients.find((item) => item.id === state.activePatient);
    const opDocument = await api(`/api/patients/${patient.id}/documents`, { method: 'POST', body: { ...data, type: 'OP-Bericht', surgeryId: form.dataset.surgeryId || '' } });
    patient.documents ||= [];
    patient.documents.unshift(opDocument);
    patient.events.unshift({ type: 'OP-Bericht erstellt', text: opDocument.title, at: opDocument.createdAt });
    if (form.dataset.surgeryId) {
      const surgery = patient.surgeries?.find((item) => item.id === form.dataset.surgeryId);
      if (surgery) {
        surgery.status = 'Dokumentiert';
        surgery.documentation = data.treatment;
        surgery.completedAt ||= data.performedAt;
      }
    }
    document.querySelector('#modal-root').innerHTML = '';
    render();
    patientDetail(patient);
    showToast('OP-Bericht wurde gespeichert.');
  } else if (form.id === 'document-edit-form') {
    const patient = state.patients.find((item) => item.id === state.activePatient);
    const patientDocument = patient.documents.find((item) => item.id === form.dataset.documentId);
    const updated = await api(`/api/patients/${patient.id}/documents/${patientDocument.id}`, { method: 'PATCH', body: data });
    Object.assign(patientDocument, updated);
    render();
    patientDetail(patient);
    showToast('Dokumentenentwurf aktualisiert.');
  } else if (form.id === 'surgery-manage-form') {
    const patient = state.patients.find((item) => item.id === form.dataset.patientId);
    const action = form.dataset.surgeryAction;
    const body = { type: action === 'complete' ? 'complete-surgery' : 'update-surgery', surgeryId: form.dataset.surgeryId, ...data };
    const updated = await api(`/api/patients/${patient.id}/actions`, { method: 'PATCH', body });
    const updatedIndex = state.patients.findIndex((item) => item.id === updated.id);
    if (updatedIndex >= 0) state.patients[updatedIndex] = updated;
    document.querySelector('#modal-root').innerHTML = '';
    render();
    if (state.view === 'surgeries') await loadView('surgeries');
    showToast(action === 'complete' ? 'OP wurde abgeschlossen.' : 'OP wurde bearbeitet.');
  } else if (form.id === 'staff-account-form') {
    await api(`/api/staff/${encodeURIComponent(form.dataset.staffId)}/account`, { method: 'PATCH', body: data });
    document.querySelector('#modal-root').innerHTML = '';
    await loadView('staff');
    const updatedPerson = state.staff.find((person) => person.id === form.dataset.staffId);
    if (updatedPerson) staffDetail(updatedPerson);
    showToast('Kontoverknüpfung wurde gespeichert.');
  } else if (form.id === 'staff-form') {
    await api('/api/staff', { method: 'POST', body: data });
    document.querySelector('#modal-root').innerHTML = '';
    await loadView('staff');
    showToast('Personaleintrag wurde angelegt.');
  } else if (form.id === 'staff-action-form') {
    if (data.type === 'Entlassung' && !window.confirm(`Soll ${state.staff.find((item) => item.id === form.dataset.staffId)?.name || 'diese Person'} wirklich entlassen werden?`)) return;
    const updated = await api(`/api/staff/${form.dataset.staffId}/actions`, { method: 'POST', body: data });
    state.staff = state.staff.map((item) => item.id === updated.id ? updated : item);
    render();
    staffDetail(updated);
    showToast('Personalmaßnahme wurde protokolliert.');
  } else if (form.id === 'user-form') {
    await api('/api/users', { method: 'POST', body: data });
    document.querySelector('#modal-root').innerHTML = '';
    await loadView('users');
    showToast('Benutzerkonto wurde angelegt.');
  } else if (form.id === 'application-note-form') {
    const item = managedSubmissionById(form.dataset.applicationId);
    if (!item) throw new Error('Der Vorgang wurde nicht gefunden.');
    const updated = await api(`/api/applications/${item.id}`, { method: 'PATCH', body: data });
    Object.assign(item, updated);
    item.messages = updated.messages || item.messages || [];
    render();
    applicationDetail(item);
    showToast('Vorgang wurde aktualisiert.');
  } else if (form.id === 'consult-form') {
    await api(`/api/consults/${encodeURIComponent(form.dataset.patientId)}/${encodeURIComponent(form.dataset.consultId)}`, {
      method: 'PATCH',
      body: data,
    });
    document.querySelector('#modal-root').innerHTML = '';
    await loadView('consults');
    showToast('Konsil wurde aktualisiert.');
  } else if (form.id === 'workflow-task-form') {
    await api('/api/workflows/tasks', { method: 'POST', body: data });
    await loadView('workflows');
    showToast('Aufgabe wurde angelegt.');
  } else if (form.id === 'workflow-handoff-form') {
    await api('/api/workflows/handoffs', { method: 'POST', body: data });
    await loadView('workflows');
    showToast('Übergabe wurde veröffentlicht.');
  } else if (form.id === 'workflow-template-form') {
    const items = String(data.steps || '').split(/\r?\n/).map((step) => step.trim()).filter(Boolean);
    await api('/api/workflows/checklist-templates', { method: 'POST', body: { title: data.title, items } });
    await loadView('workflows');
    showToast('Checklisten-Vorlage wurde gespeichert.');
  } else if (form.id === 'workflow-shift-form') {
    await api('/api/workflows/shifts', { method: 'POST', body: data });
    await loadView('workflows');
    showToast('Dienst wurde eingetragen.');
  } else if (form.id === 'patient-coordination-form') {
    const updated = await api(`/api/patients/${form.dataset.patientId}/coordination`, { method: 'PATCH', body: data });
    state.patients = state.patients.map((item) => item.id === updated.id ? updated : item);
    render();
    patientDetail(updated);
    showToast('Fallkoordination wurde gespeichert.');
  } else if (form.id === 'rescue-mission-form') {
    await api('/api/rescue/missions', { method: 'POST', body: data });
    await loadView('rescue');
    showToast('Rettungseinsatz wurde alarmiert.');
  } else if (form.id === 'rescue-vehicle-form') {
    await api('/api/rescue/vehicles', { method: 'POST', body: data });
    await loadView('rescue');
    showToast('Rettungsmittel wurde registriert.');
  }
}

function saveAttachment(attachment) {
  const binary = atob(attachment.data);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = attachment.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

app.addEventListener('click', async (event) => {
  const patientListTab = event.target.closest('[data-patient-list-tab]');
  if (patientListTab) {
    const tab = patientListTab.dataset.patientListTab;
    if (tab === 'active' || tab === 'discharged') {
      state.patientListTab = tab;
      render();
      document.querySelector(`[data-patient-list-tab="${tab}"]`)?.focus();
    }
    return;
  }
  const previousPatientButton = event.target.closest('[data-select-previous-patient]');
  if (previousPatientButton) {
    const form = previousPatientButton.closest('#admission-form');
    const patient = state.patients.find((item) => item.id === previousPatientButton.dataset.selectPreviousPatient);
    if (form && patient) selectPreviousPatient(form, patient);
    return;
  }
  const clearPreviousButton = event.target.closest('[data-clear-previous-patient]');
  if (clearPreviousButton) {
    const form = clearPreviousButton.closest('#admission-form');
    if (form) {
      form.elements.previousPatientId.value = '';
      form.querySelector('[data-selected-previous-patient]').textContent = 'Keine frühere Akte ausgewählt. Bereits übernommene Daten bleiben im Formular.';
    }
    return;
  }
  const brandLink = event.target.closest('.brand');
  if (brandLink) {
    event.preventDefault();
    if (state.user) await loadView('dashboard');
    else {
      state.publicTab = 'start';
      render();
    }
    return;
  }
  const acknowledgeButton = event.target.closest('[data-workflow-ack]');
  const startChecklistButton = event.target.closest('[data-workflow-start-checklist]');
  const readNotificationButton = event.target.closest('[data-workflow-read]');
  if (acknowledgeButton || startChecklistButton || readNotificationButton) {
    try {
      if (acknowledgeButton) {
        await api(`/api/workflows/handoffs/${encodeURIComponent(acknowledgeButton.dataset.workflowAck)}/acknowledge`, { method: 'POST' });
        showToast('Übergabe wurde bestätigt.');
      } else if (startChecklistButton) {
        await api('/api/workflows/checklists', { method: 'POST', body: { templateId: startChecklistButton.dataset.workflowStartChecklist } });
        showToast('Checkliste wurde gestartet.');
      } else {
        await api(`/api/workflows/notifications/${encodeURIComponent(readNotificationButton.dataset.workflowRead)}`, { method: 'PATCH', body: {} });
        showToast('Benachrichtigung als gelesen markiert.');
      }
      await loadView('workflows');
    } catch (error) { showToast(error.message, true); }
    return;
  }
  const patientChecklistStart = event.target.closest('[data-patient-checklist-start]');
  if (patientChecklistStart) {
    try {
      const updated = await api(`/api/patients/${encodeURIComponent(patientChecklistStart.dataset.patientChecklistStart)}/checklists`, { method: 'POST', body: { kind: 'discharge' } });
      state.patients = state.patients.map((item) => item.id === updated.id ? updated : item);
      render();
      patientDetail(updated);
      showToast('Entlassungs-Checkliste wurde gestartet.');
    } catch (error) { showToast(error.message, true); }
    return;
  }
  const rescueMissionAction = event.target.closest('[data-rescue-mission]');
  if (rescueMissionAction) {
    try {
      await api(`/api/rescue/missions/${encodeURIComponent(rescueMissionAction.dataset.rescueMission)}`, {
        method: 'PATCH', body: { status: rescueMissionAction.dataset.rescueStatus },
      });
      await loadView('rescue');
      showToast(`Einsatzstatus: ${rescueMissionAction.dataset.rescueStatus}.`);
    } catch (error) { showToast(error.message, true); }
    return;
  }
  const rescueVehicleAction = event.target.closest('[data-rescue-vehicle]');
  if (rescueVehicleAction) {
    try {
      await api(`/api/rescue/vehicles/${encodeURIComponent(rescueVehicleAction.dataset.rescueVehicle)}`, {
        method: 'PATCH', body: { status: rescueVehicleAction.dataset.vehicleStatus },
      });
      await loadView('rescue');
      showToast('Rettungsmittelstatus wurde aktualisiert.');
    } catch (error) { showToast(error.message, true); }
    return;
  }
  const sectionButton = event.target.closest('[data-nav-group]');
  if (sectionButton) {
    const section = navigationSectionsForCurrentUser().find((item) => item.id === sectionButton.dataset.navGroup);
    if (!section || section.items.some((item) => item.id === state.view)) return;
    await loadView(section.items[0].id);
    return;
  }
  const surgeryAction = event.target.closest('[data-surgery-action]');
  if (surgeryAction) {
    const patient = state.patients.find((item) => item.id === surgeryAction.dataset.patientId);
    const surgery = patient?.surgeries.find((item) => item.id === surgeryAction.dataset.surgeryId);
    if (!patient || !surgery) return;
    const action = surgeryAction.dataset.surgeryAction;
    if (action === 'edit' || action === 'complete') {
      openSurgeryManageForm(patient, surgery, action);
      return;
    }
    try {
      const type = action === 'accept' ? 'accept-surgery' : 'start-surgery';
      const updated = await api(`/api/patients/${patient.id}/actions`, { method: 'PATCH', body: { type, surgeryId: surgery.id } });
      const index = state.patients.findIndex((item) => item.id === updated.id);
      if (index >= 0) state.patients[index] = updated;
      await loadView('surgeries');
      showToast(action === 'accept' ? 'OP wurde angenommen.' : 'OP wurde gestartet.');
    } catch (error) { showToast(error.message, true); }
    return;
  }
  const prearrivalButton = event.target.closest('[data-prearrival-detail]');
  if (prearrivalButton) {
    try {
      let item = state.prearrivals.find((prearrival) => prearrival.id === prearrivalButton.dataset.prearrivalDetail);
      if (!item) {
        state.prearrivals = await api('/api/prearrivals');
        item = state.prearrivals.find((prearrival) => prearrival.id === prearrivalButton.dataset.prearrivalDetail);
      }
      if (!item) throw new Error('Voranmeldung nicht gefunden.');
      prearrivalDetail(item);
    } catch (error) { showToast(error.message, true); }
    return;
  }
  const wikiMedication = event.target.closest('[data-wiki-medication]');
  if (wikiMedication) {
    state.wikiActive = wikiMedication.dataset.wikiMedication;
    render();
    return;
  }
  const patientTab = event.target.closest('[data-patient-detail-tab]');
  if (patientTab) {
    state.patientDetailTab = patientTab.dataset.patientDetailTab;
    const patient = state.patients.find((item) => item.id === state.activePatient);
    if (patient) patientDetail(patient);
    return;
  }
  const consultStatus = event.target.closest('[data-consult-status]');
  if (consultStatus) {
    state.consultStatusFilter = consultStatus.dataset.consultStatus;
    render();
    return;
  }
  const consultButton = event.target.closest('[data-consult-open]');
  if (consultButton) {
    const consult = state.consults.find((item) => item.id === consultButton.dataset.consultOpen);
    if (consult) openConsultDetail(consult);
    return;
  }
  const destinationBed = event.target.closest('[data-destination-bed]');
  if (destinationBed) {
    state.selectedRoomId = destinationBed.dataset.roomId;
    state.selectedBedId = destinationBed.dataset.destinationBed;
    const mode = document.querySelector('#destination-selector')?.dataset.destinationMode || 'admission';
    updateDestinationSelector(mode);
    const formId = mode === 'admission' ? 'admission-form' : 'patient-action-form';
    const submitButton = document.querySelector(`#${formId} button[type="submit"]`);
    if (submitButton) submitButton.disabled = false;
    return;
  }
  const destinationRoom = event.target.closest('[data-destination-room]');
  if (destinationRoom) {
    state.selectedRoomId = destinationRoom.dataset.destinationRoom;
    state.selectedBedId = destinationRoom.dataset.destinationBed;
    const mode = document.querySelector('#destination-selector')?.dataset.destinationMode || 'admission';
    updateDestinationSelector(mode);
    const formId = mode === 'admission' ? 'admission-form' : 'patient-action-form';
    const submitButton = document.querySelector(`#${formId} button[type="submit"]`);
    if (submitButton) submitButton.disabled = false;
    return;
  }
  const floorTab = event.target.closest('[data-floor-id]');
  if (floorTab) {
    state.floorId = floorTab.dataset.floorId;
    state.selectedRoomId = null;
    const mode = document.querySelector('#room-picker')?.dataset.mapMode || 'overview';
    if (mode === 'overview') render();
    else {
      updateRoomPicker(mode);
      const formId = mode === 'admission' ? 'admission-form' : 'patient-action-form';
      const submitButton = document.querySelector(`#${formId} button[type="submit"]`);
      if (submitButton) submitButton.disabled = true;
    }
    return;
  }
  const roomControl = event.target.closest('[data-room-id]');
  if (roomControl) {
    const roomId = roomControl.dataset.roomId;
    const floor = state.floorPlan?.floors.find((item) => item.id === state.floorId);
    const room = floor?.rooms.find((item) => String(item[0]) === roomId);
    const mode = document.querySelector('#room-picker')?.dataset.mapMode || 'overview';
    if (!room) return;
    if (mode !== 'overview' && !room[7]) { showToast('Dieser Raum ist kein Patientenziel.', true); return; }
    if (mode !== 'overview' && roomOccupant(room)) { showToast('Dieser Raum ist bereits belegt.', true); return; }
    state.selectedRoomId = room[0];
    if (mode === 'overview') render();
    else {
      updateRoomPicker(mode);
      const formId = mode === 'admission' ? 'admission-form' : 'patient-action-form';
      const submitButton = document.querySelector(`#${formId} button[type="submit"]`);
      if (submitButton) submitButton.disabled = false;
    }
    return;
  }
  const viewButton = event.target.closest('[data-view]');
  if (viewButton) {
    event.preventDefault();
    await loadView(viewButton.dataset.view);
    return;
  }
  const actionButton = event.target.closest('[data-action]');
  if (actionButton) {
    const action = actionButton.dataset.action;
    if (action === 'login') {
      try {
        const setup = await api('/api/setup');
        app.innerHTML = loginPage(setup.setupNeeded);
      } catch (error) { showToast(error.message, true); }
    } else if (action === 'public') {
      stopPrearrivalAlerts();
      state.user = null;
      try { state.applicantUser = (await api('/api/applicant/session')).user; await loadApplicantPortal(); }
      catch (error) { state.applicantUser = null; showToast(error.message, true); }
      try { state.openApplicationDepartments = await api('/api/application-departments'); }
      catch (error) { state.openApplicationDepartments = null; showToast(error.message, true); }
      render();
    } else if (action === 'logout') {
      await api('/api/logout', { method: 'POST' });
      stopPrearrivalAlerts();
      state.user = null;
      try { state.applicantUser = (await api('/api/applicant/session')).user; await loadApplicantPortal(); }
      catch (error) { state.applicantUser = null; showToast(error.message, true); }
      try { state.openApplicationDepartments = await api('/api/application-departments'); }
      catch (error) { state.openApplicationDepartments = null; showToast(error.message, true); }
      render();
      showToast('Du wurdest abgemeldet.');
    } else if (action === 'applicant-toggle-auth') {
      state.applicantAuthMode = state.applicantAuthMode === 'login' ? 'register' : 'login';
      render();
    } else if (action === 'applicant-change-password' || action === 'applicant-cancel-password') {
      state.applicantPasswordMode = action === 'applicant-change-password';
      render();
    } else if (action === 'applicant-logout') {
      try {
        await api('/api/applicant/logout', { method: 'POST' });
        state.applicantUser = null;
        state.applicantAuthMode = 'login';
        state.applicantPasswordMode = false;
        await loadApplicantPortal();
        render();
        showToast('Öffentliches Konto abgemeldet.');
      } catch (error) { showToast(error.message, true); }
    } else if (action === 'enable-prearrival-alarm') {
      try { await enablePrearrivalAlarm(actionButton); } catch (error) { showToast(error.message, true); }
    } else if (action === 'admit-patient') await admissionForm();
    else if (action === 'add-staff') addStaffForm();
    else if (action === 'add-user') addUserForm();
    else if (action === 'close-modal') document.querySelector('#modal-root').innerHTML = '';
    else if (action === 'theme-toggle') {
      const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      applyTheme(theme);
      const label = theme === 'dark' ? 'Helles Design' : 'Dunkles Design';
      const symbol = theme === 'dark' ? '☀' : '☾';
      actionButton.textContent = actionButton.classList.contains('public-theme-toggle') ? `${symbol} ${label}` : symbol;
      if (actionButton.hasAttribute('title')) actionButton.title = label;
    }
    else if (action === 'create-letter') {
      const patient = state.patients.find((item) => item.id === state.activePatient);
      if (patient) await openDocumentForm(patient);
    } else if (action === 'create-discharge-letter') {
      const patient = state.patients.find((item) => item.id === state.activePatient);
      if (patient) await openDocumentForm(patient, null, 'Entlassungsbrief');
    } else if (action === 'add-diagnosis') {
      diagnosisForm();
    } else if (action === 'add-vitals') {
      const patient = state.patients.find((item) => item.id === state.activePatient);
      if (patient) vitalEntryForm(patient);
    } else if (action === 'edit-xabcde') {
      const patient = state.patients.find((item) => item.id === state.activePatient);
      if (patient) xABCDEEditForm(patient);
    } else if (action === 'add-rescue-medication') {
      rescueMedicationForm();
    } else if (action === 'download-rescue-protocol') {
      const patient = state.patients.find((item) => item.id === state.activePatient);
      if (patient) downloadRescueProtocol(patient);
    } else if (action === 'patient-detail') {
      const patient = state.patients.find((item) => item.id === state.activePatient);
      if (patient) patientDetail(patient);
    }
    return;
  }
  const publicTab = event.target.closest('[data-public-tab]');
  if (publicTab) {
    state.publicTab = publicTab.dataset.publicTab;
    if (state.publicTab === 'apply') {
      try { state.openApplicationDepartments = await api('/api/application-departments'); }
      catch (error) { state.openApplicationDepartments = null; showToast(error.message, true); }
    }
    render();
    return;
  }
  const submissionTab = event.target.closest('.submission-tabs [data-submission-type]');
  if (submissionTab) {
    const type = submissionTab.dataset.submissionType;
    const application = type === 'Bewerbung';
    state.publicSubmissionType = type;
    const form = document.querySelector('#application-form');
    form.elements.submissionType.value = type;
    document.querySelectorAll('.submission-tabs [data-submission-type]').forEach((tab) => {
      const selected = tab.dataset.submissionType === type;
      tab.classList.toggle('active', selected);
      tab.setAttribute('aria-selected', String(selected));
    });
    document.querySelectorAll('[data-application-field]').forEach((element) => {
      element.hidden = !application;
      element.querySelectorAll('input, select, textarea').forEach((control) => { control.required = application && control.name !== 'experience'; });
    });
    document.querySelectorAll('[data-request-field]').forEach((element) => {
      element.hidden = application;
      element.querySelectorAll('input, select, textarea').forEach((control) => { control.required = !application; });
    });
    form.querySelector('button[type="submit"]').innerHTML = `${application ? 'Bewerbung absenden' : 'Antrag einreichen'} <span aria-hidden="true">→</span>`;
    form.querySelector('button[type="submit"]').disabled = application && !state.openApplicationDepartments?.length;
    document.querySelector('#application-result').innerHTML = '';
    return;
  }
  const patientButton = event.target.closest('[data-open-patient]');
  if (patientButton) {
    const patient = state.patients.find((item) => item.id === patientButton.dataset.openPatient);
    if (patient) patientDetail(patient);
    return;
  }
  const patientAction = event.target.closest('[data-patient-action]');
  if (patientAction) { await patientActionForm(patientAction.dataset.patientAction); return; }
  const staffButton = event.target.closest('[data-staff-detail]');
  if (staffButton) {
    const person = state.staff.find((item) => item.id === staffButton.dataset.staffDetail);
    if (person) staffDetail(person);
    return;
  }
  const applicationButton = event.target.closest('[data-application-detail]');
  if (applicationButton) {
    const item = managedSubmissionById(applicationButton.dataset.applicationDetail);
    if (item) applicationDetail(item);
    return;
  }
});

app.addEventListener('click', async (event) => {
  const attachmentButton = event.target.closest('[data-download-attachment]');
  if (attachmentButton) {
    try {
      const applicationId = attachmentButton.dataset.applicationId;
      const tracked = state.trackedApplication;
      const headers = tracked?.id === applicationId ? applicantHeaders(tracked) : {};
      const attachment = await api(`/api/applications/${encodeURIComponent(applicationId)}/attachments/${encodeURIComponent(attachmentButton.dataset.downloadAttachment)}`, { headers });
      saveAttachment(attachment);
    } catch (error) { showToast(error.message, true); }
    return;
  }
  const patientDownload = event.target.closest('[data-download-patient-document]');
  if (patientDownload) {
    try {
      const patient = state.patients.find((item) => item.id === state.activePatient);
      if (!patient) throw new Error('Patient nicht gefunden.');
      const attachment = await api(`/api/patients/${encodeURIComponent(patient.id)}/documents/${encodeURIComponent(patientDownload.dataset.downloadPatientDocument)}/file`);
      saveAttachment(attachment);
    } catch (error) { showToast(error.message, true); }
    return;
  }
  const editButton = event.target.closest('[data-edit-document]');
  if (editButton) {
    const patient = state.patients.find((item) => item.id === state.activePatient);
    const patientDocument = patient?.documents?.find((item) => item.id === editButton.dataset.editDocument);
    if (patient && patientDocument) await openDocumentForm(patient, patientDocument);
    return;
  }
  const approveButton = event.target.closest('[data-approve-document]');
  if (approveButton) {
    const patient = state.patients.find((item) => item.id === state.activePatient);
    const patientDocument = patient?.documents?.find((item) => item.id === approveButton.dataset.approveDocument);
    if (!patient || !patientDocument) return;
    try {
      const approved = await api(`/api/patients/${patient.id}/documents/${patientDocument.id}/approve`, { method: 'POST', body: {} });
      Object.assign(patientDocument, approved);
      patient.events.unshift({ type: 'Arztbrief freigegeben', text: `${patientDocument.title} · ${approved.approvedByName}`, at: approved.approvedAt });
      render();
      patientDetail(patient);
      showToast('Arztbrief wurde ärztlich freigegeben.');
    } catch (error) { showToast(error.message, true); }
    return;
  }
  const printButton = event.target.closest('[data-print-document]');
  if (printButton) {
    const patient = state.patients.find((item) => item.id === state.activePatient);
    const patientDocument = patient?.documents?.find((item) => item.id === printButton.dataset.printDocument);
    if (patient && patientDocument) printPatientDocument(patient, patientDocument);
  }
});

document.addEventListener('click', (event) => {
  if (event.target.matches('[data-close-modal]')) document.querySelector('#modal-root').innerHTML = '';
});

app.addEventListener('submit', async (event) => {
  const form = event.target.closest('form');
  if (!form) return;
  event.preventDefault();
  const submitButton = form.querySelector('button[type="submit"]');
  if (submitButton?.disabled) return;
  if (submitButton) submitButton.disabled = true;
  try {
    await submitForm(form);
  } catch (error) {
    showToast(error.message, true);
  } finally {
    if (submitButton) submitButton.disabled = false;
  }
});

app.addEventListener('change', async (event) => {
  if (event.target.matches('select[data-triage-category]')) {
    event.target.dataset.triageCategory = event.target.value;
    return;
  }
  const patientChecklistControl = event.target.closest('[data-patient-checklist]');
  if (patientChecklistControl) {
    const patientId = patientChecklistControl.dataset.patientChecklist;
    const patient = state.patients.find((item) => item.id === patientId);
    const checklist = patient?.checklists?.find((item) => item.id === patientChecklistControl.dataset.checklistId);
    const checklistItem = checklist?.items.find((item) => item.id === patientChecklistControl.dataset.checklistItem);
    if (!patient || !checklistItem) return;
    try {
      const updated = await api(`/api/patients/${encodeURIComponent(patientId)}/checklists/${encodeURIComponent(checklist.id)}/items/${encodeURIComponent(checklistItem.id)}`, {
        method: 'PATCH', body: { done: patientChecklistControl.checked },
      });
      state.patients = state.patients.map((item) => item.id === updated.id ? updated : item);
      render();
      patientDetail(updated);
      showToast('Checklistenstatus wurde gespeichert.');
    } catch (error) {
      patientChecklistControl.checked = checklistItem.done;
      showToast(error.message, true);
    }
    return;
  }
  const taskStatusControl = event.target.closest('[data-workflow-task-status]');
  if (taskStatusControl) {
    const task = state.workflows.tasks.find((item) => item.id === taskStatusControl.dataset.workflowTaskStatus);
    if (!task) return;
    const previousStatus = task.status;
    try {
      await api(`/api/workflows/tasks/${encodeURIComponent(task.id)}`, { method: 'PATCH', body: { status: taskStatusControl.value } });
      await loadView('workflows');
      showToast('Aufgabenstatus aktualisiert.');
    } catch (error) {
      taskStatusControl.value = previousStatus;
      showToast(error.message, true);
    }
    return;
  }
  const checklistControl = event.target.closest('[data-workflow-checklist-item]');
  if (checklistControl) {
    const checklist = state.workflows.checklists.find((item) => item.id === checklistControl.dataset.workflowChecklist);
    const item = checklist?.items.find((entry) => entry.id === checklistControl.dataset.workflowChecklistItem);
    if (!checklist || !item) return;
    try {
      await api(`/api/workflows/checklists/${encodeURIComponent(checklist.id)}/items/${encodeURIComponent(item.id)}`, {
        method: 'PATCH',
        body: { done: checklistControl.checked },
      });
      await loadView('workflows');
    } catch (error) {
      checklistControl.checked = item.done;
      showToast(error.message, true);
    }
    return;
  }
  if (event.target.matches('[data-applicant-select]')) {
    const loading = loadApplicantPortal(event.target.value);
    document.querySelector('#applicant-portal').innerHTML = renderApplicantPortal();
    await loading;
    document.querySelector('#applicant-portal').innerHTML = renderApplicantPortal();
    return;
  }
  if (event.target.name === 'interviewAt' && event.target.closest('#application-note-form') && event.target.value) {
    event.target.form.elements.status.value = 'Gespräch geplant';
  }
  if (event.target.matches('[data-destination-room-select]')) {
    state.selectedRoomId = event.target.value;
    state.selectedBedId = '';
    const mode = document.querySelector('#destination-selector')?.dataset.destinationMode || 'admission';
    const selectedRoom = state.floorPlan?.floors.flatMap((floor) => floor.rooms.map((room) => ({ floor, room })))
      .find(({ room }) => String(room[0]) === String(state.selectedRoomId));
    const capacity = selectedRoom ? Number(selectedRoom.room[9] || 1) : 1;
    if (capacity === 1) {
      state.selectedBedId = `${state.selectedRoomId}-1`;
    } else if (selectedRoom) {
      const occupants = roomOccupants(selectedRoom.room);
      const freeBed = Array.from({ length: capacity }, (_, index) => `${selectedRoom.room[0]}-${index + 1}`)
        .find((bedId) => !occupants.some((item) => String(item.bedId || `${selectedRoom.room[0]}-1`) === bedId));
      state.selectedBedId = freeBed || '';
    }
    updateDestinationSelector(mode);
    const formId = mode === 'admission' ? 'admission-form' : 'patient-action-form';
    const submitButton = document.querySelector(`#${formId} button[type="submit"]`);
    if (submitButton) submitButton.disabled = !state.selectedBedId;
  }
  if (event.target.matches('[data-destination-bed-select]')) {
    state.selectedBedId = event.target.value;
    const mode = document.querySelector('#destination-selector')?.dataset.destinationMode || 'admission';
    updateDestinationSelector(mode);
    const formId = mode === 'admission' ? 'admission-form' : 'patient-action-form';
    const submitButton = document.querySelector(`#${formId} button[type="submit"]`);
    if (submitButton) submitButton.disabled = false;
  }
  if (event.target.matches('[data-prearrival-status]')) {
    const item = state.prearrivals.find((prearrival) => prearrival.id === event.target.dataset.prearrivalStatus);
    try {
      const updated = await api(`/api/prearrivals/${item.id}`, { method: 'PATCH', body: { status: event.target.value } });
      Object.assign(item, updated);
      showToast('Voranmeldungsstatus aktualisiert.');
    } catch (error) {
      event.target.value = item.status;
      showToast(error.message, true);
    }
  }
  if (event.target.name === 'codenameUse' && (event.target.closest('#admission-form') || event.target.closest('#patient-edit-form'))) {
    const form = event.target.closest('form');
    const gender = form.elements.gender?.value || '';
    const codenameMap = { 'Männlich': 'John Doe', 'Weiblich': 'Jane Doe', 'Divers': 'Alex Doe', 'Keine Angabe': 'Unbekannter Patient' };
    form.elements.codename.value = event.target.checked ? (codenameMap[gender] || 'Unbekannter Patient') : '';
  }
  if (event.target.name === 'gender' && (event.target.closest('#admission-form') || event.target.closest('#patient-edit-form'))) {
    const form = event.target.closest('form');
    if (form.elements.codenameUse?.checked) {
      const codenameMap = { 'Männlich': 'John Doe', 'Weiblich': 'Jane Doe', 'Divers': 'Alex Doe', 'Keine Angabe': 'Unbekannter Patient' };
      form.elements.codename.value = codenameMap[event.target.value] || 'Unbekannter Patient';
    }
  }
  if (event.target.name === 'dobUnknown' && (event.target.closest('#admission-form') || event.target.closest('#patient-edit-form'))) {
    const form = event.target.closest('form');
    form.elements.dob.disabled = event.target.checked;
    form.elements.dob.value = '';
    const ageField = form.querySelector('#estimated-age-field');
    if (ageField) ageField.style.display = event.target.checked ? 'grid' : 'none';
  }
  if ((event.target.name === 'department' || event.target.name === 'role') && event.target.closest('#staff-action-form')) {
    const form = event.target.closest('#staff-action-form');
    const department = form.elements.department?.value;
    const role = form.elements.role?.value;
    const specializationField = form.querySelector('#staff-specialization-action-field');
    if (specializationField) {
      specializationField.style.display = department === 'Ärztlicher Dienst' && specializationEligibleRoles.includes(role) ? 'grid' : 'none';
      if (department !== 'Ärztlicher Dienst' || !specializationEligibleRoles.includes(role)) {
        form.querySelectorAll('[name="specializations"]').forEach((input) => { input.checked = false; });
      }
    }
  }
  if ((event.target.name === 'department' || event.target.name === 'role') && event.target.closest('#staff-form')) {
    const form = event.target.closest('#staff-form');
    const department = form.elements.department?.value;
    const role = form.elements.role?.value;
    const specializationField = form.querySelector('#staff-specialization-field');
    if (specializationField) {
      specializationField.style.display = department === 'Ärztlicher Dienst' && specializationEligibleRoles.includes(role) ? 'grid' : 'none';
      if (department !== 'Ärztlicher Dienst' || !specializationEligibleRoles.includes(role)) {
        form.querySelectorAll('[name="specializations"]').forEach((input) => { input.checked = false; });
      }
    }
  }
  if (event.target.name === 'opCategory' && event.target.closest('#op-report-form, #complete-surgery-report-form')) {
    updateOpTemplateOptions(event.target.closest('form'));
  }
  if (event.target.name === 'template' && event.target.closest('#op-report-form, #complete-surgery-report-form')) {
    const template = opReportTemplates[event.target.value];
    if (!template) return;
    const form = event.target.closest('form');
    form.elements.title.value = template.title;
    form.elements.diagnosis.value = template.diagnosis;
    form.elements.findings.value = template.findings;
    form.elements.treatment.value = template.treatment;
    form.elements.course.value = template.course;
  }
  if (event.target.name === 'department' && (event.target.closest('#staff-form') || event.target.closest('#staff-action-form'))) {
    const roleSelect = event.target.closest('form')?.querySelector('[name="role"]');
    if (roleSelect) {
      const roles = departmentRoles[event.target.value] || [];
      roleSelect.innerHTML = `<option value="">Bitte auswählen</option>${roles.map((role) => `<option>${escapeHtml(role)}</option>`).join('')}`;
    }
  }
  if (event.target.matches('[data-destination-category]')) {
    state.destinationCategory = event.target.value;
    state.selectedRoomId = null;
    state.selectedBedId = null;
    const mode = document.querySelector('#destination-selector')?.dataset.destinationMode || 'admission';
    updateDestinationSelector(mode);
    const formId = mode === 'admission' ? 'admission-form' : 'patient-action-form';
    const submitButton = document.querySelector(`#${formId} button[type="submit"]`);
    if (submitButton) submitButton.disabled = true;
  }
  if (event.target.matches('[data-application-status]')) {
    const item = managedSubmissionById(event.target.dataset.applicationStatus);
    if (!item) return;
    try {
      const updated = await api(`/api/applications/${item.id}`, { method: 'PATCH', body: { status: event.target.value, internalNote: item.internalNote || '' } });
      Object.assign(item, updated);
      showToast('Vorgangsstatus aktualisiert.');
    } catch (error) { showToast(error.message, true); }
  }
  if (event.target.matches('[data-status-filter]')) {
    state.statusFilter = event.target.value;
    render();
  }
  if (event.target.name === 'type' && event.target.closest('#staff-action-form')) {
    document.querySelector('#staff-role-fields').style.display = ['Beförderung', 'Ernennung', 'Versetzung'].includes(event.target.value) ? 'grid' : 'none';
  }
});

app.addEventListener('input', (event) => {
  if (event.target.matches('[data-admission-patient-search]')) {
    const results = event.target.closest('#admission-form')?.querySelector('[data-admission-patient-results]');
    if (results) results.innerHTML = admissionSearchResults(event.target.value);
    return;
  }
  if (event.target.name === 'templateSearch' && event.target.closest('#op-report-form, #complete-surgery-report-form')) {
    updateOpTemplateOptions(event.target.closest('form'));
  }
  if (event.target.matches('[data-submission-query]')) {
    const view = event.target.dataset.submissionQuery;
    const position = event.target.selectionStart;
    state.submissionQueries[view] = event.target.value;
    render();
    const input = document.querySelector(`[data-submission-query="${view}"]`);
    if (input) {
      input.focus();
      input.setSelectionRange(position, position);
    }
    return;
  }
  if (event.target.matches('[data-wiki-query]')) {
    state.wikiQuery = event.target.value;
    state.wikiActive = null;
    render();
    const input = document.querySelector('[data-wiki-query]');
    if (input) {
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }
    return;
  }
  if (event.target.matches('[data-search]')) {
    const position = event.target.selectionStart;
    state.query = event.target.value;
    const results = document.querySelector('#patient-list-results');
    if (results) results.innerHTML = patientTable(filteredPatients());
    event.target.focus();
    event.target.setSelectionRange(position, position);
  }
});

app.addEventListener('keydown', (event) => {
  if (event.target.matches('[role="tab"][data-patient-list-tab]') && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
    event.preventDefault();
    const tabs = Array.from(event.target.closest('[role="tablist"]').querySelectorAll('[data-patient-list-tab]'));
    const currentIndex = tabs.indexOf(event.target);
    const nextIndex = event.key === 'Home' ? 0
      : event.key === 'End' ? tabs.length - 1
        : (currentIndex + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    tabs[nextIndex]?.click();
    return;
  }
  if (event.target.matches('[role="tab"][data-public-tab]') && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
    event.preventDefault();
    const tabs = Array.from(document.querySelectorAll('[role="tab"][data-public-tab]'));
    const currentIndex = tabs.indexOf(event.target);
    const nextIndex = event.key === 'Home' ? 0
      : event.key === 'End' ? tabs.length - 1
        : (currentIndex + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    tabs[nextIndex]?.focus();
    tabs[nextIndex]?.click();
    return;
  }
  if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('.map-room[role="button"]')) {
    event.preventDefault();
    event.target.click();
  }
});

document.addEventListener('submit', async (event) => {
  const form = event.target.closest('#surgery-document-form');
  if (!form) return;
  event.preventDefault();
  try {
    const updated = await api(`/api/patients/${state.activePatient}/actions`, { method: 'PATCH', body: { type: 'document-surgery', surgeryId: form.dataset.surgeryId, ...formData(form) } });
    state.patients = state.patients.map((item) => item.id === updated.id ? updated : item);
    render();
    patientDetail(updated);
    showToast('OP-Dokumentation gespeichert.');
  } catch (error) { showToast(error.message, true); }
});

async function start() {
  try {
    const result = await api('/api/session');
    if (result.user) {
      state.user = result.user;
      startPrearrivalAlerts();
      await loadView('dashboard');
    } else {
      try { state.openApplicationDepartments = await api('/api/application-departments'); }
      catch (error) { state.openApplicationDepartments = null; showToast(error.message, true); }
      state.applicantUser = (await api('/api/applicant/session')).user;
      await loadApplicantPortal();
      render();
    }
  } catch (error) {
    app.innerHTML = `<main class="login-page"><section class="login-card"><h1 class="serif">Portal nicht erreichbar</h1><p>${escapeHtml(error.message)}</p><p>Starte den lokalen Webserver mit <code>npm start</code>.</p></section></main>`;
  }
}

start();