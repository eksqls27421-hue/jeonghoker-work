#!/bin/sh
# 새 로컬 DB에 마이그레이션을 올리고 권한을 검사한다. DB 이름: ${DB:-work_app_test}
set -e; cd "$(dirname "$0")"; DB=${DB:-work_app_test}
P="psql -v ON_ERROR_STOP=1 -q -t"; $P -d postgres -c "drop database if exists $DB" -c "create database $DB"
$P -d $DB -f stub.sql; for f in ../migrations/*.sql; do sed "/^create extension.*pg_cron/d" "$f" | $P -d $DB; done; $P -d $DB -f permissions.sql -f rooms.sql -f talk.sql -f boards.sql -f signup.sql -f photos.sql -f sheets.sql -f marks.sql -f calendar.sql -f orders.sql -f mine.sql -f approvals.sql -f staff.sql -f clock.sql
