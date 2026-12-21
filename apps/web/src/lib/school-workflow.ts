import { navigationFor, type NavigationItem, type Portal } from './navigation';

export type WorkflowPortal = Exclude<Portal, 'admin'>;
export type WorkflowModule =
  | 'institution'
  | 'campus'
  | 'imports'
  | 'daily'
  | 'resource'
  | 'tabs'
  | 'academic-setup'
  | 'rollover'
  | 'operations'
  | 'register'
  | 'gradebook'
  | 'learning'
  | 'family'
  | 'family-learning'
  | 'student'
  | 'mis'
  | 'classes'
  | 'transport'
  | 'planner'
  | 'hrms'
  | 'finance'
  | 'payment-settings'
  | 'chat'
  | 'messages'
  | 'meetings'
  | 'whatsapp'
  | 'compliance'
  | 'teacher-ai'
  | 'student-ai'
  | 'parent-ai'
  | 'analytics'
  | 'risk'
  | 'copilot'
  | 'check-in'
  | 'preschool'
  | 'preschool-setup'
  | 'notifications'
  | 'public-admission';
export interface WorkflowTask {
  id: string;
  href: string;
  label: string;
  stage: number;
  module: WorkflowModule;
  resource?: string;
  view?: string;
  section?: string;
  family?: boolean;
  readonly?: boolean;
}
export interface WorkflowStage {
  label: string;
  description: string;
}
export const schoolWorkflowStages: WorkflowStage[] = [
  {
    label: 'Prepare the school',
    description: 'Prepare campuses, academic years, classes, staff and the school calendar.',
  },
  {
    label: 'Welcome & enrol',
    description: 'Receive applications, enrol students and connect their family accounts.',
  },
  {
    label: 'Connect services',
    description: 'Connect fees, accounting, payroll, library, inventory and school transport.',
  },
  {
    label: 'Run the school day',
    description: 'Run attendance, lessons, assignments, quizzes, examinations and grading.',
  },
  {
    label: 'Review & support',
    description: 'Review progress and coordinate with students, families and colleagues.',
  },
  {
    label: 'Close the year',
    description: 'Publish reports, prepare compliance records and review year-end promotion.',
  },
];
export function workflowStagesFor(portal: WorkflowPortal): WorkflowStage[] {
  if (portal === 'school') return schoolWorkflowStages;
  if (portal === 'teacher')
    return [
      {
        label: 'Prepare your day',
        description: 'Review your classes, timetable and staff duties.',
      },
      {
        label: 'Teach & record',
        description: 'Record attendance, set work, review submissions and enter marks.',
      },
      {
        label: 'Connect & support',
        description: 'Plan meetings, discuss progress and prepare teaching support.',
      },
      {
        label: 'Review progress',
        description: 'Review your class evidence, portfolios and school reports.',
      },
    ];
  if (portal === 'parent')
    return [
      {
        label: 'Follow the school day',
        description: 'Review attendance, transport and daily care for your linked children.',
      },
      {
        label: 'Support learning',
        description: 'Follow homework, published results and your child’s development.',
      },
      {
        label: 'Manage school services',
        description: 'Review fees, payments, school documents and applications.',
      },
      {
        label: 'Connect & review',
        description: 'Speak with teachers, plan meetings and review progress reports.',
      },
    ];
  return [
    {
      label: 'Prepare your day',
      description: 'Check your timetable, attendance and classroom check-in.',
    },
    {
      label: 'Learn & submit',
      description: 'Complete assignments and quizzes and use your class resources.',
    },
    {
      label: 'Review your progress',
      description: 'Review published results, report cards, portfolios and progress reports.',
    },
    {
      label: 'Stay connected',
      description: 'Review school notifications and your student profile.',
    },
  ];
}

function schoolStage(slug: string) {
  if (slug === 'imports') return 1;
  if (['procurement', 'mess'].includes(slug)) return 2;
  if (['visitors', 'health'].includes(slug)) return 3;
  if (slug === 'institution') return 0;
  if (['academics/promotion', 'compliance', 'report-cards'].includes(slug)) return 5;
  if (['academics', 'staff', 'setup', 'calendar'].includes(slug)) return 0;
  if (['admissions', 'apply', 'track', 'students', 'guardians'].includes(slug)) return 1;
  if (
    ['fees', 'fees/payment-settings', 'finance', 'hrms', 'library', 'inventory'].includes(slug) ||
    slug.startsWith('transport')
  )
    return 2;
  if (
    [
      'attendance',
      'smart-attendance',
      'grades',
      'learning',
      'quizzes',
      'examinations',
      'timetable',
      'timetable/preview',
      'substitution',
      'classes',
    ].includes(slug)
  )
    return 3;
  return 4;
}
function stageFor(portal: WorkflowPortal, slug: string, section?: string) {
  if (portal === 'school')
    return slug === 'preschool'
      ? section === 'reports'
        ? 4
        : section === 'copilot'
          ? 4
          : 3
      : schoolStage(slug);
  if (portal === 'teacher') {
    if (['classes', 'timetable', 'hrms', 'substitution'].includes(slug)) return 0;
    if (
      ['performance', 'reports', 'portfolio'].includes(slug) ||
      (slug === 'preschool' && ['progress', 'reports'].includes(section || ''))
    )
      return 3;
    if (
      ['attendance', 'smart-attendance', 'grades', 'learning', 'quizzes'].includes(slug) ||
      (slug === 'preschool' && ['daily', 'learning'].includes(section || ''))
    )
      return 1;
    return 2;
  }
  if (portal === 'parent') {
    if (
      ['attendance', 'absence', 'transport'].includes(slug) ||
      (slug === 'preschool' && ['daily', 'photos', 'cameras'].includes(section || ''))
    )
      return 0;
    if (['grades', 'lms', 'portfolio'].includes(slug) || slug === 'preschool') return 1;
    if (['fees', 'certificates', 'apply', 'track'].includes(slug)) return 2;
    return 3;
  }
  if (['timetable', 'attendance', 'check-in'].includes(slug)) return 0;
  if (['assignments', 'quizzes', 'materials', 'ai-buddy'].includes(slug)) return 1;
  if (['grades', 'report-cards', 'portfolio', 'reports'].includes(slug)) return 2;
  return 3;
}

export function workflowModuleFor(
  href: string,
  portal: WorkflowPortal
): Omit<WorkflowTask, 'id' | 'href' | 'label' | 'stage'> | null {
  const [path, query] = href.split('?');
  const slug = path === '/notifications' ? 'notifications' : path.split('/').slice(2).join('/');
  const family = portal === 'parent';
  if (slug === 'institution') return { module: 'institution', family };
  if (slug === 'imports') return { module: 'imports' };
  if (['visitors', 'health', 'procurement', 'alumni', 'mess'].includes(slug)) return { module: 'campus', section: slug, family };
  if (path.startsWith('/admissions/'))
    return { module: 'public-admission', view: path.endsWith('/track') ? 'track' : 'apply' };
  if (slug === 'preschool')
    return {
      module: 'preschool',
      family,
      section: new URLSearchParams(query).get('section') || 'daily',
    };
  if (slug === 'academics/promotion') return { module: 'rollover' };
  if (slug === 'fees/payment-settings') return { module: 'payment-settings' };
  if (slug === 'timetable/preview') return { module: 'planner' };
  if (slug === 'transport/setup') return { module: 'tabs', resource: 'transport' };
  if (slug === 'transport/assignments')
    return { module: 'operations', resource: 'travel-assignments' };
  if (slug === 'transport') return { module: 'transport', family };
  if (['students', 'staff', 'inventory', 'examinations', 'calendar'].includes(slug))
    return { module: 'resource', resource: slug === 'calendar' ? 'events' : slug };
  if (['guardians', 'library', 'support'].includes(slug)) return { module: 'tabs', resource: slug };
  if (slug === 'academics') return { module: 'academic-setup' };
  if (slug === 'fees')
    return family ? { module: 'family', view: 'fees' } : { module: 'tabs', resource: 'fees' };
  if (['attendance', 'grades'].includes(slug))
    return family
      ? { module: 'family', view: slug }
      : portal === 'student'
        ? { module: 'student', view: slug }
        : { module: slug === 'grades' ? 'gradebook' : 'register' };
  if (slug === 'report-cards')
    return portal === 'student'
      ? { module: 'student', view: slug }
      : { module: 'resource', resource: slug };
  if (
    [
      'admissions',
      'absences',
      'absence',
      'portfolio',
      'certificates',
      'quizzes',
      'substitution',
    ].includes(slug)
  )
    return {
      module: 'operations',
      resource: slug === 'substitution' ? 'substitutions' : slug === 'absence' ? 'absences' : slug,
    };
  if (['assignments', 'materials', 'profile'].includes(slug) && portal === 'student')
    return { module: 'student', view: slug };
  if (slug === 'timetable')
    return portal === 'student'
      ? { module: 'student', view: slug }
      : portal === 'teacher'
        ? { module: 'resource', resource: 'timetable', readonly: true }
        : { module: 'tabs', resource: 'timetable' };
  if (slug === 'performance') return { module: 'resource', resource: 'performance' };
  if (slug === 'learning') return { module: 'learning' };
  if (slug === 'lms') return { module: 'family-learning' };
  const modules: Record<string, WorkflowModule> = {
    reports: 'mis',
    classes: 'classes',
    hrms: 'hrms',
    finance: 'finance',
    chat: 'chat',
    messages: 'messages',
    ptm: 'meetings',
    whatsapp: 'whatsapp',
    compliance: 'compliance',
    'ai-studio': 'teacher-ai',
    'ai-buddy': 'student-ai',
    'ai-companion': 'parent-ai',
    analytics: 'analytics',
    'predictive-analytics': 'risk',
    copilot: 'copilot',
    'smart-attendance': 'check-in',
    'check-in': 'check-in',
    setup: 'preschool-setup',
    notifications: 'notifications',
  };
  return modules[slug] ? { module: modules[slug] } : null;
}
export function isWorkflowHome(href: string) {
  return (
    ['/school/dashboard', '/teacher/dashboard', '/dashboard', '/student/dashboard'].includes(
      href.split('?')[0]
    ) || href.endsWith('/flow')
  );
}
export function workflowTasksFor(portal: WorkflowPortal, role: string, programme = 'STANDARD') {
  const navigation = navigationFor(portal, role, programme).flatMap((group) => group.items);
  const tasks: WorkflowTask[] = [],
    unsupported: NavigationItem[] = [];
  const seen = new Set<string>();
  for (const item of navigation) {
    if (isWorkflowHome(item.href) || seen.has(item.href)) continue;
    seen.add(item.href);
    const workspaceModule = workflowModuleFor(item.href, portal);
    if (!workspaceModule) {
      unsupported.push(item);
      continue;
    }
    const slug = item.href.split('?')[0].split('/').slice(2).join('/');
    tasks.push({
      ...workspaceModule,
      id: item.href.replace(/^\//, '').replace(/[^a-z0-9-]/gi, '-'),
      href: item.href,
      label: item.label,
      stage: stageFor(portal, slug, workspaceModule.section),
    });
  }
  if (
    tasks.some((task) => task.module === 'register') &&
    tasks.some((task) => task.module === 'learning')
  )
    tasks.unshift({
      id: 'daily',
      href: '/' + portal + '/flow',
      label: 'Guided daily work',
      stage: portal === 'school' ? 3 : 1,
      module: 'daily',
    });
  const order = (task: WorkflowTask) => {
    if (['daily', 'academic-setup', 'mis'].includes(task.module)) return -10;
    if (portal === 'school') {
      if (task.stage === 1)
        return task.resource === 'admissions'
          ? 0
          : task.resource === 'students'
            ? 1
            : task.resource === 'guardians'
              ? 2
              : 3;
      if (task.stage === 2) return task.resource === 'fees' ? 0 : 1;
      if (task.stage === 5)
        return task.resource === 'report-cards' ? 0 : task.module === 'compliance' ? 1 : 2;
    }
    return 0;
  };
  tasks.sort((a, b) => a.stage - b.stage || order(a) - order(b));
  return { tasks, unsupported };
}
export function workflowTaskForLink(tasks: WorkflowTask[], href: string) {
  const [path, query] = href.split('?');
  const section = new URLSearchParams(query).get('section');
  return (
    tasks.find((task) => task.href === href) ||
    tasks.find(
      (task) =>
        task.href.split('?')[0] === path && (!task.section || task.section === (section || 'daily'))
    )
  );
}
