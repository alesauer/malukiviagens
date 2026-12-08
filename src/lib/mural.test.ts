import { describe, expect, it } from "vitest";
import {
  DEFAULT_MURAL_SETTINGS,
  filterAndSortMuralImages,
  normalizeMuralConfig,
  selectMuralBatch,
  validateMuralImageFile,
  type MuralImageItem,
} from "./mural";

describe("mural helpers", () => {
  it("normalizes empty or invalid config safely", () => {
    const empty = normalizeMuralConfig(null);
    expect(empty.settings).toEqual(DEFAULT_MURAL_SETTINGS);
    expect(empty.images).toEqual([]);

    const partial = normalizeMuralConfig({
      settings: { enabled: true, imagesPerView: 6 },
    });
    expect(partial.settings.enabled).toBe(true);
    expect(partial.settings.imagesPerView).toBe(6);
    expect(partial.settings.layout).toBe("masonry-asymmetric");
  });

  it("validates mime types and file size limits", () => {
    expect(validateMuralImageFile({ type: "image/jpeg", size: 1024 })).toBeNull();
    expect(validateMuralImageFile({ type: "image/webp", size: 2048 })).toBeNull();
    expect(validateMuralImageFile({ type: "application/pdf", size: 1024 })).toContain("Formato inválido");
    expect(validateMuralImageFile({ type: "image/png", size: 0 })).toContain("vazio");
    expect(validateMuralImageFile({ type: "image/png", size: 11 * 1024 * 1024 })).toContain("10 MB");
  });

  it("avoids immediate repeats when selecting next mural batch", () => {
    const pool = [
      { id: "1", favorite: false, priority: 5 },
      { id: "2", favorite: false, priority: 5 },
      { id: "3", favorite: true, priority: 8 },
      { id: "4", favorite: false, priority: 6 },
    ];

    const batch = selectMuralBatch(pool, 2, {
      randomOrder: true,
      recentIds: ["1", "2"],
      rng: () => 0.5,
    });

    expect(batch.map((b) => b.id).sort()).toEqual(["3", "4"]);
  });

  it("orders deterministically by favorite and priority when randomOrder is false", () => {
    const pool = [
      { id: "a", favorite: false, priority: 10 },
      { id: "b", favorite: true, priority: 3 },
      { id: "c", favorite: true, priority: 9 },
    ];

    const batch = selectMuralBatch(pool, 3, { randomOrder: false });
    expect(batch.map((b) => b.id)).toEqual(["c", "b", "a"]);
  });

  it("filters by trip and search query and sorts correctly", () => {
    const images: MuralImageItem[] = [
      {
        id: "1",
        title: "Lago Negro",
        description: "",
        storagePath: "f/mural/1.jpg",
        originalFilename: "lago.jpg",
        mimeType: "image/jpeg",
        fileSize: 500,
        width: 1200,
        height: 900,
        tripId: "trip-gramado",
        enabled: true,
        favorite: false,
        priority: 4,
        createdAt: "2026-01-01T00:00:00Z",
      },
      {
        id: "2",
        title: "Times Square",
        description: "",
        storagePath: "f/mural/2.jpg",
        originalFilename: "nyc.jpg",
        mimeType: "image/jpeg",
        fileSize: 500,
        width: 1200,
        height: 900,
        tripId: "trip-nyc",
        enabled: true,
        favorite: true,
        priority: 9,
        createdAt: "2026-02-01T00:00:00Z",
      },
    ];

    const byTrip = filterAndSortMuralImages(images, { tripId: "trip-gramado" });
    expect(byTrip).toHaveLength(1);
    expect(byTrip[0].id).toBe("1");

    const bySearch = filterAndSortMuralImages(images, { query: "times" });
    expect(bySearch).toHaveLength(1);
    expect(bySearch[0].id).toBe("2");
  });
});
