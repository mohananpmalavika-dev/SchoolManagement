'use client';

import dynamic from 'next/dynamic';
import { schoolResources } from '@/lib/resources';
import type { WorkflowPortal, WorkflowTask as Task } from '@/lib/school-workflow';
import type { CampusArea } from '@krypton/types';

const loading = () => (
  <p className="state-box" role="status">
    Opening your workspace…
  </p>
);
const Institution = dynamic(
  () => import('./InstitutionWorkspace').then((m) => m.InstitutionWorkspace),
  { loading }
);
const Campus = dynamic(() => import('./CampusWorkspace').then(m => m.CampusWorkspace), { loading });
const Imports = dynamic(() => import('./DirectoryImportWorkspace').then(m => m.DirectoryImportWorkspace), { loading });
const Daily = dynamic(() => import('./SchoolFlow').then((m) => m.SchoolFlow), { loading });
const Resource = dynamic(() => import('./ResourcePage').then((m) => m.ResourcePage), { loading });
const Library = dynamic(() => import('./LibraryWorkspace').then(m => m.LibraryWorkspace), { loading });
const Tabs = dynamic(() => import('./ResourceTabs').then((m) => m.ResourceTabs), { loading });
const Academics = dynamic(
  () => import('./AcademicSetupWorkspace').then((m) => m.AcademicSetupWorkspace),
  { loading }
);
const Rollover = dynamic(
  () => import('./AcademicRolloverWorkspace').then((m) => m.AcademicRolloverWorkspace),
  { loading }
);
const Operations = dynamic(
  () => import('./OperationsWorkspace').then((m) => m.OperationsWorkspace),
  { loading }
);
const Register = dynamic(() => import('./RegisterPage').then((m) => m.RegisterPage), { loading });
const Learning = dynamic(() => import('./LearningManagement').then((m) => m.LearningManagement), {
  loading,
});
const Family = dynamic(() => import('./FamilyWorkspace').then((m) => m.FamilyWorkspace), {
  loading,
});
const FamilyLearning = dynamic(
  () => import('./FamilyLearningWorkspace').then((m) => m.FamilyLearningWorkspace),
  { loading }
);
const Student = dynamic(() => import('./StudentWorkspace').then((m) => m.StudentWorkspace), {
  loading,
});
const Mis = dynamic(() => import('./MisWorkspace').then((m) => m.MisWorkspace), { loading });
const Classes = dynamic(() => import('./TeacherClasses').then((m) => m.TeacherClasses), {
  loading,
});
const Transport = dynamic(() => import('./TransportWorkspace').then((m) => m.TransportWorkspace), {
  loading,
});
const Planner = dynamic(
  () => import('./SchedulePlannerWorkspace').then((m) => m.SchedulePlannerWorkspace),
  { loading }
);
const Hrms = dynamic(() => import('./hrms/HRMSWorkspace').then((m) => m.HRMSWorkspace), {
  loading,
});
const Finance = dynamic(
  () => import('./finance/FinanceWorkspace').then((m) => m.FinanceWorkspace),
  { loading }
);
const PaymentSettings = dynamic(
  () => import('./SchoolPaymentSettings').then((m) => m.SchoolPaymentSettings),
  { loading }
);
const Chat = dynamic(() => import('./chat/SchoolChatHub').then((m) => m.SchoolChatHub), {
  loading,
});
const Messages = dynamic(() => import('./MessagesPage').then((m) => m.MessagesPage), { loading });
const Meetings = dynamic(() => import('./MeetingsWorkspace').then((m) => m.MeetingsWorkspace), {
  loading,
});
const Whatsapp = dynamic(
  () => import('./SchoolMessagingWorkspace').then((m) => m.SchoolMessagingWorkspace),
  { loading }
);
const Compliance = dynamic(
  () => import('./ComplianceWorkspace').then((m) => m.ComplianceWorkspace),
  { loading }
);
const TeacherAi = dynamic(() => import('./TeacherAIStudio').then((m) => m.TeacherAIStudio), {
  loading,
});
const StudentAi = dynamic(() => import('./StudentAIWorkspace').then((m) => m.StudentAIWorkspace), {
  loading,
});
const ParentAi = dynamic(() => import('./ParentAICompanionWorkspace').then((m) => m.ParentAICompanionWorkspace), {
  loading,
});
const Analytics = dynamic(() => import('./AdvancedAnalytics').then((m) => m.AdvancedAnalytics), {
  loading,
});
const Risk = dynamic(() => import('./PredictiveAnalytics').then((m) => m.PredictiveAnalytics), {
  loading,
});
const Copilot = dynamic(() => import('./copilot/ERPCopilotView').then((m) => m.ERPCopilotView), {
  loading,
});
const CheckIn = dynamic(() => import('./CheckInWorkspace').then((m) => m.CheckInWorkspace), {
  loading,
});
const Preschool = dynamic(() => import('./PreschoolWorkspace').then((m) => m.PreschoolWorkspace), {
  loading,
});
const PreschoolSetup = dynamic(
  () => import('./SchoolSetupWorkspace').then((m) => m.SchoolSetupWorkspace),
  { loading }
);
const Notifications = dynamic(
  () => import('./NotificationsPage').then((m) => m.NotificationsPage),
  { loading }
);
const Admissions = dynamic(() => import('./PublicSchoolServices').then((m) => m.PublicAdmissions), {
  loading,
});

const tabSets: Record<string, { key: string; label: string }[]> = {
  fees: [
    { key: 'invoices', label: 'Invoices' },
    { key: 'payments', label: 'Payment records' },
  ],
  guardians: [
    { key: 'guardians', label: 'Guardians' },
    { key: 'guardian-links', label: 'Family connections' },
  ],
  library: [
    { key: 'books', label: 'Book catalog' },
    { key: 'borrowings', label: 'Book loans' },
  ],
  transport: [
    { key: 'vehicles', label: 'Vehicles' },
    { key: 'routes', label: 'Routes' },
  ],
  support: [{ key: 'tickets', label: 'Support tickets' }],
  timetable: [{ key: 'timetable', label: 'Saved timetable' }],
};
export function WorkflowTask({
  task,
  portal,
  onDirtyChange,
}: {
  task: Task;
  portal: WorkflowPortal;
  onDirtyChange: (dirty: boolean) => void;
}) {
  switch (task.module) {
    case 'campus':
      return <Campus area={task.section as CampusArea} onDirtyChange={onDirtyChange}/>;
    case 'imports':
      return <Imports onDirtyChange={onDirtyChange}/>;
    case 'institution':
      return <Institution personal={portal === 'parent' || portal === 'student'} />;
    case 'daily':
      return (
        <Daily portal={portal as 'school' | 'teacher'} embedded onFlowDirtyChange={onDirtyChange} />
      );
    case 'academic-setup':
      return <Academics />;
    case 'rollover':
      return <Rollover />;
    case 'tabs':
      if (task.resource === 'library') return <Library embedded student={portal==='student'}/>;
      return <Tabs resources={tabSets[task.resource!]} />;
    case 'resource': {
      if (task.resource === 'report-cards')
        return (
          <Resource
            title="Report cards"
            description="Generate and publish term reports for families."
            endpoint="/workspace/report-cards"
            columns={[
              { key: 'studentName', label: 'Student' },
              { key: 'termName', label: 'Term' },
              { key: 'averagePercentage', label: 'Average (%)' },
              { key: 'overallGrade', label: 'Grade' },
              { key: 'status', label: 'Status', format: 'status' },
            ]}
            fields={[
              { key: 'studentId', label: 'Student', source: '/workspace/students', required: true },
              { key: 'termId', label: 'Term', source: '/workspace/terms', required: true },
              { key: 'classTeacherComments', label: 'Teacher comments', type: 'textarea' },
              { key: 'principalComments', label: 'Principal comments', type: 'textarea' },
            ]}
            action={{ label: 'Publish', path: 'publish' }}
          />
        );
      if (task.resource === 'performance')
        return (
          <Resource
            title="Learning performance"
            description="Subject averages based on saved marks in your assigned classes."
            endpoint="/workspace/performance"
            columns={[
              { key: 'subjectName', label: 'Subject' },
              { key: 'average', label: 'Average (%)' },
              { key: 'assessments', label: 'Grades recorded' },
            ]}
          />
        );
      const config = schoolResources[task.resource!];
      if (!config) throw new Error('This workspace is not configured');
      if (task.readonly) {
        const { fields, action, editable, ...safe } = config;
        return <Resource {...safe} title={task.label} />;
      }
      return <Resource {...config} />;
    }
    case 'operations':
      return <Operations resource={task.resource!} />;
    case 'register':
      return <Register managedNavigation onDirtyChange={onDirtyChange} />;
    case 'gradebook':
      return <Register managedNavigation grades onDirtyChange={onDirtyChange} />;
    case 'learning':
      return <Learning />;
    case 'family':
      return <Family view={task.view as 'fees' | 'attendance' | 'grades'} />;
    case 'family-learning':
      return <FamilyLearning />;
    case 'student':
      return <Student view={task.view} />;
    case 'mis':
      return <Mis />;
    case 'classes':
      return <Classes />;
    case 'transport':
      return <Transport family={task.family} />;
    case 'planner':
      return <Planner />;
    case 'hrms':
      return <Hrms />;
    case 'finance':
      return <Finance />;
    case 'payment-settings':
      return <PaymentSettings />;
    case 'chat':
      return (
        <>
          <h2 className="text-xl font-semibold mb-4">{task.label}</h2>
          <Chat />
        </>
      );
    case 'messages':
      return <Messages />;
    case 'meetings':
      return <Meetings />;
    case 'whatsapp':
      return <Whatsapp />;
    case 'compliance':
      return <Compliance />;
    case 'teacher-ai':
      return <TeacherAi />;
    case 'student-ai':
      return <StudentAi />;
    case 'parent-ai':
      return <ParentAi />;
    case 'analytics':
      return <Analytics />;
    case 'risk':
      return <Risk />;
    case 'copilot':
      return (
        <Copilot portal={portal === 'parent' ? 'dashboard' : (portal as 'school' | 'teacher')} />
      );
    case 'check-in':
      return <CheckIn />;
    case 'preschool':
      return <Preschool family={task.family} />;
    case 'preschool-setup':
      return <PreschoolSetup />;
    case 'notifications':
      return <Notifications />;
    case 'public-admission':
      return <Admissions embedded track={task.view === 'track'} />;
  }
}
