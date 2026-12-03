export const campusManagers = ['SCHOOL_OWNER', 'PRINCIPAL', 'DEPUTY_PRINCIPAL', 'SCHOOL_ADMIN'];
export type CampusArea = 'visitors' | 'health' | 'procurement' | 'alumni' | 'mess';
export type CampusField = { key: string; label: string; type?: 'date' | 'datetime-local' | 'number' | 'textarea' | 'email'; optional?: boolean; min?: number; max?: number; ref?: string; options?: string[] };
export type CampusAction = { label: string; from: string[]; to: string; fields?: CampusField[]; managers?: boolean };
export type CampusDefinition = { area: CampusArea; title: string; description: string; readers: string[]; writers: string[]; personal?: boolean; fields: CampusField[]; actions: Record<string, CampusAction> };
const reception = [...campusManagers, 'RECEPTIONIST'];
const finance = [...campusManagers, 'ACCOUNTANT'];
const student: CampusField = { key: 'studentId', label: 'Student', ref: 'students' };
const day = (key: string, label: string, optional = false): CampusField => ({ key, label, type: 'date', optional });
const time = (key: string, label: string): CampusField => ({ key, label, type: 'datetime-local' });
const text = (key: string, label: string, optional = false): CampusField => ({ key, label, optional });
const memo = (key: string, label: string, optional = false): CampusField => ({ key, label, type: 'textarea', optional });
const ref = (key: string, label: string, source: string): CampusField => ({ key, label, ref: source });
const number = (key: string, label: string, min: number, max: number): CampusField => ({ key, label, type: 'number', min, max });
const select = (key: string, label: string, options: string[]): CampusField => ({ key, label, options });
const reason = [memo('reason', 'Reason')];
const cancel: CampusAction = { label: 'Cancel record', from: ['DRAFT', 'APPROVED'], to: 'CANCELLED', fields: reason };
const payment: CampusField[] = [number('amount', 'Amount received (paise)', 1, 100000000), select('paymentMethod', 'Payment method', ['CASH', 'UPI', 'BANK_TRANSFER']), text('paymentReference', 'Confirmed payment reference (required for UPI/bank)', true)];
const alumniContact: CampusField[] = [{ key: 'email', label: 'Alumni email', type: 'email' }, text('phone', 'Contact phone'), text('occupation', 'Occupation / organisation', true), text('consentReference', 'Consent record reference')];
export const campusAreas: Record<CampusArea, string> = {
  visitors: 'Visitors & gate passes', health: 'Student health & infirmary', procurement: 'Purchase & procurement', alumni: 'Alumni & engagement', mess: 'Canteen & hostel mess',
};
export const campusDefinitions: Record<string, CampusDefinition> = {
  visitors: {
    area: 'visitors', title: 'Visitor register', description: 'Register a visitor, approve their visit, then record entry and exit.', readers: reception, writers: reception,
    fields: [text('visitorName', 'Visitor name'), text('phone', 'Contact phone'), ref('hostStaffId', 'Host staff member', 'staff'), day('visitOn', 'Visit date'), memo('purpose', 'Purpose of visit'), text('identityLast4', 'Verified identity last four characters', true)],
    actions: { approve: { label: 'Approve visit', from: ['DRAFT'], to: 'APPROVED', managers: true }, enter: { label: 'Record entry', from: ['APPROVED'], to: 'IN' }, exit: { label: 'Record exit', from: ['IN'], to: 'COMPLETED' }, cancel },
  },
  'gate-passes': {
    area: 'visitors', title: 'Student early-exit passes', description: 'Approve an early exit to a saved pickup-authorised guardian. Each pass can be used once.', readers: reception, writers: reception, personal: true,
    fields: [student, ref('guardianId', 'Pickup guardian', 'guardians'), day('visitOn', 'Exit date'), memo('purpose', 'Early-exit reason'), text('consentReference', 'Guardian consent reference')],
    actions: { approve: { label: 'Approve early exit', from: ['DRAFT'], to: 'APPROVED', managers: true }, release: { label: 'Record student exit', from: ['APPROVED'], to: 'OUT', fields: [text('identityLast4', 'Verified pickup identity last four characters'), text('verificationReference', 'Gate verification reference')] }, returned: { label: 'Record student return', from: ['OUT'], to: 'COMPLETED' }, close: { label: 'Close pass without return', from: ['OUT'], to: 'COMPLETED', fields: reason }, cancel },
  },
  'clinic-visits': {
    area: 'health', title: 'Clinic visits', description: 'Record observed symptoms, the attending clinician and the visit outcome.', readers: campusManagers, writers: campusManagers, personal: true,
    fields: [student, time('occurredAt', 'Visit time'), memo('complaint', 'Reported symptoms / complaint'), text('clinician', 'Attending clinician'), memo('observations', 'Recorded observations', true)],
    actions: { open: { label: 'Open clinic visit', from: ['DRAFT'], to: 'OPEN' }, close: { label: 'Close clinic visit', from: ['OPEN'], to: 'COMPLETED', fields: [select('disposition', 'Disposition', ['RETURNED_TO_CLASS', 'SENT_HOME', 'REFERRED']), memo('outcome', 'Visit outcome / referral details'), text('guardianNotification', 'Guardian contact / notification record')] }, cancel: { ...cancel, from: ['DRAFT'] } },
  },
  medicines: {
    area: 'health', title: 'Medicine administration', description: 'Record a dose against an open clinic visit with a prescription and consent reference.', readers: campusManagers, writers: campusManagers, personal: true,
    fields: [student, ref('visitId', 'Open clinic visit', 'clinic-visits'), text('medicine', 'Medicine name'), text('dose', 'Prescribed dose and unit'), text('route', 'Administration route'), text('prescriptionReference', 'Clinician prescription reference'), text('consentReference', 'Guardian / adult-student consent reference'), time('administeredAt', 'Administration time'), text('administeredBy', 'Administering professional')],
    actions: { administer: { label: 'Confirm administered dose', from: ['DRAFT'], to: 'COMPLETED' }, cancel: { ...cancel, from: ['DRAFT'] } },
  },
  vaccinations: {
    area: 'health', title: 'Vaccination records', description: 'Record verified vaccination evidence and an optional next review date.', readers: campusManagers, writers: campusManagers, personal: true,
    fields: [student, text('vaccine', 'Vaccine name'), text('dose', 'Dose / series reference'), day('administeredOn', 'Administered date'), text('provider', 'Healthcare provider'), text('evidenceReference', 'Vaccination evidence reference'), day('nextDueOn', 'Next due / review date', true)],
    actions: { verify: { label: 'Verify vaccination record', from: ['DRAFT'], to: 'COMPLETED' }, cancel: { ...cancel, from: ['DRAFT'] } },
  },
  'health-incidents': {
    area: 'health', title: 'Health incidents & follow-up', description: 'Record an incident, assign follow-up and preserve the resolution.', readers: campusManagers, writers: campusManagers, personal: true,
    fields: [student, time('occurredAt', 'Incident time'), select('severity', 'Recorded severity', ['MINOR', 'MODERATE', 'URGENT']), memo('description', 'Incident and action taken'), text('responsiblePerson', 'Follow-up owner'), day('followUpOn', 'Follow-up due date'), text('guardianNotification', 'Guardian contact / notification record')],
    actions: { open: { label: 'Open incident follow-up', from: ['DRAFT'], to: 'OPEN' }, followup: { label: 'Record follow-up', from: ['OPEN'], to: 'OPEN', fields: [memo('followUpNotes', 'Follow-up notes')] }, resolve: { label: 'Resolve incident', from: ['OPEN'], to: 'COMPLETED', fields: [memo('resolution', 'Resolution and follow-up outcome')] }, cancel: { ...cancel, from: ['DRAFT'] } },
  },
  purchases: {
    area: 'procurement', title: 'Purchase requests & orders', description: 'Request an inventory item, obtain approval, issue the order and receive stock in parts or in full.', readers: finance, writers: finance,
    fields: [ref('inventoryItemId', 'Inventory item', 'inventory'), number('quantity', 'Requested quantity', 1, 100000), number('unitPrice', 'Unit price inclusive of tax (paise)', 1, 100000000), text('supplier', 'Supplier'), text('supplierReference', 'Supplier quote reference'), memo('purpose', 'Purchase justification'), day('requiredOn', 'Required by')],
    actions: { submit: { label: 'Submit purchase request', from: ['DRAFT'], to: 'SUBMITTED' }, approve: { label: 'Approve purchase request', from: ['SUBMITTED'], to: 'APPROVED', managers: true }, reject: { label: 'Reject purchase request', from: ['SUBMITTED'], to: 'REJECTED', fields: reason, managers: true }, order: { label: 'Issue purchase order', from: ['APPROVED'], to: 'ORDERED', managers: true, fields: [text('orderReference', 'Purchase order number')] }, receive: { label: 'Record goods receipt', from: ['ORDERED', 'PART_RECEIVED'], to: 'PART_RECEIVED', fields: [number('receivedQuantity', 'Quantity received now', 1, 100000), text('deliveryReference', 'Delivery note / receipt number')] }, cancel: { ...cancel, from: ['DRAFT', 'SUBMITTED', 'APPROVED', 'ORDERED'] } },
  },
  alumni: {
    area: 'alumni', title: 'Alumni directory', description: 'Create a consented directory entry linked to a graduated student.', readers: campusManagers, writers: campusManagers,
    fields: [ref('studentId', 'Graduated student', 'graduates'), number('graduationYear', 'Graduation year', 1950, 2200), { key: 'email', label: 'Alumni email', type: 'email' }, text('phone', 'Contact phone'), text('occupation', 'Occupation / organisation', true), select('contactConsent', 'Directory and engagement contact consent', ['YES', 'NO']), text('consentReference', 'Consent record reference')],
    actions: { activate: { label: 'Activate alumni entry', from: ['DRAFT'], to: 'ACTIVE' }, update: { label: 'Update alumni contact', from: ['ACTIVE'], to: 'ACTIVE', fields: alumniContact }, renew: { label: 'Record renewed alumni consent', from: ['WITHDRAWN'], to: 'ACTIVE', fields: alumniContact }, withdraw: { label: 'Withdraw contact consent', from: ['ACTIVE'], to: 'WITHDRAWN', fields: reason }, cancel: { ...cancel, from: ['DRAFT'] } },
  },
  'alumni-events': {
    area: 'alumni', title: 'Reunions & alumni events', description: 'Plan and open reunions, record participation and close the event.', readers: campusManagers, writers: campusManagers,
    fields: [day('eventOn', 'Event date'), text('venue', 'Venue'), memo('description', 'Event plan'), number('capacity', 'Attendance capacity', 1, 100000)],
    actions: { open: { label: 'Open event registrations', from: ['DRAFT'], to: 'OPEN' }, close: { label: 'Close event', from: ['OPEN'], to: 'COMPLETED' }, cancel: { ...cancel, from: ['DRAFT', 'OPEN'] } },
  },
  'alumni-engagement': {
    area: 'alumni', title: 'Alumni engagement & participation', description: 'Record a contact, mentoring activity or reunion registration. This register does not send messages.', readers: campusManagers, writers: campusManagers,
    fields: [ref('alumniId', 'Alumni member', 'alumni'), { ...ref('eventId', 'Reunion / event', 'alumni-events'), optional: true }, select('engagementType', 'Engagement type', ['CONTACT', 'MENTORING', 'REUNION']), day('activityOn', 'Activity date'), memo('notes', 'Contact / activity notes')],
    actions: { register: { label: 'Confirm engagement / registration', from: ['DRAFT'], to: 'REGISTERED' }, attend: { label: 'Record participation', from: ['REGISTERED'], to: 'COMPLETED' }, cancel: { ...cancel, from: ['DRAFT', 'REGISTERED'] } },
  },
  donations: {
    area: 'alumni', title: 'Alumni donations & receipts', description: 'Record a confirmed donation and issue a saved receipt with an accounting journal.', readers: campusManagers, writers: campusManagers,
    fields: [ref('alumniId', 'Alumni donor', 'alumni'), memo('purpose', 'Donation purpose'), ...payment],
    actions: { collect: { label: 'Record received donation', from: ['DRAFT'], to: 'COMPLETED' }, cancel: { ...cancel, from: ['DRAFT'] } },
  },
  'meal-plans': {
    area: 'mess', title: 'Meal plans', description: 'Set a per-serving price and meal slot. Activated prices are preserved in consumption records.', readers: finance, writers: finance,
    fields: [select('mealSlot', 'Meal slot', ['BREAKFAST', 'LUNCH', 'SNACK', 'DINNER']), number('unitPrice', 'Price per serving (paise)', 0, 1000000), day('startsOn', 'Available from'), day('endsOn', 'Available until'), memo('menu', 'Menu / dietary description')],
    actions: { activate: { label: 'Activate meal plan', from: ['DRAFT'], to: 'ACTIVE' }, retire: { label: 'Retire meal plan', from: ['ACTIVE'], to: 'RETIRED' }, cancel: { ...cancel, from: ['DRAFT'] } },
  },
  'meal-enrolments': {
    area: 'mess', title: 'Meal plan enrolments', description: 'Enrol a student in a canteen or hostel meal plan for a saved period.', readers: finance, writers: finance, personal: true,
    fields: [student, ref('planId', 'Active meal plan', 'meal-plans'), day('startsOn', 'Enrolment from'), day('endsOn', 'Enrolment until')],
    actions: { activate: { label: 'Activate meal enrolment', from: ['DRAFT'], to: 'ACTIVE' }, end: { label: 'End meal enrolment', from: ['ACTIVE'], to: 'COMPLETED' }, cancel: { ...cancel, from: ['DRAFT'] } },
  },
  'meal-consumption': {
    area: 'mess', title: 'Mess attendance & consumption', description: 'Record one attendance entry per student, date and meal slot; present servings become billable.', readers: finance, writers: finance, personal: true,
    fields: [student, ref('enrolmentId', 'Meal enrolment', 'meal-enrolments'), day('servedOn', 'Meal date'), select('attendance', 'Mess attendance', ['PRESENT', 'ABSENT']), number('servings', 'Servings (zero when absent)', 0, 10)],
    actions: { confirm: { label: 'Confirm meal attendance', from: ['DRAFT'], to: 'COMPLETED' }, cancel: { ...cancel, from: ['DRAFT'] } },
  },
  'mess-bills': {
    area: 'mess', title: 'Mess bills & collections', description: 'Issue a bill from unbilled saved consumption, then record full or partial confirmed collections.', readers: finance, writers: finance, personal: true,
    fields: [student, day('startsOn', 'Bill period from'), day('endsOn', 'Bill period until')],
    actions: { issue: { label: 'Issue consumption bill', from: ['DRAFT'], to: 'ISSUED' }, collect: { label: 'Record bill payment', from: ['ISSUED', 'PART_PAID'], to: 'PART_PAID', fields: payment }, cancel: { ...cancel, from: ['DRAFT'] } },
  },
};
export const directoryImportColumns = {
  students: ['admissionNumber', 'firstName', 'lastName', 'dateOfBirth', 'gender', 'admissionDate', 'className', 'schoolName', 'streamName', 'guardianPhone', 'guardianFirstName', 'guardianLastName', 'relationship', 'email', 'phone', 'address'],
  guardians: ['firstName', 'lastName', 'phone', 'email', 'address', 'occupation', 'studentAdmissionNumber', 'relationship'],
  staff: ['staffNumber', 'firstName', 'lastName', 'gender', 'email', 'phone', 'department', 'position', 'employmentType', 'hireDate', 'isTeacher'],
} as const;
