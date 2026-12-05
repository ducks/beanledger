<script lang="ts">
  import ProductPicker from './ProductPicker.svelte';
  import InfoPopover from './InfoPopover.svelte';
  import { onMount } from 'svelte';
  import { cycleLabel, latestLineups, lineupWindow, planningWindows, type Bundle, type BundleRevision } from '$lib/bundles';
  import type { Product, RoastGroup } from '$lib/types';
  import { formatPackageSize } from '$lib/calc';
  import { units } from '$lib/stores/units';

  let bundles = $state<Bundle[]>([]);
  let products = $state<Product[]>([]);
  let groups = $state<RoastGroup[]>([]);
  let today = $state(new Date().toISOString().slice(0,10));
  let sizeFilter = $state('all');
  let current = $state('');
  let next = $state('');
  let selected = $state('');
  let window = $state<string>('current');
  let dateFrom = $state('');
  let dateTo = $state('');
  let slots = $state<{product_id:string;quantity:number}[]>([]);
  let baseRevision = $state<string|null>(null);
  let name = $state('');
  let contentsMode = $state<'fixed'|'rotating'>('rotating');
  let scheduleStart = $state(new Date().toISOString().slice(0,10));
  let scheduleInterval = $state(2);
  let scheduleUnit = $state<'days'|'weeks'|'months'>('weeks');
  let editStart = $state('');
  let editInterval = $state(2);
  let editUnit = $state<'days'|'weeks'|'months'>('weeks');
  let quantityMode = $state<'bags'|'packs'>('bags');
  let error = $state('');
  let message = $state('');
  let busy = $state(false);
  let ready = $state(false);
  const bundle = $derived(bundles.find(b=>b.id===selected));
  const date = $derived(window==='current' ? current : window==='next' ? next : window);
  const revision = $derived(bundle?.revisions.find(r => r.cycle_start === (bundle.contents_mode === 'fixed' ? null : date)));
  const lineups = $derived(bundle ? latestLineups(bundle).sort((a,b) => lineupWindow(b).from.localeCompare(lineupWindow(a).from)) : []);
  const pastLineups = $derived(lineups.filter(r => lineupWindow(r).to < today));
  const available = $derived(products.filter(p=>p.active && groups.some(g=>g.id===p.group_id && g.active && (bundle?.contents_mode!=='rotating' || g.type==='single_origin'))));
  const sizes = $derived([...new Set(available.map(p => p.lbs))].sort((a,b) => a-b));
  const filteredProducts = $derived(available.filter(p => sizeFilter === 'all' || p.lbs === Number(sizeFilter)));
  function alreadySelected(p:Product, index:number) {
    return slots.some((s,i) => i !== index && (s.product_id === p.id ||
      (bundle?.contents_mode === 'rotating' && products.find(other => other.id === s.product_id)?.group_id === p.group_id)));
  }
  function selectionHistory(p:Product) {
    if (!bundle) return 'Not selected before';
    const history = latestLineups(bundle).filter(r => r.components.some(c => c.group_id === p.group_id));
    const last = history.map(lineupWindow).filter(r => r.from < dateFrom).sort((a,b) => b.from.localeCompare(a.from))[0];
    return `${history.length} saved lineup${history.length === 1 ? '' : 's'}${last ? ` · last ${last.from}` : ''}`;
  }
  function retainedSelections(index:number) {
    if (!bundle) return [];
    const counts = new Map<string,{name:string;lines:number;bags:number}>();
    for (const r of bundle.revisions.filter(r => r.cycle_start === (bundle.contents_mode === 'fixed' ? null : date))) {
      for (const usage of r.imported_slots ?? []) {
        if (usage.slot !== index + 1 || usage.product_id === slots[index]?.product_id) continue;
        const previous = counts.get(usage.product_id) ?? {name:usage.name,lines:0,bags:0};
        previous.lines += usage.line_count; previous.bags += usage.bag_count;
        counts.set(usage.product_id,previous);
      }
    }
    return [...counts.values()];
  }
  const imported = $derived(bundle?.revisions.filter(r=>r.cycle_start===(bundle.contents_mode==='fixed'?null:date)).reduce((n,r)=>n+r.imported_lines,0)??0);

  async function api(url:string, options?:RequestInit) {
    const response = await fetch(url,options);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error??'Request failed');
    return data;
  }
  async function load() {
    const [data,p,g] = await Promise.all([api('/api/bundles'),api('/api/products'),api('/api/groups')]);
    bundles=data.bundles; today=data.today ?? today; products=p; groups=g;
    if (!selected) selected=bundles[0]?.id??'';
    resetSlots(); ready=true; error='';
  }
  function resetSlots() {
    const chosen=bundles.find(b=>b.id===selected);
    editStart=chosen?.schedule_start ?? today;
    editInterval=chosen?.schedule_interval ?? 2;
    editUnit=chosen?.schedule_unit ?? 'weeks';
    const planning=planningWindows(chosen,today);
    current=planning.current.key; next=planning.next.key;
    const key=window==='current'?current:window==='next'?next:window;
    const defaults=window==='current'?planning.current:window==='next'?planning.next:null;
    const rev=chosen?.revisions.find(r=>r.cycle_start===(chosen.contents_mode==='fixed'?null:key));
    dateFrom=rev?.date_from ?? defaults?.from ?? key;
    dateTo=rev?.date_to ?? defaults?.to ?? cycleLabel(dateFrom).slice(-10);
    baseRevision=rev?.id??null;
    slots=rev ? rev.components.map(c=>({product_id:c.product_id,quantity:c.quantity})) : Array.from({length:3},()=>({product_id:'',quantity:1}));
    message='';
  }
  async function create() {
    busy=true; error='';
    try {
      const created=await api('/api/bundles',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,contents_mode:contentsMode,quantity_mode:quantityMode,...(contentsMode==='rotating'?{schedule_start:scheduleStart,schedule_interval:scheduleInterval,schedule_unit:scheduleUnit}:{})})});
      selected=created.id; window='current'; name=''; await load();
    } catch(e) { error=e instanceof Error?e.message:'Could not create bundle'; }
    finally {busy=false;}
  }
  async function save() {
    if(!bundle) return;
    busy=true; error='';
    try {
      await api('/api/bundles',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:bundle.id,cycle_start:date,date_from:dateFrom,date_to:dateTo,base_revision_id:baseRevision,components:slots})});
      if (bundle.contents_mode === 'rotating') window=date;
      await load(); message='Contents saved. Existing imported orders are unchanged.';
    } catch(e) {error=e instanceof Error?e.message:'Could not save contents';}
    finally {busy=false;}
  }
  async function saveSchedule() {
    if(!bundle) return;
    busy=true;error='';
    try {
      await api('/api/bundles',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:bundle.id,schedule_start:editStart,schedule_interval:editInterval,schedule_unit:editUnit})});
      window='current';await load();message='Schedule saved. Existing lineup dates and imported orders are unchanged.';
    } catch(e) {error=e instanceof Error?e.message:'Could not save schedule';}
    finally {busy=false;}
  }
  async function archive() {
    if(!bundle) return;
    busy=true; error='';
    try {await api('/api/bundles',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:bundle.id,active:!bundle.active})});await load();}
    catch(e){error=e instanceof Error?e.message:'Could not update bundle';}
    finally{busy=false;}
  }
  function recentUse(id:string) {
    if(!bundle || bundle.contents_mode!=='rotating') return '';
    const group=products.find(p=>p.id===id)?.group_id;
    const past=latestLineups(bundle).filter(r=>lineupWindow(r).from < dateFrom);
    const cycles=past.sort((a,b)=>lineupWindow(b).from.localeCompare(lineupWindow(a).from)).slice(0,2).map(r=>r.cycle_start);
    const last=past.filter(r=>cycles.includes(r.cycle_start)).find(r=>r.components.some(c=>c.group_id===group));
    return last ? `Recently selected in ${historyLabel(last)}.` : '';
  }
  function historyLabel(r:BundleRevision) {
    return r.cycle_start ? `${r.date_from ?? r.cycle_start} – ${r.date_to ?? cycleLabel(r.cycle_start).slice(-10)}` : 'Fixed contents';
  }
  onMount(()=>{load().catch(e=>{error=e.message;});});
</script>

<section aria-label="Bundles" class="bundles">
  <h3>Bundles</h3>
  <InfoPopover label="Bundles help"><p>Split subscription and sampler lines into existing products. Bag-count subscriptions take one bag from each slot in order; pack quantities multiply every component.</p></InfoPopover>
  <InfoPopover label="Lineup dates help"><p>Rotating lineups use the <strong>production date</strong>: choose any inclusive start and end dates. Ranges for the same bundle must not overlap. A start date and frequency calculate new lineup windows automatically; legacy bundles keep half-month defaults until you set a schedule. saved lineups can be edited without changing existing imports.</p></InfoPopover>
  {#if error}<p role="alert" class="error">{error}</p><button onclick={()=>load().catch(e=>error=e.message)} disabled={busy}>Reload bundles</button>{/if}
  {#if message}<p role="status">{message}</p>{/if}
  {#if !ready && !error}<p>Loading bundles…</p>{/if}
  {#if ready}
    <details class="create" open={bundles.length===0}>
      <summary>Create a bundle</summary>
      <form onsubmit={(e)=>{e.preventDefault();create();}}>
        <label>CSV bundle name<input required maxlength="200" bind:value={name} placeholder="Exact incoming subscription or sampler name" /></label>
        <label>Contents<select bind:value={contentsMode}><option value="rotating">Rotating single origins</option><option value="fixed">Fixed sampler / pack</option></select></label>
        <label>CSV quantity means<select bind:value={quantityMode}><option value="bags">Bags — fill slots in order</option><option value="packs">Packs — multiply all components</option></select></label>
        {#if contentsMode==='rotating'}
          <label>Rotation start date<input type="date" bind:value={scheduleStart} required/></label>
          <label>Repeat every<input type="number" min="1" max="365" step="1" bind:value={scheduleInterval} required/></label>
          <label>Interval unit<select aria-label="Interval unit" bind:value={scheduleUnit}><option value="days">Days</option><option value="weeks">Weeks</option><option value="months">Months</option></select></label>
        {/if}
        <button disabled={busy || !name.trim()}>Create bundle</button>
      </form>
    </details>
    {#if bundles.length}
      <label>Bundle<select bind:value={selected} onchange={()=>{window='current';resetSlots();}} disabled={busy}>
        {#each bundles as b}<option value={b.id}>{b.name}{!b.active?' (archived)':''}</option>{/each}
      </select></label>
    {/if}
    {#if bundle}
      <div class="bundle-header"><p><strong>{bundle.name}</strong><br/>{bundle.contents_mode==='rotating'?'Rotating single origins':'Fixed contents'} · Quantity means {bundle.quantity_mode}</p><button onclick={archive} disabled={busy}>{bundle.active?'Archive bundle':'Restore bundle'}</button></div>
      <InfoPopover label="Bundle matching help"><p class="hint">CSV names match exactly, ignoring case and outer spaces. Keep this name distinct from product names and import aliases. Bundle type and quantity meaning stay fixed; create a new bundle if those change.</p></InfoPopover>
      {#if bundle.contents_mode==='rotating'}
        <p class="hint">{bundle.schedule_start ? `Every ${bundle.schedule_interval} ${bundle.schedule_unit}, starting ${bundle.schedule_start}` : 'Calendar half-month schedule (legacy)'}</p>
        <details><summary>Edit rotation schedule</summary><form onsubmit={(e)=>{e.preventDefault();saveSchedule();}}>
          <label>Schedule start date<input type="date" bind:value={editStart} required disabled={busy}/></label>
          <label>Schedule repeat every<input type="number" min="1" max="365" step="1" bind:value={editInterval} required disabled={busy}/></label>
          <label>Schedule interval unit<select aria-label="Schedule interval unit" bind:value={editUnit} disabled={busy}><option value="days">Days</option><option value="weeks">Weeks</option><option value="months">Months</option></select></label>
          <button disabled={busy}>Save schedule</button>
        </form><p class="hint">Sets defaults for unsaved lineups. Saved dates and imported coffees stay unchanged.</p></details>
        <div class="cycle-tabs" role="group" aria-label="Lineup cycle">
          <button class:active={date===current} aria-pressed={date===current} onclick={()=>{window='current';resetSlots();}} disabled={busy}>Current · {planningWindows(bundle,today).current.from} – {planningWindows(bundle,today).current.to}</button>
          <button class:active={date===next} aria-pressed={date===next} onclick={()=>{window='next';resetSlots();}} disabled={busy}>Next · {planningWindows(bundle,today).next.from} – {planningWindows(bundle,today).next.to}</button>
        </div>
        {#if lineups.length}<label>Saved lineup<select value={lineups.some(r=>r.cycle_start===date)?date:''} onchange={(e)=>{window=e.currentTarget.value;resetSlots();}} disabled={busy}>
          <option value="" disabled>Select a saved lineup</option>{#each lineups as r}<option value={r.cycle_start!}>{historyLabel(r)}</option>{/each}
        </select></label>{/if}
        <div class="date-range"><label>Lineup start date<input type="date" bind:value={dateFrom} disabled={busy}/></label><label>Lineup end date<input type="date" bind:value={dateTo} disabled={busy}/></label></div>
      {/if}
      {#if imported}<p class="notice">{imported} imported bundle line(s) already use contents from this {bundle.contents_mode==='fixed'?'bundle':'cycle'}. Changes apply only to new imports; those orders keep their selected coffees.</p>{/if}
      {#if !revision}<p>No contents saved yet. Imports for this {bundle.contents_mode==='fixed'?'bundle':'cycle'} are blocked until you save a complete lineup.</p>{/if}
      <div class="lineup-toolbar">
        <div><h4>{bundle.contents_mode === 'fixed' ? 'Pack contents' : 'Choose the lineup'}</h4>
          <p>{bundle.quantity_mode === 'bags' ? `Quantity is the number of bags. Fill slots in order, starting with bag 1, up to ${slots.length} bags.` : 'Each pack contains every selection below, in the quantities shown.'}</p>
        </div>
        <label>Filter by bag size<select bind:value={sizeFilter} disabled={busy}><option value="all">All bag sizes</option>
          {#each sizes as lbs}<option value={String(lbs)}>{formatPackageSize(lbs,$units)}</option>{/each}
        </select></label>
      </div>
      <div class="slots">
        {#each slots as slot,i}
          <div class="slot">
            <div class="slot-title"><strong>{bundle.quantity_mode === 'bags' ? `Bag ${i+1}` : `Coffee ${i+1}`}</strong><span>{bundle.quantity_mode === 'bags' ? `Included when CSV quantity is ${i+1} or more` : 'Included in every pack'}</span></div>
            <ProductPicker products={filteredProducts} {groups} bind:value={slot.product_id} label={`Slot ${i+1}`} disabled={busy} disabledIds={filteredProducts.filter(p=>alreadySelected(p,i)).map(p=>p.id)}/>
            {#if bundle.quantity_mode==='packs'}<label>Bags per pack<input type="number" min="1" max="1000" step="1" bind:value={slot.quantity} disabled={busy}/></label>{/if}
            <button onclick={()=>slots=slots.filter((_,index)=>index!==i)} disabled={busy || slots.length===1} aria-label="Remove slot {i+1}">Remove</button>
            {#if slot.product_id}
              {@const selectedProduct = products.find(p => p.id === slot.product_id)}
              {#if selectedProduct}<p class="selection-detail">{formatPackageSize(selectedProduct.lbs,$units)} coffee · {selectedProduct.packaging_mode === 'untracked' ? 'Untracked / bulk packaging' : selectedProduct.packaging_label ?? 'Packaging needs review'}<br/>{selectionHistory(selectedProduct)}</p>{/if}
            {/if}
            {#each retainedSelections(i) as retained}
              <p class="notice retained">{retained.lines} imported source line(s) keep {retained.name} ({retained.bags} bag(s)) in this slot. This selection applies only to new imports.</p>
            {/each}
            {#if slot.product_id && recentUse(slot.product_id)}<p class="notice">{recentUse(slot.product_id)}</p>{/if}
          </div>
        {/each}
      </div>
      <div class="actions"><button onclick={()=>slots=[...slots,{product_id:'',quantity:1}]} disabled={busy || slots.length>=20}>Add slot</button><button onclick={save} disabled={busy || !bundle.active || slots.some(s=>!s.product_id)}>Save contents</button></div>
      <InfoPopover label="Subscription quantities help"><p class="hint">Bag-count CSVs must contain one original line per subscription, not an aggregated total. Quantities above the slot count are flagged; they never wrap around.</p></InfoPopover>
      <h4>Imported coffee history</h4>
      {#if bundle.imported_usage?.length}
        <div class="usage-table"><table><thead><tr><th>Coffee / product</th><th>Bags imported</th><th>Last production date</th></tr></thead>
          <tbody>{#each bundle.imported_usage as usage}<tr><td>{usage.name}</td><td>{usage.bag_count}</td><td>{usage.last_production_date}</td></tr>{/each}</tbody>
        </table></div>
      {:else}<p>No bundle bags imported yet.</p>{/if}
      {#if bundle.contents_mode === 'rotating'}
        <h4>Past lineups</h4>
        {#if !pastLineups.length}<p>No past lineups yet.</p>{:else}
          <div class="usage-table"><table><thead><tr><th>Dates</th><th>Coffees (latest selection)</th><th>Imported source lines</th><th></th></tr></thead><tbody>
            {#each pastLineups as r}<tr><td>{historyLabel(r)}</td><td><ol>{#each r.components as c}<li>{c.name} · {formatPackageSize(c.lbs,$units)}</li>{/each}</ol></td>
              <td>{bundle.revisions.filter(other => other.cycle_start === r.cycle_start).reduce((n,other)=>n+other.imported_lines,0)}</td>
              <td><button onclick={()=>{window=r.cycle_start!;resetSlots();}} disabled={busy}>View lineup</button></td></tr>{/each}
          </tbody></table></div>
        {/if}
      {/if}
      <details class="history"><summary>Saved revisions and imported selections</summary>
      <InfoPopover label="Lineup history help"><p>Selections and imported usage, not shipment confirmation. Every save retains the prior revision. Imported counts exclude deleted imports.</p></InfoPopover>
      {#if !bundle.revisions.length}<p>No saved lineups yet.</p>{/if}
      {#each bundle.revisions as r}
        <details class="history"><summary>{historyLabel(r)} · {r.imported_lines} imported line(s) · saved {new Date(r.created_at).toLocaleString()}</summary>
          <ol>{#each r.components as c}<li>{c.name} · {formatPackageSize(c.lbs,$units)} × {c.quantity}</li>{/each}</ol>
        </details>
      {/each}
      </details>
    {/if}
  {/if}
</section>

<style>
  .date-range {display:flex;flex-wrap:wrap;gap:12px;margin:16px 0;}
  .usage-table {overflow-x:auto;} table {width:100%;border-collapse:collapse;font-size:12px;} th,td {text-align:left;padding:8px;border-bottom:1px solid var(--border);}
  .bundles {color:var(--text);line-height:1.5;} p {font-size:13px;} .hint {color:var(--text-muted);}
  label {display:flex;flex-direction:column;gap:6px;font-size:12px;min-width:0;}
  input,select,button {font:inherit;color:var(--text);background:var(--bg);border:1px solid var(--border);padding:10px;min-height:40px;max-width:100%;border-radius:0;}
  button {cursor:pointer;} button:hover:not(:disabled),button.active {border-color:var(--accent);color:var(--accent);} button:disabled {opacity:.5;cursor:not-allowed;}
  form,.slots {display:grid;gap:12px;margin:16px 0;} form {grid-template-columns:repeat(2,minmax(0,1fr));align-items:end;}
  .slot {display:grid;grid-template-columns:minmax(0,1fr);align-items:end;gap:10px;border:1px solid var(--border);padding:16px;background:var(--bg-raised);}
  .slots {grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));}
  .slot-title {display:flex;flex-direction:column;gap:4px;} .slot-title span,.selection-detail {font-size:12px;color:var(--text-muted);}
  .lineup-toolbar {display:flex;align-items:end;justify-content:space-between;gap:16px;flex-wrap:wrap;} .lineup-toolbar h4 {margin-bottom:4px;}
  .slot p {grid-column:1/-1;margin:0;} .slot input {width:100px;}
  .cycle-tabs,.actions,.bundle-header {display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:16px 0;} .bundle-header {justify-content:space-between;}
  .notice {border-left:3px solid var(--accent);padding:8px 12px;background:var(--bg-sunken);}
  .error {color:var(--danger);} .history,.create {border:1px solid var(--border);padding:12px;margin:10px 0;} summary {cursor:pointer;}
  @media(max-width:600px) {form,.slot {grid-template-columns:minmax(0,1fr);} button {min-height:44px;}}
</style>
