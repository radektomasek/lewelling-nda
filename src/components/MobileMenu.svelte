<script lang="ts">
  import { onMount } from "svelte";

  interface Props {
    links: { href: string; label: string }[];
    /** Path of the page being shown. */
    current: string;
  }

  let { links, current }: Props = $props();

  // The menu is a native popover, so the button, Escape and focus return work
  // before this script runs, and if it never does. The script only tells
  // assistive technology the state and closes the menu after a link.
  let menu: HTMLElement;
  let enhanced = $state(false);
  let open = $state(false);

  onMount(() => {
    // It may have been opened while the script was still loading.
    open = menu.matches(":popover-open");
    enhanced = true;
  });
</script>

<button
  type="button"
  popovertarget="menu"
  aria-controls="menu"
  aria-expanded={enhanced ? open : undefined}
>
  <svg
    viewBox="0 0 24 24"
    aria-hidden="true"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
  >
    <path class="when-closed" d="M4 7h16M4 12h16M4 17h16" />
    <path class="when-open" d="M6 6l12 12M18 6L6 18" />
  </svg>
  <span class="when-closed">Menu</span>
  <span class="when-open">Close</span>
</button>

<div class="slot" style="--rows: {links.length}"></div>

<nav
  bind:this={menu}
  id="menu"
  popover="auto"
  aria-label="Main"
  ontoggle={(event) => (open = event.newState === "open")}
>
  {#each links as { href, label } (href)}
    <a
      {href}
      aria-current={href === current ? "page" : undefined}
      onclick={() => menu.hidePopover()}
    >
      <span>{label}</span>
      <span class="chevron" aria-hidden="true">›</span>
    </a>
  {/each}
</nav>

<style>
  @layer components {
    button {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      height: var(--size-touch);
      margin-inline-start: auto;
      padding: 0 0.625rem;
      border: 0.0625rem solid var(--border-card);
      border-radius: var(--radius-control);
      background: var(--surface-card);
      color: var(--text-main);
      font-size: var(--text-label);
      font-weight: 600;
      cursor: pointer;
    }

    svg {
      width: 1.25rem;
      height: 1.25rem;
    }

    .when-open,
    button:has(~ nav:popover-open) .when-closed {
      display: none;
    }

    button:has(~ nav:popover-open) .when-open {
      display: inline;
    }

    /*
     * A popover is drawn above the page and takes no room in it. The slot holds
     * that room, so the menu pushes the content down as in the design, and the
     * popover is anchored to the slot.
     */
    .slot {
      display: none;
      width: 100%;
      anchor-name: --menu-slot;

      &:has(+ nav:popover-open) {
        display: block;
        /* 3.25rem for the first row, 3.3125rem with its rule for each other. */
        height: calc(var(--rows) * 3.3125rem + 0.0625rem);
        margin-bottom: var(--space-xs);
      }
    }

    nav:popover-open {
      display: flex;
      flex-direction: column;
      position: absolute;
      position-anchor: --menu-slot;
      inset: anchor(top) auto auto anchor(left);
      width: anchor-size(width);
      height: auto;
      padding: 0;
      overflow: visible;
      border: 0.0625rem solid var(--border-card);
      border-radius: var(--radius-card);
      background: var(--surface-card);
    }

    a {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex: none;
      min-height: 3.25rem;
      padding: 0 var(--space-md);
      color: var(--text-main);
      font-size: 1rem;
      font-weight: 600;
      text-decoration: none;

      & + a {
        min-height: 3.3125rem;
        border-top: 0.0625rem solid var(--border-card);
      }

      &:first-child {
        border-radius: var(--radius-card) var(--radius-card) 0 0;
      }

      &:last-child {
        border-radius: 0 0 var(--radius-card) var(--radius-card);
      }

      /* Inside the card, so the ring does not cover the card's edge. */
      &:focus-visible {
        outline-offset: -0.25rem;
      }
    }

    .chevron {
      color: var(--text-muted);
    }

    @media (width >= 47.5rem) {
      button,
      .slot,
      .slot:has(+ nav:popover-open),
      nav:popover-open {
        display: none;
      }
    }
  }
</style>
