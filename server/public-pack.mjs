// Use only with the bundled public course in explicit demo mode.
// Each excerpt repeats the teaching note. It is not independent source evidence.
export function demoPack(course) {
  const expected = new Set(['width', 'stack', 'parallel', 'cell', 'row', 'timing']);
  if (!Array.isArray(course?.skills) || course.skills.length !== expected.size ||
      !course.integrative) throw new TypeError('INVALID_DEMO_COURSE');
  const sources = [];
  const bindings = [];
  const revision = '1.0';
  const generation = 'generic';
  const sections = [...course.skills, {
    id: 'mixed', title: 'HBM과 DRAM 종합 문제', items: [course.integrative], sources: []
  }];
  for (const [position, skill] of sections.entries()) {
    if (!skill || (position < 6 && !expected.delete(skill.id)) ||
        !Array.isArray(skill.items) || skill.items.length !== (position < 6 ? 7 : 1) ||
        !skill.title || !Array.isArray(skill.sources)) throw new TypeError('INVALID_DEMO_COURSE');
    const sourceId = 'demo-' + skill.id;
    const chunks = skill.items.map((item, itemIndex) => {
      if (!item?.answer || typeof item.answer !== 'string') throw new TypeError('INVALID_DEMO_COURSE');
      const chunkId = sourceId + '-' + itemIndex;
      bindings.push({
        skillId: skill.id, itemIndex, generation, status: 'approved',
        refs: [{ sourceId, revision, chunkId }]
      });
      const references = skill.sources.length ? ' · 단원 참고 ID ' + skill.sources.join(', ') : '';
      return { id: chunkId, text: item.answer,
        locator: '문항 ' + skill.id + '/' + itemIndex + ' · 자체 해설' + references };
    });
    sources.push({
      id: sourceId, title: '연습용 해설 · ' + skill.title, revision, generation,
      status: 'approved', groups: ['pilot'], chunks,
      validFrom: '2026-01-01T00:00:00.000Z', validUntil: '2030-01-01T00:00:00.000Z'
    });
  }
  return { courseVersion: revision, sources, bindings };
}
