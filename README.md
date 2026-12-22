# Celo Build Registry

Open, PR-driven registry of official Celo ecosystem documentation sources and builder trap rules powering **[Celo Build MCP](https://celobuild.aigora.org)** (built by [Aigora](https://aigora.org) / [TrionLabs](https://trionlabs.dev)).

- **Connect via Aigora MCP (recommended, free, includes Celo Build docs + Aigora Celo agent tools):** `claude mcp add -t http -s user aigora https://mcp.aigora.org/mcp`
- **Connect Direct Celo Build MCP (standalone docs, zero login):** `claude mcp add -t http -s user celo-build https://celobuild.aigora.org/mcp`
- **Open benchmarks (48 unseen tasks, 4 models, blind judges):** https://celobuild.aigora.org/benchmarks (`89.1%` vs `25.5%` full task pass, `8.7x` faster lookup, `72%` lower Claude cost, `0` ungrounded hex addresses)
- **Live public usage & freshness stats:** https://celobuild.aigora.org/stats

---

## Eligibility & Celo Ecosystem Rules

To keep retrieval fast, accurate, and high-signal for Celo builders, every submission must meet these rules:

1. **Active in the Celo ecosystem:** Your protocol, SDK, wallet, oracle, payment rail, or infrastructure must be live on **Celo Mainnet (`42220`)** or **Celo Sepolia (`11142220`)**, or be official Celo developer tooling.
2. **Multi-chain protocols are welcome:** You do not need to be Celo-only. Multi-chain protocols with active Celo support (wallets, bridges, x402 rails, oracles, paymasters) should either scope `include_prefixes` / `required_paths` to Celo-relevant docs or add a `traps/<id>.json` rule flagging any non-Celo SDK defaults (such as default chain flags, Celo chain IDs `42220`/`11142220`, or Celo fee/x402 caveats).
3. **Official primary sources only:** Submissions must point to your official HTTPS docs domain (`llms.txt` / `llms-full.txt`) or official GitHub org repo (`github_tree` / `github_releases`) with clear public LLM distribution or open-source license rights.
4. **Custom `llms-full.txt` layouts:** If your docs publish `llms.txt` + `llms-full.txt` without Mintlify/frontmatter/`Source:` separators (for example Astro or Starlight `##` headings), register the public GitHub repo behind the docs as `github_tree`, or open an issue so the format can be added to Celo Build first.
5. **Human security review before merge:** Every PR is reviewed for official domain ownership, Celo ecosystem relevance, and prompt-injection safety before going live.

See [CONTRIBUTING.md](CONTRIBUTING.md) for format details and trap rule guidelines.

---

## Add Your Protocol in 5 Minutes

When your protocol is listed here, every developer using **Claude Code, Codex, Cursor, Windsurf, OpenCode, or Gemini CLI** with Celo Build MCP gets lossless, SHA-256-verified sections of your official docs and avoids outdated SDK or contract traps on the first try.

1. **Copy a template** from `examples/`:
   - `examples/llms-txt-publisher.json` if your docs publish `llms.txt` / `llms-full.txt` (fastest, cleanest).
   - `examples/github-tree-publisher.json` if your docs live in a public GitHub repo (`README.md`, `docs/`, `CHANGELOG.md`).
2. **Save it as `publishers/<your-id>.json`** (lowercase slug matching `"id"`).
3. *(Optional, high impact)* Add common breaking changes or AI-agent traps in `traps/<your-id>.json` (see `examples/trap-rule.json`).
4. **Validate locally and open a Pull Request:**
   ```bash
   npm run validate
   node scripts/validate.mjs --live --files publishers/<your-id>.json
   ```

Our GitHub Action automatically validates your schema, runs a live HTTPS reachability check on your official docs, and prints a check summary right on the PR. After merge, maintainers sync your manifest into Celo Build in the next corpus update (typically within 24-48 hours), indexing your pages directly from your official domain with SHA-256 revision hashing and daily drift checks.

---

## Currently Verified Publishers (12)

| Publisher ID | Protocol / Source | Format | Official Origin |
| --- | --- | --- | --- |
| `celo-docs` | Celo Docs | `mintlify` (`llms-full.txt`) | https://docs.celo.org |
| `minipay-docs` | MiniPay | `frontmatter` (`llms-full.txt`) | https://docs.minipay.xyz |
| `self-docs` | Self Protocol | `source_header` (`llms-full.txt`) | https://docs.self.xyz |
| `x402-docs` | x402 Payments | `mintlify` (`llms-full.txt`) | https://docs.x402.org |
| `mento-docs` | Mento Docs | `github_tree` | https://docs.mento.org |
| `mento-sdk` | Mento SDK | `github_tree` | https://github.com/mento-protocol/mento-sdk |
| `gooddollar-sdks` | GoodDollar SDKs | `github_tree` | https://github.com/GoodDollar/GoodSDKs |
| `composer-kit` | Composer Kit | `github_tree` | https://github.com/celo-org/composer-kit |
| `social-connect` | SocialConnect | `github_tree` | https://github.com/celo-org/social-connect |
| `divvi-docs` | Divvi Docs | `github_tree` | https://github.com/divvi-xyz/docs-v1 |
| `divvi-sdk` | Divvi SDK | `github_tree` | https://github.com/divvi-xyz/divvi-referral-sdk |
| `celo-releases` | Ecosystem Releases | `github_releases` | https://github.com/celo-org |

Active safety & lifecycle trap rules live in `traps/celo-core.json` and `traps/self-protocol.json`.

---

## What We Index vs What We Never Accept

**Accepted (high signal, official sources):**
- Official `llms.txt` and `llms-full.txt` endpoints over HTTPS
- Official public GitHub documentation repositories (`README.md`, `docs/`, `CHANGELOG.md`)
- Official GitHub Releases for SDKs and node clients (breaking changes & migrations)
- Curated breaking-change / trap rules (`traps/*.json`) backed by an official `evidence_url`

**Never accepted (safety & noise boundary):**
- Raw Markdown dumps or arbitrary code inside Pull Requests (content is always fetched directly from your verified domain or GitHub repo)
- Hardcoded `0x` contract addresses inside manifests or trap JSONs (contract addresses are verified from official publisher pages and protected by deprecated-network redaction)
- Uncurated Discord/Telegram threads, third-party blogs, or raw issue comment scraping

---

## Protocol README Badge & Install Snippet

Once your PR is merged, you can add a one-line AI coding-agent setup block to your docs or README:

```markdown
[![AI-Ready on Celo Build MCP](https://img.shields.io/badge/AI--Ready-Celo%20Build%20MCP-0F6B52?style=flat-square)](https://celobuild.aigora.org)
```

```bash
# Recommended: Aigora MCP (includes Celo Build docs + Aigora Celo agent tools, free, zero login)
claude mcp add -t http -s user aigora https://mcp.aigora.org/mcp
codex mcp add aigora --url https://mcp.aigora.org/mcp
# Or guided multi-client setup: npx -y @aigora/mcp@0.7.2 onboard

# Direct Celo Build MCP (standalone docs endpoint measured in benchmarks)
claude mcp add -t http -s user celo-build https://celobuild.aigora.org/mcp
codex mcp add celo-build --url https://celobuild.aigora.org/mcp
```

Building an agent service or x402 API on Celo? Explore **[Aigora MCP](https://aigora.org/mcp)** or run `npx -y @aigora/mcp@0.7.2 validate <url>` to verify and list your service in the **[Aigora](https://aigora.org)** Celo agent catalog.

## License

MIT. Each indexed documentation publisher retains full ownership and licensing of its own documentation.
