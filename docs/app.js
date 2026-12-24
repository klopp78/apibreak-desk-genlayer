import { createClient, abi } from 'https://esm.sh/genlayer-js@2.0.0';
import { studionet } from 'https://esm.sh/genlayer-js@2.0.0/chains';
import { TransactionHashVariant } from 'https://esm.sh/genlayer-js@2.0.0/types';
import { STUDIONET_CHAIN_ID_HEX, STUDIONET_PARAMS, validateSha256, validateHttpsUrl, switchToStudionet } from './client-core.js';

if (typeof document !== 'undefined') {
  let deployment = null;
  let walletAccount = null;
  let provider = null;
  const readClient = createClient({ chain: studionet });
  const logEl = document.getElementById('tx-log');
  const detailEl = document.getElementById('detail-box');
  const statusEl = document.getElementById('wallet-status');

  const log = (msg) => { logEl.textContent = msg; };

  async function init() {
    deployment = await (await fetch('./deployment.json')).json();
    const metaEl = document.getElementById('contract-meta');
    if (!deployment.deployed || !deployment.contract) {
      metaEl.textContent = 'Deployment pending — contract address not yet published.';
      return;
    }
    metaEl.innerHTML = `Network: <b>${deployment.network} (${deployment.chain_id})</b> · Contract: <code>${deployment.contract}</code> · Version: <code>${deployment.version}</code>`;
    await refreshLists();
  }

  async function readMethod(fn, args = []) {
    return readClient.readContract({
      address: deployment.contract,
      functionName: fn,
      args,
      transactionHashVariant: TransactionHashVariant.LATEST_FINAL,
    });
  }

  async function refreshLists() {
    if (!deployment?.contract) return;
    const [pols, clms, vds] = await Promise.all([
      readMethod('list_policies', [0n, 20n]).then(JSON.parse),
      readMethod('list_claims', [0n, 20n]).then(JSON.parse),
      readMethod('list_verdicts', [0n, 20n]).then(JSON.parse),
    ]);
    renderList('list-policies', pols.items, 'get_policy');
    renderList('list-claims', clms.items, 'get_claim');
    renderList('list-verdicts', vds.items, 'get_verdict');
  }

  function renderList(elId, items, getter) {
    const ul = document.getElementById(elId);
    ul.innerHTML = '';
    for (const id of items) {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.textContent = id;
      btn.onclick = async () => {
        const raw = await readMethod(getter, [id]);
        detailEl.textContent = JSON.stringify(JSON.parse(raw), null, 2);
      };
      li.appendChild(btn);
      ul.appendChild(li);
    }
  }

  async function writeMethod(fn, args, readGetter) {
    if (!walletAccount || !provider) throw new Error('Connect wallet first');
    const writeClient = createClient({ chain: studionet, account: walletAccount, provider });
    const call = { address: deployment.contract, functionName: fn, args, value: 0n };
    log(`Estimating fees for ${fn}...`);
    const est = await writeClient.estimateTransactionFeesForWrite(call);
    log(`Sending ${fn}...`);
    const hash = await writeClient.writeContract({ ...call, fees: { distribution: est.distribution, feeValue: est.feeValue } });
    log(`Tx sent: ${hash}\nWaiting for FINALIZED...`);
    const receipt = await readClient.waitForTransactionReceipt({ hash, waitUntil: 'finalized', fullTransaction: true });
    let decoded = null;
    const rawResult = receipt.consensus_data?.leader_receipt?.[0]?.result || receipt.data;
    try { decoded = abi.calldata.decode(rawResult); } catch {}
    let record = null;
    if (readGetter && typeof decoded === 'string') {
      record = JSON.parse(await readMethod(readGetter, [decoded]));
    }
    log(`FINALIZED ${fn}\nTx: ${hash}\nReturned ID: ${decoded}\nRecord:\n${JSON.stringify(record, null, 2)}`);
    await refreshLists();
  }

  document.getElementById('btn-connect').onclick = async () => {
    provider = window.ethereum;
    if (!provider) return log('No EIP-1193 wallet provider found.');
    const accs = await provider.request({ method: 'eth_requestAccounts' });
    walletAccount = accs[0];
    statusEl.textContent = `${walletAccount.slice(0, 6)}...${walletAccount.slice(-4)}`;
  };

  document.getElementById('btn-switch-net').onclick = async () => {
    provider = window.ethereum;
    if (!provider) return log('No wallet provider found.');
    await switchToStudionet(provider);
    log('Switched to Studionet (61999).');
  };

  document.getElementById('btn-refresh').onclick = refreshLists;
  document.getElementById('btn-reg-policy').onclick = () => writeMethod('register_policy', [
    document.getElementById('pol-name').value,
    document.getElementById('pol-url').value,
    document.getElementById('pol-sha').value,
    document.getElementById('pol-rule').value,
    BigInt(document.getElementById('pol-cw').value || '3600'),
  ], 'get_policy').catch((e) => log(e.message));

  document.getElementById('btn-file-claim').onclick = () => writeMethod('file_break_claim', [
    document.getElementById('clm-pid').value,
    document.getElementById('clm-sym').value,
    document.getElementById('clm-url').value,
    document.getElementById('clm-sha').value,
    document.getElementById('clm-sum').value,
  ], 'get_claim').catch((e) => log(e.message));

  document.getElementById('btn-assess').onclick = () => writeMethod('assess_claim', [
    document.getElementById('act-cid').value,
  ], 'get_assessment').catch((e) => log(e.message));

  document.getElementById('btn-appeal').onclick = () => writeMethod('appeal_claim', [
    document.getElementById('act-cid').value,
    document.getElementById('app-url').value,
    document.getElementById('app-sha').value,
    document.getElementById('app-rat').value,
  ], null).catch((e) => log(e.message));

  document.getElementById('btn-finalize').onclick = () => writeMethod('finalize_claim', [
    document.getElementById('act-cid').value,
  ], 'get_verdict').catch((e) => log(e.message));

  init().catch((e) => log(e.message));
}
