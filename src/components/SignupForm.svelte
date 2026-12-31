<script lang="ts">
  import { onMount, tick } from "svelte";
  import { accepted, emailProblem, nameTooLong, type EmailProblem } from "../lib/validation";

  const fieldMessages: Record<EmailProblem, string> = {
    empty: "Enter your email address.",
    incomplete: "Enter a complete email address, like name@example.com.",
  };
  const nameMessage = "Enter a name of 100 characters or fewer.";

  const problems = {
    failed: {
      title: "We couldn't sign you up.",
      text: "Check your connection and try again. What you typed is still here.",
    },
    limited: {
      title: "Too many attempts.",
      text: "Please wait a few minutes, then try again.",
    },
    capped: {
      title: "We've had a lot of signups today.",
      text: "Please try again tomorrow.",
    },
  };

  /** How long the button stays off after "Too many attempts". */
  const pause = 2 * 60 * 1000;
  /** Longer than the Worker waits for listmonk, so it answers first. */
  const timeout = 20 * 1000;

  let email = $state("");
  let name = $state("");
  let website = $state("");
  let fieldProblem = $state<EmailProblem>();
  let longName = $state(false);
  let problem = $state<keyof typeof problems>();
  let sending = $state(false);
  let paused = $state(false);
  /** The address signed up, once it has been. */
  let sentTo = $state<string>();
  // Without JavaScript the browser's own checks stay on.
  let enhanced = $state(false);

  let emailInput = $state<HTMLInputElement>();
  let nameInput = $state<HTMLInputElement>();
  let alert = $state<HTMLElement>();
  let heading = $state<HTMLElement>();
  let timer: ReturnType<typeof setTimeout> | undefined;

  onMount(() => {
    enhanced = true;
    return () => clearTimeout(timer);
  });

  async function send(): Promise<"sent" | "refused" | keyof typeof problems> {
    try {
      const response = await fetch("/api/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          name: name.trim(),
          website,
          // Since the page was opened, so never less than the form was shown.
          seconds: Math.floor(performance.now() / 1000),
        }),
        redirect: "error",
        signal: AbortSignal.timeout(timeout),
      });
      if (response.status === 400) return "refused";
      if (response.status === 429) return "limited";
      if (response.status === 503) return "capped";
      if (response.status !== 200) return "failed";
      const body: unknown = await response.json();
      const ok = (body as Partial<typeof accepted> | null)?.ok === accepted.ok;
      return ok ? "sent" : "failed";
    } catch {
      return "failed";
    }
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (sending || paused) return;
    // Before anything is awaited, so that a second submit cannot slip in.
    sending = true;
    problem = undefined;
    // Emptied first, so that the same message is announced again.
    fieldProblem = undefined;
    longName = false;
    await tick();
    fieldProblem = emailProblem(email);
    longName = nameTooLong(name);
    if (fieldProblem || longName) {
      sending = false;
      (fieldProblem ? emailInput : nameInput)?.focus();
      return;
    }

    const address = email.trim();
    const result = await send();
    sending = false;

    if (result === "sent") {
      sentTo = address;
      await tick();
      heading?.focus();
      return;
    }
    if (result === "refused") {
      fieldProblem = "incomplete";
      emailInput?.focus();
      return;
    }
    problem = result;
    if (result === "limited") {
      paused = true;
      timer = setTimeout(() => (paused = false), pause);
    }
    await tick();
    alert?.focus();
  }

  async function startOver() {
    sentTo = undefined;
    email = "";
    await tick();
    emailInput?.focus();
  }
</script>

{#if sentTo !== undefined}
  <div class="signup-sent">
    <span class="badge"><span class="icon"></span></span>
    <h2 bind:this={heading} tabindex="-1">Check your inbox</h2>
    <p>
      We sent a confirmation link to <strong>{sentTo}</strong>. Click it and you're on the list.
      It can take a minute or two to arrive, and it may land in spam.
    </p>
    <p>Already subscribed? You won't get another email.</p>
    <button type="button" class="button-outline" onclick={startOver}>Use a different email</button>
  </div>
{:else}
  <form
    class="signup-form"
    method="post"
    action="/api/subscribe"
    novalidate={enhanced}
    onsubmit={submit}
  >
    <div class="intro">
      <h2>Newsletter</h2>
      <p>
        Neighborhood news, meeting recaps, upcoming dates, and ways to pitch in. Straight to
        your inbox.
      </p>
    </div>

    {#if problem}
      <div class="alert" role="alert" tabindex="-1" bind:this={alert}>
        <span class="icon"></span>
        <p><strong>{problems[problem].title}</strong><br />{problems[problem].text}</p>
      </div>
    {/if}

    <div class="field">
      <label for="email">Email address</label>
      <!-- No maxlength here or below: it would cut a long paste short in silence. -->
      <input
        bind:this={emailInput}
        bind:value={email}
        id="email"
        name="email"
        type="email"
        autocomplete="email"
        required
        aria-invalid={fieldProblem ? "true" : undefined}
        aria-describedby="email-error"
      />
      <!-- Empty until there is a problem with the address, then announced. -->
      <div id="email-error" aria-live="polite">
        {#if fieldProblem}
          <p class="field-error"><span class="icon"></span>{fieldMessages[fieldProblem]}</p>
        {/if}
      </div>
    </div>

    <div class="field">
      <label for="name">Full name <span class="optional">(optional)</span></label>
      <input
        bind:this={nameInput}
        bind:value={name}
        id="name"
        name="name"
        type="text"
        autocomplete="name"
        aria-invalid={longName ? "true" : undefined}
        aria-describedby="name-error"
      />
      <div id="name-error" aria-live="polite">
        {#if longName}
          <p class="field-error"><span class="icon"></span>{nameMessage}</p>
        {/if}
      </div>
    </div>

    <!-- A trap for bots, which fill every field. No person sees or reaches it.
         The data attributes ask 1Password, LastPass, Bitwarden and Dashlane to skip it. -->
    <div class="visually-hidden" aria-hidden="true">
      <label for="website">Website</label>
      <input
        bind:value={website}
        id="website"
        name="website"
        type="text"
        autocomplete="off"
        data-1p-ignore
        data-lpignore="true"
        data-bwignore="true"
        data-form-type="other"
        tabindex="-1"
      />
    </div>

    <button class="button" type="submit" disabled={sending || paused}>
      {problem === "failed" ? "Try again" : "Subscribe"}
    </button>

    <p class="small-print">
      We'll email a confirmation link first. Every newsletter has a one-click unsubscribe. By
      subscribing you agree to our <a href="/terms">Terms of Use</a> and
      <a href="/privacy">Privacy Policy</a>.
    </p>
  </form>
{/if}
