import { type Address, type Hex, encodeFunctionData, parseAbi } from "viem";
import { dnsEncode } from "@payee-check/ens";

export const resolverAbi = parseAbi([
  "function multicall(bytes[] calls) returns (bytes[])",
  "function setAddress(bytes name, uint256 coinType, bytes addressBytes)",
  "function setText(bytes name, string key, string value)",
  "function setData(bytes name, string key, bytes value)",
  "function grantSetterRoles(bytes setter, address account)",
  "function decodeSetter(bytes setter) view returns (bytes arg, uint256 resource, uint256 role)",
  "function hasRoles(uint256 resource, uint256 roleBitmap, address account) view returns (bool)",
  "error EACUnauthorizedAccountRoles(uint256 resource, uint256 roleBitmap, address account)",
]);

export const AGENT_TEXT_KEYS = ["agent-endpoint[mcp]", "agent-context"] as const;

export const setAddrCall = (name: string, a: Address) =>
  encodeFunctionData({ abi: resolverAbi, functionName: "setAddress", args: [dnsEncode(name), 60n, a] });
export const setTextCall = (name: string, key: string, value: string) =>
  encodeFunctionData({ abi: resolverAbi, functionName: "setText", args: [dnsEncode(name), key, value] });
export const setDataCall = (name: string, key: string, value: Hex) =>
  encodeFunctionData({ abi: resolverAbi, functionName: "setData", args: [dnsEncode(name), key, value] });

export const textSetter = (key: string) =>
  encodeFunctionData({ abi: resolverAbi, functionName: "setText", args: ["0x", key, ""] });
