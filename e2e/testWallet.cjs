// Wallet uji: provider EIP-1193/EIP-6963 di browser, key tetap di proses Node.
const { createWalletClient, http, hexToBigInt } = require('viem');
const { privateKeyToAccount } = require('viem/accounts');

async function installWallet(page, { privateKey, rpcUrl, chainId = 1337, startChainId = chainId }) {
  const account = privateKeyToAccount(privateKey);
  const client = createWalletClient({ account, transport: http(rpcUrl) });
  const state = { chainId: startChainId, known: new Set([startChainId]), rejectNext: false, log: [] };
  const fail = (code, message) => Object.assign(new Error(message), { code });

  const handlers = {
    eth_requestAccounts: async () => [account.address],
    eth_accounts: async () => [account.address],
    eth_chainId: async () => `0x${state.chainId.toString(16)}`,
    wallet_switchEthereumChain: async ([{ chainId: id }]) => {
      if (!state.known.has(Number(id))) throw fail(4902, 'Unrecognized chain');
      state.chainId = Number(id);
      return null;
    },
    wallet_addEthereumChain: async ([{ chainId: id }]) => {
      state.known.add(Number(id));
      return null;
    },
    personal_sign: async ([data]) => account.signMessage({ message: { raw: data } }),
    eth_signTypedData_v4: async ([, json]) => account.signTypedData(JSON.parse(json)),
    eth_sendTransaction: async ([tx]) =>
      client.sendTransaction({
        chain: null,
        to: tx.to,
        data: tx.data,
        value: tx.value ? hexToBigInt(tx.value) : 0n,
      }),
  };
  const needsApproval = new Set(['personal_sign', 'eth_signTypedData_v4', 'eth_sendTransaction']);

  await page.exposeFunction('__walletRequest', async ({ method, params = [] }) => {
    state.log.push(method);
    try {
      // rejectNext: true untuk permintaan berikutnya, atau nama method yang ditolak
      if (needsApproval.has(method) && (state.rejectNext === true || state.rejectNext === method)) {
        state.rejectNext = false;
        throw fail(4001, 'User rejected the request.');
      }
      return { result: await (handlers[method] ? handlers[method](params) : client.request({ method, params })) };
    } catch (err) {
      return { error: { code: err.code ?? -32603, message: err.shortMessage || err.message } };
    }
  });
  await page.addInitScript(() => {
    const provider = {
      on() {},
      removeListener() {},
      async request(args) {
        const { result, error } = await window.__walletRequest(args);
        if (error) throw Object.assign(new Error(error.message), { code: error.code });
        return result;
      },
    };
    window.ethereum = provider;
    const detail = Object.freeze({
      info: { uuid: '00000000-0000-4000-8000-000000000001', name: 'Test Wallet', icon: 'data:,', rdns: 'test.rimba' },
      provider,
    });
    const announce = () => window.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail }));
    window.addEventListener('eip6963:requestProvider', announce);
    announce();
  });
  return { address: account.address, state };
}

module.exports = { installWallet };
