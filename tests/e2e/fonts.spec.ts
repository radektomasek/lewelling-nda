import { expect, test } from "@playwright/test";

test("A4: fonts load only from our own address", async ({ page, baseURL }) => {
  const requests: { url: string; type: string }[] = [];
  page.on("request", (request) =>
    requests.push({ url: request.url(), type: request.resourceType() }),
  );

  await page.goto("/");

  // Ask for every declared face, so weights this page does not use are checked too.
  const faces = await page.evaluate(async () => {
    await Promise.all([...document.fonts].map((face) => face.load()));
    return [...document.fonts].map(
      (face) => `${face.family.replaceAll('"', "")} ${face.weight} ${face.status}`,
    );
  });

  // Two subsets (latin, latin-ext) for each family and weight.
  const expected = [
    "Montserrat 600",
    "Montserrat 700",
    "Open Sans 400",
    "Open Sans 600",
    "Open Sans 700",
  ].flatMap((face) => [`${face} loaded`, `${face} loaded`]);
  expect(faces.sort()).toEqual(expected);

  const origin = new URL(baseURL ?? "").origin;
  const external = requests.filter(
    ({ url }) => !url.startsWith("data:") && new URL(url).origin !== origin,
  );
  expect(external).toEqual([]);

  const fonts = requests.filter(({ type }) => type === "font");
  expect(fonts.length).toBeGreaterThan(0);
  for (const { url } of fonts) expect(url).toMatch(/\.woff2$/);
});
