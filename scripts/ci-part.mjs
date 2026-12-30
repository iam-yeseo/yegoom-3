// Runs one part of the tests, so that CI can run all parts at the same time:
//   node scripts/ci-part.mjs unit 1/4
//   node scripts/ci-part.mjs e2e 1/8
// Every test belongs to exactly one part. A new test needs no change here: the
// last unit part takes whatever the others do not name, and a browser spec
// without a measured time is placed by its number of tests.
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';

// tests/integration.test.ts is more than half of the unit time, and Vitest runs
// one file on one core. Its describe blocks are split by name, about 3 minutes each.
const INTEGRATION = 'tests/integration.test.ts';
const BLOCKS = [
  ['server shop economy', 'slot machine', 'nickname tags', 'launch gift event', 'server claw machine'],
  ['self-service password', 'server catchmind rounds', 'admin console', 'server attendance', '23:50 daily close', 'free-plan request budgets', 'notifications', 'launch profile'],
].map(names => `^Worker and D1 integration (${names.join('|')})`);
const UNIT = [
  ['--exclude', INTEGRATION],
  ...BLOCKS.map(block => [INTEGRATION, '-t', block]),
  [INTEGRATION, '-t', `^(?!${BLOCKS.map(block => block.slice(1)).join('|')})`],
];

// Seconds a spec takes on a GitHub runner, for those far from the average test.
// Only the balance depends on these: a wrong number makes one part slower.
const SECONDS = {
  'escape-season': 240, 'escape-server': 140, app: 125, 'mystery-season3': 120, 'mystery-season': 120, mystery: 115,
  'escape-basement': 95, 'escape-clearing': 95, 'myroom-photo-sync': 120, 'myroom-photo-late': 90, 'myroom-photo-visibility': 100, 'myroom-photo-open-dialog': 80, 'doll-collection': 130, 'myroom-dolls': 270, freethrow: 80, yacht: 75, 'claw-pr5': 70, 'launch-b': 55, subway: 55,
  'attendance-catchmind': 55, 'stalled-refresh': 55, 'catchmind-play-window': 45, 'password-change': 45, 'myroom-launch': 45, 'myroom-sound': 50, 'mystery-server': 40,
  'stock-closing-news': 30, 'yacht-single': 30, 'shop-close-receipt': 30, 'vault-server': 25, 'quiz-server': 25, 'drawing-performance': 20,
};
const SECONDS_PER_TEST = 5;
function specs(total) {
  const parts = Array.from({ length: total }, () => ({ seconds: 0, files: [] }));
  readdirSync('tests/e2e').filter(file => file.endsWith('.spec.ts')).map(file => {
    const tests = readFileSync(`tests/e2e/${file}`, 'utf8').match(/^\s*test\(/gm)?.length ?? 1;
    return { file, seconds: SECONDS[file.replace('.spec.ts', '')] ?? tests * SECONDS_PER_TEST };
  }).sort((a, b) => b.seconds - a.seconds || a.file.localeCompare(b.file)).forEach(({ file, seconds }) => {
    const lightest = parts.reduce((least, part) => part.seconds < least.seconds ? part : least);
    lightest.seconds += seconds;
    lightest.files.push(`tests/e2e/${file}`);
  });
  return parts.map(part => part.files.sort());
}

const [kind, position = ''] = process.argv.slice(2);
const [part, total] = position.split('/').map(Number);
const parts = kind === 'unit' ? UNIT : kind === 'e2e' && total > 0 ? specs(total) : [];
if (!parts[part - 1]?.length || parts.length !== total) throw new Error(`No such part: ${kind} ${position}`);
const args = kind === 'unit' ? ['vitest', 'run', ...parts[part - 1]] : ['playwright', 'test', '--reporter=list', ...parts[part - 1]];
console.log(`npx ${args.join(' ')}`);
if (!process.argv.includes('--list')) process.exit(spawnSync('npx', args, { stdio: 'inherit' }).status ?? 1);
