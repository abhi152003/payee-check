import { type Address, type Hex, decodeFunctionResult, encodeFunctionData, parseAbi } from "viem";
import { namehash } from "viem/ens";
import { dnsEncode } from "@payee-check/ens";
import { deployment, publicClient } from "./chain.js";

// ERC-8004 Identity Registry, the parts we use. https://eips.ethereum.org/EIPS/eip-8004
export const identityRegistryAbi = parseAbi([
  "function register(string agentURI) returns (uint256)",
  "function setAgentURI(uint256 agentId, string newURI)",
  "function tokenURI(uint256 agentId) view returns (string)",
  "function ownerOf(uint256 agentId) view returns (address)",
  "function getAgentWallet(uint256 agentId) view returns (address)",
  "event Registered(uint256 indexed agentId, string agentURI, address indexed owner)",
]);

/** The public ERC-8004 Identity Registry on Sepolia (AgentIdentity v2.0.0). */
export const SEPOLIA_IDENTITY_REGISTRY = "0x8004A818BFB912233c491871b3d84c89A494BD9e" as Address;
/** Circle's Sepolia USDC, the token the payer holds. */
export const SEPOLIA_USDC = "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238" as Address;

export type RegistrationFile = {
  type: string;
  name: string;
  description: string;
  services: { name: string; endpoint: string; version?: string }[];
  active: boolean;
  registrations: { agentId: number; agentRegistry: string }[];
};

export function registrationFile(opts: {
  ensName: string;
  agentId: bigint;
  chainId: number;
  registry: Address;
  mcpEndpoint: string;
}): RegistrationFile {
  return {
    type: "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
    name: opts.ensName,
    description: `Billing agent for ${opts.ensName.split(".").slice(1).join(".")}. Issues invoices; cannot change where the vendor is paid.`,
    services: [
      { name: "ENS", endpoint: opts.ensName, version: "v1" },
      { name: "MCP", endpoint: opts.mcpEndpoint },
    ],
    active: true,
    registrations: [{ agentId: Number(opts.agentId), agentRegistry: `eip155:${opts.chainId}:${opts.registry}` }],
  };
}

export const toDataUri = (file: RegistrationFile) =>
  `data:application/json;base64,${Buffer.from(JSON.stringify(file)).toString("base64")}`;

export function fromDataUri(uri: string): RegistrationFile {
  const prefix = "data:application/json;base64,";
  if (!uri.startsWith(prefix)) throw new Error(`agentURI is not a base64 JSON data URI: ${uri.slice(0, 40)}`);
  return JSON.parse(Buffer.from(uri.slice(prefix.length), "base64").toString("utf8"));
}

// ENSIP-24 data records aren't in viem's ENS helpers; read them through the Universal Resolver.
const urAbi = parseAbi(["function resolve(bytes name, bytes data) view returns (bytes, address)"]);
const dataAbi = parseAbi(["function data(bytes32 node, string key) view returns (bytes)"]);

export async function getEnsData(name: string, key: string): Promise<Hex> {
  const call = encodeFunctionData({ abi: dataAbi, functionName: "data", args: [namehash(name), key] });
  const [result] = await publicClient.readContract({
    address: deployment.ens.universalResolver,
    abi: urAbi,
    functionName: "resolve",
    args: [dnsEncode(name), call],
  });
  return decodeFunctionResult({ abi: dataAbi, functionName: "data", data: result });
}
