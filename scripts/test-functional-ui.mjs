import { spawn, execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const output = new URL(process.env.UI_REPORT_DIR || '../qa/functionality/', import.meta.url);
const baseUrl = process.env.UI_BASE_URL || 'http://localhost:3147';
if (process.env.UI_STATIC_BUILD_DIR && !/^\.next[-\w]*$/.test(process.env.UI_STATIC_BUILD_DIR))
  throw new Error('UI_STATIC_BUILD_DIR must name a local .next build directory');
await mkdir(output, { recursive: true });
const suites = [
  'ui-redesign', 'navigation-ui', 'single-sign-in', 'preschool-ui',
  'school-payments-ui', 'school-records-ui', 'chat-ui', 'meetings-ui', 'library-ui',
  'teacher-ai-ui', 'advanced-analytics-ui', 'predictive-analytics-ui',
  'modern-workspace-ui', 'api-proxy', 'durable-modules-ui',
  'school-payment-settings-ui', 'academic-rollover-ui', 'push-notifications-ui',
  'master-setup-ui', 'school-setup-ui', 'preschool-academics-ui',
  'workspace-access', 'school-flow-ui', 'workflow-hub-ui', 'institution-ui',
  'finance-ui', 'hrms-ui', 'compliance-ui', 'account-layout-ui',
  'multibrand-ui', 'public-design-ui', 'finance-flow-ui', 'hrms-flow-ui',
].filter(suite => !process.env.UI_SUITES || process.env.UI_SUITES.split(',').includes(suite));
if (process.env.UI_STATIC_BUILD_DIR && suites.includes('api-proxy'))
  throw new Error('api-proxy requires a running Next server. Select UI_SUITES explicitly when using static production fixtures.');
if (!suites.length || process.env.UI_SUITES?.split(',').some(suite => !suites.includes(suite)))
  throw new Error('UI_SUITES must select at least one known browser suite');
const results = [];
const startedAt = new Date().toISOString();
let revision = null;
let workingTreeDirty = null;
try {
  revision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  workingTreeDirty = !!execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim();
} catch {}
const save = async () => {
  await writeFile(new URL('results.json', output), JSON.stringify(results, null, 2));
  await writeFile(new URL('run.json', output), JSON.stringify({
    startedAt, updatedAt: new Date().toISOString(), revision, workingTreeDirty,
    baseUrl,
    staticProductionBuild: process.env.UI_STATIC_BUILD_DIR || null,
    evidence: 'Browser API fixtures; this run does not establish database persistence or provider delivery.',
    planned: suites, completed: results.length,
    status: results.length < suites.length ? 'running' : results.every(result => result.passed) ? 'passed' : 'failed',
  }, null, 2));
};
// Replace stale previous results before the first suite, and persist partial failures.
await save();
for (const suite of suites) {
  const start = Date.now();
  let log = '';
  const code = await new Promise(resolve => {
    const flowMode = suite === 'finance-flow-ui' || suite === 'hrms-flow-ui';
    const script = flowMode ? suite.replace('-flow-ui', '-ui') : suite;
    const preload = process.env.UI_STATIC_BUILD_DIR
      ? ['--require', fileURLToPath(new URL('static-web-preload.cjs', import.meta.url))] : [];
    const child = spawn(process.execPath, [...preload, fileURLToPath(new URL(`test-${script}.mjs`, import.meta.url))], {
      env: { ...process.env, UI_BASE_URL: baseUrl, UI_FLOW_MODE: flowMode ? '1' : '0' }, stdio: ['ignore', 'pipe', 'pipe'],
    });
    child.stdout.on('data', chunk => { log += chunk; });
    child.stderr.on('data', chunk => { log += chunk; });
    child.on('error', error => { log += error.stack; });
    child.on('close', code => resolve(code ?? 1));
  });
  await writeFile(new URL(`${suite}.log`, output), log);
  const result = { suite, passed: code === 0, seconds: Math.round((Date.now() - start) / 1000) };
  results.push(result);
  await save();
  console.log(`${result.passed ? 'PASS' : 'FAIL'} ${suite} (${result.seconds}s)`);
  if (code) console.error(log.slice(-4000));
}
console.log(`${results.filter(result => result.passed).length}/${results.length} browser suites passed.`);
if (results.some(result => !result.passed)) process.exitCode = 1;
