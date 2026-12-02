# Institution capabilities — 2 December 2026

The application now has an institution profile that can enable any combination of play school/daycare, school, tuition/coaching, arts and science college, professional college and polytechnic. School and preschool workspaces continue to supply admissions, fees/payments, attendance, assignments, quizzes, report cards, family communication, transport, library, inventory, HR/payroll and finance. The institution extension adds the missing post-school structure and campus records to the existing tenant/student identities.

Open **School flow → Prepare the school → Institution workspace**, or `/school/institution`. Administrators choose institution types and review the grading policy. Teachers use `/teacher/institution`; students and linked families use `/student/institution` and `/dashboard/institution`. These destinations are also available inside each role's connected flow.

## Added facilities

| Area                | Saved facilities                                                                                                                                                                      |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Admissions          | Direct college/tuition intake with optional guardian contact; atomic admission into the shared student directory and cohort; enrol existing students in cohorts; course registrations |
| Academic structure  | Academic departments, programmes/qualifications, batches/cohorts, course credit and component pass rules, semester/course offerings and assigned teachers                             |
| Teaching            | Scheduled lessons, doubt-clearing and make-up sessions, labs/workshops/clinical/studio sessions; session attendance; practical/clinical competency logbooks; projects/dissertations   |
| Assessment          | Internal/external/practical marks; reviewed grading bands; immutable published result snapshots; later assessment attempts; credit-weighted SGPA/CGPA and backlog reports             |
| Careers             | Internships/industrial training with required/completed hours; cohort-specific placement opportunities; student applications; interview/offer/joining stages                          |
| Campus services     | Hostel rooms and allocations; lab/workshop/asset reservations; scholarships/concessions                                                                                               |
| Support and quality | Individual child care plans; student grievances; clubs/arts/sports participation; research/publication records; quality/accreditation evidence                                        |

There are **25 institution record facilities**. Institution-specific facilities appear only when the corresponding types are enabled. Shared school/preschool modules are additional to this count. Enabling play-school support adds the existing preschool navigation while preserving any existing school functions.

## Connected operation

1. Activate a department if applicable, then a programme, batch and course. A batch can link to an existing class to reuse class-based attendance, assignments and communication.
2. Review an adult/tuition intake and select **Enrol applicant**, or enrol an existing student into the cohort. The intake action creates a real student and active cohort enrolment in one transaction. Admission/register numbers remain unique per tenant. Student portal accounts are linked through existing account administration; this action does not invent login credentials or claim to send an invitation.
3. Activate course offerings and student course registrations. Cohort and offering capacity are checked inside serializable transactions. Form choices have a server search so records outside the initial 500 choices remain selectable.
4. Schedule sessions and activate attendance/logbook/project records. Attendance and assessment records require an active course registration. Overlapping rooms/assets and teacher sessions are rejected.
5. Review the institution's grading bands and component rules before publishing. The supplied bands are editable examples, not a university or board policy. A zero mark is valid; an absent mark prevents publication. Published marks, course maxima, credits and grading rules are snapshotted and immutable.
6. Re-examinations use a later attempt. Transcript calculations select the latest published attempt for each student/course/cohort, keep cohorts separate, include failed credits in the denominator and distinguish non-credit studies from a numeric GPA. This is institutional progress reporting, not an official university-issued transcript or degree.
7. Review institution MIS for credits/backlogs, recorded session attendance, hostel capacity/occupancy, training hours and placement offers/joining. Export credit progress as CSV. Missing attendance evidence is shown as missing; excused sessions are excluded from the attendance percentage.

Administrators manage institution-wide records. Teachers are restricted to assigned offerings and their actively registered students. Students and linked guardians see only their own active/completed records and published results; students can apply only to eligible, open placements. Platform administrators and unrelated support staff do not gain access to the institution APIs. Record mutations use version checks, server validation and audit events. No record delete endpoint is provided.

## Verification and deployment boundary

Backend tests exercise validation, academic calculations, tenant/teacher/family isolation, capacity, save conflicts, publication, student admission and placement workflows using an in-memory transaction fixture. Browser tests exercise the real components against API fixtures, including failed-save retry, all six type selections, programme/course setup, registration/session attendance, publication/MIS export, student/family views, teacher controls and mobile layout. These are not live-database acceptance tests.

Verified locally: **23 backend tests**, **9 institution browser checks**, **7 school-flow checks**, **10 connected-flow checks**, **815 workspace policy checks**, and **2,805 navigation assertions across 42 role/programme combinations / 110 destinations**. Prisma schema validation and API/web TypeScript checks pass. The production web build generates 159 pages; the institution browser checks also pass against its production server.

The additive migration is `packages/database/prisma/migrations/20261202010000_multi_institution/migration.sql`. It creates tenant-scoped profiles and records, a composite student/tenant foreign key, uniqueness/indexes and status/version constraints. Run the normal reviewed migration deployment before using the new API against a live database. The subsequent [2 December end-to-end audit](END_TO_END_AUDIT_20261202.md) applied all 28 migrations to a new disposable PostgreSQL database and verified academic setup, registration, publication, linked-family visibility and fresh-connection persistence through authenticated HTTP. That run found and fixed invalid staff/guardian soft-delete queries. It did not change a production database.

University/board-specific curricula, credit-transfer decisions, promotion/degree eligibility, prescribed grading rules and official regulatory submissions require institution configuration and acceptance. These facilities do not implement an automatic university/UGC/AICTE/accreditation filing connector, a hospital patient system, a biometric/lab-device integration, research ethics approval, bank disbursement of scholarships, or a full hostel mess/canteen operation. Payment, communication, camera and other external providers retain their existing environment requirements. These boundaries must not be reported as completed live integrations.

```powershell
node scripts/test-workflow-coverage.mjs
node scripts/test-workspace-access.mjs --policy-only
node scripts/test-institution-ui.mjs
node scripts/test-school-flow-ui.mjs
node scripts/test-workflow-hub-ui.mjs
# From apps/api:
node node_modules/jest/bin/jest.js --runInBand institutions.spec.ts mis.spec.ts
# From packages/database, with DATABASE_URL configured:
node node_modules/prisma/build/index.js validate --schema prisma/schema.prisma
```
