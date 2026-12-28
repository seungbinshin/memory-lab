// The pack and identity come from the server. Never accept either from a request body.
// One immutable, in-memory snapshot per process. Replace it on ACL or revision changes.
const skills = new Set(['width', 'stack', 'parallel', 'cell', 'row', 'timing', 'mixed']);
const statuses = new Set(['approved', 'pending', 'revoked', 'conflict']);
const id = value => typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,47}$/.test(value);
const label = (value, max) => typeof value === 'string' && value.length <= max &&
  value.trim().length > 0 && value.trim() === value && value.isWellFormed() &&
  !/[\p{Cc}\p{Cf}]/u.test(value);
const groupName = value => label(value, 128) && !value.includes('*');
const validKey = (skill, index) => skills.has(skill) && Number.isInteger(index) &&
  index >= 0 && index <= (skill === 'mixed' ? 0 : 6);

function check(condition) {
  if (!condition) throw new TypeError('INVALID_EVIDENCE_PACK');
}

function fields(record, names) {
  check(record && typeof record === 'object' && !Array.isArray(record) &&
    Object.keys(record).length === names.length && names.every(name => Object.hasOwn(record, name)));
}

function list(value, limit) {
  check(Array.isArray(value) && value.length > 0 && value.length <= limit);
  return value;
}

function utc(value) {
  check(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value));
  const ms = Date.parse(value);
  check(Number.isFinite(ms) && new Date(ms).toISOString() === value);
  return ms;
}

export function createEvidence(pack) {
  fields(pack, ['courseVersion', 'sources', 'bindings']);
  check(pack.courseVersion === '1.0');
  const sources = new Map();
  const bindings = new Map();
  const chunkIds = new Set();

  for (const source of list(pack.sources, 128)) {
    fields(source, ['id', 'title', 'revision', 'generation', 'status', 'validFrom',
      'validUntil', 'groups', 'chunks']);
    const { id: sourceId, title, revision, generation, status } = source;
    check(id(sourceId) && !sources.has(sourceId) && label(title, 160) && label(revision, 64) &&
      id(generation) && statuses.has(status));
    const start = utc(source.validFrom);
    const end = utc(source.validUntil);
    check(start < end);
    const groups = new Set(list(source.groups, 64));
    check(groups.size === source.groups.length && source.groups.every(groupName));
    const chunks = new Map();
    for (const chunk of list(source.chunks, 128)) {
      fields(chunk, ['id', 'locator', 'text']);
      const { id: chunkId, locator, text } = chunk;
      check(chunkIds.size < 512 && id(chunkId) && !chunkIds.has(chunkId) &&
        label(locator, 200) && label(text, 1200));
      chunkIds.add(chunkId);
      chunks.set(chunkId, { id: chunkId, text, title, revision, locator });
    }
    sources.set(sourceId, { status, generation, revision, groups, start, end, chunks });
  }

  for (const binding of list(pack.bindings, 43)) {
    fields(binding, ['skillId', 'itemIndex', 'generation', 'status', 'refs']);
    const { skillId, itemIndex, generation, status } = binding;
    check(validKey(skillId, itemIndex) && id(generation) && statuses.has(status));
    const key = skillId + '/' + itemIndex;
    check(!bindings.has(key));
    const seen = new Set();
    const refs = list(binding.refs, 3).map(ref => {
      fields(ref, ['sourceId', 'revision', 'chunkId']);
      check(id(ref.sourceId) && label(ref.revision, 64) && id(ref.chunkId) && !seen.has(ref.chunkId));
      seen.add(ref.chunkId);
      return { sourceId: ref.sourceId, revision: ref.revision, chunkId: ref.chunkId };
    });
    bindings.set(key, { generation, status, refs });
  }

  return function resolve(input) {
    const { skillId, itemIndex, principal, groups, now } = input ?? {};
    if (!validKey(skillId, itemIndex) || !label(principal, 256) || !Number.isSafeInteger(now) ||
        !Array.isArray(groups) || groups.length < 1 || groups.length > 256 ||
        !groups.every(groupName)) return [];
    const mapping = bindings.get(skillId + '/' + itemIndex);
    if (mapping?.status !== 'approved') return [];
    // Never select even a partial context until all required sources are authorized.
    for (const ref of mapping.refs) {
      const doc = sources.get(ref.sourceId);
      if (!doc || !groups.some(group => doc.groups.has(group)) || doc.status !== 'approved' ||
          doc.generation !== mapping.generation || ref.revision !== doc.revision ||
          now < doc.start || now >= doc.end || !doc.chunks.has(ref.chunkId)) return [];
    }
    return mapping.refs.map(ref => ({ ...sources.get(ref.sourceId).chunks.get(ref.chunkId) }));
  };
}
