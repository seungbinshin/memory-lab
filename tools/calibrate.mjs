import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {IDS, VERSION, itemOf, validateCourse} from '../src/engine.mjs';
import {loadPack} from '../server/pack.mjs';
import {createJudge} from '../server/judge.mjs';

const labels = ['correct', 'partial', 'incorrect'];
const targets = [...IDS, 'mixed'];
const read = name => JSON.parse(readFileSync(new URL('../' + name, import.meta.url), 'utf8'));
const check = ok => { if (!ok) throw new Error('CALIBRATION_REFUSED'); };
const counts = keys => Object.fromEntries(keys.map(k => [k, 0]));

export function casesFor(course, fixture) {
  check(fixture?.courseVersion === VERSION && Array.isArray(fixture.groups));
  const seen = new Set(), covered = new Set(), rows = [];
  for (const {skillId:id, itemIndex:i, question, answers} of fixture.groups) {
    check(targets.includes(id) && Number.isInteger(i) && i >= 0 && i <= (id === 'mixed' ? 0 : 6));
    check(!seen.has(id + '/' + i));
    seen.add(id + '/' + i);
    covered.add(id);
    const item = itemOf(course, {id, i});
    check(item.q === question && Array.isArray(answers) && answers.length === 3);
    const kinds = new Set(), texts = new Set();
    for (const {expected, matched, text} of answers) {
      check(typeof text === 'string' && text.trim() && text.length <= 4000 && !texts.has(text.trim()));
      check(Array.isArray(matched) && matched.every((n,j) => Number.isInteger(n)
        && n >= 0 && n < item.criteria.length && (j === 0 || n > matched[j - 1])));
      const derived = !matched.length ? 'incorrect' : matched.length === item.criteria.length ? 'correct' : 'partial';
      check(derived === expected && !kinds.has(expected));
      kinds.add(expected);
      texts.add(text.trim());
      rows.push({key:{id,i}, item, answer:text, expected, matched});
    }
  }
  check(covered.size === targets.length);
  return rows;
}

export function summarize(outcomes) {
  const matrix = Object.fromEntries(labels.map(k => [k, counts([...labels,'unknown','error'])]));
  let falsePass = 0, unknown = 0, errors = 0, exactMatches = 0;
  for (const {row, predicted, matched} of outcomes) {
    check(labels.includes(row.expected) && Object.hasOwn(matrix[row.expected], predicted));
    matrix[row.expected][predicted]++;
    if (predicted === 'correct' && row.expected !== 'correct') falsePass++;
    if (predicted === 'unknown') unknown++;
    if (predicted === 'error') errors++;
    if (predicted === row.expected && JSON.stringify(matched) === JSON.stringify(row.matched)) exactMatches++;
  }
  return {mode:'live', samples:outcomes.length, matrix, falsePass, unknown, errors, exactMatches};
}

async function run(args) {
  check(args.length === 0 || (args.length === 1 && args[0] === '--live'));
  const course = validateCourse(read('data/courses.json'));
  const rows = casesFor(course, read('examples/calibration.json'));
  if (!args.length) {
    const expected = counts(labels);
    rows.forEach(row => expected[row.expected]++);
    return {mode:'dry', samples:rows.length, expected, evaluated:0};
  }

  check(process.env.LAB_MODE === 'llm' && process.env.LAB_COURSE === undefined);
  const access = loadPack(process.env, course);
  check(!access.missing(Date.now()).length);
  const judge = createJudge();
  const outcomes = [];
  for (const row of rows) {
    const evidence = access.refs(row.key, Date.now());
    check(evidence.length);
    try {
      // Never send expected labels, previous results or skill map to the grader.
      const {verdict, matched} = await judge({
        skillId:row.key.id, item:row.item, question:row.item.q, answer:row.answer, evidence
      });
      outcomes.push({row, predicted:verdict, matched});
    } catch {
      outcomes.push({row, predicted:'error'});
    }
    check(access.refs(row.key, Date.now()).length);
  }
  return summarize(outcomes);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = await run(process.argv.slice(2));
    console.log(JSON.stringify(result));
    if (result.errors || result.unknown || result.falsePass) process.exitCode = 1;
  } catch {
    console.error('CALIBRATION_REFUSED');
    process.exitCode = 2;
  }
}
