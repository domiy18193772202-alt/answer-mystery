# Gate 5.5 F1 — Image Performance Report

Date: 2026-08-27

## Scope

Gate 5.5 introduced four world editorial images.

F1 optimized those runtime assets without changing their composition or 1536x1024 source dimensions.

## Before

Original PNG total:

8409274 bytes

## After

world-afterlight-editorial.webp   156592 bytes
world-jianghu-editorial.webp      180622 bytes
world-journey-west-editorial.webp 202396 bytes
world-shanhai-editorial.webp      191316 bytes

Final WebP total:

730926 bytes

## Reduction

Bytes saved:

7678348 bytes

Total reduction:

91.31%

Final asset payload is below the Gate 5.5 F1 preferred target of approximately 1 MB.

## Runtime contract

- Final Gate 5.5 world runtime assets use WebP.
- Original Gate 5.5 PNG runtime assets have been removed from the final asset directory.
- No visual composition or world identity redesign was performed as part of this optimization.

IMAGE_PERFORMANCE_F1=PASS
FINAL_WORLD_ASSET_FORMAT=WEBP
FINAL_WORLD_ASSET_TOTAL_BYTES=730926
ORIGINAL_WORLD_ASSET_TOTAL_BYTES=8409274
REDUCTION_PERCENT=91.31
