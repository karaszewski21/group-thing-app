import { Bricolage_Grotesque, Figtree } from "next/font/google";

// next/font downloads the files at build time and serves them from our own
// domain, so visitors' browsers never contact Google's font servers.
export const figtree = Figtree({
  subsets: ["latin", "latin-ext"],
  display: "swap",
  variable: "--font-figtree",
});

export const bricolage = Bricolage_Grotesque({
  subsets: ["latin", "latin-ext"],
  display: "swap",
  axes: ["opsz"],
  variable: "--font-bricolage",
});
