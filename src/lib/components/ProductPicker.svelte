<script lang="ts">
  import type { Product, RoastGroup } from '$lib/types';
  import { formatPackageSize } from '$lib/calc';
  import { searchProducts } from '$lib/product-search';
  import { units } from '$lib/stores/units';

  /**
   * One searchable dropdown. Open it and type: the list narrows by product
   * name, roast group, packaging and bag size ("Danche 10" → Danche 10 oz). Arrow keys move, Enter or
   * a click picks, Escape closes. Products in disabledIds are left out of the
   * list (a note says how many), so a long list never fills with rows that
   * can't be picked. The list floats over the page, so a modal or card
   * never clips it.
   */
  let {products,groups,value=$bindable(''),label='Product',disabled=false,disabledIds=[],hideLabel=false}: {
    products:Product[]; groups:RoastGroup[]; value?:string; label?:string; disabled?:boolean; disabledIds?:string[];
    /** Keep the label for screen readers only, when the surrounding card already names the field. */
    hideLabel?:boolean;
  }=$props();

  const uid = Math.random().toString(36).slice(2, 9);
  const listId = `product-list-${uid}`;
  let open = $state(false);
  let query = $state('');
  let active = $state(-1);
  let input: HTMLInputElement | undefined = $state();
  let list: HTMLUListElement | undefined = $state();

  const matched = $derived(searchProducts(products, groups, query, $units));
  const options = $derived(matched.filter((p) => !disabledIds.includes(p.id)));
  const hiddenCount = $derived(matched.length - options.length);
  let listStyle = $state('');

  /** Place the list under the input (or above it when there's no room),
   *  in viewport coordinates so no scrolling container clips it. */
  function place() {
    if (!input) return;
    const r = input.getBoundingClientRect();
    const width = Math.min(Math.max(r.width, 360), window.innerWidth - 16);
    const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
    const below = window.innerHeight - r.bottom - 12;
    const above = r.top - 12;
    const up = below < 220 && above > below;
    const max = Math.max(160, Math.min(320, up ? above : below));
    listStyle = up
      ? `left:${left}px;width:${width}px;bottom:${window.innerHeight - r.top + 4}px;max-height:${max}px`
      : `left:${left}px;width:${width}px;top:${r.bottom + 4}px;max-height:${max}px`;
  }
  $effect(() => {
    if (!open) return;
    place();
    const onMove = () => place();
    window.addEventListener('scroll', onMove, true);
    window.addEventListener('resize', onMove);
    return () => { window.removeEventListener('scroll', onMove, true); window.removeEventListener('resize', onMove); };
  });
  const selected = $derived(products.find((p) => p.id === value));
  const isDisabled = (p: Product) => disabledIds.includes(p.id);
  const size = (p: Product) => `${formatPackageSize(p.lbs, $units)}${p.packaging_label ? ` · ${p.packaging_label}` : ''}`;
  const shown = $derived(open ? query : selected ? `${selected.name} · ${size(selected)}` : value ? 'Unavailable product — choose a replacement' : '');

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
  <label for="product-input-{uid}" class:sr-only={hideLabel}>{label}</label>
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
      title={!open && selected ? `${selected.name} · ${size(selected)}` : undefined}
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
      <ul bind:this={list} id={listId} role="listbox" aria-label="{label} options" style={listStyle}>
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
            <span class="meta">{size(p)}</span>
          </li>
        {:else}
          <li class="empty" role="presentation">{matched.length ? 'Every match is already used in another slot' : `No products match “${query.trim()}”`}</li>
        {/each}
        {#if hiddenCount > 0 && options.length}
          <li class="note" role="presentation">{hiddenCount} hidden: already used in another slot</li>
        {/if}
      </ul>
    {/if}
  </div>
</div>

<style>
  .product-picker { display: grid; gap: 5px; min-width: 0; width: 100%; }
  label { font-size: 12px; color: var(--text); }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  .combo { position: relative; }
  input {
    box-sizing: border-box; width: 100%; min-width: 0; min-height: 40px; padding: 9px 36px 9px 9px;
    font: inherit; font-size: 12px; color: var(--text); background: var(--bg); border: 1px solid var(--border); border-radius: 0;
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
  /* Fixed to the viewport (see place()), so modals and cards never clip it. */
  ul {
    position: fixed; z-index: 1000; margin: 0; padding: 0; list-style: none; box-sizing: border-box;
    overflow-y: auto; overflow-x: hidden; background: var(--bg-raised); border: 1px solid var(--text);
  }
  li { padding: 7px 10px; font-size: 11px; line-height: 1.35; cursor: pointer; border-bottom: 1px solid var(--border); overflow-wrap: anywhere; }
  li:last-child { border-bottom: 0; }
  li.active { background: var(--text); color: var(--bg); }
  li[aria-selected='true'] { font-weight: 700; }
  .name, .meta { display: block; }
  .meta { color: var(--text-muted); font-size: 11px; }
  li.active .meta { color: var(--bg); }
  .empty, .note { color: var(--text-muted); cursor: default; }
  .note { font-size: 10px; background: var(--bg-sunken); }
</style>
