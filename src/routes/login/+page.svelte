<script lang="ts">
  import AuthShell from '$lib/components/AuthShell.svelte';
  import { goto } from '$app/navigation';

  let username = '';
  let password = '';
  let error = '';
  let loading = false;

  async function handleLogin() {
    error = '';
    loading = true;

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });

      const data = await res.json();

      if (!res.ok) {
        error = data.error || 'Login failed';
        return;
      }

      goto('/', { invalidateAll: true });
    } catch (err) {
      error = 'Network error';
    } finally {
      loading = false;
    }
  }
</script>

<AuthShell title="Log in">
  <form on:submit|preventDefault={handleLogin}>
    {#if error}
      <div class="error" role="alert">{error}</div>
    {/if}
    <div class="form-group">
      <label for="username">Username</label>
      <input id="username" type="text" autocomplete="username" bind:value={username} required disabled={loading} />
    </div>
    <div class="form-group">
      <label for="password">Password</label>
      <input id="password" type="password" autocomplete="current-password" bind:value={password} required disabled={loading} />
    </div>
    <button type="submit" disabled={loading}>{loading ? 'Logging in…' : 'Log in'}</button>
  </form>
  {#snippet footer()}
    <a href="/signup">Create an account</a>
    <a href="/forgot-password">Forgot password?</a>
  {/snippet}
</AuthShell>
