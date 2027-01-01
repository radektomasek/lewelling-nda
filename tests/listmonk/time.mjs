/*
 * How long listmonk takes for what the signup Worker asks of it: its lists, then the
 * signup. MIN_ANSWER_MS has to be above the slowest new one. The times of a mail
 * server on the internet are the real ones, so P11 measures again.
 */
const rounds = 60;
const crowd = 50;

export async function measure(stack) {
  const { url, list } = stack;
  const missing = crypto.randomUUID();

  async function signup(email, uuid = list) {
    const begun = performance.now();
    const lists = await (await fetch(`${url}/api/public/lists`)).json();
    // The Worker stops here when the list is missing. Asked anyway, to see the time.
    if (uuid === list && !lists.some((one) => one.uuid === uuid)) throw new Error("no list");
    const response = await fetch(`${url}/api/public/subscription`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, name: "", list_uuids: [uuid] }),
    });
    const { data } = await response.json();
    return { took: performance.now() - begun, status: response.status, sent: data?.has_optin };
  }

  async function oneByOne(name, sent, address, uuid) {
    const results = [];
    for (let i = 0; i < rounds; i++) results.push(await signup(address(i), uuid));
    report(name, results, sent);
  }

  // Someone subscribed, who is then asked for again and again.
  await signup("known@example.com");
  const [{ ID }] = await stack.emails("known@example.com");
  const { links } = await stack.email(ID);
  await fetch(links.find((link) => link.includes("/optin/")), {
    method: "POST",
    body: new URLSearchParams({ confirm: "true" }),
  });

  console.log("milliseconds              n    min  median    95%    max");
  // The first ones are slower, as nothing is warm yet: not counted.
  for (let i = 0; i < 5; i++) await signup(`warm${i}@example.com`);
  await oneByOne("new", true, (i) => `new${i}@example.com`);
  await oneByOne("known", false, () => "known@example.com");
  await oneByOne("missing list", false, (i) => `missing${i}@example.com`, missing);
  for (let round = 1; round <= 3; round++) {
    // With no mail connection open, as after a quiet hour: it closes them after 15 s.
    await stack.restart();
    const all = Array.from({ length: crowd }, (_, i) => signup(`crowd${round}.${i}@example.com`));
    report(`${crowd} new at once, ${round}`, await Promise.all(all), true);
  }
  const caught = (await stack.emails()).length;
  const expected = 1 + 5 + rounds + 3 * crowd;
  console.log(`${caught} emails caught, ${expected} expected`);
  return caught === expected ? 0 : 1;
}

function report(name, results, sent) {
  const wrong = results.filter((one) => one.status !== 200 || one.sent !== sent);
  if (wrong.length > 0) throw new Error(`${name}: ${JSON.stringify(wrong.slice(0, 3))}`);
  const times = results.map(({ took }) => took).sort((a, b) => a - b);
  const at = (part) => times[Math.min(times.length - 1, Math.floor(times.length * part))];
  const columns = [times.length, at(0), at(0.5), at(0.95), at(1)];
  console.log(name.padEnd(22), ...columns.map((value) => value.toFixed(0).padStart(6)));
}
