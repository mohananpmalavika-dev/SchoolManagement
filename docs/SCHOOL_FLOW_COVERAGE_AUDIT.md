# School flow coverage audit - 3 December 2026

This audit compares the implemented flow with the application's current functional navigation, not with historical feature-completion claims or an unspecified list of future ERP modules.

## Gaps found and handled

The initial flow exposed academic setup, admissions, invoices/payments, attendance, classwork, MIS and year-end promotion. Staff/guardians, examinations/gradebook/report cards, HRMS, accounting, transport, library/inventory, communication/PTM, compliance, AI/analytics and preschool were absent or required leaving the flow. Parents and students had report pages without a complete flow.

The expanded task registry now maps every functional destination allowed by `navigationFor` to its existing authenticated workspace. It keeps the original API and component role checks. It does not create new authority for support staff or family accounts.

| Stage              | Connected capabilities                                                                                                                                                                                                     |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prepare            | Campuses, school years/terms, classes/sections/subjects, staff directory and school calendar; preschool class/staff/safe-pickup setup where permitted                                                                      |
| Welcome and enrol  | Staff admissions, public application/tracking, student directory, guardians and family links; existing admit/invitation actions                                                                                            |
| Services           | Invoices/receipts, school payment accounts, finance/accounting, expenses/journals/reconciliation, HR recruitment/joining/leave/payroll/exit, vehicles/routes/stops/trips, transport assignments, books/loans and inventory |
| School day         | Shared class/date attendance and classwork, rotating classroom check-in, timetable/planner/substitution, assignments/submission feedback/resources, quizzes and gradebook/examinations                                     |
| Review and support | MIS, advanced/predictive analytics, student portfolios, school chat/messages/WhatsApp, PTM, AI teaching/student assistance, Copilot, notifications and support tickets                                                     |
| Close year         | Published report cards, reviewed government reporting/mappings, promotion/retention/graduation and academic-year rollover                                                                                                  |

Teacher, parent and student stages use their own permitted tasks. Family flows connect attendance/absence, child homework/results, fees/documents, transport, meetings, notifications and MIS. Student flows connect timetable/check-in, assignments/submission, quizzes/resources, grades/report cards/portfolio, study assistance and personal progress.

The task URL supports reload, browser history and deep links. Internal links between known tasks stay inside the flow. Daily class and family child selections are remembered as IDs for the current browser tab and revalidated against authorized choices. Modal and inline edits are guarded during navigation; failed saves remain editable. Tasks load lazily instead of loading the whole ERP at once.

A separate audit found the teacher learning page mounted legacy browser sample-store components. It now opens the saved assignment/submission/resource workspace. Photo/PDF notebook submissions now use the authenticated private-file API, with student revisions, teacher review and saved marks/feedback. The current browser/database gate exercises actual uploaded bytes using a test storage adapter; deployed private storage still requires acceptance.

## Verification boundary

The 3 December rerun of `node scripts/test-workflow-coverage.mjs` passes **3,111 assertions across 42 role/programme combinations**, covering **123 unique permitted workspace destinations**, including the [multi-institution extension](INSTITUTION_CAPABILITIES.md), advanced library circulation and campus services. It verifies that every functional navigation destination has a renderer, an existing route and permitted access; it rejects missing mappings, duplicate navigation destinations and family access to staff-only tasks. The separate workspace policy check passes 861 assertions. Dashboards are represented by the flow itself; platform administration and account/security utilities retain their dedicated workspaces.

Browser tests use API fixtures, not a live school database. They cover the shared daily work and MIS flow, library save/retry, unsaved task/back protection, grade entry/publication and student report visibility, family selection carry-over, invalid task rejection, durable teacher learning and preschool failure recovery. Finance and HR suites can run the same journal, adjustment, reconciliation, recruitment, leave, payroll and exit tests inside the flow with `UI_FLOW_MODE=1`.

These checks establish local flow coverage and client/API contract behavior. Real provider delivery, actual bank transfers/refunds, government submission, live camera access, device GPS/push/call acceptance, production database acceptance and deployment are separate environment checks. Existing limitations in [deployment acceptance](DEPLOYMENT_ACCEPTANCE.md) continue to apply. No provider success or official submission is fabricated by the flow.

Commands:

```powershell
node scripts/test-workflow-coverage.mjs
node scripts/test-workspace-access.mjs --policy-only
node scripts/test-school-flow-ui.mjs
node scripts/test-workflow-hub-ui.mjs
$env:UI_FLOW_MODE = '1'
$env:UI_BASE_URL = 'http://localhost:3147'
node scripts/test-finance-ui.mjs
node scripts/test-hrms-ui.mjs
```
