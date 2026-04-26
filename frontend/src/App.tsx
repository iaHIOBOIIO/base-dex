import { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, ArrowDown, Droplets, Settings, Wallet } from 'lucide-react';
import {
  useAccount,
  useConnect,
  useDisconnect,
  usePublicClient,
  useReadContract,
  useSwitchChain,
  useWriteContract,
} from 'wagmi';
import { formatUnits, isAddress, parseUnits } from 'viem';
import { deployment } from './config/deployment';
import { erc20Abi, factoryAbi, pairAbi, routerAbi } from './lib/abis';
import './index.css';

type Tab = 'swap' | 'liquidity';

type Side = 'A' | 'B';
type TxStatus = 'pending' | 'success' | 'failed';
type TxRecord = {
  hash: `0x${string}`;
  action: string;
  status: TxStatus;
  createdAt: number;
};
type MarketRow = {
  symbol: string;
  priceUsd: number;
  change24h: number;
};
const TX_HISTORY_KEY = 'basev2pro.txHistory';

function App() {
  const [tab, setTab] = useState<Tab>('swap');
  const [swapEditedSide, setSwapEditedSide] = useState<Side>('A');
  const [liqEditedSide, setLiqEditedSide] = useState<Side>('A');

  const [amountIn, setAmountIn] = useState('10');
  const [amountOutInput, setAmountOutInput] = useState('');
  const [liqA, setLiqA] = useState('1000');
  const [liqB, setLiqB] = useState('1000');
  const [removeLpAmount, setRemoveLpAmount] = useState('');

  const [selectedTokenA, setSelectedTokenA] = useState<`0x${string}`>(deployment.tokenA);
  const [selectedTokenB, setSelectedTokenB] = useState<`0x${string}`>(deployment.tokenB);
  const [isTokenModalOpen, setIsTokenModalOpen] = useState(false);
  const [modalSide, setModalSide] = useState<Side>('A');
  const [modalTokenInput, setModalTokenInput] = useState('');
  const [isSlippageModalOpen, setIsSlippageModalOpen] = useState(false);
  const [slippagePct, setSlippagePct] = useState('0.5');

  const { address, isConnected, chainId } = useAccount();
  const { connectAsync, connectors, isPending } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChainAsync, isPending: isSwitchingChain } = useSwitchChain();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();

  const [connectMessage, setConnectMessage] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const [latestTxHash, setLatestTxHash] = useState<`0x${string}` | ''>('');
  const [txStatus, setTxStatus] = useState<'idle' | TxStatus>('idle');
  const [txHistory, setTxHistory] = useState<TxRecord[]>([]);
  const [marketRows, setMarketRows] = useState<MarketRow[]>([]);
  const [marketLoading, setMarketLoading] = useState(true);
  const autoSwitchAttemptedRef = useRef(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(TX_HISTORY_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as TxRecord[];
      if (!Array.isArray(parsed)) return;
      setTxHistory(parsed.slice(0, 5));
    } catch {
      // Ignore parse errors and start fresh.
    }
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(TX_HISTORY_KEY, JSON.stringify(txHistory.slice(0, 5)));
    } catch {
      // Ignore storage quota/access errors.
    }
  }, [txHistory]);

  const hasFactory = deployment.factory !== '0x0000000000000000000000000000000000000000';
  const invalidConfig =
    deployment.router === '0x0000000000000000000000000000000000000000' ||
    !isAddress(selectedTokenA) ||
    !isAddress(selectedTokenB) ||
    selectedTokenA.toLowerCase() === selectedTokenB.toLowerCase();

  const { data: tokenASymbolData } = useReadContract({
    address: selectedTokenA,
    abi: erc20Abi,
    functionName: 'symbol',
    query: { enabled: isAddress(selectedTokenA) },
  });
  const { data: tokenBSymbolData } = useReadContract({
    address: selectedTokenB,
    abi: erc20Abi,
    functionName: 'symbol',
    query: { enabled: isAddress(selectedTokenB) },
  });
  const { data: tokenADecimalsData } = useReadContract({
    address: selectedTokenA,
    abi: erc20Abi,
    functionName: 'decimals',
    query: { enabled: isAddress(selectedTokenA) },
  });
  const { data: tokenBDecimalsData } = useReadContract({
    address: selectedTokenB,
    abi: erc20Abi,
    functionName: 'decimals',
    query: { enabled: isAddress(selectedTokenB) },
  });

  const tokenASymbol = (tokenASymbolData as string | undefined) ?? 'Token A';
  const tokenBSymbol = (tokenBSymbolData as string | undefined) ?? 'Token B';
  const tokenADecimals = Number(tokenADecimalsData ?? 18);
  const tokenBDecimals = Number(tokenBDecimalsData ?? 18);
  const formatDisplay = (value: string, max = 6) => {
    if (!value) return '0';
    const n = Number(value);
    if (!Number.isFinite(n)) return value;
    if (n === 0) return '0';
    if (n > 0 && n < 0.0001) return '<0.0001';
    return n.toLocaleString(undefined, { maximumFractionDigits: max });
  };

  const { data: tokenABalanceData, refetch: refetchTokenABalance } = useReadContract({
    address: selectedTokenA,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: [address ?? '0x0000000000000000000000000000000000000000'],
    query: { enabled: !!address && isAddress(selectedTokenA) },
  });
  const { data: tokenBBalanceData, refetch: refetchTokenBBalance } = useReadContract({
    address: selectedTokenB,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: [address ?? '0x0000000000000000000000000000000000000000'],
    query: { enabled: !!address && isAddress(selectedTokenB) },
  });

  const tokenABalance = (tokenABalanceData as bigint | undefined) ?? 0n;
  const tokenBBalance = (tokenBBalanceData as bigint | undefined) ?? 0n;
  const parsedSlippage = useMemo(() => {
    const n = Number(slippagePct);
    if (!Number.isFinite(n) || n < 0) return 0.5;
    return Math.min(n, 50);
  }, [slippagePct]);
  const slippageBps = Math.round(parsedSlippage * 100);

  const parseAmount = (value: string, decimals: number): bigint | null => {
    if (!value || value === '.') return null;
    try {
      return parseUnits(value, decimals);
    } catch {
      return null;
    }
  };

  const formatInputAmount = (value: bigint, decimals: number): string => {
    const formatted = formatUnits(value, decimals);
    return formatted.includes('.') ? formatted.replace(/\.?0+$/, '') : formatted;
  };

  const { data: quoteOutData, refetch: refetchQuoteOut } = useReadContract({
    address: deployment.router,
    abi: routerAbi,
    functionName: 'getAmountsOut',
    args: [parseUnits(amountIn || '0', tokenADecimals), [selectedTokenA, selectedTokenB]],
    query: { enabled: !invalidConfig && swapEditedSide === 'A' && !!amountIn && amountIn !== '.' },
  });

  const { data: quoteInData, refetch: refetchQuoteIn } = useReadContract({
    address: deployment.router,
    abi: routerAbi,
    functionName: 'getAmountsIn',
    args: [parseUnits(amountOutInput || '0', tokenBDecimals), [selectedTokenA, selectedTokenB]],
    query: {
      enabled: !invalidConfig && swapEditedSide === 'B' && !!amountOutInput && amountOutInput !== '.',
    },
  });

  const quote = useMemo(() => {
    if (swapEditedSide === 'A') {
      if (!quoteOutData) return '';
      return formatUnits((quoteOutData[1] as bigint) ?? 0n, tokenBDecimals);
    }
    if (!quoteInData) return '';
    return formatUnits((quoteInData[0] as bigint) ?? 0n, tokenADecimals);
  }, [quoteOutData, quoteInData, swapEditedSide, tokenADecimals, tokenBDecimals]);

  const displayedSwapOutput = swapEditedSide === 'A' ? quote : amountOutInput;
  const displayedSwapInput = swapEditedSide === 'A' ? amountIn : quote;
  const swapInputParsed = parseAmount(displayedSwapInput, tokenADecimals);
  const liqAParsed = parseAmount(liqA, tokenADecimals);
  const liqBParsed = parseAmount(liqB, tokenBDecimals);
  const removeLpParsed = parseAmount(removeLpAmount, 18);

  const exceedsSwapBalance = !!swapInputParsed && swapInputParsed > tokenABalance;
  const exceedsLiqABalance = !!liqAParsed && liqAParsed > tokenABalance;
  const exceedsLiqBBalance = !!liqBParsed && liqBParsed > tokenBBalance;

  const { data: discoveredPair, refetch: refetchDiscoveredPair } = useReadContract({
    address: deployment.factory,
    abi: factoryAbi,
    functionName: 'getPair',
    args: [selectedTokenA, selectedTokenB],
    query: { enabled: hasFactory && !invalidConfig },
  });

  const pairAddress = useMemo(() => {
    const dynamicPair = discoveredPair as `0x${string}` | undefined;
    if (dynamicPair && dynamicPair !== '0x0000000000000000000000000000000000000000') return dynamicPair;
    return deployment.pair;
  }, [discoveredPair]);

  const { data: pairReserves, refetch: refetchPairReserves } = useReadContract({
    address: pairAddress,
    abi: pairAbi,
    functionName: 'getReserves',
    query: { enabled: pairAddress !== '0x0000000000000000000000000000000000000000' },
  });

  const { data: pairToken0 } = useReadContract({
    address: pairAddress,
    abi: pairAbi,
    functionName: 'token0',
    query: { enabled: pairAddress !== '0x0000000000000000000000000000000000000000' },
  });

  const liquidityReserves = useMemo(() => {
    if (!pairReserves || !pairToken0) return null;
    const [reserve0, reserve1] = pairReserves as readonly [bigint, bigint, number];
    const token0 = (pairToken0 as string).toLowerCase();
    const tokenAIsToken0 = token0 === selectedTokenA.toLowerCase();
    return tokenAIsToken0
      ? { reserveA: reserve0, reserveB: reserve1 }
      : { reserveA: reserve1, reserveB: reserve0 };
  }, [pairReserves, pairToken0, selectedTokenA]);

  const hasBootstrappedLiquidity = useMemo(() => {
    if (!liquidityReserves) return false;
    return liquidityReserves.reserveA > 0n && liquidityReserves.reserveB > 0n;
  }, [liquidityReserves]);

  const { data: lpBalanceData, refetch: refetchLpBalance } = useReadContract({
    address: pairAddress,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: [address ?? '0x0000000000000000000000000000000000000000'],
    query: {
      enabled:
        !!address &&
        pairAddress !== '0x0000000000000000000000000000000000000000',
    },
  });

  const lpBalance = (lpBalanceData as bigint | undefined) ?? 0n;
  const tokenABalanceFormatted = formatInputAmount(tokenABalance, tokenADecimals);
  const tokenBBalanceFormatted = formatInputAmount(tokenBBalance, tokenBDecimals);
  const lpBalanceFormatted = formatInputAmount(lpBalance, 18);
  const exceedsRemoveBalance = !!removeLpParsed && removeLpParsed > lpBalance;

  const { data: lpTotalSupplyData } = useReadContract({
    address: pairAddress,
    abi: erc20Abi,
    functionName: 'totalSupply',
    query: {
      enabled: pairAddress !== '0x0000000000000000000000000000000000000000',
    },
  });

  const lpTotalSupply = (lpTotalSupplyData as bigint | undefined) ?? 0n;
  const removeLpAmountForEst = removeLpParsed ?? 0n;
  const removeEstimate = useMemo(() => {
    if (!liquidityReserves || lpTotalSupply === 0n || removeLpAmountForEst === 0n) {
      return { amountA: '0', amountB: '0' };
    }
    const outA = (removeLpAmountForEst * liquidityReserves.reserveA) / lpTotalSupply;
    const outB = (removeLpAmountForEst * liquidityReserves.reserveB) / lpTotalSupply;
    return {
      amountA: formatInputAmount(outA, tokenADecimals),
      amountB: formatInputAmount(outB, tokenBDecimals),
    };
  }, [liquidityReserves, lpTotalSupply, removeLpAmountForEst, tokenADecimals, tokenBDecimals]);

  useEffect(() => {
    let mounted = true;
    const fetchMarket = async () => {
      try {
        const ids = [
          'ethereum',
          'usd-coin',
          'wrapped-bitcoin',
          'dai',
          'aerodrome-finance',
        ].join(',');
        const res = await fetch(
          `https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=usd&include_24hr_change=true`,
        );
        const data = await res.json();
        const rows: MarketRow[] = [
          { symbol: 'ETH', priceUsd: data.ethereum?.usd ?? 0, change24h: data.ethereum?.usd_24h_change ?? 0 },
          { symbol: 'USDC', priceUsd: data['usd-coin']?.usd ?? 0, change24h: data['usd-coin']?.usd_24h_change ?? 0 },
          { symbol: 'WBTC', priceUsd: data['wrapped-bitcoin']?.usd ?? 0, change24h: data['wrapped-bitcoin']?.usd_24h_change ?? 0 },
          { symbol: 'DAI', priceUsd: data.dai?.usd ?? 0, change24h: data.dai?.usd_24h_change ?? 0 },
          { symbol: 'AERO', priceUsd: data['aerodrome-finance']?.usd ?? 0, change24h: data['aerodrome-finance']?.usd_24h_change ?? 0 },
        ];
        if (mounted) {
          setMarketRows(rows);
          setMarketLoading(false);
        }
      } catch {
        if (mounted) setMarketLoading(false);
      }
    };
    void fetchMarket();
    const timer = setInterval(() => void fetchMarket(), 60000);
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, []);

  const updateLiqBFromA = (aValue: string) => {
    const amountA = parseAmount(aValue, tokenADecimals);
    if (!amountA || !hasBootstrappedLiquidity || !liquidityReserves || liquidityReserves.reserveA === 0n) return;
    const amountB = (amountA * liquidityReserves.reserveB) / liquidityReserves.reserveA;
    setLiqB(formatInputAmount(amountB, tokenBDecimals));
  };

  const updateLiqAFromB = (bValue: string) => {
    const amountB = parseAmount(bValue, tokenBDecimals);
    if (!amountB || !hasBootstrappedLiquidity || !liquidityReserves || liquidityReserves.reserveB === 0n) return;
    const amountA = (amountB * liquidityReserves.reserveA) / liquidityReserves.reserveB;
    setLiqA(formatInputAmount(amountA, tokenADecimals));
  };

  useEffect(() => {
    if (!hasBootstrappedLiquidity || !liquidityReserves) return;
    if (liqEditedSide === 'A') updateLiqBFromA(liqA);
    else updateLiqAFromB(liqB);
  }, [hasBootstrappedLiquidity, liquidityReserves]);

  const isWrongNetwork = isConnected && chainId !== 8453;

  const metaMaskConnector = useMemo(
    () => connectors.find((c) => c.id === 'metaMask') ?? connectors[0],
    [connectors],
  );

  const openTokenModal = (side: Side) => {
    const current = side === 'A' ? selectedTokenA : selectedTokenB;
    setModalSide(side);
    setModalTokenInput(current);
    setIsTokenModalOpen(true);
  };

  const confirmTokenSelection = () => {
    const normalized = modalTokenInput.trim() as `0x${string}`;
    if (!isAddress(normalized)) {
      setActionMessage('Invalid token address format.');
      return;
    }
    if (modalSide === 'A' && normalized.toLowerCase() === selectedTokenB.toLowerCase()) {
      setActionMessage('Token A and Token B cannot be the same.');
      return;
    }
    if (modalSide === 'B' && normalized.toLowerCase() === selectedTokenA.toLowerCase()) {
      setActionMessage('Token A and Token B cannot be the same.');
      return;
    }
    if (modalSide === 'A') setSelectedTokenA(normalized);
    else setSelectedTokenB(normalized);
    setSwapEditedSide('A');
    setAmountIn('1');
    setAmountOutInput('');
    setLiqA('');
    setLiqB('');
    setActionMessage('Token updated.');
    setIsTokenModalOpen(false);
  };

  const flipSwapDirection = () => {
    const nextA = selectedTokenB;
    const nextB = selectedTokenA;
    const currentInput = displayedSwapInput;
    const currentOutput = displayedSwapOutput;

    setSelectedTokenA(nextA);
    setSelectedTokenB(nextB);
    setAmountIn(currentOutput || '');
    setAmountOutInput(currentInput || '');
    setSwapEditedSide('A');
    setLiqA('');
    setLiqB('');
  };

  const connectWallet = async () => {
    if (!metaMaskConnector) {
      setConnectMessage('MetaMask provider not detected. Disable Phantom EVM injection or set MetaMask as default wallet in browser.');
      return;
    }
    setConnectMessage('正在请求连接 MetaMask...');
    try {
      await connectAsync({ connector: metaMaskConnector });
      setConnectMessage('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Connect request was rejected or unavailable.';
      setConnectMessage(msg);
    }
  };

  const switchToBase = async () => {
    setConnectMessage('');
    try {
      await switchChainAsync({ chainId: 8453 });
      autoSwitchAttemptedRef.current = false;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to switch to Base network.';
      setConnectMessage(msg);
    }
  };

  const getMetaMaskProvider = () => {
    const eth = (window as Window & { ethereum?: any }).ethereum;
    if (!eth) return undefined;
    if (Array.isArray(eth.providers)) return eth.providers.find((p: any) => p?.isMetaMask && !p?.isPhantom);
    return eth.isMetaMask && !eth.isPhantom ? eth : undefined;
  };

  const disconnectWallet = async () => {
    setConnectMessage('');
    disconnect();
    try {
      const provider = getMetaMaskProvider();
      if (provider?.request) {
        await provider.request({ method: 'wallet_revokePermissions', params: [{ eth_accounts: {} }] });
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (!isConnected) {
      autoSwitchAttemptedRef.current = false;
      return;
    }
    if (chainId === 8453) {
      autoSwitchAttemptedRef.current = false;
      return;
    }
    if (autoSwitchAttemptedRef.current || isSwitchingChain) return;
    autoSwitchAttemptedRef.current = true;
    void switchToBase();
  }, [isConnected, chainId, isSwitchingChain]);

  const approveIfNeeded = async (token: `0x${string}`, requiredAmount: bigint) => {
    if (!address) return;
    if (!publicClient) return;
    const allowance = (await publicClient.readContract({
      address: token,
      abi: erc20Abi,
      functionName: 'allowance',
      args: [address, deployment.router],
    })) as bigint;
    if (allowance >= requiredAmount) return;
    await writeContractAsync({
      address: token,
      abi: erc20Abi,
      functionName: 'approve',
      args: [deployment.router, 0xffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffn],
    });
  };

  const trackTransaction = async (txHash: `0x${string}`, actionLabel: string) => {
    setLatestTxHash(txHash);
    setTxStatus('pending');
    setTxHistory((prev) =>
      ([
        { hash: txHash, action: actionLabel, status: 'pending' as TxStatus, createdAt: Date.now() },
        ...prev,
      ] as TxRecord[]).slice(0, 5),
    );
    setActionMessage(`${actionLabel} submitted. Waiting for confirmation...`);
    if (!publicClient) return;
    try {
      await publicClient.waitForTransactionReceipt({ hash: txHash });
      setTxStatus('success');
      setTxHistory((prev) =>
        prev.map((tx) => (tx.hash === txHash ? { ...tx, status: 'success' } : tx)),
      );
      setActionMessage(`${actionLabel} confirmed.`);
      await Promise.all([
        refetchQuoteOut(),
        refetchQuoteIn(),
        refetchDiscoveredPair(),
        refetchPairReserves(),
        refetchLpBalance(),
        refetchTokenABalance(),
        refetchTokenBBalance(),
      ]);
    } catch (err) {
      setTxStatus('failed');
      setTxHistory((prev) =>
        prev.map((tx) => (tx.hash === txHash ? { ...tx, status: 'failed' } : tx)),
      );
      const msg = err instanceof Error ? err.message : 'Unable to confirm transaction.';
      setActionMessage(`${actionLabel} submitted, but confirmation check failed: ${msg}`);
    }
  };

  useEffect(() => {
    if (txStatus !== 'success' && txStatus !== 'failed') return;
    const timer = setTimeout(() => {
      setActionMessage('');
      setLatestTxHash('');
      setTxStatus('idle');
    }, 6000);
    return () => clearTimeout(timer);
  }, [txStatus]);

  const swap = async () => {
    if (!address || invalidConfig || !displayedSwapInput || !displayedSwapOutput) return;
    try {
      setActionMessage('Swapping: waiting for approvals / signature...');
      const amount = parseUnits(displayedSwapInput, tokenADecimals);
      const quotedOut = parseUnits(displayedSwapOutput, tokenBDecimals);
      const minOut = (quotedOut * BigInt(10000 - slippageBps)) / 10000n;
    const deadline = BigInt(Math.floor(Date.now() / 1000) + 60 * 10);

      await approveIfNeeded(selectedTokenA, amount);
      const txHash = await writeContractAsync({
      address: deployment.router,
      abi: routerAbi,
      functionName: 'swapExactTokensForTokens',
        args: [amount, minOut, [selectedTokenA, selectedTokenB], address, deadline],
      });
      await trackTransaction(txHash, 'Swap');
    } catch (err) {
      setTxStatus('failed');
      const msg = err instanceof Error ? err.message : 'Swap failed.';
      setActionMessage(`Swap failed: ${msg}`);
    }
  };

  const addLiquidity = async () => {
    if (!address || invalidConfig || !liqA || !liqB) return;
    try {
      setActionMessage('Adding liquidity: waiting for approvals / signature...');
      let amountADesired = parseUnits(liqA, tokenADecimals);
      let amountBDesired = parseUnits(liqB, tokenBDecimals);

      if (hasBootstrappedLiquidity && liquidityReserves) {
        if (liqEditedSide === 'A') {
          amountBDesired = (amountADesired * liquidityReserves.reserveB) / liquidityReserves.reserveA;
          setLiqB(formatInputAmount(amountBDesired, tokenBDecimals));
        } else {
          amountADesired = (amountBDesired * liquidityReserves.reserveA) / liquidityReserves.reserveB;
          setLiqA(formatInputAmount(amountADesired, tokenADecimals));
        }
      }

    const deadline = BigInt(Math.floor(Date.now() / 1000) + 60 * 10);
      await approveIfNeeded(selectedTokenA, amountADesired);
      await approveIfNeeded(selectedTokenB, amountBDesired);

      const txHash = await writeContractAsync({
      address: deployment.router,
      abi: routerAbi,
      functionName: 'addLiquidity',
        args: [selectedTokenA, selectedTokenB, amountADesired, amountBDesired, 0n, 0n, address, deadline],
      });
      await trackTransaction(txHash, 'Add liquidity');
    } catch (err) {
      setTxStatus('failed');
      const msg = err instanceof Error ? err.message : 'Add liquidity failed.';
      setActionMessage(`Add liquidity failed: ${msg}`);
    }
  };

  const removeLiquidity = async () => {
    if (!address || invalidConfig || !removeLpAmount) return;
    if (!pairAddress || pairAddress === '0x0000000000000000000000000000000000000000') {
      setActionMessage('Pair not found for current token pair.');
      return;
    }
    try {
      setActionMessage('Removing liquidity: waiting for LP approval / signature...');
      const lpAmount = parseUnits(removeLpAmount, 18);
      const deadline = BigInt(Math.floor(Date.now() / 1000) + 60 * 10);

      await approveIfNeeded(pairAddress as `0x${string}`, lpAmount);
      const txHash = await writeContractAsync({
        address: deployment.router,
        abi: routerAbi,
        functionName: 'removeLiquidity',
        args: [selectedTokenA, selectedTokenB, lpAmount, 0n, 0n, address, deadline],
      });
      await trackTransaction(txHash, 'Remove liquidity');
    } catch (err) {
      setTxStatus('failed');
      const msg = err instanceof Error ? err.message : 'Remove liquidity failed.';
      setActionMessage(`Remove liquidity failed: ${msg}`);
    }
  };

  const copyTxHash = async () => {
    if (!latestTxHash) return;
    try {
      await navigator.clipboard.writeText(latestTxHash);
      setActionMessage('Transaction hash copied.');
    } catch {
      setActionMessage('Unable to copy hash in this browser.');
    }
  };

  const clearTxHistory = () => {
    setTxHistory([]);
    try {
      window.localStorage.removeItem(TX_HISTORY_KEY);
    } catch {
      // Ignore storage access errors.
    }
  };

  const applySlippagePreset = (value: string) => {
    setSlippagePct(value);
  };

  const dismissTxNotice = () => {
    setActionMessage('');
    setLatestTxHash('');
    setTxStatus('idle');
  };

  const formatRelativeTime = (timestamp: number) => {
    const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
    if (diffSec < 5) return 'just now';
    if (diffSec < 60) return `${diffSec}s ago`;
    const min = Math.floor(diffSec / 60);
    if (min < 60) return `${min}m ago`;
    const hr = Math.floor(min / 60);
    if (hr < 24) return `${hr}h ago`;
    const day = Math.floor(hr / 24);
    return `${day}d ago`;
  };

  return (
    <div className='page'>
      <header className='topbar'>
        <h1>BaseV2 Pro</h1>
        {!isConnected ? (
          <button className='primary' onClick={connectWallet} disabled={isPending}>
            <Wallet size={16} /> Connect MetaMask
          </button>
        ) : (
          <div className='wallet-actions'>
            {isWrongNetwork && (
              <button className='primary ghost' onClick={switchToBase} disabled={isSwitchingChain}>
                Switch to Base
              </button>
            )}
            <button className='primary ghost' onClick={disconnectWallet}>Disconnect</button>
          <div className='badge'>
              {chainId === 8453 ? 'Base Mainnet' : 'Wrong Network'} | {address?.slice(0, 6)}...{address?.slice(-4)}
            </div>
          </div>
        )}
      </header>

      {!isConnected && connectMessage && <p className='warn top-warn'>{connectMessage}</p>}

      <main className='grid'>
        <section className='panel'>
          <div className='tabs'>
            <button className={tab === 'swap' ? 'tab active' : 'tab'} onClick={() => setTab('swap')}>
              <Activity size={14} /> Swap
            </button>
            <button className={tab === 'liquidity' ? 'tab active' : 'tab'} onClick={() => setTab('liquidity')}>
              <Droplets size={14} /> Liquidity
            </button>
          </div>

          {tab === 'swap' ? (
            <div className='card swap-card'>
              <label>From</label>
              <div className='input-with-select'>
                <input
                  value={displayedSwapInput}
                  onChange={(e) => {
                    const value = e.target.value;
                    if (swapEditedSide === 'A') setAmountIn(value);
                    else {
                      setSwapEditedSide('A');
                      setAmountIn(value);
                    }
                  }}
                />
                <button className='token-select-btn' onClick={() => openTokenModal('A')}>
                  {tokenASymbol}
                </button>
                <button className='token-select-btn' onClick={() => setAmountIn(tokenABalanceFormatted)}>
                  Max
                </button>
              </div>
              <p className='hint'>Balance: {tokenABalanceFormatted || '0'} {tokenASymbol}</p>
              <div className='swap-direction-wrap'>
                <button className='swap-direction-btn' onClick={flipSwapDirection}>
                  <ArrowDown size={16} />
                </button>
              </div>
              <label>To</label>
              <div className='input-with-select'>
                <input
                  value={displayedSwapOutput}
                  onChange={(e) => {
                    const value = e.target.value;
                    if (swapEditedSide === 'B') setAmountOutInput(value);
                    else {
                      setSwapEditedSide('B');
                      setAmountOutInput(value);
                    }
                  }}
                />
                <button className='token-select-btn' onClick={() => openTokenModal('B')}>
                  {tokenBSymbol}
                </button>
                <button
                  className='token-select-btn'
                  onClick={() => {
                    setSwapEditedSide('B');
                    setAmountOutInput(tokenBBalanceFormatted);
                  }}
                >
                  Max
                </button>
              </div>
              <p className='hint'>Balance: {tokenBBalanceFormatted || '0'} {tokenBSymbol}</p>
              <div className='slippage-row'>
                <p className='hint'>Slippage {parsedSlippage}% | Route: {tokenASymbol} {'->'} {tokenBSymbol}</p>
                <button className='tab' onClick={() => setIsSlippageModalOpen(true)}>
                  <Settings size={14} />
                </button>
              </div>
              <button
                className='primary full'
                disabled={
                  !isConnected ||
                  invalidConfig ||
                  isWrongNetwork ||
                  !displayedSwapInput ||
                  !displayedSwapOutput ||
                  exceedsSwapBalance
                }
                onClick={swap}
              >
                Swap
              </button>
              {exceedsSwapBalance && <p className='warn'>Input exceeds available {tokenASymbol} balance.</p>}
            </div>
          ) : (
            <div className='card'>
              <h4 className='subcard-title'>Add Liquidity</h4>
              <label>Token A</label>
              <div className='input-with-select'>
                <input
                  value={liqA}
                  onChange={(e) => {
                    const value = e.target.value;
                    setLiqEditedSide('A');
                    setLiqA(value);
                    updateLiqBFromA(value);
                  }}
                />
                <button className='token-select-btn' onClick={() => openTokenModal('A')}>
                  {tokenASymbol}
                </button>
                <button className='token-select-btn' onClick={() => setLiqA(tokenABalanceFormatted)}>
                  Max
                </button>
              </div>
              <p className='hint'>Balance: {tokenABalanceFormatted || '0'} {tokenASymbol}</p>
              <label>Token B</label>
              <div className='input-with-select'>
                <input
                  value={liqB}
                  onChange={(e) => {
                    const value = e.target.value;
                    setLiqEditedSide('B');
                    setLiqB(value);
                    updateLiqAFromB(value);
                  }}
                />
                <button className='token-select-btn' onClick={() => openTokenModal('B')}>
                  {tokenBSymbol}
                </button>
                <button className='token-select-btn' onClick={() => setLiqB(tokenBBalanceFormatted)}>
                  Max
                </button>
              </div>
              <p className='hint'>Balance: {tokenBBalanceFormatted || '0'} {tokenBSymbol}</p>
              <p className='hint'>
                {hasBootstrappedLiquidity
                  ? 'Second amount auto-calculates by pool reserve ratio.'
                  : 'Initial liquidity: both amounts are manually set (you define the initial price).'}
              </p>
              <button
                className='primary full'
                disabled={
                  !isConnected ||
                  invalidConfig ||
                  isWrongNetwork ||
                  exceedsLiqABalance ||
                  exceedsLiqBBalance
                }
                onClick={addLiquidity}
              >
                Add Liquidity
              </button>
              {(exceedsLiqABalance || exceedsLiqBBalance) && (
                <p className='warn'>Liquidity input exceeds wallet balance.</p>
              )}
              <div className='divider' />
              <h4 className='subcard-title'>Remove Liquidity</h4>
              <label>Remove LP ({tokenASymbol}/{tokenBSymbol})</label>
              <div className='input-with-select'>
                <input
                  value={removeLpAmount}
                  placeholder='LP token amount'
                  onChange={(e) => setRemoveLpAmount(e.target.value)}
                />
                <button
                  className='token-select-btn'
                  onClick={() => setRemoveLpAmount(lpBalanceFormatted)}
                >
                  Max
                </button>
              </div>
              <p className='hint'>LP Balance: {lpBalanceFormatted || '0'}</p>
              <p className='hint'>
                Est. Receive: {removeEstimate.amountA} {tokenASymbol} + {removeEstimate.amountB} {tokenBSymbol}
              </p>
              <button
                className='primary full'
                disabled={
                  !isConnected ||
                  invalidConfig ||
                  isWrongNetwork ||
                  !removeLpAmount ||
                  exceedsRemoveBalance ||
                  !pairAddress ||
                  pairAddress === '0x0000000000000000000000000000000000000000'
                }
                onClick={removeLiquidity}
              >
                Remove Liquidity
              </button>
              {exceedsRemoveBalance && <p className='warn'>Remove amount exceeds LP balance.</p>}
            </div>
          )}
        </section>

        <section className='panel side'>
          <h3>Market Overview</h3>
          <div className='stat'>
            <span>Pair</span>
            <strong>{tokenASymbol} / {tokenBSymbol}</strong>
          </div>
          <div className='stat'>
            <span>Quote</span>
            <strong>{quote ? formatDisplay(quote, 4) : '0.0000'} {tokenBSymbol}</strong>
          </div>
          <h4 className='subcard-title'>Base Major Tokens</h4>
          {marketLoading ? (
            <p className='hint'>Loading market data...</p>
          ) : (
            marketRows.map((row) => (
              <div className='stat' key={row.symbol}>
                <span>{row.symbol}</span>
                <strong>
                  ${formatDisplay(String(row.priceUsd), 4)}{' '}
                  <span className={row.change24h >= 0 ? 'up' : 'down'}>
                    ({row.change24h >= 0 ? '+' : ''}
                    {row.change24h.toFixed(2)}%)
                  </span>
                </strong>
              </div>
            ))
          )}
          {invalidConfig && <p className='warn'>Router or token addresses are not configured correctly.</p>}
        </section>
      </main>
      {isTokenModalOpen && (
        <div className='token-modal-overlay' onClick={() => setIsTokenModalOpen(false)}>
          <div className='token-modal' onClick={(e) => e.stopPropagation()}>
            <div className='token-modal-head'>
              <h4>Select Token</h4>
              <button className='token-modal-close' onClick={() => setIsTokenModalOpen(false)}>
                ×
              </button>
            </div>
            <input
              className='token-modal-input'
              placeholder='Paste token contract address'
              value={modalTokenInput}
              onChange={(e) => setModalTokenInput(e.target.value)}
            />
            <div className='token-modal-actions'>
              <button className='tab' onClick={() => setIsTokenModalOpen(false)}>
                Cancel
              </button>
              <button className='primary' onClick={confirmTokenSelection}>
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
      {isSlippageModalOpen && (
        <div className='token-modal-overlay' onClick={() => setIsSlippageModalOpen(false)}>
          <div className='token-modal' onClick={(e) => e.stopPropagation()}>
            <div className='token-modal-head'>
              <h4>Slippage Tolerance</h4>
              <button className='token-modal-close' onClick={() => setIsSlippageModalOpen(false)}>
                ×
              </button>
            </div>
            <div className='slippage-presets'>
              <button className='tab' onClick={() => applySlippagePreset('0.1')}>0.1%</button>
              <button className='tab' onClick={() => applySlippagePreset('0.5')}>0.5%</button>
              <button className='tab' onClick={() => applySlippagePreset('1')}>1%</button>
            </div>
            <input
              className='token-modal-input'
              placeholder='Custom slippage %'
              value={slippagePct}
              onChange={(e) => setSlippagePct(e.target.value)}
            />
            <p className='hint'>Suggested range: 0.1% - 1%. Too low may fail; too high may cause poor execution.</p>
            <div className='token-modal-actions'>
              <button className='primary' onClick={() => setIsSlippageModalOpen(false)}>
                Done
              </button>
            </div>
          </div>
        </div>
      )}
      {(actionMessage || latestTxHash) && (
        <div className={`tx-notice ${txStatus}`}>
          <div className='tx-notice-head'>
            {actionMessage && <p>{actionMessage}</p>}
            <button className='token-modal-close tx-close' onClick={dismissTxNotice}>
              ×
            </button>
          </div>
          {latestTxHash && (
            <div className='tx-actions'>
              <code>{latestTxHash.slice(0, 10)}...{latestTxHash.slice(-8)}</code>
              <button className='tab' onClick={copyTxHash}>Copy</button>
              <a href={`https://basescan.org/tx/${latestTxHash}`} target='_blank' rel='noreferrer'>
                View on BaseScan
              </a>
            </div>
          )}
        </div>
      )}
      {txHistory.length > 0 && (
        <div className='tx-history'>
          <div className='tx-history-head'>
            <h4>Recent Transactions</h4>
            <button className='tab' onClick={clearTxHistory}>
              Clear History
            </button>
          </div>
          {txHistory.map((tx) => (
            <div className='tx-history-item' key={tx.hash}>
              <span>{tx.action}</span>
              <span className={`tx-pill ${tx.status}`}>{tx.status}</span>
              <span className='tx-time'>{formatRelativeTime(tx.createdAt)}</span>
              <a href={`https://basescan.org/tx/${tx.hash}`} target='_blank' rel='noreferrer'>
                {tx.hash.slice(0, 10)}...{tx.hash.slice(-8)}
              </a>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default App;
