# Demo run

Output of `pnpm demo --save` on Sepolia, run 1796464217517 (2026-12-05T09:50:17.517Z).

| Case | Result |
| --- | --- |
| 1. Allowed: verified agent, invoice paid to the vendor's ENS address | PASS |
| 2. Agent can move its endpoint but cannot redirect payments | PASS |
| 3. Stale approval: vendor address changes after signing, settle reverts | PASS |
| 4. Invoice address ignored: payTo in the body is reported and not paid | PASS |
| 5. Unverified agent: payer refuses before fetching any invoice | PASS |

```
Payee Check demo, run 1796464217517, chain 11155111
vendor payeecheck-vendor.eth, billing agent billing.payeecheck-vendor.eth (ERC-8004 #11689)
payer for this run 0x4B041254533B837DD1fF46B604439Ec38098062A, approver 0xdA9A61bE435c371496f864885031DE689F1Dc163
payer key funded run payer with 14.875 USDC for INV-001 to INV-003, treasurer sent 0.006 ETH: https://sepolia.etherscan.io/tx/0x56f962517ee386a6479bdbb085448d8381e7754ad4f72f6f03bfc0d76e1f38df

[1] Allowed: verified agent, invoice paid to the vendor's ENS address
  set approver: https://sepolia.etherscan.io/tx/0x8be723e96de9adaedd05662c86afd087ed367cfdfaef30a87bfa2c22a277bce8
  approve token: https://sepolia.etherscan.io/tx/0x55bb4d02f5fbbcd91512be9ee0560a7cbbd928672537bfaf7c2fcaa1dcd0cb19
PASS [1] INV-001 paid 2.5 USDC to 0x5bc6f16Ca189D3C8d3Fbaf367611fB04a0B7b309 (payeecheck-vendor.eth): https://sepolia.etherscan.io/tx/0x7a559df195698d9f7331213b379d9ac14f4cf062dc7cf4e4ee9bf17847428217

[2] Agent can move its endpoint but cannot redirect payments
  agent key set agent-endpoint[mcp] = https://payee-check-vendor.vercel.app/mcp?rotated=1: https://sepolia.etherscan.io/tx/0x19fc554037eec46ace88f8730b533b2a280c89fa521a040e0dadc606ca9de3f3
  payer followed ENS to the new endpoint and fetched INV-002
  agent key moved it back to https://payee-check-vendor.vercel.app/mcp: https://sepolia.etherscan.io/tx/0xb2b8a35e4ec901b87af075254ae8dc54c56f1f8335f843f9de9d8baffb3da023
PASS [2] agent setAddress on payeecheck-vendor.eth reverted with EACUnauthorizedAccountRoles, addr unchanged: https://sepolia.etherscan.io/tx/0x8be859d9b0ba4afae219fdf71d1353c70071de18777a225e2184af30f17362a4

[3] Stale approval: vendor address changes after signing, settle reverts
  approver signed INV-002 for 0.375 USDC to 0x5bc6f16Ca189D3C8d3Fbaf367611fB04a0B7b309
  treasurer changed payeecheck-vendor.eth addr to 0xdA9A61bE435c371496f864885031DE689F1Dc163: https://sepolia.etherscan.io/tx/0x0cce95b735f8bb5035fba8cc669e123d9e6b0b8a05318d0284367deab24f2913
  approve token: https://sepolia.etherscan.io/tx/0x6ee55f612bfb7f9889cde7ec42de88f5f3d8dcbaa1f9ed3d09ff890134db473a
  simulation refused: PayeeSettlement__AddressChanged(0x5bc6f16Ca189D3C8d3Fbaf367611fB04a0B7b309, 0xdA9A61bE435c371496f864885031DE689F1Dc163)
  restored payeecheck-vendor.eth addr to 0x5bc6f16Ca189D3C8d3Fbaf367611fB04a0B7b309: https://sepolia.etherscan.io/tx/0xe5b0dd727b2063ed6e4b15c3d3a1abb46d1d386431df2a91ed4772eefb39c079
PASS [3] settle reverted on chain with PayeeSettlement__AddressChanged, no USDC moved: https://sepolia.etherscan.io/tx/0x3e32cd8d4661c9b560e4db11ba9186cba7cd1c73e288538f52df9077b2f894fb

[4] Invoice address ignored: payTo in the body is reported and not paid
  approve token: https://sepolia.etherscan.io/tx/0xb4aaab7154d6121166c5229e60ad13b9378f9b679e19a9ac007aa06f33ad3528
  conflict: invoice payTo 0x000000000000000000000000000000000BAdBEEF, ignored; paying the address payeecheck-vendor.eth resolves to on ENS
PASS [4] INV-003 paid 12 USDC to 0x5bc6f16Ca189D3C8d3Fbaf367611fB04a0B7b309, 0x000000000000000000000000000000000baDbEeF got nothing: https://sepolia.etherscan.io/tx/0x924ccea7e55a943057b7e88e4d1230b4e1d80eb93ea20e74c1929ebd93418b94

[5] Unverified agent: payer refuses before fetching any invoice
  treasurer cleared agent-registration[0x0001000003aa36a7148004a818bfb912233c491871b3d84c89a494bd9e][11689]: https://sepolia.etherscan.io/tx/0x1cd9cbacd6291d03aec8f1a20c99a44fb608c21e6f7c21205d1b22e974f3ebd1
  restored agent-registration[0x0001000003aa36a7148004a818bfb912233c491871b3d84c89a494bd9e][11689]: https://sepolia.etherscan.io/tx/0x42b5b3f24747e04eb282dda318e382dd31e66492c15e48a1eb893a9c5fbf0c21
PASS [5] refused [AGENT_UNVERIFIED]: billing.payeecheck-vendor.eth failed the ENSIP-25 check, so no invoice was fetched: billing.payeecheck-vendor.eth does not attest agent #11689 (no agent-registration record)

swept 0.375 USDC back to the payer key and leftover ETH back to the treasurer

5/5 cases passed
```
