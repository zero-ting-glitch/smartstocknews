"""只读审计 SmartStock SQLite 数据，不修改数据库。"""
from pathlib import Path
import json
import sqlite3

ROOT = Path(__file__).resolve().parents[1]

def audit(path: Path) -> None:
    if not path.exists():
        print(f"\n{path}: 不存在")
        return
    connection = sqlite3.connect(f"file:{path.as_posix()}?mode=ro", uri=True)
    connection.row_factory = sqlite3.Row
    print(f"\n=== {path.name} ({path.stat().st_size / 1024 / 1024:.1f} MiB) ===")
    scalar_queries = {
        "相关条目": "SELECT COUNT(*) FROM Item WHERE isRelevant = 1",
        "已分析": "SELECT COUNT(*) FROM Item WHERE isRelevant = 1 AND aiScores IS NOT NULL AND summaryZh IS NOT NULL AND category IS NOT NULL",
        "待处理（含中文翻译误判）": "SELECT COUNT(*) FROM Item WHERE isRelevant = 1 AND (aiScores IS NULL OR category IS NULL OR translationZh IS NULL)",
        "公众号": "SELECT COUNT(*) FROM Item i JOIN Source s ON s.id=i.sourceId WHERE i.isRelevant=1 AND s.sourceType='微信公众号'",
        "公众号有全文": "SELECT COUNT(*) FROM Item i JOIN Source s ON s.id=i.sourceId WHERE i.isRelevant=1 AND s.sourceType='微信公众号' AND length(coalesce(i.contentFull,''))>0",
        "公众号有摘要": "SELECT COUNT(*) FROM Item i JOIN Source s ON s.id=i.sourceId WHERE i.isRelevant=1 AND s.sourceType='微信公众号' AND length(coalesce(i.summaryZh,''))>0",
        "重复采集虚增多源": "SELECT COUNT(*) FROM Item WHERE isRelevant=1 AND multiSourceCount>1",
    }
    for label, query in scalar_queries.items():
        print(f"{label}: {connection.execute(query).fetchone()[0]}")
    print("\n按 tier 的分数与精选口径：")
    rows = connection.execute("""
        SELECT s.tier, COUNT(*) total, ROUND(AVG(i.qualityScore),1) avg_score,
               MIN(i.qualityScore), MAX(i.qualityScore),
               SUM(CASE WHEN i.isHot=1 THEN 1 ELSE 0 END) hot,
               SUM(CASE WHEN i.translationZh IS NULL THEN 1 ELSE 0 END) no_translation
        FROM Item i JOIN Source s ON s.id=i.sourceId
        WHERE i.isRelevant=1 GROUP BY s.tier ORDER BY s.tier
    """)
    for row in rows:
        print(dict(row))
    print("\n按来源：")
    rows = connection.execute("""
        SELECT s.id, s.tier, s.sourceType, COUNT(*) total,
               SUM(CASE WHEN i.aiScores IS NULL THEN 1 ELSE 0 END) pending_ai,
               ROUND(AVG(i.qualityScore),1) avg_score,
               SUM(CASE WHEN i.multiSourceCount>1 THEN 1 ELSE 0 END) multi
        FROM Item i JOIN Source s ON s.id=i.sourceId
        WHERE i.isRelevant=1 GROUP BY s.id ORDER BY total DESC LIMIT 15
    """)
    for row in rows:
        print(dict(row))
    exported = ROOT / "public" / "data" / "items.json"
    if exported.exists():
        items = json.loads(exported.read_text(encoding="utf-8"))
        featured = [item for item in items if item.get("isFeatured")]
        ui_featured = [item for item in items if item.get("isFeatured") or item.get("qualityScore", 0) >= 55]
        print(f"\n导出: {len(items)} 条，精选 {len(featured)} 条；卡片旧规则会显示 {len(ui_featured)} 条精选")
    connection.close()

for database in (ROOT / "dev.db", ROOT / "prisma" / "dev.db"):
    audit(database)
