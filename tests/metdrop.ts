import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { PublicKey, SystemProgram, ComputeBudgetProgram, TransactionInstruction } from "@solana/web3.js";
import { getAssociatedTokenAddressSync, createAssociatedTokenAccountIdempotentInstruction } from "@solana/spl-token";
import BN from "bn.js";
import { Metdrop } from "../target/types/metdrop";

describe("metdrop", () => {
  anchor.setProvider(anchor.AnchorProvider.env());
  const provider = anchor.getProvider() as anchor.AnchorProvider;
  const program = anchor.workspace.metdrop as Program<Metdrop>;

  const MERKLE_DISTRIBUTOR_ID = new PublicKey("DiSLRwcSFvtwvMWSs7ubBMvYRaYNYupa76ZSuYLe6D7j");
  const distributor = new PublicKey("481GvpSze53UVR9MS2VGQmVexV1YVyeboowp1mN11EF8");
  const fromVault  = new PublicKey("8RAMAYFagTAePoHZqgn3ctxy6Gc7TJpXLjRXzwRSfsbu"); // source vault
  const mint       = new PublicKey("METvsvVRapdj9cFLzq4Tr43xK4tAjQfwX76z3n6mWQL");
  const tokenProgram = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
  const systemProgram = SystemProgram.programId;

  // claimant = your wallet (EOA). If you want a PDA claimant, derive it and set it here.
  const claimant = provider.wallet.publicKey;

  // Derive ClaimStatus PDA: ["ClaimStatus", claimant, distributor]
  function deriveClaimStatus(claimantPk: PublicKey, distributorPk: PublicKey) {
    return PublicKey.findProgramAddressSync(
      [Buffer.from("ClaimStatus"), claimantPk.toBuffer(), distributorPk.toBuffer()],
      MERKLE_DISTRIBUTOR_ID
    );
  }
  const [claimStatus] = deriveClaimStatus(claimant, distributor);

  // Derive claimant's MET ATA (destination). Allow owner to be a PDA if you switch claimant.
  const toAta = getAssociatedTokenAddressSync(mint, claimant, true);

  // Example numbers: replace with your claimant’s values
  const amountUnlocked = new BN(2209503546); // u64
  const amountLocked   = new BN(0);          // u64

  // Replace with your real proof. Each node is 32 bytes.
  // If you have Buffers: const proof: number[][] = proofBufs.map(b => Array.from(b));
  const proof: number[][] = [
    // [h0,h1,...,h31], ...
  ];
  // ==============================================

  it("claim!", async () => {
    // 1) ensure claimant’s ATA exists (like explorer’s “Create Idempotent”)
    const createAtaIx = createAssociatedTokenAccountIdempotentInstruction(
      provider.wallet.publicKey, // payer
      toAta,
      claimant,
      mint
    );

    // 2) (optional) set a CU price similar to your example txs
    const cuPriceIx = ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 409367 }); // ~0.409367 lamports/CU

    // 3) If claimant is a PDA of *your* program:
    //    - set claimantPubkey to PDA
    //    - provide seeds and bump below
    // const [pdaClaimant, pdaBump] = PublicKey.findProgramAddressSync(
    //   [Buffer.from("my-seed")],
    //   program.programId
    // );
    // const claimantSeeds: number[][] = [Array.from(Buffer.from("my-seed"))];
    // const claimantBump: number | null = pdaBump;

    // Using EOA (wallet) claimant:
    const claimantSeeds: Buffer[] = [];  // no seeds
    const claimantBump: number | null = null;

    // 4) Fire the CPI
    const sig = await program.methods
      .cpiNewClaim(
        {
          amountUnlocked,
          amountLocked,
          proof, // Vec<[u8;32]>
        },
        claimantSeeds,      // [] for wallet claimant; PDA -> pass seeds
        claimantBump        // null for wallet claimant; PDA -> pass bump
      )
      .accounts({
        distributor,
        claimStatus,
        from: fromVault,
        to: toAta,
        claimant,           // wallet or PDA pubkey
        tokenProgram,
        systemProgram,
      })
      .preInstructions([createAtaIx as TransactionInstruction, cuPriceIx as TransactionInstruction])
      .rpc();

    console.log("Claim tx signature:", sig);
  });
});
