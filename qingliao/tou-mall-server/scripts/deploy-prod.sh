#!/usr/bin/env bash
# 轻疗生产发版（换 jar）一条命令：前置检查 → 库快照 → 上传校验 → (可选)DDL → 停→换→起 → 冒烟 → 失败自动回滚。
#
# 用法:
#   deploy-prod.sh <new.jar> [--with-sql] [--skip-preflight] [--dry-run]
#   deploy-prod.sh <new.jar> --with-sql      # 只执行迁移台账（schema_migration_history）里还没有的 sql/prod 脚本；已执行过的绝不重放
#
# 不做的事（必须人做）：
#   - 填写 RDS 自动备份策略（见 生产方案 §4.2 P11）
#   - 微信后台提审/发布、汇付后台配置
#   - 管理端前端 dist 的发布（若本次前端也变，另按 §7.x 发布）
#
# 2026-11-19 修：PROD 曾写死 root@8.133.6.18（那是**测试机**），跑一次就把测试机当生产发；
#   起进程也照搬 `nohup java -jar`，绕过了 start-120.sh 的 JDK8 / /etc/fullyu/qingliao.env /
#   redis 密码，即使主机对了也起不来。现在：PROD 默认 120.55.36.3（可用环境变量覆盖）、
#   开跑前校验远端确实是生产、起进程一律走 start-120.sh。
set -uo pipefail

PROD=${PROD:-root@120.55.36.3}   # 11-17 00:22 从 8.133.6.18 迁入；8.133 现在是测试机，别再指回去
TEST=${TEST:-test-cityretreat}
APP_DIR=/server/java/fully
JAR_NAME=mall-admin-1.0-SNAPSHOT.jar
START_SCRIPT=$APP_DIR/start-120.sh   # 唯一正确的启动入口：JDK8 + env 文件 + redis 密码 + 单实例保护
SSH_PROD=(ssh -o ConnectTimeout=15 -o BatchMode=yes -i "$HOME/.ssh/id_ed25519" -o IdentitiesOnly=yes "$PROD")
SSH_TEST=(ssh -o ConnectTimeout=15 -o BatchMode=yes "$TEST")
REPO="$(cd "$(dirname "$0")/.." && pwd)"

JAR=""; WITH_SQL=0; SKIP_PF=0; DRY=0
while [ $# -gt 0 ]; do
  case "$1" in
  --with-sql) WITH_SQL=1; shift ;;
  --skip-preflight) SKIP_PF=1; shift ;;
  --dry-run) DRY=1; shift ;;
  -h|--help) sed -n '2,12p' "$0"; exit 0 ;;
  *) JAR="$1"; shift ;;
  esac
done
[ -n "$JAR" ] || { echo "用法: deploy-prod.sh <new.jar> [--with-sql] [--skip-preflight] [--dry-run]"; exit 2; }
[ -f "$JAR" ] || { echo "找不到 jar: $JAR"; exit 2; }

sha() { if command -v sha256sum >/dev/null; then sha256sum "$1" | cut -d' ' -f1; else shasum -a 256 "$1" | cut -d' ' -f1; fi; }
DRY_RUN() { [ "$DRY" = 1 ]; }
say() { printf '\n\033[1m== %s\033[0m\n' "$*"; }
die() { printf '\033[31m中止: %s\033[0m\n' "$*" >&2; exit 1; }

NEW_SHA=$(sha "$JAR") || die "算不出 sha256"
NEW_SIZE=$(wc -c < "$JAR" | tr -d ' ')
say "新包 $(basename "$JAR")  ${NEW_SIZE}B  sha256=${NEW_SHA:0:16}…"

# ---------- 0 远端身份校验（防止把测试机当生产） ----------
say "0/6 校验 $PROD 是生产机"
if "${SSH_PROD[@]}" "test -f $START_SCRIPT && ! test -d /opt/fullyu-mall-test" 2>/dev/null; then
  echo "    ok: $( "${SSH_PROD[@]}" "hostname; sha256sum $APP_DIR/$JAR_NAME 2>/dev/null | cut -c1-16" | tr '\n' ' ' )"
elif DRY_RUN; then
  echo "    [dry-run] 警告：$PROD 不像生产机（缺 $START_SCRIPT 或存在 /opt/fullyu-mall-test），正式跑会被这里拦住"
else
  die "远端 $PROD 不像生产（缺 $START_SCRIPT 或存在测试机目录 /opt/fullyu-mall-test）——检查 PROD，8.133.6.18 是测试机"
fi

# ---------- 0.5 生产 env 键校验（发布前） ----------
# 2026-11-19 事故：jar 从"密钥写死"改成 Env.get()，生产 env 只注入了 OSS/WX，
# PAY_* 全空，收款签名报 Sign error、被包装成"支付平台异常"，2 小时后才由用户撞出来。
# 所以"env 键齐不齐"必须成为发版的硬门禁，而不是 deploy 完成后再想起来查。
ENV_FILE=${ENV_FILE:-/etc/fullyu/qingliao.env}
say "0.5/6 校验生产 env 键（$ENV_FILE）"
if DRY_RUN; then
  echo "    [dry-run] scp scripts/check-env-keys.sh scripts/env-keys.txt → $PROD:/root/bin/ 后校验 $ENV_FILE"
else
  "${SSH_PROD[@]}" "mkdir -p /root/bin" || die "建 /root/bin 失败"
  scp -o ConnectTimeout=15 -i "$HOME/.ssh/id_ed25519" -o IdentitiesOnly=yes -q \
    "$REPO/scripts/check-env-keys.sh" "$REPO/scripts/env-keys.txt" "$PROD:/root/bin/" || die "上传 env 校验脚本失败"
  if ! ENVCHK=$("${SSH_PROD[@]}" "bash /root/bin/check-env-keys.sh /root/bin/env-keys.txt $ENV_FILE" 2>&1); then
    echo "$ENVCHK" | sed 's/^/    /'
    die "生产 env 键不全——先补 $ENV_FILE（值见 ~/.fullyu-secrets/qingliao-tou-mall-server.env），否则支付/短信会在调用第三方时才失败"
  fi
  echo "$ENVCHK" | sed 's/^/    /'
fi

# ---------- 1 前置检查 ----------
if [ "$SKIP_PF" = 0 ] && ! DRY_RUN; then
  say "1/6 前置检查"
  # preflight.sh 没有 --jar 选项（只有 --expect-jar-sha，校验的是 staging 里已上传的包），
  # 这里传了会让预检直接 exit 2、发版永远停在第一步（2026-11-19 实测）。
  # jar 指纹由第 3 步上传后校验；带 --with-sql 时库结构对账本来就落后，需配合 --skip-preflight 或先跑 DDL。
  # 必须带库凭据：不带时 preflight 的「库结构对账」「库连通」两项永远 FAIL（预检端默认没有 RDS 账号，
  # 2026-11-20 实测 NO-GO），结果所有人都得加 --skip-preflight，等于把整套预检废掉。
  # 2026-11-22 修订：preflight 的 --sql-dir 默认是相对路径 `sql/prod`，在仓库根跑就找不到脚本、
  # 「库结构对账」误报 FAIL（§14 实测）。这里显式传绝对路径，与 CWD 无关。
  # 同日晚再修：生产机 120.55 没装 mysql 客户端，`--mysql-opts` 指向的 cnf 也只在执行 mysql 的那台
  # 机器上找得到 → 库对账/库连通必 FAIL。用 PF_DB_HOST 把库检查指到有客户端+凭据的机器（测试机 8.133）：
  #   PF_DB_HOST=test-cityretreat PF_DB_CNF=/opt/fullyu-mall-test/.rds.cnf ./scripts/deploy-prod.sh <jar>
  PF_DB_CNF=${PF_DB_CNF:-/etc/fullyu/qingliao-backup.cnf}
  pf_db_args=()
  [ -n "${PF_DB_HOST:-}" ] && pf_db_args+=(--db-host "$PF_DB_HOST")
  "$REPO/scripts/preflight.sh" --mysql-opts "--defaults-extra-file=$PF_DB_CNF" \
    --sql-dir "$REPO/sql/prod" "${pf_db_args[@]}" || die "preflight 有 FAIL 项"
elif [ "$SKIP_PF" = 1 ]; then
  say "1/6 前置检查（已跳过）"
fi

# ---------- 2 数据库快照 ----------
say "2/6 数据库快照"
if DRY_RUN; then
  echo "    [dry-run] scp $REPO/scripts/prod-db-dump.sh $TEST:/root/bin/ 然后 ssh $TEST 'prod-db-dump.sh tou_mall_current'"
else
  # 脚本每次从仓库覆盖一份：测试机 11-17 搬迁后 /root/bin/prod-db-dump.sh 就丢了，
  # 依赖"机器上有一份"会让换 jar 永远停在快照这一步（2026-11-19 实测 missing）。
  "${SSH_TEST[@]}" "mkdir -p /root/bin" || die "测试机建 /root/bin 失败"
  scp -o ConnectTimeout=15 -q "$REPO/scripts/prod-db-dump.sh" "$TEST:/root/bin/prod-db-dump.sh" || die "上传备份脚本失败"
  SNAP=$("${SSH_TEST[@]}" 'bash /root/bin/prod-db-dump.sh tou_mall_current' 2>&1 | tail -3)
  echo "$SNAP" | sed 's/^/    /'
  echo "$SNAP" | grep -q '\.sql\.gz' || die "快照没产出 .sql.gz，中止（不能在没有退路时换 jar）"
fi

# ---------- 3 上传 + 校验 ----------
say "3/6 上传新包"
if DRY_RUN; then
  echo "    [dry-run] scp $JAR $PROD:$APP_DIR/.incoming/${NEW_SHA:0:12}.jar"
else
  "${SSH_PROD[@]}" "mkdir -p $APP_DIR/.incoming" || die "建 .incoming 失败"
  scp -o ConnectTimeout=15 -i "$HOME/.ssh/id_ed25519" -o IdentitiesOnly=yes -q "$JAR" \
    "$PROD:$APP_DIR/.incoming/${NEW_SHA:0:12}.jar" || die "上传失败"
  RMT=$("${SSH_PROD[@]}" "sha256sum $APP_DIR/.incoming/${NEW_SHA:0:12}.jar | cut -d' ' -f1")
  [ "$RMT" = "$NEW_SHA" ] && echo "    远端校验一致" || die "远端 jar sha256 不一致（$RMT）"
fi

# ---------- 4 可选 DDL（只跑台账里没有的脚本） ----------
# 2026-12-29 修订：以前 --with-sql 按文件名重放全部 sql/prod/*.sql。2026-11-28 那次重放执行了
# 历史菜单脚本 2026-11-10-admin-menu-ia.sql / 2026-11-11-admin-menu-tabs.sql（DELETE ums_menu、
# ums_role_menu_relation 后写死默认授权），把后台手工配好的角色权限覆盖回默认。现在改走
# scripts/apply-pending-sql.sh：台账 schema_migration_history 记录已执行脚本与 sha256，执行过的跳过，
# 内容被改过的历史脚本直接中止；台账为空时把 <= 基线日的脚本只登记不执行（SQL_LEDGER_BASELINE，
# 默认 2026-12-27，前提是库结构已由 preflight/sql-audit 对平），只跑基线之后新增的脚本。
if [ "$WITH_SQL" = 1 ]; then
  say "4/6 执行 DDL（sql/prod，只跑台账 schema_migration_history 里没有的脚本）"
  if DRY_RUN; then
    echo "    [dry-run] 上传 $REPO/sql/prod 与 scripts/apply-pending-sql.sh → $TEST:/tmp/，只执行未登记的脚本（已执行过的一律不重放）"
  else
    tar -C "$REPO/sql" -czf /tmp/deploy-sqlprod.tar.gz prod 2>/dev/null || die "DDL 打包失败"
    scp -o ConnectTimeout=15 -q /tmp/deploy-sqlprod.tar.gz "$REPO/scripts/apply-pending-sql.sh" "$TEST:/tmp/" || die "DDL 包上传失败"
    SQL_LEDGER_BASELINE=${SQL_LEDGER_BASELINE:-2026-12-27}
    OUT=$("${SSH_TEST[@]}" "rm -rf /tmp/sql-prod && mkdir -p /tmp/sql-prod && tar -C /tmp/sql-prod -xzf /tmp/deploy-sqlprod.tar.gz && bash /tmp/apply-pending-sql.sh --sql-dir /tmp/sql-prod/prod --db tou_mall_current --baseline $SQL_LEDGER_BASELINE" 2>&1)
    echo "$OUT" | sed 's/^/    /'
    echo "$OUT" | grep -q 'fails=0' || die "DDL 执行失败或台账校验不通过，已停在换 jar 之前（库已加过的列留着无害）"
  fi
else
  say "4/6 跳过 DDL（--with-sql 未给）"
fi

# ---------- 5-6 换 jar + 冒烟（远端原子块，带自动回滚） ----------
say "5/6 停 → 换 → 起"
if DRY_RUN; then
  cat <<EOF
    [dry-run] 远端将执行:
      TS=<时间戳>; 建 $APP_DIR/backup/\$TS/ 并清单化当前 jar
      SIGTERM → 等 20s → KILL
      mv .incoming/${NEW_SHA:0:12}.jar → $APP_DIR/$JAR_NAME
      bash $START_SCRIPT   # JDK8 + /etc/fullyu/qingliao.env + redis 密码，别再手搓 nohup java
      轮询 http://127.0.0.1:9929/health 至多 180s，失败则用 backup/\$TS 的 jar 自动回滚
EOF
  say "6/6 冒烟"
  echo "    [dry-run] /health、cityretreat、manage、/api/product/list 四项"
  exit 0
fi

# 起进程只走 start-120.sh：它负责独立 JDK8、/etc/fullyu/qingliao.env（OSS AK 等）、redis 密码，
# 并且发现已有进程会直接退出——手搓 nohup java -jar 在 11-18 踩过 InvalidCredentialsException。
REMOTE_ENV="NEW_SHA=$NEW_SHA APP_DIR=$APP_DIR JAR_NAME=$JAR_NAME START_SCRIPT=$START_SCRIPT"
"${SSH_PROD[@]}" "$REMOTE_ENV bash -s" <<'REMOTE'
set -uo pipefail
TS=$(date +%Y%m%d-%H%M%S)
BK="$APP_DIR/backup/$TS"; mkdir -p "$BK"
echo "release_dir=$BK"

# --- 记录当前运行态（回滚依据）---
PID=$(ps -C java -o pid=,cmd= --no-headers | grep "$JAR_NAME" | awk '{print $1}' | head -1)
[ -n "${PID:-}" ] || { echo "ABORT 没找到正在跑的 $JAR_NAME"; exit 10; }
cp -p "$APP_DIR/$JAR_NAME" "$BK/$JAR_NAME" || { echo "ABORT 备份当前 jar 失败"; exit 11; }
OLD_SHA=$(sha256sum "$BK/$JAR_NAME" | cut -d' ' -f1)
CMDLINE=$(tr '\0' ' ' < /proc/$PID/cmdline)
cat > "$BK/MANIFEST.txt" <<EOF
release=$TS
old_jar_sha256=$OLD_SHA
old_pid=$PID
old_started=$(ps -o lstart= -p $PID)
old_cmdline=$CMDLINE
new_jar_sha256=$NEW_SHA
EOF
echo "old_jar_sha256=$OLD_SHA"

start_app() {   # 只走 start-120.sh：jar 名固定，JDK8/env/redis 密码都在脚本里
  cd "$APP_DIR"
  mkdir -p logs
  bash "$START_SCRIPT" >/dev/null 2>&1 || return 1
  # start-120.sh 是后台起 JVM 后立刻返回，紧接着 pgrep 会扑空（2026-11-19 实测拿到空 PID，
  # 后面的进程 environ 校验因此误报 ENV_MISSING_IN_PROCESS 并中止发布）。轮询等进程出现。
  local i=0 p=""
  while [ $i -lt 30 ]; do
    p=$(ps -C java -o pid=,args= --no-headers | awk -v j="$JAR_NAME" 'index($0, j) {print $1; exit}')
    if [ -n "$p" ]; then echo "$p"; return 0; fi
    sleep 1; i=$((i+1))
  done
  return 1
}
wait_health() { # $1=秒上限
  local i=0
  while [ $i -lt "$1" ]; do
    if [ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 http://127.0.0.1:9929/health)" = "200" ]; then return 0; fi
    sleep 3; i=$((i+3))
  done
  return 1
}
stop_app() {
  local p; p=$(ps -C java -o pid=,cmd= --no-headers | grep "$JAR_NAME" | awk '{print $1}' | head -1)
  [ -z "$p" ] && return 0
  kill "$p" 2>/dev/null
  for i in $(seq 1 20); do kill -0 "$p" 2>/dev/null || return 0; sleep 1; done
  kill -9 "$p" 2>/dev/null; sleep 2
}

# --- 换 ---
stop_app
cp -p "$APP_DIR/.incoming/$(echo $NEW_SHA | cut -c1-12).jar" "$APP_DIR/$JAR_NAME" || { echo "ABORT 覆盖 jar 失败"; start_app; exit 12; }
NEW_ON_DISK=$(sha256sum "$APP_DIR/$JAR_NAME" | cut -d' ' -f1)
[ "$NEW_ON_DISK" = "$NEW_SHA" ] || { echo "ABORT 落盘 sha 不符"; cp -p "$BK/$JAR_NAME" "$APP_DIR/$JAR_NAME"; start_app; exit 13; }
NEWPID=$(start_app)
echo "new_pid=$NEWPID"

check_fingerprints() {   # 手册 §10.6：这三类错误必须为 0
  # 返回码：0=通过；1=有致命错误；2=日志里还没有 Started 行（应继续等，不是失败）
  # 2026-11-22 实测：Started 行比 /health 200 晚约 60~95 s，原来「健康检查一过就查」
  # 会把成功发布判成 FINGERPRINTS_BAD（exit 30，§16）。改成轮询，最多 150 s。
  local log="$APP_DIR/logs/mall-admin-$(date +%F).log" n bad=0 c
  n=$(grep -n 'Started MallAdminApplication' "$log" 2>/dev/null | tail -1 | cut -d: -f1)
  [ -n "${n:-}" ] || { echo "FINGERPRINT 日志里还没有 Started 行"; return 2; }
  for p in 'Unknown column' 'Illegal mix of collations' 'NoClassDefFoundError'; do
    c=$(tail -n +"$n" "$log" | grep -c "$p" || true)
    echo "FINGERPRINT $p = $c"
    [ "$c" = 0 ] || bad=1
  done
  return $bad
}

if wait_health 180; then
  echo "HEALTH_OK"
  # 启动后再查一次，这次查的是进程 environ：env 文件里有、Java 里没有（start 脚本漏 source/set -a）
  # 属于同一类事故，必须在冒烟阶段就暴露，别等用户点支付。
  if ! bash /root/bin/check-env-keys.sh /root/bin/env-keys.txt --pid "$NEWPID" > /tmp/envchk.$$ 2>&1; then
    sed 's/^/    /' /tmp/envchk.$$; rm -f /tmp/envchk.$$
    echo "ENV_MISSING_IN_PROCESS 进程里缺必需键（jar 正常，不要回滚；补齐 env 后按 start 脚本重启）"
    exit 40
  fi
  sed 's/^/    /' /tmp/envchk.$$; rm -f /tmp/envchk.$$
  FP_OUT=""; FP_RC=2
  for _i in $(seq 1 50); do          # 每 3 s 看一次，最多 150 s
    FP_OUT=$(check_fingerprints 2>&1); FP_RC=$?
    [ "$FP_RC" != 2 ] && break
    sleep 3
  done
  [ -n "$FP_OUT" ] && echo "$FP_OUT" | sed 's/^/    /'
  case "$FP_RC" in
    0) ;;
    2) echo "FINGERPRINTS_TIMEOUT 150s 内日志仍无 Started 行（/health 已 200：先人工核对日志路径与时区，别盲目回滚）"; exit 31 ;;
    *) echo "FINGERPRINTS_BAD 起了但日志有已知致命错误，按失败处理"; exit 30 ;;
  esac
else
  echo "HEALTH_FAIL 180s 内没起来，开始回滚"
  tail -n 40 "$APP_DIR/logs/mall-admin-$(date +%F).log" | sed 's/^/    LOG /'
  stop_app
  cp -p "$BK/$JAR_NAME" "$APP_DIR/$JAR_NAME"
  start_app >/dev/null
  if wait_health 180; then echo "ROLLBACK_OK 已回到 $OLD_SHA"; else echo "ROLLBACK_FAIL 需要人工介入（见 $BK）"; fi
  exit 20
fi
REMOTE
RC=$?

if [ $RC -ne 0 ]; then
  echo
  case $RC in
  10|11|12|13) die "在“换”之前就停了，线上仍是原 jar（无需回滚）" ;;
  20) die "新 jar 起不来，已尝试自动回滚（看上面 ROLLBACK_OK/FAIL）" ;;
  30) die "新 jar 起了但日志出现已知致命错误（见 FINGERPRINT），需人工判断是否回滚 backup/ 下最新目录" ;;
  40) die "新 jar 起来了、但进程环境缺必需键——jar 不回滚，补 /etc/fullyu/qingliao.env 后重启" ;;
  *) die "远端退出码 $RC" ;;
  esac
fi

# ---------- 6 冒烟 ----------
say "6/6 冒烟"
FAIL=0
for u in http://127.0.0.1:9929/health https://cityretreat.fullyu.cn/ https://cityretreat.fullyu.cn/api/product/list; do
  c=$("${SSH_PROD[@]}" "curl -s -o /dev/null -w '%{http_code}' --max-time 8 '$u'")
  if [ "$c" = "200" ]; then echo "    PASS $u"; else echo "    FAIL $u -> $c"; FAIL=1; fi
done
LOGERR=$("${SSH_PROD[@]}" "grep -c ' ERROR ' $APP_DIR/logs/mall-admin-$(date +%F).log 2>/dev/null || echo 0")
echo "    今日日志 ERROR 计数: $LOGERR（新进程刚起，应为 0 或极少）"

if [ $FAIL -ne 0 ]; then
  echo
  echo "冒烟有失败项。要不要回滚由你判断："
  echo "  回滚命令：$0 回滚不做自动 -> 手工按 $APP_DIR/backup/<最新TS>/MANIFEST.txt 与 ROLLBACK.md 操作"
  echo "  或直接：ssh $PROD 'cd $APP_DIR && cp backup/<TS>/$JAR_NAME . && '/root/bin/fu-maint.sh' status'"
  exit 1
fi
say "发版完成"
echo "  新 jar sha256=$NEW_SHA"
echo "  回滚包：$APP_DIR/backup/<本次TS>/（含本次替换前的 jar 与 MANIFEST）"
echo "  库快照：$TEST:/opt/fullyu-mall-backups/db/（本次新导一份）"
echo "  若本次同时改了前端 dist / 小程序，另按 §7.9、§7.x 发布"