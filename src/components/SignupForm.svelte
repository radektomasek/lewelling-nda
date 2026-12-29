<!-- Markup only for now. The states and checks arrive with the form script. -->
<form class="signup-form" method="post" action="/api/subscribe">
  <div class="intro">
    <h2>Newsletter</h2>
    <p>
      Neighborhood news, meeting recaps, upcoming dates, and ways to pitch in. Straight to
      your inbox.
    </p>
  </div>

  <div class="field">
    <label for="email">Email address</label>
    <input
      id="email"
      name="email"
      type="email"
      autocomplete="email"
      maxlength="254"
      required
      aria-describedby="email-error"
    />
    <!-- Empty until there is a problem with the address, then announced. -->
    <div id="email-error" aria-live="polite"></div>
  </div>

  <div class="field">
    <label for="name">Full name <span class="optional">(optional)</span></label>
    <input id="name" name="name" type="text" autocomplete="name" maxlength="100" />
  </div>

  <!-- A trap for bots, which fill every field. No person sees or reaches it. -->
  <div class="visually-hidden" aria-hidden="true">
    <label for="website">Website</label>
    <input id="website" name="website" type="text" autocomplete="off" tabindex="-1" />
  </div>

  <button class="button" type="submit">Subscribe</button>

  <p class="small-print">
    We'll email a confirmation link first. Every newsletter has a one-click unsubscribe. By
    subscribing you agree to our <a href="/terms">Terms of Use</a> and
    <a href="/privacy">Privacy Policy</a>.
  </p>
</form>
