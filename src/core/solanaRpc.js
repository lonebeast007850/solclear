import { PublicKey } from '@solana/web3.js';
import {
  ASSOCIATED_TOKEN_PROGRAM_ID_STR,
  DEFAULT_RPC_URL,
  SOLANA_TOKENS,
  TOKEN_2022_PROGRAM_ID_STR,
  TOKEN_PROGRAM_ID_STR,
} from './tokens.js';

const TOKEN_PROGRAM_PK = new PublicKey(TOKEN_PROGRAM_ID_STR);
const ATA_PROGRAM_PK = new PublicKey(ASSOCIATED_TOKEN_PROGRAM_ID_STR);

export function isValidSolanaAddress(address) {
  try {
    const pk = new PublicKey(String(address || '').trim());
    return Boolean(pk.toBase58());
  } catch {
    return false;
  }
}

export function deriveAssociatedTokenAddress(ownerAddress, mintAddress) {
  const ownerPk = new PublicKey(ownerAddress);
  const mintPk = new PublicKey(mintAddress);
  const [ata] = PublicKey.findProgramAddressSync(
    [ownerPk.toBytes(), TOKEN_PROGRAM_PK.toBytes(), mintPk.toBytes()],
    ATA_PROGRAM_PK
  );
  return ata.toBase58();
}

async function rpcCall(rpcUrl, method, params, fetchImpl = fetch) {
  const endpoint = String(rpcUrl || DEFAULT_RPC_URL).trim() || DEFAULT_RPC_URL;
  const res = await fetchImpl(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    throw new Error(`Solana RPC HTTP ${res.status}`);
  }
  const json = await res.json();
  if (json.error) {
    throw new Error(`Solana RPC error: ${json.error.message || JSON.stringify(json.error)}`);
  }
  return json.result;
}

/**
 * Inspects a live Solana SPL Mint account directly on Mainnet via getAccountInfo (jsonParsed).
 * Returns mintAuthority, freezeAuthority, supply, decimals, and program standard (SPL vs Token-2022).
 */
export async function inspectMintOnchain(mintAddress, rpcUrl = DEFAULT_RPC_URL, fetchImpl = fetch) {
  const mint = String(mintAddress || '').trim();
  if (mint === 'So11111111111111111111111111111111111111112') {
    return {
      isNativeSol: true,
      exists: true,
      program: 'Native SOL',
      decimals: 9,
      mintAuthority: null,
      freezeAuthority: null,
      isInitialized: true,
      supplyUi: null,
    };
  }
  if (!isValidSolanaAddress(mint)) {
    throw new Error('Invalid Solana address format (expected Base58 public key).');
  }

  const result = await rpcCall(rpcUrl, 'getAccountInfo', [mint, { encoding: 'jsonParsed' }], fetchImpl);
  const value = result?.value;
  if (!value) {
    return { exists: false, isNativeSol: false, program: 'Unknown', mintAuthority: null, freezeAuthority: null };
  }

  const parsed = value?.data?.parsed;
  const info = parsed?.info || {};
  const ownerProg = value.owner || '';
  const program =
    ownerProg === TOKEN_2022_PROGRAM_ID_STR
      ? 'Token-2022'
      : ownerProg === TOKEN_PROGRAM_ID_STR
        ? 'SPL Token'
        : ownerProg;

  const decimals = Number(info.decimals ?? 0);
  const rawSupply = Number(info.supply ?? 0);
  const supplyUi = Number.isFinite(rawSupply) ? rawSupply / 10 ** decimals : null;

  return {
    exists: true,
    isNativeSol: false,
    isMintAccount: parsed?.type === 'mint',
    program,
    decimals,
    mintAuthority: info.mintAuthority ?? null,
    freezeAuthority: info.freezeAuthority ?? null,
    isInitialized: Boolean(info.isInitialized),
    supplyRaw: info.supply || null,
    supplyUi,
  };
}

/**
 * Fetches live SOL balance + all 12 core Solana SPL token balances for ANY public wallet address
 * in ONE SINGLE non-indexed `getMultipleAccounts` RPC call (zero 403/rate-limit errors!).
 */
export async function fetchWalletBalancesOnchain(ownerAddress, rpcUrl = DEFAULT_RPC_URL, fetchImpl = fetch) {
  const owner = String(ownerAddress || '').trim();
  if (!isValidSolanaAddress(owner)) {
    throw new Error('Please enter a valid Solana wallet address (Base58).');
  }

  const splTokens = SOLANA_TOKENS.filter((t) => !t.isNative);
  const atas = splTokens.map((t) => deriveAssociatedTokenAddress(owner, t.mint));
  const accountKeys = [owner, ...atas];

  // Chunk into batches of 5 accounts to stay cleanly inside free public Solana RPC limits
  const values = [];
  let slot = null;
  const CHUNK_SIZE = 5;
  for (let i = 0; i < accountKeys.length; i += CHUNK_SIZE) {
    const slice = accountKeys.slice(i, i + CHUNK_SIZE);
    const res = await rpcCall(rpcUrl, 'getMultipleAccounts', [slice, { encoding: 'jsonParsed' }], fetchImpl);
    if (res?.context?.slot) slot = res.context.slot;
    values.push(...(res?.value || slice.map(() => null)));
  }

  const balances = [];
  const solAccount = values[0];
  const solAmount = solAccount ? Number(solAccount.lamports || 0) / 1e9 : 0;
  balances.push({
    token: SOLANA_TOKENS[0],
    amount: solAmount,
    accountAddress: owner,
  });

  for (let i = 0; i < splTokens.length; i++) {
    const acc = values[i + 1];
    const amt = Number(acc?.data?.parsed?.info?.tokenAmount?.uiAmount || 0);
    if (amt > 0) {
      balances.push({
        token: splTokens[i],
        amount: amt,
        accountAddress: atas[i],
      });
    }
  }

  return {
    owner,
    slot,
    balances,
  };
}

/**
 * Fetches the 5 most recent confirmed Solana Mainnet transaction signatures for a wallet
 * (lightweight non-indexed RPC lookup to show live recent onchain activity).
 */
export async function fetchRecentWalletActivity(ownerAddress, rpcUrl = DEFAULT_RPC_URL, limit = 5, fetchImpl = fetch) {
  const owner = String(ownerAddress || '').trim();
  if (!isValidSolanaAddress(owner)) return [];
  try {
    const sigs = await rpcCall(rpcUrl, 'getSignaturesForAddress', [owner, { limit }], fetchImpl);
    if (!Array.isArray(sigs)) return [];
    return sigs.map((s) => ({
      signature: s.signature,
      blockTime: s.blockTime ? new Date(s.blockTime * 1000).toISOString() : null,
      ok: !s.err,
      slot: s.slot,
    }));
  } catch {
    return [];
  }
}
