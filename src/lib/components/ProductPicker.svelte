<script lang="ts">
  import type { Product, RoastGroup } from '$lib/types';
  import { formatPackageSize } from '$lib/calc';
  import { searchProducts } from '$lib/product-search';
  import { units } from '$lib/stores/units';

  /**
   * One searchable dropdown. Open it and type: the list narrows by name,
   * roast group, packaging and bag size ("Danche 10" → Danche 10 oz).
   * Arrow keys move, Enter or a click picks, Escape closes.
   */
  let {products,groups,value=$bindable(''),label='Product',disabled=false,disabledIds=[]}: {
    products:Product[]; groups:RoastGroup[]; value?:string; label?:string; disabled?:boolean; disabledIds?:string[];
  }=$props();

  const uid = Math.random().toString(36).slice(2, 9);
  const listId = `product-list-${uid}`;
  let open = $state(false);
  let query = $state('');
  let active = $state(-1);
  let input: HTMLInputElement | undefined = $state();
  let list: HTMLUListElement | undefined = $state();

  const options = $derived(searchProducts(products, groups, query, $units));
  const selected = $derived(products.find((p) => p.id === value));
  const isDisabled = (p: Product) => disabledIds.includes(p.id);
  const size = (p: Product) => `${formatPackageSize(p.lbs, $units)}${p.packaging_label ? ` · ${p.packaging_label}` : ''}`;
  const shown = $derived(open ? query : selected ? `${selected.name} · ${formatPackageSize(selected.lbs, $units)}` : value ? 'Unavailable product — choose a replacement' : '');

  function firstEnabled(from = 0, step = 1): number {
    for (let i = from; i >= 0 && i < options.length; i += step) if (!isDisabled(options[i])) return i;
    return -1;
  }
  function openList() {
    if (disabled || open) return;
    open = true;
    query = '';
    const current = options.findIndex((p) => p.id === value);
    active = current >= 0 ? current : firstEnabled();
  }
  function close() { open = false; query = ''; active = -1; }
  function choose(p: Product | undefined) {
    if (!p || isDisabled(p)) return;
    value = p.id;
    close();
  }
  function move(step: number) {
    if (!open) return openList();
    const next = firstEnabled(active + step, step);
    if (next >= 0) active = next;
    queueMicrotask(() => list?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' }));
  }
  function onKeydown(e: KeyboardEvent) {
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Enter' && open) { e.preventDefault(); choose(options[active]); }
    else if (e.key === 'Escape' && open) { e.preventDefault(); close(); }
    else if (e.key === 'Tab' && open) close();
  }
  function onInput(e: Event & { currentTarget: HTMLInputElement }) {
    if (!open) open = true;
    query = e.currentTarget.value;
    active = firstEnabled();
  }
</script>

<div class="product-picker">
  <label for="product-input-{uid}">{label}</label>
  <div class="combo" class:open>
    <input
      bind:this={input}
      id="product-input-{uid}"
      role="combobox"
      aria-label={label}
      aria-expanded={open}
      aria-controls={listId}
      aria-autocomplete="list"
      aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
      autocomplete="off"
      data-product-id={value}
      placeholder={open ? 'Type name and size' : 'Choose a product'}
      value={shown}
      {disabled}
      onfocus={openList}
      onclick={openList}
      oninput={onInput}
      onkeydown={onKeydown}
      onblur={close}
    />
    <button type="button" class="toggle" tabindex="-1" aria-hidden="true" {disabled}
      onmousedown={(e) => { e.preventDefault(); if (open) close(); else { input?.focus(); openList(); } }}></button>
    {#if open}
      <ul bind:this={list} id={listId} role="listbox" aria-label="{label} options">
        {#each options as p, i (p.id)}
          <!-- Keyboard is handled on the combobox input (arrows, Enter), per the ARIA combobox pattern. -->
          <!-- svelte-ignore a11y_click_events_have_key_events -->
          <li
            id="{listId}-{i}"
            data-index={i}
            data-product-id={p.id}
            role="option"
            aria-selected={p.id === value}
            aria-disabled={isDisabled(p)}
            class:active={i === active}
            onmousedown={(e) => e.preventDefault()}
            onclick={() => choose(p)}
            onmousemove={() => { if (!isDisabled(p)) active = i; }}
          >
            <span class="name">{p.name}</span>
            <span class="meta">{size(p)}{isDisabled(p) ? ' · already selected' : ''}</span>
          </li>
        {:else}
          <li class="empty" role="presentation">No products match “{query.trim()}”</li>
        {/each}
      </ul>
    {/if}
  </div>
</div>

<style>
  .product-picker { display: grid; gap: 5px; min-width: 0; width: 100%; }
  label { font-size: 12px; color: var(--text); }
  .combo { position: relative; }
  input {
    box-sizing: border-box; width: 100%; min-width: 0; min-height: 40px; padding: 9px 36px 9px 9px;
    font: inherit; color: var(--text); background: var(--bg); border: 1px solid var(--border); border-radius: 0;
    text-overflow: ellipsis; cursor: pointer;
  }
  .open input { cursor: text; border-color: var(--text); outline: 2px solid var(--accent); outline-offset: 0; }
  input:disabled { cursor: not-allowed; color: var(--text-muted); }
  .toggle {
    position: absolute; top: 1px; right: 1px; bottom: 1px; width: 32px; padding: 0; border: 0; border-radius: 0;
    background: url('/images/ui/chevron.svg') center / 12px 12px no-repeat; cursor: pointer;
  }
  :global([data-theme="dark"]) .toggle { background-image: url('/images/ui/chevron-on-dark.svg'); }
  .open .toggle { transform: rotate(180deg); }
  ul {
    position: absolute; z-index: 20; top: calc(100% + 2px); left: 0; right: 0; margin: 0; padding: 0; list-style: none;
    max-height: 280px; overflow-y: auto; background: var(--bg-raised); border: 1px solid var(--text);
  }
  li { display: flex; justify-content: space-between; gap: 12px; padding: 8px 10px; font-size: 12px; cursor: pointer; border-bottom: 1px solid var(--border); }
  li:last-child { border-bottom: 0; }
  li.active { background: var(--text); color: var(--bg); }
  li.active .meta { color: var(--bg); }
  li[aria-selected='true'] .name { font-weight: 700; }
  li[aria-disabled='true'] { color: var(--text-muted); cursor: not-allowed; }
  .name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .meta { flex: 0 0 auto; color: var(--text-muted); white-space: nowrap; }
  .empty { color: var(--text-muted); cursor: default; }
</style>
