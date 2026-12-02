<script lang="ts">
  import { onMount } from 'svelte';
  import InfoPopover from './InfoPopover.svelte';
  import type { Product } from '$lib/types';
  import { duplicateProductNames, nearbyProductWeights, weightReviewSignature } from '$lib/catalog-duplicates';
  let {products, onEdit, onArchive}: {products:Product[]; onEdit:(p:Product)=>void; onArchive:(id:string)=>void} = $props();
  const names = $derived(duplicateProductNames(products));
  let reviews = $state<{signature:string;reviewed_at:string}[]>([]);
  let loading = $state(true);
  let busy = $state(false);
  let error = $state('');
  let showReviewed = $state(false);
  const candidates = $derived(nearbyProductWeights(products));
  const reviewed = (pair: typeof candidates[number]) => reviews.some(r => r.signature === weightReviewSignature(pair.products));
  const sizes = $derived(candidates.filter(pair => !reviewed(pair)));
  const resolved = $derived(candidates.filter(pair => reviewed(pair)));
  async function loadReviews() {
    loading = true; error = '';
    try {
      const response = await fetch('/api/catalog/weight-reviews');
      if (!response.ok) throw new Error('Could not load saved weight reviews.');
      reviews = await response.json();
    } catch(e) {error = e instanceof Error ? e.message : 'Could not load reviews';}
    finally {loading = false;}
  }
  async function mark(pair: typeof candidates[number], undo = false) {
    busy = true; error = '';
    const signature = weightReviewSignature(pair.products);
    try {
      const response = await fetch('/api/catalog/weight-reviews', {method:undo?'DELETE':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({signature})});
      if (!response.ok) throw new Error((await response.json()).error || 'Could not save review');
      reviews = reviews.filter(r => r.signature !== signature);
      if (!undo) reviews = [...reviews, {signature, reviewed_at:new Date().toISOString()}];
    } catch(e) {error = e instanceof Error ? e.message : 'Could not save review';}
    finally {busy = false;}
  }
  onMount(loadReviews);
</script>
<section aria-label="Duplicate review">
  <h3>Matching product names</h3>
  <InfoPopover label="Matching names help"><p>Names are compared without case or extra spaces. Review the coffee, weight, and packaging before choosing which record to keep. Archived products are excluded; resolved candidates disappear after saving or archiving.</p></InfoPopover>
  {#if !names.length}<p>No matching product names found.</p>{/if}
  {#each names as group}
    <div class="candidate">
      {#each group as product}
        <div class="product"><span><strong>{product.name}</strong> · {(product.lbs*453.59237).toFixed(3)} g · {product.active ? 'Active' : 'Archived'}<br/>{product.packaging_label ?? (product.packaging_mode === 'untracked' ? 'Untracked / bulk' : 'Legacy weight matching')}</span>
          <button onclick={() => onEdit(product)}>Review / edit</button>
          {#if product.active}<button onclick={() => onArchive(product.id)}>Archive {product.name}</button>{/if}
        </div>
      {/each}
    </div>
  {/each}
  <h3>Nearby coffee weights</h3>
  <InfoPopover label="Nearby weights help"><p>Distinct weights within 2 g may be rounding differences or intentional. Different coffees sharing a size are not duplicate products. Confirm the intended weight with the roaster before editing; weight edits can affect historical coffee calculations.</p></InfoPopover>
  <p>Correct an unintended weight, or mark the difference as intentional. Reviewing does not change coffee weights or existing orders.</p>
  {#if error}<p role="alert">{error} <button onclick={loadReviews} disabled={busy}>Retry loading reviews</button></p>{/if}
  {#if loading}<p>Loading weight reviews…</p>{/if}
  {#if !loading && !error && !sizes.length}<p>No nearby weight differences found.</p>{/if}
  {#each sizes as pair}
    <details class="candidate"><summary>{(pair.lower*453.59237).toFixed(2)} g / {(pair.upper*453.59237).toFixed(2)} g · {pair.products.length} products</summary>
      <p>Difference: {pair.difference.toFixed(2)} g</p>
      <button onclick={() => mark(pair)} disabled={busy || loading || !!error}>Reviewed — difference is intentional</button>
      {#each pair.products as product}<div class="product"><span>{product.name} · {product.lbs} lb · {product.active ? 'Active' : 'Archived'}</span><button onclick={() => onEdit(product)}>Review / edit</button></div>{/each}
    </details>
  {/each}
  {#if resolved.length}
    <details bind:open={showReviewed}>
      <summary>Reviewed weight differences ({resolved.length})</summary>
      <p>These exact products and weights were marked intentional. Changed weights or new products appear for review again.</p>
      {#each resolved as pair}
        <div class="candidate"><p>{(pair.lower*453.59237).toFixed(2)} g / {(pair.upper*453.59237).toFixed(2)} g · {pair.products.map(p => p.name).join(', ')}</p>
          <button onclick={() => mark(pair, true)} disabled={busy}>Review again</button>
        </div>
      {/each}
    </details>
  {/if}
  <InfoPopover label="Resolving duplicates help"><p>Nothing is merged automatically. Archiving keeps existing orders and reports; it does not redirect imports or move aliases. Product merging and historical weight normalization need a separate reviewed operation.</p></InfoPopover>
</section>
<style>
  p { line-height:1.5; } .candidate { border:1px solid var(--border,#888); padding:12px; margin:12px 0; } .product { display:flex; align-items:center; flex-wrap:wrap; gap:12px; padding:10px 0; } .product span { flex:1; min-width:180px; } button { font:inherit; padding:8px; cursor:pointer; } summary { cursor:pointer; }
</style>
