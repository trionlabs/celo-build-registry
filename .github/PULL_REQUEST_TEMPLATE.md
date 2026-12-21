## Add / Update Celo Ecosystem Docs

- **Protocol / SDK name:**
- **Official docs URL:**
- **Manifest file added or updated:** `publishers/<id>.json`
- **Optional builder trap rules added:** `traps/<id>.json` (leave blank if none)

### Verification Checklist
- [ ] All URLs point to our official domain or official GitHub repository over `https://`
- [ ] Public LLM distribution (`llms.txt` / `llms-full.txt`) or open documentation license is confirmed
- [ ] No raw `0x` contract addresses are hardcoded inside the manifest or trap rules
- [ ] `npm run validate` passes locally (CI will also live-probe changed publisher URLs automatically)

### Optional Ecosystem Growth Tie-Ins
- [ ] Also feature our protocol / MCP / x402 service in the **Aigora** Celo catalog (https://aigora.org) (optional service URL: )
- [ ] We plan to add the **AI-Ready on Celo Build MCP** badge to our docs or README after merge
