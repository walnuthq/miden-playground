// "Miden's Post-Quantum and Post-AI Roadmap" (December 2026), which steps 1
// and 6 link to. Their copy was checked against it: the chain never sees the
// signature (step 1); Falcon rests on lattices and Miden is evaluating
// hash-based schemes; validators, some encryption and bridges still rely on
// ECDSA or elliptic curves (step 6). After an update of the article, read
// both steps again.
export const PQAI_ROADMAP_URL = "https://www.miden.xyz/blog/miden-pqai-roadmap";

// The article's "Bread demo: switching from ECDSA to Falcon" video, linked
// from step 6's last paragraph. That paragraph dates: it says new Bread
// accounts start on ECDSA and that only guarded accounts can switch
// (December 2026).
export const BREAD_FALCON_DEMO_URL =
  "https://x.com/0xMiden/status/2128853579754532882";
