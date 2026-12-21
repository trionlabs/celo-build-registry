#!/usr/bin/env node
// Zero-dependency validator for Celo Build Registry manifests and trap rules.
// Usage:
//   node scripts/validate.mjs
//   node scripts/validate.mjs --live
//   node scripts/validate.mjs --live --files publishers/altana-docs.json
import { appendFileSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const HEX_ADDR_RE = /\b0x[0-9a-fA-F]{40}\b/;
const ID_RE = /^[a-z0-9][a-z0-9-]{1,31}$/;
const TRAP_ID_RE = /^[a-z0-9][a-z0-9-]{2,63}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

const VALID_FORMATS = new Set([
  'mintlify',
  'frontmatter',
  'source_header',
  'llms_links',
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

function parseArgs(argv) {
  let live = false;
  const files = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--live') live = true;
    else if (argv[i] === '--files') {
      for (let j = i + 1; j < argv.length && !argv[j].startsWith('--'); j++) {
        files.push(argv[j]);
        i = j;
      }
    }
  }
  return { live, files };
}

function validatePublisher(filePath, seenIds, errors) {
  const raw = readFileSync(filePath, 'utf8');
  const rel = filePath.replace(ROOT + '/', '');
  if (HEX_ADDR_RE.test(raw)) {
    errors.push(`${rel}: raw 0x contract addresses are forbidden in publisher manifests`);
  }
  let data;
  try {
    data = JSON.parse(raw);
  } catch (e) {
    errors.push(`${rel}: invalid JSON (${e.message})`);
    return null;
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    errors.push(`${rel}: root value must be a JSON object`);
    return null;
  }
  for (const k of Object.keys(data)) {
    if (!ALLOWED_PUB_KEYS.has(k)) errors.push(`${rel}: unknown field "${k}"`);
  }
  const expectedId = basename(filePath, '.json');
  if (typeof data.id !== 'string' || !ID_RE.test(data.id)) {
    errors.push(`${rel}: invalid id "${data.id}"`);
  } else if (data.id !== expectedId) {
    errors.push(`${rel}: id "${data.id}" must match filename "${expectedId}.json"`);
  } else if (seenIds.has(data.id)) {
    errors.push(`${rel}: duplicate publisher id "${data.id}"`);
  } else {
    seenIds.add(data.id);
  }

  for (const req of ['name', 'host', 'licence']) {
    if (typeof data[req] !== 'string' || data[req].trim().length < 2) {
      errors.push(`${rel}: missing or invalid "${req}"`);
    }
  }
  if (!DATE_RE.test(String(data.terms_read_on || ''))) {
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
  checkHttpsUrl(data.index_url, `${rel} index_url`, errors);
  if (data.full_url !== undefined) checkHttpsUrl(data.full_url, `${rel} full_url`, errors);

  if (data.format === 'github_tree') {
    if (!REPO_RE.test(String(data.repo || ''))) errors.push(`${rel}: github_tree requires repo "owner/name"`);
    if (typeof data.branch !== 'string' || !data.branch.trim()) errors.push(`${rel}: github_tree requires branch`);
  } else if (data.format === 'github_releases') {
    if (!Array.isArray(data.repos) || !data.repos.length || !data.repos.every(r => REPO_RE.test(String(r)))) {
      errors.push(`${rel}: github_releases requires non-empty repos[] of "owner/name"`);
    }
  } else if (['mintlify', 'frontmatter', 'source_header'].includes(data.format)) {
    if (!data.full_url) errors.push(`${rel}: format "${data.format}" requires full_url`);
  }

  return { rel, data };
}

function validateTraps(filePath, seenIds, errors) {
  const raw = readFileSync(filePath, 'utf8');
  const rel = filePath.replace(ROOT + '/', '');
  if (HEX_ADDR_RE.test(raw)) {
    errors.push(`${rel}: raw 0x contract addresses are forbidden in trap rules (link official docs instead)`);
  }
  let rules;
  try {
    rules = JSON.parse(raw);
  } catch (e) {
    errors.push(`${rel}: invalid JSON (${e.message})`);
    return 0;
  }
  if (!Array.isArray(rules) || rules.length === 0) {
    errors.push(`${rel}: must be a non-empty JSON array of trap rules`);
    return 0;
  }
  for (const [idx, r] of rules.entries()) {
    const loc = `${rel}[${idx}]`;
    if (!r || typeof r !== 'object' || Array.isArray(r)) {
      errors.push(`${loc}: rule must be an object`);
      continue;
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
    if (typeof r.subject !== 'string' || r.subject.length < 4 || r.subject.length > 140) {
      errors.push(`${loc}: subject must be 4..140 chars`);
    }
    if (typeof r.replacement !== 'string' || r.replacement.length < 2 || r.replacement.length > 260) {
      errors.push(`${loc}: replacement must be 2..260 chars`);
    }
    if (!DATE_RE.test(String(r.effective_date || ''))) {
      errors.push(`${loc}: effective_date must be YYYY-MM-DD`);
    }
    if (typeof r.summary !== 'string' || r.summary.length < 16 || r.summary.length > 450) {
      errors.push(`${loc}: summary must be 16..450 chars`);
    }
    checkHttpsUrl(r.evidence_url, `${loc} evidence_url`, errors);
    if (!Array.isArray(r.match_terms) || r.match_terms.length < 2 || !r.match_terms.every(t => typeof t === 'string' && t.trim().length >= 2)) {
      errors.push(`${loc}: match_terms must contain at least 2 strings`);
    }
    if (!Array.isArray(r.attach_url_prefixes) || r.attach_url_prefixes.length < 1) {
      errors.push(`${loc}: attach_url_prefixes must contain at least 1 https:// prefix`);
    } else {
      for (const p of r.attach_url_prefixes) checkHttpsUrl(p, `${loc} attach_url_prefixes`, errors);
    }
  }
  return rules.length;
}

async function probeUrl(urlStr) {
  const headers = { 'user-agent': 'celo-build-registry-validator/1.0' };
  const u = new URL(urlStr);
  if (u.hostname === 'api.github.com' && process.env.GITHUB_TOKEN) {
    headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    headers.accept = 'application/vnd.github+json';
  }
  const res = await fetch(urlStr, {
    method: 'GET',
    headers,
    redirect: 'follow',
    signal: AbortSignal.timeout(15000),
  });
  const finalUrl = new URL(res.url);
  if (finalUrl.protocol !== 'https:' || isPrivateHost(finalUrl.hostname)) {
    throw new Error(`unsafe redirect to ${res.url}`);
  }
  if (res.status !== 200) {
    throw new Error(`HTTP ${res.status}`);
  }
  const buf = await res.arrayBuffer();
  const bytes = buf.byteLength;
  if (bytes < 100) throw new Error(`response too small (${bytes} bytes)`);
  if (bytes > 25_000_000) throw new Error(`response exceeds 25 MB (${bytes} bytes)`);
  return { status: res.status, bytes, finalUrl: res.url };
}

async function main() {
  const { live, files } = parseArgs(process.argv.slice(2));
  const errors = [];
  const seenPubIds = new Set();
  const seenTrapIds = new Set();

  const pubDir = join(ROOT, 'publishers');
  const trapDir = join(ROOT, 'traps');
  const pubFiles = readdirSync(pubDir).filter(f => f.endsWith('.json')).sort().map(f => join(pubDir, f));
  const trapFiles = readdirSync(trapDir).filter(f => f.endsWith('.json')).sort().map(f => join(trapDir, f));

  const publishers = [];
  for (const f of pubFiles) {
    const parsed = validatePublisher(f, seenPubIds, errors);
    if (parsed) publishers.push(parsed);
  }
  let trapCount = 0;
  for (const f of trapFiles) {
    trapCount += validateTraps(f, seenTrapIds, errors);
  }

  const summaryLines = [
    `Validated ${publishers.length} publisher manifests and ${trapCount} trap rules.`,
  ];

  if (live && errors.length === 0) {
    const targetSet = files.length ? new Set(files.map(f => f.replace(/^\.\//, ''))) : null;
    const toProbe = targetSet ? publishers.filter(p => targetSet.has(p.rel)) : publishers;
    for (const p of toProbe) {
      const urls = [p.data.index_url, ...(p.data.full_url ? [p.data.full_url] : [])];
      for (const u of urls) {
        try {
          const info = await probeUrl(u);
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
  console.log(`Validation PASS: ${publishers.length} publishers, ${trapCount} trap rules (0 errors).`);
}

main().catch(err => {
  console.error('Validator error:', err.message);
  process.exit(1);
});
