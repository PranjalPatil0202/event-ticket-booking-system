import { readFileSync } from "node:fs";
import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { EventCover } from "./event-cover";

it.each([
  [" cOnCeRt ", "concert"],
  ["MUSIC", "concert"],
  ["Conference", "conference"],
  ["SPORTS", "sports"],
  ["Theater", "theatre"],
  [" tHeAtRe ", "theatre"],
  ["Art exhibition", "conference"],
  ["", "conference"],
])("renders Eventora artwork for the category %j", (category, artwork) => {
  const { container } = render(<EventCover category={category} />);

  expect(container.querySelector("img")).toHaveAttribute("src", `/eventora/event-covers/${artwork}.svg`);
});

function coloredSvg(container: HTMLElement) {
  const source = container.querySelector("picture source")?.getAttribute("srcset");
  expect(source).toMatch(/^data:image\/svg\+xml,/);
  return decodeURIComponent(source!.slice("data:image/svg+xml,".length));
}

it.each([
  ["Music & Concerts", "#f0e6f8"],
  ["Comedy", "#fff2cc"],
  ["Sports", "#e4f2e6"],
  ["Technology", "#e3effb"],
  ["Education", "#e8eafa"],
  ["Workshops", "#def3ed"],
  ["Business & Networking", "#e6edf5"],
  ["Arts & Culture", "#f8e5ed"],
  ["Food & Festivals", "#fcebdc"],
  ["Health & Wellness", "#e2f5e9"],
  ["Exhibitions", "#eee8fa"],
  ["College Events", "#e4f5fc"],
  ["Gaming & Esports", "#ede6ff"],
  ["Community & Social", "#fbe7e2"],
  ["Other", "#f3e8de"],
])("recolours the existing SVG for %s with a soft category background", (category, background) => {
  const { container } = render(<EventCover category={`  ${category.toUpperCase()}  `} />);
  const svg = coloredSvg(container);
  expect(svg).toContain(`fill="${background}"`);

  const path = container.querySelector("img")!.getAttribute("src")!;
  const original = readFileSync("public" + path, "utf8");
  const geometry = (value: string) => value.replace(/#[\da-f]{6}/gi, "#color").trim();
  expect(geometry(svg)).toBe(geometry(original));
  expect(svg.trim()).not.toBe(original.trim());
});

it("uses consistent colours for a custom category across cover instances", () => {
  const first = render(<EventCover category="Indie Drawing Society" />);
  const second = render(<EventCover category="  indie drawing society  " />);
  expect(coloredSvg(first.container)).toBe(coloredSvg(second.container));
});
