import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "genlayer-js";
import { studionet } from "genlayer-js/chains";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const proof = JSON.parse(fs.readFileSync(path.join(ROOT, "deployments/live-proof.json"), "utf8"));
const deployment = JSON.parse(fs.readFileSync(path.join(ROOT, "docs/deployment.json"), "utf8"));

if (proof.contractAddress !== deployment.contractAddress) {
  throw new Error(`Address mismatch: ${proof.contractAddress} != ${deployment.contractAddress}`);
}

const client = createClient({ chain: studionet });
const address = proof.contractAddress;

const version = await client.readContract({ address, functionName: "get_version", args: [] });
const claim = JSON.parse(
  await client.readContract({ address, functionName: "get_claim", args: [proof.sampleIds.claimId] })
);
const verdict = JSON.parse(
  await client.readContract({ address, functionName: "get_verdict", args: [proof.sampleIds.verdictId] })
);
const verdicts = JSON.parse(
  await client.readContract({ address, functionName: "list_verdicts", args: [0, 20] })
);

if (claim.status !== "finalized") {
  throw new Error(`Expected finalized claim, got ${claim.status}`);
}

console.log(
  JSON.stringify(
    {
      ok: true,
      network: proof.network,
      chainId: proof.chainId,
      contractAddress: address,
      version,
      claimStatus: claim.status,
      assessmentCount: claim.assessment_ids.length,
      verdictId: verdict.id,
      classification: verdict.classification,
      totalVerdicts: verdicts.total ?? verdicts.items?.length ?? 0,
    },
    null,
    2
  )
);
