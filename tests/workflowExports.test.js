const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const directory = path.join(root, 'n8n-workflows');
const files = fs.readdirSync(directory).filter(file => file.endsWith('.json'));

test('Workflow numbers and names are unique and listed once in README', () => {
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  const numbers = new Set();
  const names = new Set();
  for (const file of files) {
    const { name } = JSON.parse(fs.readFileSync(path.join(directory, file), 'utf8'));
    assert.match(file, /^\d+-/);
    numbers.add(Number(file.split('-')[0]));
    names.add(name.trim().toLowerCase());
    assert.equal(readme.split(file).length, 2, file);
  }
  assert.equal(numbers.size, files.length);
  assert.equal(names.size, files.length);
});

test('Public workflow templates omit instance data and common token formats', () => {
  for (const file of files) {
    const raw = fs.readFileSync(path.join(directory, file), 'utf8');
    const workflow = JSON.parse(raw);
    assert.equal(workflow.active, false, file);
    for (const field of ['id', 'versionId', 'pinData', 'staticData']) {
      assert.ok(!(field in workflow), file);
    }
    // Report only the filename on failure so CI logs never echo the secret.
    for (const pattern of [
      /\d{6,}:[\w-]{25,}/,
      /AIza[\w-]{30,}|AKfy[\w-]{25,}/,
      /[?&]key=(?!YOUR_)[\w-]{18,}/i,
      /"(credentials|webhookId)"\s*:/,
    ]) {
      assert.ok(!pattern.test(raw), file);
    }
    for (const node of workflow.nodes) {
      if (node.parameters.jsCode) {
        new Function('return async function () {\n' + node.parameters.jsCode + '\n}');
      }
    }
  }
});
