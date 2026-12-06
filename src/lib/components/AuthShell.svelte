<script lang="ts">
  import type { Snippet } from 'svelte';

  /** Shared frame for the signed-out pages: wordmark, tagline, one card. */
  let { title, children, footer }: { title: string; children: Snippet; footer?: Snippet } = $props();
</script>

<svelte:head><title>{title} · Bean Ledger</title></svelte:head>

<div class="auth-page">
  <div class="auth-brand">
    <a href="/" class="auth-wordmark" aria-label="Bean Ledger home">
      <img class="light-wordmark" src="/images/ledger/wordmark-primary.svg" alt="Bean Ledger" />
      <img class="dark-wordmark" src="/images/ledger/wordmark-on-dark.svg" alt="Bean Ledger" />
    </a>
    <p class="auth-tagline">Roast production planning</p>
  </div>

  <section class="auth-card" aria-labelledby="auth-title">
    <h1 id="auth-title">{title}</h1>
    <div class="auth-body">{@render children()}</div>
    {#if footer}<div class="auth-footer">{@render footer()}</div>{/if}
  </section>
</div>

<style>
  .auth-page {
    min-height: 100vh;
    padding: 48px 20px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 28px;
    background: var(--bg);
  }
  .auth-brand { display: flex; flex-direction: column; align-items: center; gap: 14px; }
  .auth-wordmark { display: block; line-height: 0; border-bottom: 1px solid var(--text); }
  .auth-wordmark img { width: 190px; height: auto; display: block; }
  .dark-wordmark { display: none !important; }
  :global([data-theme="dark"]) .auth-wordmark .light-wordmark { display: none !important; }
  :global([data-theme="dark"]) .auth-wordmark .dark-wordmark { display: block !important; }
  .auth-tagline { margin: 0; font-size: 11px; text-transform: uppercase; letter-spacing: 0.16em; color: var(--text-muted); }

  .auth-card { width: 100%; max-width: 400px; background: var(--bg-raised); border: 1px solid var(--text); border-top-width: 4px; }
  h1 { margin: 0; padding: 14px 20px; border-bottom: 1px solid var(--border); font-size: 14px; font-weight: 700; color: var(--text); }
  .auth-body { padding: 20px; display: flex; flex-direction: column; gap: 16px; font-size: 13px; line-height: 1.6; }
  .auth-footer { padding: 12px 20px; border-top: 1px solid var(--border); display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; font-size: 12px; }

  .auth-body :global(p) { margin: 0; }
  .auth-body :global(form) { display: flex; flex-direction: column; gap: 16px; }
  .auth-body :global(.form-group) { display: flex; flex-direction: column; gap: 6px; }
  .auth-body :global(label) { font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-muted); }
  .auth-body :global(input) {
    width: 100%; padding: 11px 12px; border: 1px solid var(--border); border-radius: 0;
    background: var(--bg-raised); color: var(--text); font: inherit; font-size: 13px;
  }
  .auth-body :global(input:focus) { outline: 2px solid var(--accent); outline-offset: 0; border-color: var(--accent); }
  .auth-body :global(input:disabled) { background: var(--bg-sunken); cursor: not-allowed; }
  .auth-body :global(button[type='submit']) {
    min-height: 44px; padding: 12px; border: 1px solid var(--text); border-radius: 0;
    background: var(--text); color: var(--bg); font: inherit; font-weight: 700; cursor: pointer;
  }
  .auth-body :global(button[type='submit']:disabled) { opacity: 0.6; cursor: not-allowed; }
  .auth-body :global(.error) { padding: 10px 12px; border: 1px solid var(--danger); background: var(--danger-bg); color: var(--danger); font-size: 12px; }
  .auth-body :global(.hint) { font-size: 11px; color: var(--text-muted); }
  .auth-card :global(a) { color: var(--accent); }
</style>
