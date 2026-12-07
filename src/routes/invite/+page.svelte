<script lang="ts">
  import AuthShell from '$lib/components/AuthShell.svelte';
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/stores';

  let invite = $state<{ email: string; role: string; tenant: string } | null>(null);
  let lookupError = $state('');
  let username = $state('');
  let password = $state('');
  let error = $state('');
  let loading = $state(false);
  const token = $derived($page.url.searchParams.get('token') ?? '');

  onMount(async () => {
    const res = await fetch(`/api/auth/accept-invite?token=${encodeURIComponent(token)}`);
    if (res.ok) {
      invite = await res.json();
    } else {
      lookupError = (await res.json().catch(() => ({}))).error || 'Invitation not found';
    }
  });

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    error = '';
    loading = true;
    try {
      const res = await fetch('/api/auth/accept-invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, username, password })
      });
      if (!res.ok) {
        error = (await res.json().catch(() => ({}))).error || 'Could not accept invitation';
        return;
      }
      goto('/', { invalidateAll: true });
    } finally {
      loading = false;
    }
  }
</script>

<AuthShell title={invite ? `Join ${invite.tenant}` : 'Team invitation'}>
  {#if lookupError}
    <p class="error">{lookupError}</p>
  {:else if invite}
    <p>You're joining <strong>{invite.tenant}</strong> as {invite.role}, as {invite.email}.</p>
    <form onsubmit={submit}>
      {#if error}<div class="error" role="alert">{error}</div>{/if}
      <div class="form-group">
        <label for="username">Username</label>
        <input id="username" type="text" autocomplete="username" bind:value={username} required disabled={loading} />
      </div>
      <div class="form-group">
        <label for="password">Password</label>
        <input id="password" type="password" autocomplete="new-password" bind:value={password} minlength="8" required disabled={loading} />
      </div>
      <button type="submit" disabled={loading}>{loading ? 'Joining…' : 'Create account'}</button>
    </form>
  {:else}
    <p>Checking invitation…</p>
  {/if}
  {#snippet footer()}<span>Already have an account? <a href="/login">Log in</a></span>{/snippet}
</AuthShell>
