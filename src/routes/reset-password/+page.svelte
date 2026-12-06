<script lang="ts">
  import AuthShell from '$lib/components/AuthShell.svelte';
  import { page } from '$app/stores';

  let password = $state('');
  let confirm = $state('');
  let done = $state(false);
  let error = $state('');
  let loading = $state(false);

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    error = '';
    if (password !== confirm) {
      error = 'Passwords do not match';
      return;
    }
    loading = true;
    try {
      const res = await fetch('/api/auth/password-reset/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: $page.url.searchParams.get('token') ?? '', password })
      });
      if (!res.ok) {
        error = (await res.json().catch(() => ({}))).error || 'Reset failed';
        return;
      }
      done = true;
    } finally {
      loading = false;
    }
  }
</script>

<AuthShell title={done ? 'Password updated' : 'Choose a new password'}>
  {#if done}
    <p>Your password is updated and every other session has been signed out.</p>
  {:else}
    <form onsubmit={submit}>
      {#if error}<div class="error" role="alert">{error}</div>{/if}
      <div class="form-group">
        <label for="password">New password</label>
        <input id="password" type="password" autocomplete="new-password" bind:value={password} minlength="8" required disabled={loading} />
        <span class="hint">At least 8 characters</span>
      </div>
      <div class="form-group">
        <label for="confirm">Confirm password</label>
        <input id="confirm" type="password" autocomplete="new-password" bind:value={confirm} minlength="8" required disabled={loading} />
      </div>
      <button type="submit" disabled={loading}>{loading ? 'Saving…' : 'Set password'}</button>
    </form>
  {/if}
  {#snippet footer()}<a href="/login">{done ? 'Log in' : 'Back to log in'}</a>{/snippet}
</AuthShell>
