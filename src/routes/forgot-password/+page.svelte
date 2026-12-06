<script lang="ts">
  import AuthShell from '$lib/components/AuthShell.svelte';
  let email = $state('');
  let sent = $state(false);
  let error = $state('');
  let loading = $state(false);

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    error = '';
    loading = true;
    try {
      const res = await fetch('/api/auth/password-reset/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email })
      });
      if (!res.ok) {
        error = (await res.json().catch(() => ({}))).error || 'Request failed';
        return;
      }
      sent = true;
    } finally {
      loading = false;
    }
  }
</script>

<AuthShell title={sent ? 'Check your email' : 'Reset your password'}>
  {#if sent}
    <p>If that address has an account, a reset link is on its way. It works for one hour.</p>
  {:else}
    <p>Enter the email on your account and we'll send a reset link.</p>
    <form onsubmit={submit}>
      {#if error}<div class="error" role="alert">{error}</div>{/if}
      <div class="form-group">
        <label for="email">Email</label>
        <input id="email" type="email" autocomplete="email" bind:value={email} required disabled={loading} />
      </div>
      <button type="submit" disabled={loading}>{loading ? 'Sending…' : 'Send reset link'}</button>
    </form>
  {/if}
  {#snippet footer()}<a href="/login">Back to log in</a>{/snippet}
</AuthShell>
