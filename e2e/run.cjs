// npm run e2e                 semua skenario
// npm run e2e -- stage4       satu skenario
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { copyBackend, startStack } = require('./helper.cjs');

const STAGES = ['stage3', 'stage4', 'stage5'];

async function runStage(name, root, backendDir) {
  const { run, options } = require(`./${name}.cjs`);
  const dir = path.join(root, name);
  fs.mkdirSync(dir);
  const started = Date.now();
  const seconds = (since) => `${((Date.now() - since) / 1000).toFixed(1)}s`;
  console.log(`\n== ${name}`);
  let stack;
  try {
    stack = await startStack({ backendDir, dir, ...options });
    console.log(`  ready in ${seconds(started)}`);
    const step = async (title, action) => {
      const since = Date.now();
      try {
        await action();
      } catch (err) {
        err.message = `${title}: ${err.message}`;
        throw err;
      }
      console.log(`  ok  ${title} (${seconds(since)})`);
    };
    await run(stack, step, (text) => console.log(`      ${text}`));
    await step('no browser console errors', async () => {
      const problems = stack.users.flatMap((user) => user.problems.map((problem) => `${user.name}: ${problem}`));
      if (problems.length) throw new Error(`\n${problems.join('\n')}`);
    });
    console.log(`  PASS ${name} in ${seconds(started)}`);
    return true;
  } catch (err) {
    console.error(`  FAIL ${err.stack}`);
    for (const user of stack?.users ?? []) {
      const file = path.join(dir, `${user.name}.png`);
      await user.page.screenshot({ path: file, fullPage: true }).catch(() => {});
      console.error(`  ${user.name} at ${user.page.url()}: ${file}`);
      user.problems.forEach((problem) => console.error(`    ${problem}`));
    }
    return false;
  } finally {
    await stack?.stop();
  }
}

(async () => {
  const wanted = process.argv.slice(2);
  const unknown = wanted.filter((name) => !STAGES.includes(name));
  if (unknown.length) throw new Error(`Unknown stage: ${unknown.join(', ')}. Use ${STAGES.join(', ')}.`);
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rimba-e2e-')));
  let passed = true;
  try {
    const backendDir = copyBackend(root);
    for (const name of wanted.length ? wanted : STAGES) passed = (await runStage(name, root, backendDir)) && passed;
  } catch (err) {
    passed = false;
    throw err;
  } finally {
    if (passed) fs.rmSync(root, { recursive: true, force: true });
    else console.error(`\nLogs and screenshots: ${root}`);
  }
  process.exit(passed ? 0 : 1);
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});

for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(1)); // `exit` mematikan semua proses anak
