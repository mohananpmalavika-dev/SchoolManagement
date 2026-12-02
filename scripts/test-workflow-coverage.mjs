import assert from 'node:assert/strict';
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';
import ts from 'typescript';
const root = fileURLToPath(new URL('../', import.meta.url)),
  modules = new Map();
function sourceModule(filename) {
  if (modules.has(filename)) return modules.get(filename);
  const exports = {};
  modules.set(filename, exports);
  const nativeRequire = createRequire(filename);
  const require = (name) =>
    name.startsWith('.')
      ? sourceModule(resolve(dirname(filename), name + '.ts'))
      : nativeRequire(name);
  const code = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Script(code, { filename }).runInNewContext({ exports, require, URLSearchParams });
  return exports;
}
const { navigationFor, canAccessWorkspacePage } = sourceModule(
  resolve(root, 'apps/web/src/lib/navigation.ts')
);
const { workflowTasksFor, workflowTaskForLink, isWorkflowHome } = sourceModule(
  resolve(root, 'apps/web/src/lib/school-workflow.ts')
);
const { schoolRoles, teacherRoles } = sourceModule(resolve(root, 'apps/web/src/lib/session.ts'));
const evidence = [];
let checks = 0;
for (const [portal, roles] of [
  ['school', schoolRoles],
  ['teacher', teacherRoles],
  ['parent', ['PARENT']],
  ['student', ['STUDENT']],
]) {
  for (const role of roles)
    for (const programme of ['STANDARD', 'PRESCHOOL', 'COMBINED']) {
      const { tasks, unsupported } = workflowTasksFor(portal, role, programme);
      const destinations = navigationFor(portal, role, programme).flatMap((group) =>
        group.items.map((item) => item.href)
      );
      assert.equal(
        new Set(destinations).size,
        destinations.length,
        `${role}/${programme}: duplicate navigation destinations`
      );
      assert.equal(
        unsupported.length,
        0,
        `${role}/${programme}: unsupported ${unsupported.map((task) => task.href)}`
      );
      assert.equal(new Set(tasks.map((task) => task.id)).size, tasks.length);
      assert(tasks.length > 0);
      for (const item of navigationFor(portal, role, programme).flatMap((group) => group.items)) {
        if (isWorkflowHome(item.href)) continue;
        const task = workflowTaskForLink(tasks, item.href);
        assert(task, `${role}/${programme}: missing ${item.href}`);
        assert(canAccessWorkspacePage(portal, role, item.href.split('?')[0]));
        assert(
          existsSync(
            resolve(root, 'apps/web/src/app', item.href.split('?')[0].slice(1), 'page.tsx')
          ),
          item.href
        );
        checks += 3;
      }
      if (programme === 'PRESCHOOL') assert(!tasks.some((task) => task.module === 'daily'));
      if (portal === 'parent' || portal === 'student')
        assert(
          !tasks.some((task) =>
            ['finance', 'hrms', 'gradebook', 'register', 'rollover', 'compliance'].includes(
              task.module
            )
          )
        );
      evidence.push({
        portal,
        role,
        programme,
        tasks: tasks.map((task) => ({
          id: task.id,
          label: task.label,
          href: task.href,
          module: task.module,
          stage: task.stage,
        })),
      });
      checks += 3;
    }
}
const parent = workflowTasksFor('parent', 'PARENT', 'COMBINED').tasks;
assert.equal(workflowTaskForLink(parent, '/school/finance'), undefined);
assert.equal(workflowTaskForLink(parent, '/dashboard/preschool?section=reports'), undefined);
assert.equal(
  workflowTaskForLink(parent, '/dashboard/preschool?section=progress')?.section,
  'progress'
);
const teacherLearning = readFileSync(
  resolve(root, 'apps/web/src/app/teacher/learning/page.tsx'),
  'utf8'
);
assert(teacherLearning.includes('LearningManagement'));
assert(!/LMSStore|HomeworkTeacherManager|QuizTeacherManager/.test(teacherLearning));
const renderer = readFileSync(resolve(root, 'apps/web/src/components/WorkflowTask.tsx'), 'utf8');
for (const task of evidence.flatMap((row) => row.tasks))
  assert(renderer.includes(`case '${task.module}'`), `Missing renderer for ${task.module}`);
mkdirSync(resolve(root, 'qa/workflow-coverage'), { recursive: true });
writeFileSync(
  resolve(root, 'qa/workflow-coverage/matrix.json'),
  JSON.stringify({ checks, evidence }, null, 2)
);
console.log(
  JSON.stringify(
    {
      passed: checks,
      roleProgrammeCombinations: evidence.length,
      uniqueWorkspaces: new Set(evidence.flatMap((row) => row.tasks.map((task) => task.href))).size,
    },
    null,
    2
  )
);
