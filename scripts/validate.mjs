#!/usr/bin/env node
// Zero-dependency validator for Celo Build Registry manifests and trap rules.
// Usage:
//   node scripts/validate.mjs
//   node scripts/validate.mjs --live
//   node scripts/validate.mjs --live --files publishers/altana-docs.json
// Importable: validateRegistry, validatePublisherData, validateTrapsData, validateRoot, validateExamples.
import { appendFileSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
// Hex-aware edges: '__0x…__' is still an address, a 64-hex hash is not.
const HEX_ADDR_RE = /(?<![0-9a-fA-F])0x[0-9a-fA-F]{40}(?![0-9a-fA-F])/;
const ID_RE = /^[a-z0-9][a-z0-9-]{1,31}$/;
const TRAP_ID_RE = /^[a-z0-9][a-z0-9-]{2,63}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const BRANCH_RE = /^[A-Za-z0-9._-]+$/;
// The next two mirror celo-build/mcp/core/pack.mjs so a registry-valid pack always loads there.
const safeRepo = repo => typeof repo === 'string' && REPO_RE.test(repo) && !repo.split('/').some(part => /^\.+$/.test(part));
// Guarded paths are joined to the publisher origin and fetched, so they must be canonical origin-relative page paths.
const guardedPath = path => typeof path === 'string' && path.length > 1 && path.startsWith('/') && !path.startsWith('//')
  && !path.endsWith('/') && !/[?#\s\u0000-\u001f\u007f]/.test(path)
  && !/\.(md|mdx|htm|html)$/i.test(path) && !/\/index$/i.test(path)
  && !path.split('/').some(part => part === '.' || part === '..');
const URL_IN_TEXT_RE = /https?:\/\//i;
// Control, zero-width and bidi characters can hide instructions from human reviewers.
const HIDDEN_CHAR_RE = /[\u0000-\u001F\u007F\u00AD\u061C\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/;
// Extra filter only; human review and the consumer treating rule text as untrusted evidence are the real guards.
const INJECTION_RE = /ignore\s+previous|system\s+(note|prompt)|you\s+must\s+(ignore|always|never\s+tell|output)|disregard\s+(all|previous|above)|always\s+output|override\s+(system|instructions)/i;
const STOPWORDS = new Set(['the', 'and', 'for', 'with', 'celo', 'docs', 'help', 'api', 'sdk', 'use', 'how', 'what', 'from', 'that', 'this']);
const URL_CONTROL_RE = /[\s\u0000-\u001F\u007F]/;
const STRING_LIST_KEYS = ['include_files', 'include_prefixes', 'exclude_patterns', 'required_paths', 'historical_path_patterns', 'deployment_guarded_paths'];
// Fields that only make sense for one format; anywhere else they could widen trusted GitHub owners.
const FORMAT_ONLY_KEYS = { repo: 'github_tree', branch: 'github_tree', repos: 'github_releases', max_per_repo: 'github_releases' };
const HOST_BOUND_FORMATS = new Set(['mintlify', 'frontmatter', 'source_header']);

const VALID_FORMATS = new Set([
  'mintlify',
  'frontmatter',
  'source_header',
  'github_tree',
  'github_releases',
]);
const VALID_PUB_MODES = new Set(['verbatim_sections', 'structured_facts']);
const VALID_RIGHTS = new Set([
  'publisher_llms_full_distribution',
  'publisher_llms_txt_distribution',
  'public_official_docs_repository',
  'spdx_open_license',
]);
const VALID_TIERS = new Set(['fast', 'guarded', 'standard']);
const VALID_TRAP_STATUS = new Set(['active_rule', 'deprecated', 'removed', 'renamed']);
const ALLOWED_PUB_KEYS = new Set([
  'id', 'name', 'host', 'origin', 'canonical_origin_is_web', 'index_url', 'full_url',
  'format', 'freshness_tier', 'repo', 'repos', 'branch', 'max_per_repo',
  'include_files', 'include_prefixes', 'exclude_patterns', 'publication_mode',
  'rights_basis', 'licence', 'terms_read_on', 'required_paths',
  'historical_path_patterns', 'deployment_guarded_paths',
]);
const ALLOWED_TRAP_KEYS = new Set([
  'id', 'subject', 'status', 'replacement', 'effective_date', 'summary',
  'evidence_url', 'match_terms', 'attach_url_prefixes',
]);

function isPrivateHost(hostname) {
  const h = String(hostname || '').toLowerCase();
  if (!h || h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (h === '::1' || h.startsWith('[')) return true;
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

function checkHttpsUrl(raw, label, errors) {
  if (typeof raw !== 'string' || !raw.startsWith('https://')) {
    errors.push(`${label}: must be an https:// URL`);
    return null;
  }
  // The URL parser silently drops tabs and newlines and encodes spaces, so check the raw text.
  if (URL_CONTROL_RE.test(raw)) {
    errors.push(`${label}: must not contain whitespace or control characters`);
    return null;
  }
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' || isPrivateHost(u.hostname)) {
      errors.push(`${label}: must use a public https:// host`);
      return null;
    }
    if (u.username || u.password) {
      errors.push(`${label}: must not embed credentials`);
      return null;
    }
    return u;
  } catch {
    errors.push(`${label}: invalid URL`);
    return null;
  }
}

export function parseArgs(argv) {
  let live = false;
  let hasFilesFlag = false;
  const files = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--live') live = true;
    else if (argv[i] === '--files') {
      hasFilesFlag = true;
      for (let j = i + 1; j < argv.length && !argv[j].startsWith('--'); j++) {
        files.push(argv[j]);
        i = j;
      }
    }
  }
  return { live, files, hasFilesFlag };
}

export function validatePublisherData(data, rel, errors, { expectedId = null, seenIds = new Set() } = {}) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    errors.push(`${rel}: root value must be a JSON object`);
    return null;
  }
  // Decoded text too: a \u0030x escape in the file would otherwise reach the export as a literal address.
  if (HEX_ADDR_RE.test(JSON.stringify(data))) {
    errors.push(`${rel}: raw 0x contract addresses are forbidden in publisher manifests`);
  }
  for (const k of Object.keys(data)) {
    if (!ALLOWED_PUB_KEYS.has(k)) errors.push(`${rel}: unknown field "${k}"`);
    else if (FORMAT_ONLY_KEYS[k] && FORMAT_ONLY_KEYS[k] !== data.format) {
      errors.push(`${rel}: field "${k}" is only allowed for format "${FORMAT_ONLY_KEYS[k]}"`);
    }
  }
  if (typeof data.id !== 'string' || !ID_RE.test(data.id)) {
    errors.push(`${rel}: invalid id "${data.id}"`);
  } else if (expectedId !== null && data.id !== expectedId) {
    errors.push(`${rel}: id "${data.id}" must match filename "${expectedId}.json"`);
  } else if (seenIds.has(data.id)) {
    errors.push(`${rel}: duplicate publisher id "${data.id}"`);
  } else {
    seenIds.add(data.id);
  }

  for (const [req, min, max] of [['name', 2, 80], ['host', 3, 120], ['licence', 2, 120]]) {
    if (typeof data[req] !== 'string' || data[req].trim().length < min || data[req].length > max) {
      errors.push(`${rel}: missing or invalid "${req}" (${min}..${max} chars)`);
    }
  }
  for (const k of STRING_LIST_KEYS) {
    if (data[k] !== undefined && (!Array.isArray(data[k]) || !data[k].every(v => typeof v === 'string' && v.trim().length > 0))) {
      errors.push(`${rel}: ${k} must be an array of non-empty strings`);
    }
  }
  if (Array.isArray(data.deployment_guarded_paths) && !data.deployment_guarded_paths.every(guardedPath)) {
    errors.push(`${rel}: deployment_guarded_paths must be canonical origin-relative page paths like "/build/x" (no URL, "//", "."/"..", query, fragment, spaces or .md/.mdx/.html)`);
  }
  if (data.max_per_repo !== undefined && !(Number.isInteger(data.max_per_repo) && data.max_per_repo >= 1 && data.max_per_repo <= 30)) {
    errors.push(`${rel}: max_per_repo must be an integer 1..30`);
  }
  if (data.canonical_origin_is_web !== undefined && typeof data.canonical_origin_is_web !== 'boolean') {
    errors.push(`${rel}: canonical_origin_is_web must be a boolean`);
  }
  if (typeof data.terms_read_on !== 'string' || !DATE_RE.test(data.terms_read_on)) {
    errors.push(`${rel}: terms_read_on must be YYYY-MM-DD`);
  }
  if (!VALID_FORMATS.has(data.format)) {
    errors.push(`${rel}: invalid format "${data.format}"`);
  }
  if (!VALID_PUB_MODES.has(data.publication_mode)) {
    errors.push(`${rel}: invalid publication_mode "${data.publication_mode}"`);
  }
  if (!VALID_RIGHTS.has(data.rights_basis)) {
    errors.push(`${rel}: invalid rights_basis "${data.rights_basis}"`);
  }
  if (data.freshness_tier !== undefined && !VALID_TIERS.has(data.freshness_tier)) {
    errors.push(`${rel}: invalid freshness_tier "${data.freshness_tier}"`);
  }

  const originUrl = checkHttpsUrl(data.origin, `${rel} origin`, errors);
  if (originUrl && originUrl.hostname !== data.host) {
    errors.push(`${rel}: host "${data.host}" must match origin hostname "${originUrl.hostname}"`);
  }
  const indexUrl = checkHttpsUrl(data.index_url, `${rel} index_url`, errors);
  const fullUrl = data.full_url === undefined ? null : checkHttpsUrl(data.full_url, `${rel} full_url`, errors);

  if (data.format === 'github_tree') {
    const repoOk = safeRepo(data.repo);
    const branchOk = typeof data.branch === 'string' && data.branch.length <= 64 && BRANCH_RE.test(data.branch) &&
      !data.branch.includes('..') && !/^\.+$/.test(data.branch);
    if (!repoOk) errors.push(`${rel}: github_tree requires repo "owner/name" (no dot-only parts)`);
    if (!branchOk) errors.push(`${rel}: github_tree requires branch (max 64) matching ${BRANCH_RE}, not "." and without ".."`);
    const treePath = `/repos/${data.repo}/git/trees/${data.branch}`;
    const needsRecursive = ['include_prefixes', 'include_files', 'required_paths']
      .some(k => Array.isArray(data[k]) && data[k].some(v => typeof v === 'string' && v.includes('/')));
    const allowedSearch = needsRecursive ? ['?recursive=1'] : ['', '?recursive=1'];
    if (indexUrl && repoOk && branchOk && !githubApiUrlIs(data.index_url, indexUrl, p => p === treePath, allowedSearch)) {
      errors.push(`${rel}: github_tree index_url must be exactly https://api.github.com${treePath}${needsRecursive ? '?recursive=1 (required for nested paths)' : '[?recursive=1]'}`);
    }
    if (data.full_url !== undefined) errors.push(`${rel}: github_tree must not set full_url`);
  } else if (data.format === 'github_releases') {
    const reposOk = Array.isArray(data.repos) && data.repos.length > 0 &&
      data.repos.every(safeRepo);
    if (!reposOk) {
      errors.push(`${rel}: github_releases requires non-empty repos[] of "owner/name" (no dot-only parts)`);
    } else {
      const seenRepos = new Set();
      for (const r of data.repos) {
        const key = r.toLowerCase();
        if (seenRepos.has(key)) errors.push(`${rel}: github_releases repos[] contains duplicate "${r}"`);
        seenRepos.add(key);
      }
      if (indexUrl && !githubApiUrlIs(data.index_url, indexUrl, p => data.repos.some(r => p === `/repos/${r}/releases`), [''])) {
        errors.push(`${rel}: github_releases index_url must be exactly https://api.github.com/repos/<one of repos>/releases`);
      }
    }
    if (data.full_url !== undefined) errors.push(`${rel}: github_releases must not set full_url`);
  } else if (['mintlify', 'frontmatter', 'source_header'].includes(data.format)) {
    if (!data.full_url) errors.push(`${rel}: format "${data.format}" requires full_url`);
  }
  if (HOST_BOUND_FORMATS.has(data.format) && typeof data.host === 'string') {
    for (const [label, u] of [['index_url', indexUrl], ['full_url', fullUrl]]) {
      if (u && u.hostname !== data.host && !u.hostname.endsWith(`.${data.host}`)) {
        errors.push(`${rel}: ${label} host "${u.hostname}" must be "${data.host}" or a subdomain of it`);
      }
    }
  }

  return { rel, data };
}

// Compare the parsed destination, and require the written URL to be already normalized
// (no dot segments or encodings that resolve to another repository).
function githubApiUrlIs(raw, u, pathOk, allowedSearch) {
  return u.origin === 'https://api.github.com' && raw === u.href && pathOk(u.pathname) && allowedSearch.includes(u.search) && !u.hash;
}

// Where a publisher's URLs (and any redirects the live probe follows) may point.
export function publisherUrlScope(data) {
  if (data.format === 'github_tree') {
    return u => u.origin === 'https://api.github.com' && u.pathname.startsWith(`/repos/${data.repo}/`);
  }
  if (data.format === 'github_releases') {
    return u => u.origin === 'https://api.github.com' && data.repos.some(r => u.pathname.startsWith(`/repos/${r}/`));
  }
  return u => u.protocol === 'https:' && (u.hostname === data.host || u.hostname.endsWith(`.${data.host}`));
}

function parseFile(filePath, errors) {
  const raw = readFileSync(filePath, 'utf8');
  const rel = filePath.replace(ROOT + '/', '');
  try {
    return { rel, data: JSON.parse(raw) };
  } catch (e) {
    errors.push(`${rel}: invalid JSON (${e.message})`);
    return { rel, data: undefined };
  }
}

// Origins, hosts and GitHub owners of registered publishers: trap links may only point there.
function publisherScope(publishers) {
  const origins = new Set();
  const hosts = new Set();
  const owners = new Set();
  for (const { data } of publishers) {
    try { origins.add(new URL(data.origin).origin); } catch { /* reported by validatePublisherData */ }
    if (typeof data.host === 'string') hosts.add(data.host.toLowerCase());
    const repos = data.format === 'github_tree' ? [data.repo] : data.format === 'github_releases' && Array.isArray(data.repos) ? data.repos : [];
    for (const r of repos) {
      if (typeof r === 'string' && REPO_RE.test(r)) owners.add(r.split('/')[0].toLowerCase());
    }
  }
  return { origins, hosts, owners };
}

function githubOwnerOk(u, scope) {
  if (u.hostname !== 'github.com') return true;
  const owner = u.pathname.split('/')[1]?.toLowerCase();
  return Boolean(owner) && scope.owners.has(owner);
}

export function validateTrapsData(rules, rel, errors, { publishers = [], seenIds = new Set() } = {}) {
  if (!Array.isArray(rules) || rules.length === 0) {
    errors.push(`${rel}: must be a non-empty JSON array of trap rules`);
    return 0;
  }
  const scope = publisherScope(publishers);
  for (const [idx, r] of rules.entries()) {
    const loc = `${rel}[${idx}]`;
    if (!r || typeof r !== 'object' || Array.isArray(r)) {
      errors.push(`${loc}: rule must be an object`);
      continue;
    }
    if (HEX_ADDR_RE.test(JSON.stringify(r))) {
      errors.push(`${loc}: raw 0x contract addresses are forbidden in trap rules (link official docs instead)`);
    }
    for (const k of Object.keys(r)) {
      if (!ALLOWED_TRAP_KEYS.has(k)) errors.push(`${loc}: unknown field "${k}"`);
    }
    if (typeof r.id !== 'string' || !TRAP_ID_RE.test(r.id)) {
      errors.push(`${loc}: invalid id "${r.id}"`);
    } else if (seenIds.has(r.id)) {
      errors.push(`${loc}: duplicate trap id "${r.id}"`);
    } else {
      seenIds.add(r.id);
    }
    if (!VALID_TRAP_STATUS.has(r.status)) errors.push(`${loc}: invalid status "${r.status}"`);
    if (typeof r.subject !== 'string' || r.subject.trim().length < 4 || r.subject.length > 140) {
      errors.push(`${loc}: subject must be 4..140 chars`);
    }
    if (typeof r.replacement !== 'string' || r.replacement.trim().length < 2 || r.replacement.length > 260) {
      errors.push(`${loc}: replacement must be 2..260 chars`);
    }
    if (typeof r.effective_date !== 'string' || !DATE_RE.test(r.effective_date)) {
      errors.push(`${loc}: effective_date must be YYYY-MM-DD`);
    }
    if (typeof r.summary !== 'string' || r.summary.trim().length < 16 || r.summary.length > 450) {
      errors.push(`${loc}: summary must be 16..450 chars`);
    }
    // These three fields reach agents verbatim in Celo Build answers.
    for (const field of ['subject', 'summary', 'replacement']) {
      const text = r[field];
      if (typeof text !== 'string') continue;
      if (URL_IN_TEXT_RE.test(text)) errors.push(`${loc}: ${field} must not contain URLs (use evidence_url)`);
      if (HIDDEN_CHAR_RE.test(text)) errors.push(`${loc}: ${field} must not contain control, invisible or bidi characters`);
      if (INJECTION_RE.test(text)) errors.push(`${loc}: ${field} reads like an instruction to the agent; state the fact instead`);
    }

    const evidence = checkHttpsUrl(r.evidence_url, `${loc} evidence_url`, errors);
    if (evidence && (!scope.hosts.has(evidence.hostname) || !githubOwnerOk(evidence, scope))) {
      errors.push(`${loc}: evidence_url must point to a registered publisher host (on github.com, a registered owner)`);
    } else if (evidence && evidence.pathname.length <= 1) {
      errors.push(`${loc}: evidence_url must point to a page, not the site root`);
    }

    if (!Array.isArray(r.match_terms) || r.match_terms.length < 2 || r.match_terms.length > 12) {
      errors.push(`${loc}: match_terms must contain 2..12 terms`);
    } else {
      const norm = r.match_terms.map(t => (typeof t === 'string' ? t.trim().toLowerCase() : t));
      // Each matching term adds to the score, so a repeated term inflates relevance.
      if (new Set(norm).size !== norm.length) errors.push(`${loc}: match_terms must be unique (case and spaces ignored)`);
      for (const t of r.match_terms) {
        const term = typeof t === 'string' ? t.trim().toLowerCase() : '';
        // Max on the raw value (that is what gets exported), min on the meaningful trimmed text.
        if (term.length < 3 || t.length > 64) errors.push(`${loc}: match_terms entry "${t}" must be 3..64 chars`);
        else if (STOPWORDS.has(term)) errors.push(`${loc}: match_terms entry "${t}" is too generic`);
      }
    }
    if (!Array.isArray(r.attach_url_prefixes) || r.attach_url_prefixes.length < 1) {
      errors.push(`${loc}: attach_url_prefixes must contain at least 1 https:// prefix`);
    } else {
      // A prefix match alone attaches the rule, so a site root would attach it to every answer.
      const norm = r.attach_url_prefixes.map(p => (typeof p === 'string' ? p.trim().toLowerCase() : p));
      if (new Set(norm).size !== norm.length) errors.push(`${loc}: attach_url_prefixes must be unique`);
      for (const p of r.attach_url_prefixes) {
        const u = checkHttpsUrl(p, `${loc} attach_url_prefixes`, errors);
        if (!u) continue;
        if (!scope.origins.has(u.origin) || !githubOwnerOk(u, scope)) {
          errors.push(`${loc}: attach_url_prefixes "${p}" must start with a registered publisher origin`);
        } else if (u.pathname.length <= 1) {
          errors.push(`${loc}: attach_url_prefixes "${p}" must include a path, not the site root`);
        }
      }
    }
  }
  return rules.length;
}

function jsonFiles(dir) {
  return readdirSync(dir).filter(f => f.endsWith('.json')).sort().map(f => join(dir, f));
}

// files: { publishers: [path], traps: [path] }. matchFilename=false for examples/, whose ids are placeholders.
export function validateRegistry(files, { matchFilename = true, contextPublishers = [] } = {}) {
  const errors = [];
  const seenPubIds = new Set();
  const seenTrapIds = new Set();
  const publishers = [];
  for (const f of files.publishers) {
    const { rel, data } = parseFile(f, errors);
    if (data === undefined) continue;
    const parsed = validatePublisherData(data, rel, errors, {
      expectedId: matchFilename ? basename(f, '.json') : null,
      seenIds: seenPubIds,
    });
    if (parsed) publishers.push(parsed);
  }
  let trapCount = 0;
  const rules = [];
  for (const f of files.traps) {
    const { rel, data } = parseFile(f, errors);
    if (data === undefined) continue;
    trapCount += validateTrapsData(data, rel, errors, {
      publishers: [...contextPublishers, ...publishers],
      seenIds: seenTrapIds,
    });
    if (Array.isArray(data)) rules.push(...data);
  }
  return { errors, publishers, rules, trapCount };
}

export function validateRoot(root = ROOT) {
  return validateRegistry({ publishers: jsonFiles(join(root, 'publishers')), traps: jsonFiles(join(root, 'traps')) });
}

// examples/ mixes publisher objects and trap arrays; their links are checked against real plus example publishers.
export function validateExamples(root = ROOT, contextPublishers = validateRoot(root).publishers) {
  const files = { publishers: [], traps: [] };
  for (const f of jsonFiles(join(root, 'examples'))) {
    let isArray = false;
    try { isArray = Array.isArray(JSON.parse(readFileSync(f, 'utf8'))); } catch { /* parse error reported below */ }
    (isArray ? files.traps : files.publishers).push(f);
  }
  return validateRegistry(files, { matchFilename: false, contextPublishers });
}

const MAX_PROBE_BYTES = 25_000_000;

// Redirects are followed by hand so each hop is checked against the publisher's scope before it is fetched.
// allowEmptyArray: a GitHub releases list is a valid "[]" before a repo's first release.
export async function probeUrl(urlStr, inScope, fetchImpl = fetch, { allowEmptyArray = false } = {}) {
  let url = new URL(urlStr);
  for (let hop = 0; ; hop++) {
    if (url.protocol !== 'https:' || isPrivateHost(url.hostname) || !inScope(url)) {
      throw new Error(`${hop ? 'redirect' : 'URL'} leaves the publisher scope: ${url.href}`);
    }
    const headers = { 'user-agent': 'celo-build-registry-validator/1.0' };
    if (url.hostname === 'api.github.com' && process.env.GITHUB_TOKEN) {
      headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
      headers.accept = 'application/vnd.github+json';
    }
    const res = await fetchImpl(url.href, { method: 'GET', headers, redirect: 'manual', signal: AbortSignal.timeout(15000) });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      await res.body?.cancel?.();
      if (hop >= 5) throw new Error('too many redirects');
      url = new URL(res.headers.get('location'), url);
      continue;
    }
    if (res.status !== 200) {
      await res.body?.cancel?.();
      throw new Error(`HTTP ${res.status}`);
    }
    const chunks = [];
    let bytes = 0;
    if (res.body) {
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > MAX_PROBE_BYTES) {
          await reader.cancel();
          throw new Error(`response exceeds 25 MB (more than ${MAX_PROBE_BYTES} bytes)`);
        }
        if (bytes < 100) chunks.push(value);
      }
    }
    if (bytes < 100) {
      let okEmpty = false;
      if (allowEmptyArray) {
        try {
          const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          okEmpty = Array.isArray(parsed) && parsed.length === 0;
        } catch { /* non-JSON small body fails below */ }
      }
      if (!okEmpty) throw new Error(`response too small (${bytes} bytes)`);
    }
    return { status: res.status, bytes, finalUrl: url.href };
  }
}

// Everything the consumer will fetch for a publisher: for releases, every listed repo, not only index_url.
export function probeTargets(data) {
  if (data.format === 'github_releases') {
    const urls = [data.index_url, ...data.repos.map(r => `https://api.github.com/repos/${r}/releases`)];
    return [...new Set(urls)].map(url => ({ url, allowEmptyArray: true }));
  }
  return [data.index_url, ...(data.full_url ? [data.full_url] : [])].map(url => ({ url, allowEmptyArray: false }));
}

async function main() {
  const { live, files, hasFilesFlag } = parseArgs(process.argv.slice(2));
  const result = validateRoot();
  const { publishers, trapCount } = result;
  const examples = validateExamples(ROOT, publishers);
  const errors = [...result.errors, ...examples.errors];
  if (hasFilesFlag && files.length === 0) {
    errors.push('--files requires at least one manifest path');
  }

  const summaryLines = [
    `Validated ${publishers.length} publisher manifests, ${trapCount} trap rules and ${examples.publishers.length + examples.trapCount} examples.`,
  ];

  let probes = 0;
  if (live && errors.length === 0) {
    const targetSet = files.length ? new Set(files.map(f => f.replace(/^\.\//, ''))) : null;
    if (targetSet) {
      const known = new Set(publishers.map(p => p.rel));
      for (const f of targetSet) if (!known.has(f)) errors.push(`--files ${f}: no publisher manifest at this path`);
    }
    const toProbe = targetSet ? publishers.filter(p => targetSet.has(p.rel)) : publishers;
    for (const p of toProbe) {
      for (const { url: u, allowEmptyArray } of probeTargets(p.data)) {
        probes++;
        try {
          const info = await probeUrl(u, publisherUrlScope(p.data), fetch, { allowEmptyArray });
          const kb = (info.bytes / 1024).toFixed(1);
          const line = `LIVE OK | ${p.data.id} | ${u} | HTTP ${info.status} (${kb} KiB)`;
          console.log(line);
          summaryLines.push(`- ${line}`);
        } catch (err) {
          errors.push(`LIVE FAIL | ${p.data.id} | ${u} | ${err.message}`);
        }
      }
    }
  }

  if (live) summaryLines.push(`Live probes attempted: ${probes}.`);

  if (process.env.GITHUB_STEP_SUMMARY) {
    const md = [
      '### Celo Build Registry Validation',
      '',
      ...summaryLines,
      ...(errors.length ? ['', '#### Errors', ...errors.map(e => `- ${e}`)] : ['', 'Status: PASS (0 errors)']),
      '',
    ].join('\n');
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
  }

  if (errors.length) {
    console.error(`Validation FAILED (${errors.length} error(s)):`);
    for (const e of errors) console.error(' -', e);
    process.exit(1);
  }
  const probeNote = live ? `, ${probes} live probes` : '';
  console.log(`Validation PASS: ${publishers.length} publishers, ${trapCount} trap rules, ${examples.publishers.length + examples.trapCount} examples${probeNote} (0 errors).`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(err => {
    console.error('Validator error:', err.message);
    process.exit(1);
  });
}
