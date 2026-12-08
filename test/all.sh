#!/bin/sh
# 전체 시험: 하나라도 실패하면 1로 끝난다
cd "$(dirname "$0")" || exit 2
fail=0
for t in run race minsize multich petpos ground bird overlay web reminder clip model sessions voice apps idle theme transparent fan27 flyclick edgegap taskbar; do
  printf '== %s: ' "$t"
  if node "$t.js" > "/tmp/companion-$t.log" 2>&1 && ! grep -q '^FAIL' "/tmp/companion-$t.log"; then
    echo "ok ($(grep -c '^PASS' "/tmp/companion-$t.log") 항목)"
  else
    echo "실패"; grep -E '^FAIL|Error' "/tmp/companion-$t.log" | head -5; fail=1
  fi
done
exit $fail
