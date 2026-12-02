export const institutionTypes = {
  PLAY_SCHOOL: 'Play school / daycare',
  SCHOOL: 'School',
  TUITION: 'Tuition / coaching centre',
  ARTS_SCIENCE: 'Arts & science college',
  PROFESSIONAL: 'Professional college',
  POLYTECHNIC: 'Polytechnic',
} as const;
export type InstitutionType = keyof typeof institutionTypes;
export const institutionManagers = [
  'SCHOOL_OWNER',
  'PRINCIPAL',
  'DEPUTY_PRINCIPAL',
  'SCHOOL_ADMIN',
];
export const institutionTeachers = ['TEACHER', 'CLASS_TEACHER', 'EXAM_OFFICER'];
export type InstitutionField = {
  key: string;
  label: string;
  type?: 'number' | 'date' | 'datetime-local' | 'textarea' | 'url';
  optional?: boolean;
  min?: number;
  max?: number;
  integer?: boolean;
  ref?: string;
  options?: string[];
};
export type InstitutionResource = {
  title: string;
  description: string;
  group: string;
  types?: InstitutionType[];
  teaching?: boolean;
  student?: boolean;
  fields: InstitutionField[];
};
const higher: InstitutionType[] = ['ARTS_SCIENCE', 'PROFESSIONAL', 'POLYTECHNIC'];
const postschool: InstitutionType[] = [...higher, 'TUITION'];
const ref = (key: string, label: string, source: string, optional = false): InstitutionField => ({
  key,
  label,
  ref: source,
  optional,
});
const num = (
  key: string,
  label: string,
  min: number,
  max: number,
  integer = true
): InstitutionField => ({ key, label, type: 'number', min, max, integer });
const student = ref('studentId', 'Student', 'students');
const offering = ref('offeringId', 'Course / subject offering', 'offerings');
const date = (key: string, label: string): InstitutionField => ({ key, label, type: 'date' });
const notes: InstitutionField = { key: 'notes', label: 'Notes', type: 'textarea', optional: true };
export const institutionResources: Record<string, InstitutionResource> = {
  'academic-regulations': {
    title: 'University regulations & degree rules',
    description: 'Review cohort-specific university rules. Activating a revision supersedes the previous rules; published documents retain their saved rules.',
    group: 'Assess', types: higher,
    fields: [
      ref('batchId', 'Batch / cohort', 'batches'),
      { key: 'university', label: 'University / awarding body' },
      { key: 'regulation', label: 'Regulation / revision' },
      { key: 'regulationUrl', label: 'Approved rules (HTTPS)', type: 'url' },
      { key: 'approvalReference', label: 'Rules approval reference' },
      { key: 'awardTitle', label: 'Degree / diploma title' },
      { key: 'signatory', label: 'Authorised signatory name and designation' },
      num('minimumCredits', 'Minimum earned credits', 0.01, 2000, false),
      num('minimumInstitutionCredits', 'Minimum credits earned here', 0, 2000, false),
      num('minimumCgpa', 'Minimum CGPA (0–10)', 0, 10, false),
      num('maximumTransferCredits', 'Maximum transfer credits', 0, 2000, false),
      num('minimumTransferGradePoints', 'Minimum approved transfer grade points', 0, 10, false),
      { key: 'transferGpa', label: 'Transfer grade points in GPA', options: ['EXCLUDE', 'INCLUDE'] },
      { key: 'mandatoryCourseCodes', label: 'Mandatory course reference codes (comma or newline separated)', type: 'textarea', optional: true },
      num('minimumStudyDays', 'Minimum days from cohort enrolment', 0, 7300),
      num('maximumStudyDays', 'Maximum completion days (0 = unlimited)', 0, 15000),
      num('minimumAttendancePercent', 'Minimum recorded session attendance (%)', 0, 100, false),
      num('minimumInternshipHours', 'Minimum completed internship hours', 0, 20000, false),
      { key: 'projectRequired', label: 'Accepted project required', options: ['NO', 'YES'] },
      { key: 'review', label: 'University rules review', options: ['REVIEWED'] }, notes,
    ],
  },
  'credit-transfers': {
    title: 'Credit transfer approvals',
    description: 'Review external evidence and map a complete course to a cohort offering. Approval checks source credits, duplicate studies and the current transfer limit.',
    group: 'Assess', types: higher, student: true,
    fields: [student, offering,
      { key: 'sourceInstitution', label: 'Source institution / university' },
      { key: 'sourceCourseCode', label: 'Source course code' },
      { key: 'sourceCourseTitle', label: 'Source course title' },
      num('sourceCredits', 'Recognised equivalent source credits', 0.01, 100, false),
      { key: 'sourceGrade', label: 'Original source grade' },
      num('gradePoints', 'Approved equivalent grade points (0–10)', 0.01, 10, false),
      date('completedOn', 'Source completion date'),
      { key: 'evidenceUrl', label: 'Source transcript evidence (HTTPS)', type: 'url' },
      { key: 'approvalReference', label: 'Equivalence approval reference' }, notes,
    ],
  },
  credentials: {
    title: 'Official transcripts & degree register',
    description: 'Prepare, review and issue a numbered document from saved academic evidence. Degree issuance requires eligibility. Issued documents are immutable and can be revoked with a reason.',
    group: 'Assess', types: higher, student: true,
    fields: [student, ref('batchId', 'Batch / cohort', 'batches'),
      { key: 'documentType', label: 'Document type', options: ['TRANSCRIPT', 'DEGREE'] },
      date('completedOn', 'Academic completion / transcript cutoff date'),
      { key: 'approvalReference', label: 'Issuance / award approval reference' },
      { key: 'review', label: 'Authority and academic evidence review', options: ['REVIEWED'] }, notes,
    ],
  },
  intakes: {
    title: 'College & tuition admissions',
    description:
      'Review direct applications, then enrol into a cohort and the shared student directory. Guardian details are optional for this intake.',
    group: 'Enrol',
    types: postschool,
    student: true,
    fields: [
      ref('batchId', 'Batch / cohort', 'batches'),
      { key: 'firstName', label: 'First name' },
      { key: 'lastName', label: 'Last name' },
      date('dateOfBirth', 'Date of birth'),
      { key: 'gender', label: 'Gender', options: ['MALE', 'FEMALE', 'OTHER'] },
      { key: 'admissionNumber', label: 'Admission / register number' },
      { key: 'email', label: 'Student email', optional: true },
      { key: 'phone', label: 'Student phone', optional: true },
      { key: 'guardianContact', label: 'Guardian / emergency contact', optional: true },
      notes,
    ],
  },
  'cohort-enrolments': {
    title: 'Cohort enrolments',
    description:
      'Connect existing students to programmes and cohorts before selecting individual courses.',
    group: 'Enrol',
    types: postschool,
    student: true,
    fields: [
      student,
      ref('batchId', 'Batch / cohort', 'batches'),
      date('joinedOn', 'Joined on'),
      notes,
    ],
  },
  departments: {
    title: 'Academic departments',
    description: 'Organise academic departments separately from HR departments.',
    group: 'Prepare',
    types: higher,
    fields: [{ key: 'head', label: 'Department head', optional: true }, notes],
  },
  programmes: {
    title: 'Programmes & qualifications',
    description:
      'Define awards, duration and the institution type. No university approval is implied.',
    group: 'Prepare',
    types: postschool,
    fields: [
      { key: 'institutionType', label: 'Institution type', options: postschool },
      ref('departmentId', 'Academic department', 'departments', true),
      { key: 'award', label: 'Award / coaching goal' },
      num('semesters', 'Semesters / study periods', 1, 20),
      notes,
    ],
  },
  batches: {
    title: 'Batches & cohorts',
    description:
      'Create intake groups or tuition batches with capacity and dates. Link a class to use existing classwork tools.',
    group: 'Prepare',
    types: postschool,
    fields: [
      ref('programmeId', 'Programme', 'programmes'),
      ref('classId', 'Linked class (attendance / LMS)', 'classes', true),
      num('capacity', 'Student capacity', 1, 10000),
      date('startDate', 'Start date'),
      date('endDate', 'End date'),
      notes,
    ],
  },
  courses: {
    title: 'Courses & credit rules',
    description:
      'Set credits, internal/external/practical maxima and component pass requirements before offering a course.',
    group: 'Prepare',
    types: postschool,
    fields: [
      num('credits', 'Credits (zero for non-credit courses)', 0, 100, false),
      num('internalMax', 'Internal maximum', 0, 1000, false),
      num('externalMax', 'External maximum', 0, 1000, false),
      num('practicalMax', 'Practical maximum', 0, 1000, false),
      num('passPercent', 'Overall pass percentage', 0, 100, false),
      num('externalPassPercent', 'External component pass percentage', 0, 100, false),
      num('practicalPassPercent', 'Practical component pass percentage', 0, 100, false),
      notes,
    ],
  },
  offerings: {
    title: 'Semester / batch offerings',
    description:
      'Assign a course, cohort, study period and teaching staff. Offerings form the scope for teaching and results.',
    group: 'Prepare',
    types: postschool,
    fields: [
      ref('courseId', 'Course', 'courses'),
      ref('batchId', 'Batch / cohort', 'batches'),
      num('semester', 'Semester / study period', 1, 20),
      ref('teacherId', 'Assigned teacher', 'staff'),
      num('capacity', 'Offering capacity', 1, 10000),
      notes,
    ],
  },
  registrations: {
    title: 'Course registrations',
    description: 'Register students for active offerings with duplicate and capacity checks.',
    group: 'Enrol',
    types: postschool,
    student: true,
    fields: [student, offering, date('joinedOn', 'Joined on'), notes],
  },
  sessions: {
    title: 'Tuition & course sessions',
    description: 'Schedule lessons, doubt-clearing, make-up sessions, laboratories and workshops.',
    group: 'Teach',
    types: postschool,
    teaching: true,
    fields: [
      offering,
      {
        key: 'sessionType',
        label: 'Session type',
        options: ['LESSON', 'DOUBT_CLEARING', 'MAKE_UP', 'LAB', 'WORKSHOP', 'CLINICAL', 'STUDIO'],
      },
      { key: 'startsAt', label: 'Starts at', type: 'datetime-local' },
      { key: 'endsAt', label: 'Ends at', type: 'datetime-local' },
      { key: 'room', label: 'Room / lab' },
      notes,
    ],
  },
  'session-attendance': {
    title: 'Session attendance',
    description: 'Record attendance against a saved session and an active course registration.',
    group: 'Teach',
    types: postschool,
    teaching: true,
    student: true,
    fields: [
      student,
      offering,
      ref('sessionId', 'Session', 'sessions'),
      { key: 'attendance', label: 'Attendance', options: ['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'] },
      notes,
    ],
  },
  results: {
    title: 'Credits, results & backlogs',
    description:
      'Save all assessment components, then publish a validated result. Published results are immutable; create a later attempt for re-examinations.',
    group: 'Assess',
    types: postschool,
    teaching: true,
    student: true,
    fields: [
      student,
      offering,
      num('attempt', 'Attempt number', 1, 20),
      num('internal', 'Internal marks', 0, 1000, false),
      num('external', 'External marks', 0, 1000, false),
      num('practical', 'Practical marks', 0, 1000, false),
      date('assessedOn', 'Assessment date'),
      notes,
    ],
  },
  'practical-logbooks': {
    title: 'Practical & clinical logbooks',
    description:
      'Record experiments, workshop jobs, studio work, clinical practice and competency evidence.',
    group: 'Teach',
    types: higher,
    teaching: true,
    student: true,
    fields: [
      student,
      offering,
      date('performedOn', 'Performed on'),
      num('hours', 'Supervised hours', 0.25, 24, false),
      { key: 'competency', label: 'Competency / experiment' },
      {
        key: 'outcome',
        label: 'Outcome',
        options: ['OBSERVED', 'ASSISTED', 'PERFORMED', 'COMPETENT', 'NEEDS_PRACTICE'],
      },
      { key: 'evidenceUrl', label: 'Evidence (HTTPS)', type: 'url', optional: true },
      notes,
    ],
  },
  projects: {
    title: 'Projects & dissertations',
    description: 'Track student projects, supervision, milestones and final evidence.',
    group: 'Teach',
    types: higher,
    teaching: true,
    student: true,
    fields: [
      student,
      offering,
      {
        key: 'milestone',
        label: 'Current milestone',
        options: ['PROPOSAL', 'REVIEW', 'IMPLEMENTATION', 'SUBMITTED', 'VIVA', 'ACCEPTED'],
      },
      date('dueDate', 'Due date'),
      { key: 'evidenceUrl', label: 'Project evidence (HTTPS)', type: 'url', optional: true },
      notes,
    ],
  },
  internships: {
    title: 'Internships & industrial training',
    description: 'Track approved organisations, dates, supervisors and training evidence.',
    group: 'Careers',
    types: higher,
    student: true,
    fields: [
      student,
      ref('batchId', 'Batch / cohort', 'batches'),
      { key: 'organisation', label: 'Host organisation' },
      { key: 'supervisor', label: 'Supervisor' },
      date('startDate', 'Start date'),
      date('endDate', 'End date'),
      num('requiredHours', 'Required hours', 1, 5000),
      num('completedHours', 'Completed hours', 0, 5000),
      notes,
    ],
  },
  opportunities: {
    title: 'Placement opportunities',
    description: 'Publish jobs and training opportunities for eligible cohorts.',
    group: 'Careers',
    types: higher,
    fields: [
      ref('batchId', 'Eligible cohort', 'batches'),
      { key: 'employer', label: 'Employer' },
      date('deadline', 'Application deadline'),
      { key: 'details', label: 'Eligibility / role details', type: 'textarea' },
    ],
  },
  'placement-applications': {
    title: 'Placement applications',
    description: 'Review student applications and track interviews, offers and joining.',
    group: 'Careers',
    types: higher,
    student: true,
    fields: [
      student,
      ref('opportunityId', 'Opportunity', 'opportunities'),
      {
        key: 'stage',
        label: 'Application stage',
        options: [
          'APPLIED',
          'SHORTLISTED',
          'INTERVIEW',
          'OFFERED',
          'ACCEPTED',
          'JOINED',
          'REJECTED',
          'WITHDRAWN',
        ],
      },
      notes,
    ],
  },
  'hostel-rooms': {
    title: 'Hostel rooms',
    description: 'Define hostels, rooms, wardens and available beds.',
    group: 'Services',
    types: higher,
    fields: [
      { key: 'hostel', label: 'Hostel' },
      { key: 'warden', label: 'Warden / contact' },
      num('capacity', 'Bed capacity', 1, 100),
      notes,
    ],
  },
  'hostel-allocations': {
    title: 'Hostel allocations',
    description: 'Allocate one active bed per student with room-capacity checks.',
    group: 'Services',
    types: higher,
    student: true,
    fields: [
      student,
      ref('roomId', 'Room', 'hostel-rooms'),
      date('startDate', 'Check-in date'),
      date('endDate', 'Planned check-out date'),
      { key: 'emergencyContact', label: 'Emergency contact' },
      notes,
    ],
  },
  scholarships: {
    title: 'Scholarships & concessions',
    description:
      'Record application, review and awarded funding. Fee adjustments continue through the finance approval workflow.',
    group: 'Services',
    student: true,
    fields: [
      student,
      { key: 'scheme', label: 'Scheme / sponsor' },
      num('amountMinor', 'Amount in minor currency units (paise)', 0, 100000000),
      {
        key: 'decision',
        label: 'Decision',
        options: ['APPLIED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'AWARDED'],
      },
      date('appliedOn', 'Applied on'),
      notes,
    ],
  },
  grievances: {
    title: 'Student support & grievances',
    description:
      'Record student concerns, ownership and resolution without exposing other students’ cases.',
    group: 'Support',
    student: true,
    fields: [
      student,
      {
        key: 'category',
        label: 'Category',
        options: ['ACADEMIC', 'FACILITIES', 'WELLBEING', 'ACCESSIBILITY', 'OTHER'],
      },
      { key: 'description', label: 'Concern', type: 'textarea' },
      { key: 'resolution', label: 'Resolution / next step', type: 'textarea', optional: true },
    ],
  },
  'club-activities': {
    title: 'Clubs, arts & sports',
    description:
      'Track participation, activities and achievements alongside existing student portfolios.',
    group: 'Support',
    student: true,
    fields: [
      student,
      { key: 'club', label: 'Club / team' },
      date('activityDate', 'Activity date'),
      { key: 'participation', label: 'Participation / achievement' },
      notes,
    ],
  },
  research: {
    title: 'Research & publications',
    description: 'Track research projects, publications, ethics references and evidence.',
    group: 'Assess',
    types: ['ARTS_SCIENCE', 'PROFESSIONAL'],
    fields: [
      ref('departmentId', 'Academic department', 'departments'),
      { key: 'lead', label: 'Research lead' },
      { key: 'ethicsReference', label: 'Ethics / approval reference', optional: true },
      { key: 'evidenceUrl', label: 'Publication / evidence (HTTPS)', type: 'url', optional: true },
      notes,
    ],
  },
  'asset-bookings': {
    title: 'Lab & workshop bookings',
    description:
      'Reserve laboratories, workshops, studios and equipment without overlapping active bookings.',
    group: 'Services',
    types: higher,
    fields: [
      { key: 'asset', label: 'Lab / asset identifier' },
      { key: 'startsAt', label: 'Starts at', type: 'datetime-local' },
      { key: 'endsAt', label: 'Ends at', type: 'datetime-local' },
      { key: 'responsible', label: 'Responsible staff' },
      notes,
    ],
  },
  'care-plans': {
    title: 'Child care plans',
    description:
      'Maintain individual settling-in, meals, rest and care instructions alongside the preschool daily-care and safe-pickup workspace.',
    group: 'Support',
    types: ['PLAY_SCHOOL'],
    student: true,
    fields: [
      student,
      date('reviewOn', 'Review date'),
      { key: 'instructions', label: 'Care instructions', type: 'textarea' },
      { key: 'emergencyContact', label: 'Emergency contact' },
      notes,
    ],
  },
  'quality-evidence': {
    title: 'Quality & accreditation evidence',
    description:
      'Maintain reviewed evidence, owners and due dates for the applicable board, university or accrediting body. Official filing remains a separate action.',
    group: 'Assess',
    fields: [
      { key: 'body', label: 'Board / university / accrediting body' },
      { key: 'criterion', label: 'Criterion / requirement' },
      { key: 'owner', label: 'Evidence owner' },
      date('dueDate', 'Review due date'),
      { key: 'evidenceUrl', label: 'Evidence (HTTPS)', type: 'url', optional: true },
      notes,
    ],
  },
};
export const defaultGradeBands = [
  { minimum: 90, grade: 'O', points: 10 },
  { minimum: 80, grade: 'A+', points: 9 },
  { minimum: 70, grade: 'A', points: 8 },
  { minimum: 60, grade: 'B+', points: 7 },
  { minimum: 50, grade: 'B', points: 6 },
  { minimum: 40, grade: 'C', points: 5 },
  { minimum: 0, grade: 'F', points: 0 },
];
export interface InstitutionProfileData {
  types: InstitutionType[];
  gradeBands: typeof defaultGradeBands;
  gradingConfirmed: boolean;
  version: number;
}
export interface InstitutionRecordData {
  id: string;
  kind: string;
  code: string;
  name: string;
  status: string;
  version: number;
  studentId?: string | null;
  data: Record<string, any>;
  createdAt: string;
  updatedAt: string;
}
export function resourcesForInstitution(types: readonly string[]) {
  return Object.entries(institutionResources).filter(
    ([, resource]) => !resource.types || resource.types.some((type) => types.includes(type))
  );
}
