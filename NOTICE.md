# Third-Party Notices and Attribution

This project was built for **Aevum Builder Challenge #1** on QDay Aevum Testnet (Chain ID `44005`).

## Attributions

1. **QDay Aevum Starter Kit (`qday-io/aevum-starter-kit`)**
   - Copyright (c) 2026 PQA Labs
   - License: MIT
   - Source: https://github.com/qday-io/aevum-starter-kit
   - Reused/adapted ideas & tooling:
     - `tools/check-shanghai.mjs` (bytecode scanner preventing Cancun-only opcodes `BLOBHASH`, `BLOBBASEFEE`, `TLOAD`, `TSTORE`, `MCOPY` on Aevum's Shanghai EVM)
     - Aevum Testnet chain constants (`44005`, `tUSD8` address `0x456569838f1d43009A91ebA4263147Afd7233483`, 1,000-block `eth_getLogs` chunking pattern, legacy tx usage, and EIP-3009 `receiveWithAuthorization` flow).

2. **OpenZeppelin Contracts**
   - License: MIT
   - Source: https://github.com/OpenZeppelin/openzeppelin-contracts
   - Used for `IERC20` and `SafeERC20` patterns (avoiding `*Transient` modules due to Aevum Shanghai EVM compatibility).

3. **Foundry (`forge-std`)**
   - License: MIT / Apache-2.0
   - Source: https://github.com/foundry-rs/forge-std

4. **Frontend Stack**
   - Next.js, React, Tailwind CSS, Lucide Icons, and `viem` (MIT License).

5. **Typefaces** (loaded through `next/font/google`)
   - Unbounded, Instrument Sans and Geist Mono
   - License: SIL Open Font License 1.1

6. **Visual identity**
   - The aguayo band, tUSD8 coin, Bs note and QR glyph are original SVG illustrations drawn for this project (`web/src/components/visuals.tsx`). The Bs note is a generic design and does not reproduce any real banknote.
