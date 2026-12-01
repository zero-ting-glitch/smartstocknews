CREATE TABLE "ItemSourceEvidence" (
  "itemId" TEXT NOT NULL,
  "sourceId" TEXT NOT NULL,
  "url" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "firstSeenAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ItemSourceEvidence_itemId_sourceId_pk" PRIMARY KEY ("itemId", "sourceId"),
  CONSTRAINT "ItemSourceEvidence_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ItemSourceEvidence_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "Source" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ItemSourceEvidence_url_key" ON "ItemSourceEvidence"("url");
CREATE INDEX "ItemSourceEvidence_sourceId_idx" ON "ItemSourceEvidence"("sourceId");
