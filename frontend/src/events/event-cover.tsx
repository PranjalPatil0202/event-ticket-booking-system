import concert from "../../public/eventora/event-covers/concert.svg?raw";
import conference from "../../public/eventora/event-covers/conference.svg?raw";
import sports from "../../public/eventora/event-covers/sports.svg?raw";
import theatre from "../../public/eventora/event-covers/theatre.svg?raw";
import { eventoraAsset } from "../components/eventora-brand";

const artwork = { concert, conference, sports, theatre };
type Artwork = keyof typeof artwork;
type Palette = readonly [background: string, highlight: string, accent: string, detail: string];

const artworkByCategory = new Map<string, Artwork>([
  ["concert", "concert"],
  ["music", "concert"],
  ["conference", "conference"],
  ["sports", "sports"],
  ["theater", "theatre"],
  ["theatre", "theatre"],
]);

const palettes = new Map<string, Palette>([
  ["music & concerts", ["#f0e6f8", "#faf4fe", "#b89bd4", "#79579e"]],
  ["comedy", ["#fff2cc", "#fff9e8", "#e3bd62", "#936715"]],
  ["sports", ["#e4f2e6", "#f5faf5", "#91bf9b", "#477f54"]],
  ["technology", ["#e3effb", "#f4f9ff", "#8db6dc", "#4376ab"]],
  ["education", ["#e8eafa", "#f6f6ff", "#a0a6db", "#575da5"]],
  ["workshops", ["#def3ed", "#f1fbf8", "#79bdb0", "#367f73"]],
  ["business & networking", ["#e6edf5", "#f5f8fc", "#95a9c2", "#46617e"]],
  ["arts & culture", ["#f8e5ed", "#fff5f9", "#d8a1b8", "#a3587a"]],
  ["food & festivals", ["#fcebdc", "#fff7ed", "#eba879", "#ac6339"]],
  ["health & wellness", ["#e2f5e9", "#f3fcf6", "#8ac7a7", "#46846a"]],
  ["exhibitions", ["#eee8fa", "#faf7ff", "#b9a7de", "#7b629e"]],
  ["college events", ["#e4f5fc", "#f4fbff", "#90c8e0", "#497f9f"]],
  ["gaming & esports", ["#ede6ff", "#f8f3ff", "#aa9ae5", "#7057b6"]],
  ["community & social", ["#fbe7e2", "#fff5f2", "#e2a094", "#aa625a"]],
  ["other", ["#f3e8de", "#fcf6ef", "#c4a78e", "#805e49"]],
]);

const paletteAliases = new Map([
  ["concert", "music & concerts"],
  ["music", "music & concerts"],
  ["conference", "business & networking"],
  ["theatre", "arts & culture"],
  ["theater", "arts & culture"],
  ["", "other"],
]);

const customPalettes = Array.from(palettes.values());

// Slots follow the original SVG paint roles. Geometry and opacity are left in the source files.
const paintSlots: Record<Artwork, Record<string, number>> = {
  concert: { "#45140A": 0, "#EA580C": 3, "#FED7AA": 2, "#FDBA74": 2, "#2B0B04": 2, "#1A0602": 3 },
  conference: { "#F3F0ED": 0, "#292524": 3, "#FDBA74": 2, "#FFF7ED": 1, "#C2410C": 3, "#D6CCC4": 2 },
  sports: { "#F5EFEA": 0, "#E7DDD5": 2, "#C2410C": 3, "#FFFFFF": 1, "#EA580C": 3 },
  theatre: { "#2B0B04": 0, "#EA580C": 2, "#9A3412": 2, "#7C2D12": 3, "#FED7AA": 1 },
};

function categoryPalette(category: string): Palette {
  const known = palettes.get(paletteAliases.get(category) ?? category);
  if (known) return known;

  let hash = 0;
  for (const character of category) hash = (Math.imul(31, hash) + character.charCodeAt(0)) >>> 0;
  return customPalettes[hash % customPalettes.length];
}

export function EventCover({ category, className = "" }: { category: string; className?: string }) {
  const key = category.trim().replace(/\s+/g, " ").toLowerCase();
  const cover = artworkByCategory.get(key) ?? "conference";
  const palette = categoryPalette(key);
  const svg = artwork[cover].replace(/#[\da-f]{6}/gi, (paint) => palette[paintSlots[cover][paint.toUpperCase()]] ?? paint);

  return (
    <div className={`event-cover ${className}`} style={{ backgroundColor: palette[0] }} aria-hidden="true">
      <picture>
        <source type="image/svg+xml" srcSet={`data:image/svg+xml,${encodeURIComponent(svg)}`} />
        <img src={eventoraAsset(`event-covers/${cover}.svg`)} alt="" />
      </picture>
    </div>
  );
}
