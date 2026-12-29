import { expect, test } from "@playwright/test";
import { pages } from "./pages";

for (const path of pages) {
  test(`A4: fonts on ${path} load only from our own address`, async ({ page, baseURL }) => {
    const requests: { url: string; type: string }[] = [];
    page.on("request", (request) =>
      requests.push({ url: request.url(), type: request.resourceType() }),
    );

    await page.goto(path);

    // Ask for every declared face, so weights this page does not use are checked too.
    const faces = await page.evaluate(async () => {
      // The stand-ins are the device's own fonts, so there is nothing to fetch.
      const ours = [...document.fonts].filter((face) => !face.family.includes("Fallback"));
      await Promise.all(ours.map((face) => face.load()));
      return ours.map(
        (face) => `${face.family.replaceAll('"', "")} ${face.weight} ${face.status}`,
      );
    });

    // Two subsets (latin, latin-ext) for each family and weight.
    const expected = [
      "Montserrat 400",
      "Montserrat 600",
      "Montserrat 700",
      "Open Sans 400",
      "Open Sans 600",
      "Open Sans 700",
    ].flatMap((face) => [`${face} loaded`, `${face} loaded`]);
    expect(faces.sort()).toEqual(expected);

    const standIns = await page.evaluate(() =>
      [...document.styleSheets]
        .flatMap((sheet) => [...sheet.cssRules])
        .flatMap((rule) => (rule instanceof CSSLayerBlockRule ? [...rule.cssRules] : []))
        .filter((rule) => rule instanceof CSSFontFaceRule)
        .filter((rule) => rule.style.getPropertyValue("font-family").includes("Fallback"))
        .map((rule) => rule.style.getPropertyValue("src")),
    );
    expect(standIns.length).toBeGreaterThan(0);
    for (const src of standIns) expect(src).not.toContain("url(");

    const origin = new URL(baseURL ?? "").origin;
    const external = requests.filter(
      ({ url }) => !url.startsWith("data:") && new URL(url).origin !== origin,
    );
    expect(external).toEqual([]);

    const fonts = requests.filter(({ type }) => type === "font");
    expect(fonts.length).toBeGreaterThan(0);
    for (const { url } of fonts) expect(url).toMatch(/\.woff2$/);
  });
}
