export const STUDIONET_CHAIN_ID_HEX = '0xf22f';
export const STUDIONET_PARAMS = {
  chainId: STUDIONET_CHAIN_ID_HEX,
  chainName: 'GenLayer Studio Network',
  rpcUrls: ['https://studio.genlayer.com/api'],
  nativeCurrency: { name: 'GEN', symbol: 'GEN', decimals: 18 },
};

export function validateSha256(s) {
  return typeof s === 'string' && /^[0-9a-f]{64}$/i.test(s.trim());
}

export function validateHttpsUrl(s) {
  try {
    const u = new URL((s || '').trim());
    return u.protocol === 'https:' && !u.username && !u.password && u.hostname.includes('.');
  } catch {
    return false;
  }
}

export async function switchToStudionet(provider) {
  try {
    await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: STUDIONET_CHAIN_ID_HEX }] });
  } catch (err) {
    if (err && err.code === 4902) {
      await provider.request({ method: 'wallet_addEthereumChain', params: [STUDIONET_PARAMS] });
    } else {
      throw err;
    }
  }
}
