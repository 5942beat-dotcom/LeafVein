import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {sanitizeSummaryLine} from '../agy/health-card.js';

test('health-card source contains no raw NUL or forbidden controls',()=>{
  const source=readFileSync(new URL('../agy/health-card.js',import.meta.url),'utf8');
  assert.doesNotMatch(source,/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/u);
});

test('sanitizeSummaryLine replaces controls and collapses whitespace',()=>{
  const input='\t状态\x00正常\x1b连接\x1f可用\x7f额度\x80充足\x9f功能\r\n  已启用  ';
  assert.equal(sanitizeSummaryLine(input),'状态 正常 连接 可用 额度 充足 功能 已启用');
});
