import assert from 'node:assert/strict';
import test from 'node:test';
import { extractUserName } from '../agy/home-greeting.js';

for (const [input, expected] of [
  ['アリスさん、こんにちは。', 'アリス'],
  ['こんにちは、アリスさん。', 'アリス'],
  ['ユキ様、こんばんは！', 'ユキ'],
  ['你好，在吗？', '']
]) {
  test(`extractUserName handles ${input}`, () => {
    assert.equal(extractUserName(input), expected);
  });
}
