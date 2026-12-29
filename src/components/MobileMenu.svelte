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

<div class="mobile-menu phone-only">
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

  <div class="slot"></div>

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
</div>
