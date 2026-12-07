<script lang="ts">
  import AuthShell from '$lib/components/AuthShell.svelte';
  import { onMount } from 'svelte';
  import { page } from '$app/stores';
  import { invalidateAll } from '$app/navigation';

  let status = $state<'working' | 'ok' | 'error'>('working');
  let message = $state('');

  onMount(async () => {
    const token = $page.url.searchParams.get('token') ?? '';
    const res = await fetch('/api/auth/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token })
    });
    const data = await res.json().catch(() => ({}));
    status = res.ok ? 'ok' : 'error';
    // A signed-in user's layout still says unverified; reload it so the banner clears.
    if (res.ok) await invalidateAll();
    message = res.ok ? 'Your email address is verified.' : data.error || 'Verification failed';
  });
</script>

<AuthShell title={status === 'working' ? 'Verifying your email' : status === 'error' ? 'Verification failed' : 'Email verified'}>
  {#if status === 'working'}
    <p>Verifying…</p>
  {:else}
    <p class:error={status === 'error'}>{message}</p>
  {/if}
  {#snippet footer()}<a href="/">Continue to Bean Ledger</a>{/snippet}
</AuthShell>
