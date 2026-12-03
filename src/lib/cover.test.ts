import { describe, expect, it } from "vitest";
import { filterCoverCandidates } from "./cover.functions";

describe("cover.functions", () => {
  it("filters out flags, maps, SVGs and low-res images and caps at 4", () => {
    const pages = [
      {
        pageid: 1,
        title: "File:Flag_of_France.svg",
        imageinfo: [{ mime: "image/svg+xml", width: 1200, height: 800, thumburl: "https://ex/flag.svg" }],
      },
      {
        pageid: 2,
        title: "File:Map_of_Paris.png",
        imageinfo: [{ mime: "image/png", width: 1200, height: 800, thumburl: "https://ex/map.png" }],
      },
      {
        pageid: 3,
        title: "File:Small_photo.jpg",
        imageinfo: [{ mime: "image/jpeg", width: 400, height: 300, thumburl: "https://ex/small.jpg" }],
      },
      {
        pageid: 4,
        title: "File:Eiffel_Tower_Paris.jpg",
        imageinfo: [{ mime: "image/jpeg", width: 1200, height: 800, thumburl: "https://ex/1.jpg", url: "https://ex/1-full.jpg" }],
      },
      {
        pageid: 5,
        title: "File:Louvre_Museum_Sunset.jpg",
        imageinfo: [{ mime: "image/jpeg", width: 1400, height: 900, thumburl: "https://ex/2.jpg" }],
      },
      {
        pageid: 6,
        title: "File:Seine_River_Paris.jpg",
        imageinfo: [{ mime: "image/jpeg", width: 1000, height: 700, thumburl: "https://ex/3.jpg" }],
      },
      {
        pageid: 7,
        title: "File:Montmartre_View.jpg",
        imageinfo: [{ mime: "image/jpeg", width: 1100, height: 750, thumburl: "https://ex/4.jpg" }],
      },
      {
        pageid: 8,
        title: "File:Extra_View.jpg",
        imageinfo: [{ mime: "image/jpeg", width: 1100, height: 750, thumburl: "https://ex/5.jpg" }],
      },
    ];

    const filtered = filterCoverCandidates(pages, 4);
    expect(filtered).toHaveLength(4);
    expect(filtered.map((c) => c.thumbUrl)).toEqual([
      "https://ex/1.jpg",
      "https://ex/2.jpg",
      "https://ex/3.jpg",
      "https://ex/4.jpg",
    ]);
    expect(filtered[0].title).toBe("Eiffel Tower Paris");
  });
});
