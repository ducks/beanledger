<script lang="ts">
  import type { Product, RoastGroup } from '$lib/types';
  import { formatPackageSize } from '$lib/calc';
  import { units } from '$lib/stores/units';
  let {products,groups,value=$bindable(''),label='Product',disabled=false,disabledIds=[]}: {
    products:Product[]; groups:RoastGroup[]; value?:string; label?:string; disabled?:boolean; disabledIds?:string[];
  }=$props();
  let search=$state('');
  let group=$state('');
  const matches=$derived(products.filter(p=>`${p.name} ${groups.find(g=>g.id===p.group_id)?.label??''} ${formatPackageSize(p.lbs,$units)} ${p.packaging_label??''}`.toLowerCase().includes(search.toLowerCase().trim())));
  const availableGroups=$derived(groups.filter(g=>matches.some(p=>p.group_id===g.id)).sort((a,b)=>a.label.localeCompare(b.label)));
  const options=$derived(matches.filter(p=>!group || p.group_id===group));
</script>
<div class="product-picker">
  <label>Search {label.toLowerCase()}<input aria-label="Search {label.toLowerCase()}" placeholder="Search products..." bind:value={search} {disabled} oninput={()=>{group='';value='';}}/></label>
  <label>{label} roast group<select aria-label="{label} roast group" bind:value={group} {disabled} onchange={(e)=>{group=e.currentTarget.value;if(group && products.find(p=>p.id===value)?.group_id!==group)value='';}}><option value="">All roast groups</option>{#each availableGroups as g}<option value={g.id}>{g.label}</option>{/each}</select></label>
  <label>{label}<select aria-label={label} bind:value {disabled}><option value="">Choose a product and size</option>
    {#if value && !options.some(p=>p.id===value)}<option value={value}>{products.find(p=>p.id===value)?.name ?? 'Unavailable product — choose a replacement'} · current selection</option>{/if}
    {#each availableGroups.filter(g=>!group || g.id===group) as g}<optgroup label={g.label}>{#each options.filter(p=>p.group_id===g.id).sort((a,b)=>a.lbs-b.lbs || a.name.localeCompare(b.name)) as p}<option value={p.id} disabled={disabledIds.includes(p.id)}>{p.name} · {formatPackageSize(p.lbs,$units)}{p.packaging_label ? ` · ${p.packaging_label}` : ''}{disabledIds.includes(p.id)?' · already selected':''}</option>{/each}</optgroup>{/each}
  </select></label>
  {#if !options.length}<p>No products match this search.</p>{/if}
</div>
<style>
  .product-picker{display:grid;gap:8px;min-width:0;width:100%;} label{display:flex;flex-direction:column;gap:5px;font-size:12px;color:var(--text);} input,select{box-sizing:border-box;width:100%;min-width:0;max-width:100%;min-height:40px;padding:9px;font:inherit;color:var(--text);background:var(--bg);border:1px solid var(--border);} p{font-size:12px;color:var(--text-muted);margin:0;}
</style>
