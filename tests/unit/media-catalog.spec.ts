import assert from "node:assert/strict";
import { test } from "node:test";

import { mediaShelves, mediaShelfSortModes } from "@/config/media-shelves";

const titleCollator = new Intl.Collator("en", {
  numeric: true,
  sensitivity: "base",
});

test("keeps media catalogs unique and in the configured order", () => {
  for (const shelf of mediaShelves) {
    const ids = shelf.items.map((item) => item.id);
    const mode = mediaShelfSortModes[shelf.id];

    assert.ok(shelf.items.length > 0);
    assert.equal(new Set(ids).size, ids.length);

    if (mode === "alphabetical") {
      const titles = shelf.items.map((item) => item.title);
      assert.deepEqual(titles, [...titles].sort(titleCollator.compare));
    } else if (mode !== "manual") {
      const releaseDates = shelf.items.map(
        (item) => item.releaseDate ?? `${item.releaseYear}-00-00`,
      );
      const expectedDates = [...releaseDates].sort();

      assert.deepEqual(
        releaseDates,
        mode === "newest-first" ? expectedDates.reverse() : expectedDates,
      );
    }
  }
});
