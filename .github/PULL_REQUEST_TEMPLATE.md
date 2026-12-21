## Add / Update Celo Ecosystem Docs

- **Protocol / SDK name:**
- **Celo network status:** Live on Celo Mainnet (42220) / Celo Sepolia (11142220) / Celo developer tooling
- **Single-chain or multi-chain:** (If multi-chain, note any non-Celo default flags or Celo-specific docs paths)
- **Official docs URL:**
- **Manifest file added or updated:** `publishers/<id>.json`
- **Optional builder trap rules added:** `traps/<id>.json` (leave blank if none)

### Verification Checklist
- [ ] Protocol/SDK is actively supported on Celo Mainnet (`42220`) or Celo Sepolia (`11142220`)
- [ ] All URLs point to our official domain or official GitHub repository over `https://`
- [ ] Public LLM distribution (`llms.txt` / `llms-full.txt`) or open documentation license is confirmed
- [ ] No raw `0x` contract addresses are hardcoded inside the manifest or trap rules
- [ ] `npm run validate` passes locally (CI will also live-probe changed publisher URLs automatically)

### Optional Ecosystem Growth Tie-Ins
- [ ] Also feature our protocol / MCP / x402 service in the **Aigora** Celo catalog (https://aigora.org) (optional service URL: )
- [ ] We plan to add the **AI-Ready on Celo Build MCP** badge to our docs or README after merge
