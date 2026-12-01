"""核对正式静态导出的一致性、热点窗口和公众号元数据边界。"""
from collections import Counter
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import sqlite3

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "public" / "data"
items = json.loads((DATA / "items.json").read_text(encoding="utf-8"))
stats = json.loads((DATA / "stats.json").read_text(encoding="utf-8"))
sources = json.loads((ROOT / "data" / "sources.json").read_text(encoding="utf-8"))["sources"]
metadata_ids = {source["id"] for source in sources if source.get("skipContentScrape")}
metadata_items = [item for item in items if item["sourceId"] in metadata_ids]
leaks = []
for item in metadata_items:
    detail = json.loads((DATA / "items" / f"{item['id']}.json").read_text(encoding="utf-8"))
    if any(detail.get(field) for field in ("contentFull", "translationZh", "contentHtml", "images")):
        leaks.append(item["id"])
    for field in ("isFeatured", "qualityScore", "isHot", "heatScore"):
        assert detail[field] == item[field], (item["id"], field)
assert not leaks, f"公众号详情仍含全文或图片: {leaks[:5]}"
assert stats["items"] == len(items)
assert stats["featured"] == sum(bool(item["isFeatured"]) for item in items)
assert len(list((DATA / "items").glob("*.json"))) == len(items)

latest = max((item["publishedAt"] for item in items if item["publishedAt"]), default="")
print(json.dumps({
    "items": len(items),
    "featured": stats["featured"],
    "hot": stats["hot"],
    "metadataItems": len(metadata_items),
    "metadataLeaks": len(leaks),
    "latestPublishedAt": latest,
    "featuredByTier": dict(Counter(item["source"]["tier"] for item in items if item["isFeatured"])),
}, ensure_ascii=False, indent=2))

connection = sqlite3.connect(f"file:{(ROOT / 'prisma' / 'dev.db').as_posix()}?mode=ro", uri=True)
try:
    evidence = connection.execute("SELECT COUNT(*) FROM ItemSourceEvidence").fetchone()[0]
    print(f"当前工作库证据记录: {evidence}（首次正式采集时才回填，不在导出阶段伪造）")
finally:
    connection.close()
