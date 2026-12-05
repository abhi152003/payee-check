# Demo run

Output of `pnpm demo --save` on Sepolia, run 1796460179718 (2026-12-05T08:42:59.718Z).

| Case | Result |
| --- | --- |
| 1. Allowed: verified agent, invoice paid to the vendor's ENS address | PASS |
| 2. Agent can move its endpoint but cannot redirect payments | PASS |
| 3. Stale approval: vendor address changes after signing, settle reverts | PASS |
| 4. Invoice address ignored: payTo in the body is reported and not paid | PASS |
| 5. Unverified agent: payer refuses before fetching any invoice | PASS |

```
Payee Check demo, run 1796460179718, chain 11155111
vendor payeecheck-vendor.eth, billing agent billing.payeecheck-vendor.eth (ERC-8004 #11689)
payer for this run 0x6A0Db3288eb500FcA1DC28C59D6Cab839769E2Cf, approver 0xdA9A61bE435c371496f864885031DE689F1Dc163
funded run payer with 14.875 USDC for INV-001 to INV-003 and 0.006 ETH: https://sepolia.etherscan.io/tx/0x3f2eca10016e7e2e4e3d593d3352614c852818ff5602ea169f98cb8d7dd9ef20

[1] Allowed: verified agent, invoice paid to the vendor's ENS address
  set approver: https://sepolia.etherscan.io/tx/0x2d9af9f620e44d210ee5e48bea5a10d8ee0081d25ae1945089710aa17048329e
  approve token: https://sepolia.etherscan.io/tx/0x3ed13fe0d55eb47fb25cf6f5408e849990c83f26a797cd750d36792d9212ac55
PASS [1] INV-001 paid 2.5 USDC to 0x5bc6f16Ca189D3C8d3Fbaf367611fB04a0B7b309 (payeecheck-vendor.eth): https://sepolia.etherscan.io/tx/0xf6bf23b9e1104ee9c0c8c1613d778e372b4238307f99a488d9f5c4f95bc88732

[2] Agent can move its endpoint but cannot redirect payments
  agent key set agent-endpoint[mcp] = http://127.0.0.1:3402/mcp: https://sepolia.etherscan.io/tx/0xcf6b4e5110ee868520499b562d33330aa210f48b36dca407113e837bc7a13062
  payer followed ENS to the new endpoint and fetched INV-002
  agent key moved it back to http://localhost:3402/mcp: https://sepolia.etherscan.io/tx/0xc63b497e960313563b02d66462b9dd38da6be9ec01edd2da3773f123eb94fe61
PASS [2] agent setAddress on payeecheck-vendor.eth reverted with EACUnauthorizedAccountRoles, addr unchanged: https://sepolia.etherscan.io/tx/0x984dcdd433e54755789292e8f16907df0ac46bafba2dcd270da5451424c9ddb2

[3] Stale approval: vendor address changes after signing, settle reverts
  approver signed INV-002 for 0.375 USDC to 0x5bc6f16Ca189D3C8d3Fbaf367611fB04a0B7b309
  treasurer changed payeecheck-vendor.eth addr to 0xdA9A61bE435c371496f864885031DE689F1Dc163: https://sepolia.etherscan.io/tx/0x893fbbe2f328ad35fbfaa4d81680301ba370a2eafc1bc4309cec8705e3c4d95c
  approve token: https://sepolia.etherscan.io/tx/0x15ea3f8a72aedb484f81ae98356d191191e90371a5a0ccd4ff80e87b8e7c40f5
  simulation refused: PayeeSettlement__AddressChanged(0x5bc6f16Ca189D3C8d3Fbaf367611fB04a0B7b309, 0xdA9A61bE435c371496f864885031DE689F1Dc163)
  restored payeecheck-vendor.eth addr to 0x5bc6f16Ca189D3C8d3Fbaf367611fB04a0B7b309: https://sepolia.etherscan.io/tx/0x965cde6ba6de958b5ef728ffe7e7e68cb5f18bd1c0ee5868c308915e1c72ff50
PASS [3] settle reverted on chain with PayeeSettlement__AddressChanged, no USDC moved: https://sepolia.etherscan.io/tx/0x7bac9063615ebd88a33b2f25848fe655a50f35d62c007a5ff8a4ab0a31f78e7a

[4] Invoice address ignored: payTo in the body is reported and not paid
  approve token: https://sepolia.etherscan.io/tx/0x32211eff3b2f89d9cdef5299f902f71cb9b2f3b04c24ea3f85bc113b15c6b886
  conflict: invoice payTo 0x000000000000000000000000000000000BAdBEEF, ignored; paying the address payeecheck-vendor.eth resolves to on ENS
PASS [4] INV-003 paid 12 USDC to 0x5bc6f16Ca189D3C8d3Fbaf367611fB04a0B7b309, 0x000000000000000000000000000000000baDbEeF got nothing: https://sepolia.etherscan.io/tx/0x68c840ee8bc48c7ba61d0d6ba3fb0c1ff04d444084bee190b36362da00f2926b

[5] Unverified agent: payer refuses before fetching any invoice
  treasurer cleared agent-registration[0x0001000003aa36a7148004a818bfb912233c491871b3d84c89a494bd9e][11689]: https://sepolia.etherscan.io/tx/0x6bd2c5906808d1edc04962490d691ad7ee56e3e023a4644d7734ec9bd10b3bc4
  restored agent-registration[0x0001000003aa36a7148004a818bfb912233c491871b3d84c89a494bd9e][11689]: https://sepolia.etherscan.io/tx/0x6ec54f12aa9c71777c4b9a071ab3108497f98a590eb9e7cd1b66cd62b1775648
PASS [5] refused [AGENT_UNVERIFIED]: billing.payeecheck-vendor.eth failed the ENSIP-25 check, so no invoice was fetched: billing.payeecheck-vendor.eth does not attest agent #11689 (no agent-registration record)

swept 0.375 USDC and leftover ETH back to the treasurer

5/5 cases passed
```
