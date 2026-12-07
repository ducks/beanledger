<script lang="ts">
  import AuthShell from '$lib/components/AuthShell.svelte';
  import { goto } from '$app/navigation';

  let username = '';
  let email = '';
  let password = '';
  let confirmPassword = '';
  let tenantName = '';
  let error = '';
  let loading = false;

  async function handleSignup() {
    error = '';

    if (password !== confirmPassword) {
      error = 'Passwords do not match';
      return;
    }

    if (password.length < 8) {
      error = 'Password must be at least 8 characters';
      return;
    }

    loading = true;

    try {
      const res = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, email, password, tenantName })
      });

      const data = await res.json();

      if (!res.ok) {
        error = data.error || 'Signup failed';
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

<AuthShell title="Create an account">
  <form on:submit|preventDefault={handleSignup}>
    {#if error}
      <div class="error" role="alert">{error}</div>
    {/if}
    <div class="form-group">
      <label for="tenantName">Roastery name</label>
      <input id="tenantName" type="text" bind:value={tenantName} placeholder="My Coffee Roasters" required disabled={loading} />
    </div>
    <div class="form-group">
      <label for="username">Username</label>
      <input id="username" type="text" autocomplete="username" bind:value={username} required disabled={loading} />
    </div>
    <div class="form-group">
      <label for="email">Email</label>
      <input id="email" type="email" autocomplete="email" bind:value={email} placeholder="you@example.com" required disabled={loading} />
    </div>
    <div class="form-group">
      <label for="password">Password</label>
      <input id="password" type="password" autocomplete="new-password" bind:value={password} required disabled={loading} />
      <span class="hint">At least 8 characters</span>
    </div>
    <div class="form-group">
      <label for="confirmPassword">Confirm password</label>
      <input id="confirmPassword" type="password" autocomplete="new-password" bind:value={confirmPassword} required disabled={loading} />
    </div>
    <button type="submit" disabled={loading}>{loading ? 'Creating account…' : 'Create account'}</button>
  </form>
  {#snippet footer()}
    <span>Already have an account? <a href="/login">Log in</a></span>
  {/snippet}
</AuthShell>
