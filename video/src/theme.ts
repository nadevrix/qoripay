import { loadFont as loadDisplay } from "@remotion/google-fonts/Unbounded";
import { loadFont as loadSans } from "@remotion/google-fonts/InstrumentSans";

export const display = loadDisplay("normal", { weights: ["500", "600", "700"], subsets: ["latin"] }).fontFamily;
export const sans = loadSans("normal", { weights: ["400", "500", "600", "700"], subsets: ["latin"] }).fontFamily;

export const C = {
  salar: "#F3F5F4",
  noche: "#16133B",
  deep: "#0C0A24",
  card: "#1F1A52",
  qori: "#F2B705",
  qoriSoft: "#FFD25E",
  magenta: "#E0337A",
  green: "#19A974",
  greenSoft: "#7FE0B5",
  orange: "#F26B1D",
  blue: "#3B7BFF",
};
