"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createWalletClient, custom, type Address, type WalletClient } from "viem";
import {
  createNetworkClient,
  erc20Abi,
  getChainConfig,
  getEnabledNetworks,
  getEscrowAddress,
  getTokenAddress,
  isConfiguredAddress,
  type NetworkKey,
} from "@/lib/aevum";
import { COPY, type Lang } from "@/lib/i18n";

interface Eip1193Provider {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  on?: (event: string, listener: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, listener: (...args: unknown[]) => void) => void;
}

interface AppContextValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (typeof COPY)[Lang];
  enabledNetworks: NetworkKey[];
  network: NetworkKey;
  setNetwork: (net: NetworkKey) => void;
  escrowAddress: Address;
  tokenAddress: Address;
  isContractReady: boolean;
  address: Address | null;
  walletChainId: number | null;
  isWrongChain: boolean;
  isConnecting: boolean;
  nativeBalance: bigint;
  tusd8Balance: bigint;
  connectWallet: () => Promise<void>;
  disconnectWallet: () => void;
  switchOrAddChain: (target?: NetworkKey) => Promise<void>;
  refreshBalances: () => Promise<void>;
  getWalletClient: () => WalletClient | null;
}

const AppContext = createContext<AppContextValue | null>(null);

function getEthereum(): Eip1193Provider | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as { ethereum?: Eip1193Provider }).ethereum ?? null;
}

const STORAGE_NETWORK_KEY = "qoripay_network";
const STORAGE_LANG_KEY = "qoripay_lang";
const STORAGE_DISCONNECTED_KEY = "qoripay_disconnected";

function getDefaultNetwork(enabled: NetworkKey[]): NetworkKey {
  if (
    !isConfiguredAddress(getEscrowAddress("aevum")) &&
    isConfiguredAddress(getEscrowAddress("fork")) &&
    enabled.includes("fork")
  ) {
    return "fork";
  }
  return enabled[0] ?? "aevum";
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const enabledNetworks = useMemo(() => getEnabledNetworks(), []);
  const [lang, setLangState] = useState<Lang>("es");
  const [network, setNetworkState] = useState<NetworkKey>(() => getDefaultNetwork(enabledNetworks));
  const [address, setAddress] = useState<Address | null>(null);
  const [walletChainId, setWalletChainId] = useState<number | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [nativeBalance, setNativeBalance] = useState<bigint>(0n);
  const [tusd8Balance, setTusd8Balance] = useState<bigint>(0n);
  const connectLockRef = useRef(false);
  const switchLockRef = useRef(false);

  const setLang = useCallback((nextLang: Lang) => {
    setLangState(nextLang);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_LANG_KEY, nextLang);
    }
  }, []);

  const setNetwork = useCallback((nextNet: NetworkKey) => {
    setNetworkState(nextNet);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_NETWORK_KEY, nextNet);
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const savedLang = window.localStorage.getItem(STORAGE_LANG_KEY);
    if (savedLang === "en" || savedLang === "es") {
      setLangState(savedLang);
    }
    const savedNet = window.localStorage.getItem(STORAGE_NETWORK_KEY) as NetworkKey | null;
    if (savedNet && enabledNetworks.includes(savedNet)) {
      setNetworkState(savedNet);
    }
  }, [enabledNetworks]);

  const chainConfig = useMemo(() => getChainConfig(network), [network]);
  const escrowAddress = useMemo(() => getEscrowAddress(network), [network]);
  const tokenAddress = useMemo(() => getTokenAddress(network), [network]);
  const isContractReady = useMemo(() => isConfiguredAddress(escrowAddress), [escrowAddress]);
  const isWrongChain = Boolean(address && walletChainId !== null && walletChainId !== chainConfig.id);

  const refreshBalances = useCallback(async () => {
    if (!address) {
      setNativeBalance(0n);
      setTusd8Balance(0n);
      return;
    }
    try {
      const client = createNetworkClient(network);
      const [nativeBal, tokenBal] = await Promise.all([
        client.getBalance({ address }),
        client
          .readContract({
            address: tokenAddress,
            abi: erc20Abi,
            functionName: "balanceOf",
            args: [address],
          })
          .catch(() => 0n),
      ]);
      setNativeBalance(nativeBal);
      setTusd8Balance(tokenBal);
    } catch {
      // RPC unreachable (e.g. local fork not running yet)
    }
  }, [address, network, tokenAddress]);

  useEffect(() => {
    void refreshBalances();
  }, [refreshBalances]);

  useEffect(() => {
    const eth = getEthereum();
    if (!eth) return;

    const syncInitial = async () => {
      try {
        const disconnected =
          typeof window !== "undefined" && window.localStorage.getItem(STORAGE_DISCONNECTED_KEY) === "1";
        if (!disconnected) {
          const accounts = (await eth.request({ method: "eth_accounts" })) as string[];
          if (accounts?.[0]) setAddress(accounts[0] as Address);
        }
        const hexChain = (await eth.request({ method: "eth_chainId" })) as string;
        if (hexChain) setWalletChainId(Number.parseInt(hexChain, 16));
      } catch {
        // Ignore passive check failures
      }
    };
    void syncInitial();

    const onAccountsChanged = (accs: unknown) => {
      const list = accs as string[];
      if (list?.[0]) {
        if (typeof window !== "undefined") {
          window.localStorage.removeItem(STORAGE_DISCONNECTED_KEY);
        }
        setAddress(list[0] as Address);
      } else {
        setAddress(null);
      }
    };
    const onChainChanged = (hexChain: unknown) => {
      if (typeof hexChain === "string") {
        setWalletChainId(Number.parseInt(hexChain, 16));
      }
    };

    eth.on?.("accountsChanged", onAccountsChanged);
    eth.on?.("chainChanged", onChainChanged);
    return () => {
      eth.removeListener?.("accountsChanged", onAccountsChanged);
      eth.removeListener?.("chainChanged", onChainChanged);
    };
  }, []);

  const switchOrAddChain = useCallback(
    async (target: NetworkKey = network) => {
      const eth = getEthereum();
      if (!eth || switchLockRef.current) return;
      switchLockRef.current = true;
      const targetChain = getChainConfig(target);
      const hexChainId = `0x${targetChain.id.toString(16)}`;
      try {
        await eth.request({
          method: "wallet_switchEthereumChain",
          params: [{ chainId: hexChainId }],
        });
        setWalletChainId(targetChain.id);
      } catch (err) {
        const code = (err as { code?: number })?.code;
        if (code === 4902) {
          try {
            await eth.request({
              method: "wallet_addEthereumChain",
              params: [
                {
                  chainId: hexChainId,
                  chainName: targetChain.name,
                  nativeCurrency: targetChain.nativeCurrency,
                  rpcUrls: targetChain.rpcUrls.default.http,
                  ...(targetChain.blockExplorers
                    ? { blockExplorerUrls: [targetChain.blockExplorers.default.url] }
                    : {}),
                },
              ],
            });
            setWalletChainId(targetChain.id);
          } catch {
            // User declined network add or request already pending
          }
        }
      } finally {
        switchLockRef.current = false;
      }
    },
    [network]
  );

  const connectWallet = useCallback(async () => {
    const eth = getEthereum();
    if (!eth) {
      alert(
        lang === "es"
          ? "No se detectó una wallet Web3 (MetaMask, Rabby, etc.). Instálala para firmar en Aevum Testnet."
          : "No Web3 wallet detected (MetaMask, Rabby, etc.). Install one to sign on Aevum Testnet."
      );
      return;
    }
    if (connectLockRef.current) return;
    connectLockRef.current = true;
    setIsConnecting(true);
    try {
      const accounts = (await eth.request({ method: "eth_requestAccounts" })) as string[];
      if (accounts?.[0]) {
        if (typeof window !== "undefined") {
          window.localStorage.removeItem(STORAGE_DISCONNECTED_KEY);
        }
        setAddress(accounts[0] as Address);
      }
      const hexChain = (await eth.request({ method: "eth_chainId" })) as string;
      if (hexChain) {
        setWalletChainId(Number.parseInt(hexChain, 16));
      }
    } catch {
      // User closed MetaMask or request already pending (-32002)
    } finally {
      connectLockRef.current = false;
      setIsConnecting(false);
    }
  }, [lang]);

  const disconnectWallet = useCallback(() => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_DISCONNECTED_KEY, "1");
    }
    setAddress(null);
    setNativeBalance(0n);
    setTusd8Balance(0n);
  }, []);

  const getWalletClient = useCallback(() => {
    const eth = getEthereum();
    if (!eth || !address) return null;
    return createWalletClient({
      account: address,
      chain: chainConfig,
      transport: custom(eth),
    });
  }, [address, chainConfig]);

  const value: AppContextValue = {
    lang,
    setLang,
    t: COPY[lang],
    enabledNetworks,
    network,
    setNetwork,
    escrowAddress,
    tokenAddress,
    isContractReady,
    address,
    walletChainId,
    isWrongChain,
    isConnecting,
    nativeBalance,
    tusd8Balance,
    connectWallet,
    disconnectWallet,
    switchOrAddChain,
    refreshBalances,
    getWalletClient,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
