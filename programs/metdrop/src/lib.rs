use anchor_lang::prelude::*;
use anchor_lang::solana_program::{
    hash::hashv,
    instruction::{AccountMeta, Instruction},
    program::{invoke, invoke_signed},
};

declare_id!("BzkDfPxb6yGFJtSP9g2LVJke6aeK2qyiAvW9VZ6ujJvs");

pub const MERKLE_DISTRIBUTOR_ID: Pubkey = pubkey!("DiSLRwcSFvtwvMWSs7ubBMvYRaYNYupa76ZSuYLe6D7j");

#[derive(AnchorSerialize, AnchorDeserialize)]
pub struct NewClaimArgs {
    pub amount_unlocked: u64,
    pub amount_locked: u64,
    // Each proof node is a 32-byte hash
    pub proof: Vec<[u8; 32]>,
}

fn sighash(namespace: &str, name: &str) -> [u8; 8] {
    let preimage_array = [namespace.as_bytes(), name.as_bytes()];
    let preimage = preimage_array.as_slice();
    let hash = hashv(preimage);
    let mut out = [0u8; 8];
    out.copy_from_slice(&hash.to_bytes()[..8]);
    out
}

#[program]
pub mod metdrop {
    use super::*;

    pub fn cpi_new_claim(
        ctx: Context<CpiNewClaim>,
        args: NewClaimArgs,
        // If `claimant` is a PDA, provide seeds; otherwise pass an empty vec.
        claimant_seeds: Vec<Vec<u8>>,
        claimant_bump: Option<u8>,
    ) -> Result<()> {
        let mut data = sighash("global", "new_claim").to_vec();
        data.extend_from_slice(&args.try_to_vec()?);

        let metas = vec![
            AccountMeta::new(ctx.accounts.distributor.key(), true),
            AccountMeta::new(ctx.accounts.claim_status.key(), true),
            AccountMeta::new(ctx.accounts.from.key(), true),
            AccountMeta::new(ctx.accounts.to.key(), true),
            AccountMeta::new(ctx.accounts.claimant.key(), true),
            AccountMeta::new_readonly(ctx.accounts.token_program.key(), false),
            AccountMeta::new_readonly(ctx.accounts.system_program.key(), false),
        ];

        let ix = Instruction {
            program_id: MERKLE_DISTRIBUTOR_ID,
            accounts: metas,
            data,
        };

        let account_infos = &[
            ctx.accounts.distributor.to_account_info(),
            ctx.accounts.claim_status.to_account_info(),
            ctx.accounts.from.to_account_info(),
            ctx.accounts.to.to_account_info(),
            ctx.accounts.claimant.to_account_info(),
            ctx.accounts.token_program.to_account_info(),
            ctx.accounts.system_program.to_account_info(),
        ];

        if let Some(bump) = claimant_bump {
            let mut seed_slices: Vec<&[u8]> = claimant_seeds.iter().map(|v| v.as_slice()).collect();
            let bump_slice = [bump];
            seed_slices.push(&bump_slice);

            let seeds_vec: Vec<&[&[u8]]> = vec![&seed_slices];
            invoke_signed(&ix, account_infos, &seeds_vec)?;
        } else {
            invoke(&ix, account_infos)?;
        }

        Ok(())
    }
}

#[derive(Accounts)]
pub struct CpiNewClaim<'info> {
    /// CHECK: MerkleDistributor state account (mut)
    #[account(mut)]
    pub distributor: UncheckedAccount<'info>,

    /// CHECK: ClaimStatus PDA (mut) — seeds: ["ClaimStatus", claimant, distributor]
    #[account(mut)]
    pub claim_status: UncheckedAccount<'info>,

    /// CHECK: Distributor's token vault ATA (mut)
    #[account(mut)]
    pub from: UncheckedAccount<'info>,

    /// CHECK: Recipient token account (mut)
    #[account(mut)]
    pub to: UncheckedAccount<'info>,

    /// If your claimant is a PDA, it can sign via invoke_signed.
    /// If it's a wallet, it must sign the outer transaction.
    #[account(mut, signer)]
    pub claimant: Signer<'info>,

    /// CHECK: SPL Token program passed to the merkle distributor CPI
    pub token_program: UncheckedAccount<'info>,
    /// CHECK: System program passed to the merkle distributor CPI
    pub system_program: UncheckedAccount<'info>,
}
