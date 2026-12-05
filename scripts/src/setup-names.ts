// PER-181: registers the vendor and payer names on ENSv2 Sepolia, creates
// billing.<vendor>, gives each name its own PermissionedResolver and sets the
// starting records. Safe to re-run: finished steps are skipped and every
// result is written to deployments/<chain>.json as it lands.
//
//   pnpm --filter @payee-check/scripts setup-names

import {
  type Address,
  type Hex,
  encodeAbiParameters,
  encodeFunctionData,
  erc20Abi,
  keccak256,
  parseAbi,
  parseEventLogs,
  stringToHex,
  toHex,
  zeroAddress,
} from "viem";
import { namehash } from "viem/ens";
import { saveDeployment } from "@payee-check/config";
import { dnsEncode, parentName } from "@payee-check/ens";
import { deployment, env, explorerTx, publicClient, walletFor } from "./lib/chain.js";

const ALL_ROLES = 0x1111111111111111111111111111111111111111111111111111111111111111n;
const ONE_YEAR = 365n * 24n * 60n * 60n;

const factoryAbi = parseAbi([
  "function deployProxy(address implementation, uint256 salt, bytes data) returns (address)",
  "event ProxyDeployed(address indexed sender, address indexed proxyAddress, uint256 salt, address implementation)",
]);
const resolverAbi = parseAbi([
  "function initialize((address account, uint256 roleBitmap)[] grants, bytes[] calls)",
  "function multicall(bytes[] calls) returns (bytes[])",
  "function setAddress(bytes name, uint256 coinType, bytes addressBytes)",
  "function setText(bytes name, string key, string value)",
]);
const registryAbi = parseAbi([
  "function initialize((address account, uint256 roleBitmap)[] grants)",
  "function getSubregistry(string label) view returns (address)",
  "function getResolver(string label) view returns (address)",
  "function getExpiry(uint256 anyId) view returns (uint64)",
  "function setSubregistry(uint256 anyId, address registry)",
  "function register(string label, address owner, address registry, address resolver, uint256 roleBitmap, uint64 expiry) returns (uint256)",
]);
const registrarAbi = parseAbi([
  "function isAvailable(string label) view returns (bool)",
  "function getRegisterPrice(string label, uint64 duration, address paymentToken) view returns (uint256 base, uint256 premium)",
  "function makeCommitment(string label, address owner, bytes32 secret, address subregistry, address resolver, uint64 duration, bytes32 referrer) pure returns (bytes32)",
  "function commit(bytes32 commitment)",
  "function MIN_COMMITMENT_AGE() view returns (uint64)",
  "function register(string label, address owner, bytes32 secret, address subregistry, address resolver, uint64 duration, address paymentToken, bytes32 referrer) returns (uint256)",
]);
const mintAbi = parseAbi(["function mint(address to, uint256 amount)"]);

const treasurer = walletFor("TREASURER_PRIVATE_KEY");
const payerAddress = walletFor("PAYER_PRIVATE_KEY").account.address;
const billingAgentAddress = walletFor("BILLING_AGENT_PRIVATE_KEY").account.address;
const ens = deployment.ens;
const d = structuredClone(deployment);
const save = () => saveDeployment(env.CHAIN, d);

async function send(label: string, request: Parameters<typeof treasurer.writeContract>[0]): Promise<Hex> {
  const hash = await treasurer.writeContract(request);
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`${label} reverted: ${explorerTx(hash)}`);
  console.log(`  ${label}: ${explorerTx(hash)}`);
  return hash;
}

const hasCode = async (a: Address | null) => !!a && ((await publicClient.getCode({ address: a })) ?? "0x") !== "0x";

/** Deploys a PermissionedResolver proxy with the given admins, unless the slot already holds one. */
async function ensureResolver(slot: "vendor" | "billing" | "payer", saltTag: string, admins: Address[]) {
  if (await hasCode(d.resolvers[slot])) {
    console.log(`resolver ${slot}: ${d.resolvers[slot]} (exists)`);
    return d.resolvers[slot]!;
  }
  // One resolver per name, so a role granted on one never covers another name.
  const salt = BigInt(
    keccak256(
      encodeAbiParameters(
        [{ type: "bytes32" }, { type: "address" }, { type: "uint256" }],
        [keccak256(stringToHex(saltTag)), treasurer.account.address, 0n],
      ),
    ),
  );
  const data = encodeFunctionData({
    abi: resolverAbi,
    functionName: "initialize",
    args: [admins.map((account) => ({ account, roleBitmap: ALL_ROLES })), []],
  });
  console.log(`resolver ${slot}: deploying`);
  const hash = await send(`deploy ${slot} resolver`, {
    address: ens.verifiableFactory as Address,
    abi: factoryAbi,
    functionName: "deployProxy",
    args: [ens.permissionedResolverImpl as Address, salt, data],
  } as never);
  const receipt = await publicClient.getTransactionReceipt({ hash });
  const [log] = parseEventLogs({ abi: factoryAbi, eventName: "ProxyDeployed", logs: receipt.logs });
  if (!log) throw new Error("ProxyDeployed event missing");
  d.resolvers[slot] = log.args.proxyAddress;
  save();
  return log.args.proxyAddress;
}

/** Commit-reveal registration of a .eth 2LD, paid in the registrar's mock USDC. */
async function ensureRegistered(name: string, owner: Address, resolver: Address) {
  const label = name.replace(/\.eth$/, "");
  const available = await publicClient.readContract({
    address: ens.ethRegistrar as Address,
    abi: registrarAbi,
    functionName: "isAvailable",
    args: [label],
  });
  if (!available) {
    const current = await publicClient.readContract({
      address: ens.ethRegistry as Address,
      abi: registryAbi,
      functionName: "getResolver",
      args: [label],
    });
    if (current.toLowerCase() !== resolver.toLowerCase()) {
      throw new Error(`${name} is taken and doesn't use our resolver (${current}); pick another name in deployments`);
    }
    console.log(`register ${name}: already ours`);
    return;
  }

  const token = ens.registrationToken as Address;
  const [base, premium] = await publicClient.readContract({
    address: ens.ethRegistrar as Address,
    abi: registrarAbi,
    functionName: "getRegisterPrice",
    args: [label, ONE_YEAR, token],
  });
  const cost = base + premium;
  const balance = await publicClient.readContract({
    address: token,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [treasurer.account.address],
  });
  if (balance < cost) {
    await send("mint mock USDC", {
      address: token,
      abi: mintAbi,
      functionName: "mint",
      args: [treasurer.account.address, cost - balance],
    } as never);
  }
  await send("approve registrar", {
    address: token,
    abi: erc20Abi,
    functionName: "approve",
    args: [ens.ethRegistrar as Address, cost],
  } as never);

  const secret = keccak256(toHex(crypto.getRandomValues(new Uint8Array(32))));
  const zero32 = `0x${"00".repeat(32)}` as Hex;
  const commitment = await publicClient.readContract({
    address: ens.ethRegistrar as Address,
    abi: registrarAbi,
    functionName: "makeCommitment",
    args: [label, owner, secret, zeroAddress, resolver, ONE_YEAR, zero32],
  });
  await send(`commit ${name}`, {
    address: ens.ethRegistrar as Address,
    abi: registrarAbi,
    functionName: "commit",
    args: [commitment],
  } as never);

  const minAge = await publicClient.readContract({
    address: ens.ethRegistrar as Address,
    abi: registrarAbi,
    functionName: "MIN_COMMITMENT_AGE",
  });
  const waitMs = (Number(minAge) + 15) * 1000;
  console.log(`  waiting ${waitMs / 1000}s for the commitment to age`);
  await new Promise((r) => setTimeout(r, waitMs));

  await send(`register ${name}`, {
    address: ens.ethRegistrar as Address,
    abi: registrarAbi,
    functionName: "register",
    args: [label, owner, secret, zeroAddress, resolver, ONE_YEAR, token, zero32],
  } as never);
}

/** Gives the vendor name a UserRegistry and creates billing.<vendor> in it. */
async function ensureBillingSubname(billingResolver: Address) {
  const vendorLabel = d.names.vendor.replace(/\.eth$/, "");
  const billingLabel = d.names.billing.split(".")[0]!;
  if (parentName(d.names.billing) !== d.names.vendor) {
    throw new Error(`${d.names.billing} is not directly under ${d.names.vendor}`);
  }

  let sub = await publicClient.readContract({
    address: ens.ethRegistry as Address,
    abi: registryAbi,
    functionName: "getSubregistry",
    args: [vendorLabel],
  });
  if (sub === zeroAddress) {
    const salt = BigInt(
      keccak256(
        encodeAbiParameters(
          [{ type: "bytes32" }, { type: "bytes32" }, { type: "uint256" }],
          [keccak256(stringToHex("UserRegistry")), namehash(d.names.vendor), 0n],
        ),
      ),
    );
    const data = encodeFunctionData({
      abi: registryAbi,
      functionName: "initialize",
      args: [[{ account: treasurer.account.address, roleBitmap: ALL_ROLES }]],
    });
    console.log(`subregistry ${d.names.vendor}: deploying`);
    const hash = await send("deploy vendor UserRegistry", {
      address: ens.verifiableFactory as Address,
      abi: factoryAbi,
      functionName: "deployProxy",
      args: [ens.userRegistryImpl as Address, salt, data],
    } as never);
    const receipt = await publicClient.getTransactionReceipt({ hash });
    const [log] = parseEventLogs({ abi: factoryAbi, eventName: "ProxyDeployed", logs: receipt.logs });
    if (!log) throw new Error("ProxyDeployed event missing");
    sub = log.args.proxyAddress;
    await send("set vendor subregistry", {
      address: ens.ethRegistry as Address,
      abi: registryAbi,
      functionName: "setSubregistry",
      args: [BigInt(keccak256(stringToHex(vendorLabel))), sub],
    } as never);
  } else {
    console.log(`subregistry ${d.names.vendor}: ${sub} (exists)`);
  }
  d.registries.vendor = sub;
  save();

  const existing = await publicClient.readContract({
    address: sub,
    abi: registryAbi,
    functionName: "getResolver",
    args: [billingLabel],
  });
  if (existing.toLowerCase() === billingResolver.toLowerCase()) {
    console.log(`subname ${d.names.billing}: already ours`);
    return;
  }
  if (existing !== zeroAddress) throw new Error(`${d.names.billing} exists with another resolver (${existing})`);

  // The subname can't outlive its parent.
  const parentExpiry = await publicClient.readContract({
    address: ens.ethRegistry as Address,
    abi: registryAbi,
    functionName: "getExpiry",
    args: [BigInt(keccak256(stringToHex(vendorLabel)))],
  });
  await send(`register ${d.names.billing}`, {
    address: sub,
    abi: registryAbi,
    functionName: "register",
    args: [billingLabel, treasurer.account.address, zeroAddress, billingResolver, ALL_ROLES, parentExpiry],
  } as never);
}

async function setRecords(resolver: Address, name: string, calls: Hex[], what: string) {
  await send(`records ${name} (${what})`, {
    address: resolver,
    abi: resolverAbi,
    functionName: "multicall",
    args: [calls],
  } as never);
}

const setAddr = (name: string, a: Address) =>
  encodeFunctionData({ abi: resolverAbi, functionName: "setAddress", args: [dnsEncode(name), 60n, a] });
const setText = (name: string, key: string, value: string) =>
  encodeFunctionData({ abi: resolverAbi, functionName: "setText", args: [dnsEncode(name), key, value] });

async function main() {
  console.log(`treasurer ${treasurer.account.address}`);
  console.log(`payer ${payerAddress}, billing agent ${billingAgentAddress}\n`);

  // Treasurer administers every resolver. The billing agent gets scoped roles in PER-183, not here.
  const vendorResolver = await ensureResolver("vendor", "PayeeCheck.vendor", [treasurer.account.address]);
  const billingResolver = await ensureResolver("billing", "PayeeCheck.billing", [treasurer.account.address]);
  const payerResolver = await ensureResolver("payer", "PayeeCheck.payer", [treasurer.account.address, payerAddress]);

  await ensureRegistered(d.names.vendor, treasurer.account.address, vendorResolver);
  await ensureRegistered(d.names.payer, payerAddress, payerResolver);
  await ensureBillingSubname(billingResolver);

  // Payout address: the treasurer's wallet. Demo case 3 changes it later.
  await setRecords(vendorResolver, d.names.vendor, [setAddr(d.names.vendor, treasurer.account.address)], "addr");
  await setRecords(
    billingResolver,
    d.names.billing,
    [
      setAddr(d.names.billing, billingAgentAddress),
      setText(
        d.names.billing,
        "agent-context",
        `Billing agent for ${d.names.vendor}. Issues invoices and reports invoice status over MCP. It cannot change where ${d.names.vendor} is paid.`,
      ),
      // Placeholder until the MCP server is hosted (PER-186 / PER-190).
      setText(d.names.billing, "agent-endpoint[mcp]", "https://payee-check.invalid/mcp"),
    ],
    "agent records",
  );
  await setRecords(payerResolver, d.names.payer, [setAddr(d.names.payer, payerAddress)], "addr");

  save();
  console.log("\ndone; deployments file updated");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
