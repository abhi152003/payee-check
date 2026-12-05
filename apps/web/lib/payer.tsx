"use client";

import { type ReactNode, createContext, useCallback, useContext, useEffect, useState } from "react";
import { type Address, type EIP1193Provider, createWalletClient, custom, getAddress } from "viem";
import { sepolia } from "viem/chains";

declare global {
  interface Window {
    ethereum?: EIP1193Provider;
  }
}

type PayerState = {
  demo: boolean;
  setDemo: (on: boolean) => void;
  wallet: Address | null;
  connecting: boolean;
  walletError: string | null;
  connect: () => Promise<void>;
  disconnect: () => void;
};

const DEMO_KEY = "payee-check-demo";

const PayerContext = createContext<PayerState | null>(null);

export function PayerProvider({ children }: { children: ReactNode }) {
  const [demo, setDemoState] = useState(true);
  const [wallet, setWallet] = useState<Address | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [walletError, setWalletError] = useState<string | null>(null);

  useEffect(() => {
    try {
      if (localStorage.getItem(DEMO_KEY) === "0") setDemoState(false);
    } catch {}
  }, []);

  const setDemo = useCallback((on: boolean) => {
    setDemoState(on);
    setWalletError(null);
    try {
      localStorage.setItem(DEMO_KEY, on ? "1" : "0");
    } catch {}
  }, []);

  useEffect(() => {
    const eth = window.ethereum;
    if (!eth?.on) return;
    const onAccounts = (accounts: string[]) => {
      const [a] = accounts;
      setWallet((cur) => (cur ? (a ? getAddress(a) : null) : cur));
    };
    eth.on("accountsChanged", onAccounts as never);
    return () => eth.removeListener?.("accountsChanged", onAccounts as never);
  }, []);

  const connect = useCallback(async () => {
    setWalletError(null);
    const eth = window.ethereum;
    if (!eth) {
      setWalletError("No browser wallet found. Install one, or use demo mode.");
      return;
    }
    setConnecting(true);
    try {
      const client = createWalletClient({ chain: sepolia, transport: custom(eth) });
      const [a] = await client.requestAddresses();
      if (!a) return;
      await client.switchChain({ id: sepolia.id }).catch(() => undefined);
      setWallet(a);
    } catch (e) {
      setWalletError((e as Error).message.split("\n")[0] ?? "Couldn't connect");
    } finally {
      setConnecting(false);
    }
  }, []);

  const disconnect = useCallback(() => setWallet(null), []);

  return (
    <PayerContext.Provider value={{ demo, setDemo, wallet, connecting, walletError, connect, disconnect }}>
      {children}
    </PayerContext.Provider>
  );
}

export function usePayer(): PayerState {
  const ctx = useContext(PayerContext);
  if (!ctx) throw new Error("usePayer must be used inside PayerProvider");
  return ctx;
}
