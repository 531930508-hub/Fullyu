#!/usr/bin/env bash
# 轻疗 SQL 增量执行器：只执行迁移台账里没有的脚本，已执行过的绝不重放。
#
# 为什么需要：
#   2026-11-28 生产全量重放了 sql/prod/*.sql（deploy-prod.sh --with-sql / 手册 Step 3 的全量循环），
#   历史菜单脚本 2026-11-10-admin-menu-ia.sql / 2026-11-11-admin-menu-tabs.sql 会
#   `DELETE FROM ums_role_menu_relation` 再写入写死的默认授权，把后台手工配好的角色权限
#   （例如「疗愈师不可见经营数据」）整体覆盖回默认。
#
# 机制（台账表 schema_migration_history）：
#   1. 台账已有同名记录且 sha256 一致 → 跳过，不重放。
#   2. 台账已有记录但脚本内容变了 → 记为失败并中止（防止改过的历史脚本被再次执行）。
#   3. 台账没有记录 → 执行；成功后登记文件名 + sha256。
#   4. 首次启用（台账为空）：文件名日期 <= 基线日（默认 2026-12-27，生产已执行到 12-27）
#      的历史脚本只登记不执行（视为已对平），
#      只执行晚于基线日的脚本。前提是目标库结构已与这些历史脚本对平，由 deploy-prod.sh
#      的 preflight（sql-audit.py）把关。
#
# 用法（在有 mysql 客户端和库凭据的机器上执行）：
#   apply-pending-sql.sh --sql-dir DIR --db DB [--mysql-cnf FILE] [--baseline YYYY-MM-DD] [--dry-run]
#   MYSQL_BIN 可覆盖 mysql 客户端路径（自测用）。
set -uo pipefail

SQL_DIR=""; DB=""; CNF=""; BASELINE="2026-12-27"; DRY=0
MYSQL_BIN=${MYSQL_BIN:-mysql}
LEDGER=schema_migration_history

while [ $# -gt 0 ]; do
  case "$1" in
  --sql-dir) SQL_DIR=${2:-}; shift 2 ;;
  --db) DB=${2:-}; shift 2 ;;
  --mysql-cnf) CNF=${2:-}; shift 2 ;;
  --baseline) BASELINE=${2:-}; shift 2 ;;
  --dry-run) DRY=1; shift ;;
  -h|--help) sed -n '2,25p' "$0"; exit 0 ;;
  *) echo "未知参数: $1" >&2; exit 2 ;;
  esac
done
[ -n "$SQL_DIR" ] && [ -d "$SQL_DIR" ] || { echo "FAIL 缺少 --sql-dir 或目录不存在"; exit 2; }
[ -n "$DB" ] || { echo "FAIL 缺少 --db"; exit 2; }
if [ -z "$CNF" ]; then
  for f in /root/.rds.txt /opt/fullyu-mall-test/.rds.cnf /root/.rds.cnf; do
    [ -f "$f" ] && { CNF=$f; break; }
  done
fi
[ -n "$CNF" ] && [ -f "$CNF" ] || { echo "FAIL 找不到库凭据文件（用 --mysql-cnf 指定）"; exit 2; }

MYSQL=("$MYSQL_BIN" --defaults-extra-file="$CNF")
q() { "${MYSQL[@]}" -N -B "$DB" -e "$1"; }
sha_of() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1
  else shasum -a 256 "$1" | cut -d' ' -f1; fi
}

if [ "$DRY" = 0 ]; then
  q "CREATE TABLE IF NOT EXISTS $LEDGER (
    name VARCHAR(191) NOT NULL,
    sha256 CHAR(64) NOT NULL,
    applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    applied_by VARCHAR(64) NOT NULL DEFAULT '',
    PRIMARY KEY (name)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4" >/dev/null || { echo "FAIL 建台账表 $LEDGER 失败"; exit 9; }
fi

ledger_ok=0
if q "SELECT 1 FROM $LEDGER LIMIT 1" >/dev/null 2>&1; then ledger_ok=1; fi
recorded_count=0
[ "$ledger_ok" = 1 ] && recorded_count=$(q "SELECT COUNT(*) FROM $LEDGER" 2>/dev/null || echo 0)
bootstrap=0
[ "$recorded_count" = "0" ] && bootstrap=1

files=$(ls "$SQL_DIR"/20??-*.sql 2>/dev/null | sort)
[ -n "$files" ] || { echo "FAIL $SQL_DIR 下没有 20??-*.sql"; exit 2; }

ran=0; skipped=0; baselined=0; fails=0
for f in $files; do
  name=$(basename "$f")
  fsha=$(sha_of "$f")

  if [ "$bootstrap" = 1 ]; then
    date=${name:0:10}
    if [[ "$date" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] && { [[ "$date" < "$BASELINE" ]] || [[ "$date" == "$BASELINE" ]]; }; then
      if [ "$DRY" = 1 ]; then
        echo "  baseline(将登记不执行) $name"
      else
        q "INSERT IGNORE INTO $LEDGER (name, sha256, applied_at, applied_by) VALUES ('$name','$fsha',NOW(),'baseline')" >/dev/null \
          || { echo "FAIL 写台账失败 $name"; fails=$((fails+1)); break; }
      fi
      baselined=$((baselined+1))
      continue
    fi
  fi

  rec=""
  if [ "$ledger_ok" = 1 ] && [ "$bootstrap" = 0 ]; then
    rec=$(q "SELECT sha256 FROM $LEDGER WHERE name='$name'" 2>/dev/null || true)
  fi
  if [ -n "$rec" ]; then
    if [ "$rec" != "$fsha" ]; then
      echo "FAIL 已执行过的脚本被改动，拒绝执行：$name（台账 sha=${rec:0:12}… 现 sha=${fsha:0:12}…）"
      fails=$((fails+1)); break
    fi
    skipped=$((skipped+1))
    [ "$DRY" = 1 ] || echo "  skip  $name（台账已有，不重放）"
    continue
  fi

  if [ "$DRY" = 1 ]; then
    echo "  [dry-run] 待执行 $name"
    ran=$((ran+1)); continue
  fi
  if ! out=$("${MYSQL[@]}" "$DB" < "$f" 2>&1); then
    echo "FAIL $name :: $(echo "$out" | head -1)"
    fails=$((fails+1)); break
  fi
  q "INSERT INTO $LEDGER (name, sha256, applied_at, applied_by) VALUES ('$name','$fsha',NOW(),'apply-pending-sql')" >/dev/null \
    || { echo "FAIL 登记台账失败 $name"; fails=$((fails+1)); break; }
  ran=$((ran+1))
  echo "  ran   $name"
done

echo "SQL_SUMMARY ran=$ran skipped=$skipped baselined=$baselined fails=$fails"
[ "$fails" = 0 ] || exit 1
exit 0
