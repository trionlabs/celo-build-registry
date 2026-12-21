# Contributing to Celo Build Registry

Thank you for helping AI coding agents ship accurate Celo integrations on the first try.

## 1. Eligibility Checklist

Before opening a Pull Request, confirm:

- **Celo ecosystem fit:** Your protocol, SDK, wallet, oracle, or developer tool is live on **Celo Mainnet (`42220`)** or **Celo Sepolia (`11142220`)**, or is official Celo developer tooling.
- **Multi-chain protocols:** Multi-chain teams are welcome! If your docs cover multiple networks:
  - Scope `include_prefixes` or `required_paths` to your Celo-relevant pages when possible, OR
  - Add a short `traps/<your-id>.json` rule noting any non-Celo defaults (for example, if a CLI or SDK defaults to Ethereum or BNB unless `chain=celo` / `42220` is passed).
- **Official sources only:** Every URL must be `https://` on your official docs domain or official GitHub org repository. No third-party blogs, Discord scrapes, or raw Markdown dumps inside the PR.
- **No hardcoded contract addresses:** Never put raw `0x` 40-hex addresses inside `publishers/*.json` or `traps/*.json`. Contract addresses are read directly from your verified official pages under Celo Build's freshness and deprecated-network safety gates.

## 2. Picking the Right `format`

| Format | When to use | Required URL fields |
| --- | --- | --- |
| `mintlify` | Mintlify docs serving `llms.txt` + `llms-full.txt` | `index_url` + `full_url` |
| `frontmatter` | `llms-full.txt` with `--- url: ... ---` page dividers | `index_url` + `full_url` |
| `source_header` | `llms-full.txt` with `Source: https://...` headers | `index_url` + `full_url` |
| `github_tree` | Public GitHub repo (`README.md`, `docs/`, `CHANGELOG.md`) | `index_url` (GitHub tree API) + `repo` + `branch` |
| `github_releases` | Official versioned GitHub Releases | `index_url` + `repos[]` |

Custom `llms.txt` / `llms-full.txt` layouts (e.g. Astro/Starlight `##` sections) are not a format yet: use `github_tree` on the docs repo, or open an issue.

Copy a starter manifest from `examples/` into `publishers/<your-id>.json` (filename must match `"id"`).

## 3. Adding High-Signal Builder Traps (`traps/<your-id>.json`)

Breaking changes, renamed packages, and silent misconfigurations are where AI coding agents fail most. Adding 1 to 3 concise rules in `traps/<your-id>.json` (copy `examples/trap-rule.json`) attaches verified warnings whenever an agent searches related terms.

Every trap rule must cite an official HTTPS `evidence_url` and contain zero raw `0x` literals. Its `evidence_url` and `attach_url_prefixes` must point to a registered publisher (a page path, not the site root), `match_terms` holds 2 to 12 specific terms of 3+ characters (generic words like "celo" or "docs" are rejected), and `subject`, `summary` and `replacement` state facts without URLs or hidden characters.

## 4. Validate Locally

Requires Node.js 22+ (zero external npm dependencies):

```bash
npm run validate
node scripts/validate.mjs --live --files publishers/<your-id>.json
```

Note: For first-time GitHub contributors, the PR workflow runs once a maintainer approves the GitHub Actions run.

## 5. What Happens After Merge

1. Maintainers review official domain ownership, Celo relevance, and safety rules.
2. After merge, maintainers sync your manifest into Celo Build in the next corpus update (typically within 24-48 hours), fetching your docs directly from your official domain, chunking sections with SHA-256 revision hashes, and publishing them to **Celo Build MCP** (`https://celobuild.aigora.org/mcp`).
3. Your publisher appears live on https://celobuild.aigora.org/stats with synced page/section counts and served hit telemetry.
4. If you checked the optional **Aigora** catalog box in the PR template, we also coordinate listing your protocol or x402/MCP service on https://aigora.org.
