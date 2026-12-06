<script lang="ts">
  import type { Snippet } from 'svelte';
  let { label, children }: { label: string; children: Snippet } = $props();
  const id = $props.id();
</script>
<button type="button" class="info-trigger" popovertarget={id} aria-label={label} title={label}>ⓘ</button>
<div {id} popover="auto" class="info-popover">
  <div class="info-heading"><strong>{label}</strong><button type="button" popovertarget={id} popovertargetaction="hide" aria-label="Close information">×</button></div>
  {@render children()}
</div>
<style>
  .info-trigger {font:inherit;cursor:pointer;color:var(--text-muted);background:transparent;border:1px solid var(--border);border-radius:50%;width:32px;height:32px;padding:0;margin-block:12px;display:inline-grid;place-items:center;line-height:1;vertical-align:middle;}
  .info-trigger:hover {color:var(--accent);border-color:var(--accent);}
  .info-popover {position:fixed;inset:0;margin:auto;box-sizing:border-box;width:min(440px,calc(100vw - 32px));max-height:calc(100dvh - 48px);overflow:auto;padding:20px;color:var(--text);background:var(--bg-raised);border:1px solid var(--border);box-shadow: none;font-size:14px;line-height:1.6;}
  .info-popover::backdrop {background:#0005;}
  .info-heading {display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:12px;}
  .info-heading button {font:inherit;color:inherit;background:transparent;border:1px solid var(--border);cursor:pointer;width:32px;height:32px;flex-shrink:0;padding:0;display:inline-grid;place-items:center;line-height:1;}
</style>
