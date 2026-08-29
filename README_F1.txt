ANSWER MYSTERY Gate 7 ChatGPT Continuation F1

Fixes the Studio preview-controls timeout from the first continuation run.
- Establishes the dev-only Studio session explicitly inside the Studio origin.
- Waits up to 3 minutes for the heavy authenticated Studio state.
- Writes login/UI diagnostics on failure.
- Captures Client and Studio Next.js server stdout/stderr.
- Does not reset, restore, stash, stage, commit, push, deploy, or recreate the preserved review DB.
