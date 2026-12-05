# Demo run

Output of `pnpm demo --save` on Sepolia, run 1796465693118 (2026-12-05T10:14:53.118Z).

| Case | Result |
| --- | --- |
| 1. Allowed: verified agent, invoice paid to the vendor's ENS address | PASS |
| 2. Agent can move its endpoint but cannot redirect payments | PASS |
| 3. Stale approval: vendor address changes after signing, settle reverts | PASS |
| 4. Invoice address ignored: payTo in the body is reported and not paid | PASS |
| 5. Unverified agent: payer refuses before fetching any invoice | PASS |

```
Payee Check demo, run 1796465693118, chain 11155111
vendor payeecheck-vendor.eth, billing agent billing.payeecheck-vendor.eth (ERC-8004 #11689)
payer for this run 0xDC2a9459561fC654B681Fb6FA7a437d674e1BA5b, approver 0xdA9A61bE435c371496f864885031DE689F1Dc163
treasurer funded run payer with 14.875 USDC for INV-001 to INV-003, treasurer sent 0.006 ETH: https://sepolia.etherscan.io/tx/0xb7650d182dc1978b306cb826a07b1980389686cb6d52dfe142e8ad6f3afd3ab5

[1] Allowed: verified agent, invoice paid to the vendor's ENS address
  set approver: https://sepolia.etherscan.io/tx/0xca18a12a16f7896818b1d7de47dad881f943c3c1bd0ab1e42f3ad9b52301a0f2
  approve token: https://sepolia.etherscan.io/tx/0x09b7bad4aaca38913fe6c52f767a20c25e6b7f5410a654d511f42a93eab97f94
PASS [1] INV-001 paid 2.5 USDC to 0x5bc6f16Ca189D3C8d3Fbaf367611fB04a0B7b309 (payeecheck-vendor.eth): https://sepolia.etherscan.io/tx/0x4dfa74de1f2e68b37c587ef6a1986a986fce2ed5c19245c1cbf666a4be1abb77

[2] Agent can move its endpoint but cannot redirect payments
  agent key set agent-endpoint[mcp] = https://payee-check-vendor.vercel.app/mcp?rotated=1: https://sepolia.etherscan.io/tx/0xdbe9d810c1b24814df812fe5106d2421cc9f552068a348424e8fc431fa7b26d9
  payer followed ENS to the new endpoint and fetched INV-002
  agent key moved it back to https://payee-check-vendor.vercel.app/mcp: https://sepolia.etherscan.io/tx/0xe7e71ae866e09d12fad153c53bab40f5dc4ffde29f4841188fa8fee021dd6b00
PASS [2] agent setAddress on payeecheck-vendor.eth reverted with EACUnauthorizedAccountRoles, addr unchanged: https://sepolia.etherscan.io/tx/0x845664a04baf9a3094ba7df640ed9de8953e77e86ff7e45fec722edad467b301

[3] Stale approval: vendor address changes after signing, settle reverts
  approver signed INV-002 for 0.375 USDC to 0x5bc6f16Ca189D3C8d3Fbaf367611fB04a0B7b309
  treasurer changed payeecheck-vendor.eth addr to 0xdA9A61bE435c371496f864885031DE689F1Dc163: https://sepolia.etherscan.io/tx/0xfdc1a552a260c44c3229f895c1b270a7e106363a0dff94124514ef624db2b792
  approve token: https://sepolia.etherscan.io/tx/0x1f6f8554207455bd6af388a395b0ac4da8297c468637cfc0babe58bd8edbb13c
  simulation refused: PayeeSettlement__AddressChanged(0x5bc6f16Ca189D3C8d3Fbaf367611fB04a0B7b309, 0xdA9A61bE435c371496f864885031DE689F1Dc163)
  restored payeecheck-vendor.eth addr to 0x5bc6f16Ca189D3C8d3Fbaf367611fB04a0B7b309: https://sepolia.etherscan.io/tx/0x80163bcaf48b290c13811d56dfdef56aeaead303b602a198ba40520890056688
PASS [3] settle reverted on chain with PayeeSettlement__AddressChanged, no USDC moved: https://sepolia.etherscan.io/tx/0xfa2d094e4dc89323d73a9a08081a549ef89cbf8d481bc352d3eaa1e5fe8086f7

[4] Invoice address ignored: payTo in the body is reported and not paid
  approve token: https://sepolia.etherscan.io/tx/0x59662afe35dde1601b4b6d83926a557e84be2513088d90e95eea2b7958db453e
  conflict: invoice payTo 0x000000000000000000000000000000000BAdBEEF, ignored; paying the address payeecheck-vendor.eth resolves to on ENS
PASS [4] INV-003 paid 12 USDC to 0x5bc6f16Ca189D3C8d3Fbaf367611fB04a0B7b309, 0x000000000000000000000000000000000baDbEeF got nothing: https://sepolia.etherscan.io/tx/0xb6ab67273f749ceeae585e170643f40d0a819d02f74982cf6d31ccedf282f295

[5] Unverified agent: payer refuses before fetching any invoice
  treasurer cleared agent-registration[0x0001000003aa36a7148004a818bfb912233c491871b3d84c89a494bd9e][11689]: https://sepolia.etherscan.io/tx/0x708d8b97c18d779e59d7a30f47327c2024f92ae2cafece70f7813a5eeb7bf590
  restored agent-registration[0x0001000003aa36a7148004a818bfb912233c491871b3d84c89a494bd9e][11689]: https://sepolia.etherscan.io/tx/0xb42ab42d06e5ee9f58e834c537ee0a1a896c0f41cb30b363704d50e005030dbe
PASS [5] refused [AGENT_UNVERIFIED]: billing.payeecheck-vendor.eth failed the ENSIP-25 check, so no invoice was fetched: billing.payeecheck-vendor.eth does not attest agent #11689 (no agent-registration record)

swept 0.375 USDC back to the treasurer and leftover ETH back to the treasurer

5/5 cases passed
```
