import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const files = {
  board: new URL('../src/views/home/Board.vue', import.meta.url),
  padDetail: new URL('../src/views/home/PadOrderDetail.vue', import.meta.url),
  updForm: new URL('../src/views/home/UpdOrderForm.vue', import.meta.url),
};
const templates = {};
for (const [name, url] of Object.entries(files)) {
  const source = await readFile(url, 'utf8');
  templates[name] = source.slice(0, source.indexOf('<script>'));
}

test('看板和订单详情只在未计入轮次时打星号，指定疗愈师不再单独打星', () => {
  const boardActive = templates.board.replace(/<!--[\s\S]*?-->/g, '');
  assert.doesNotMatch(boardActive, /specify-type-icon\.png/);
  assert.match(boardActive, /v-if="!detail\.isUpdateSort" title="本单未计入轮次/);
  assert.match(boardActive, /v-if="!detail\.isUpdateSort&&detail\.massagist!=null" title="本单未计入轮次/);

  const padActive = templates.padDetail.replace(/<!--[\s\S]*?-->/g, '');
  assert.doesNotMatch(padActive, /specify-type-icon\.png/);
  assert.match(padActive, /v-if="!orderDetail\.isUpdateSort" title="本单未计入轮次/);
});

test('改单表单的疗愈师选项标记同样只表示未计入轮次', () => {
  const updActive = templates.updForm.replace(/<!--[\s\S]*?-->/g, '');
  assert.doesNotMatch(updActive, /specify-type-icon\.png/);
  assert.match(updActive, /v-if="massagist\.fixed ==2" src="@\/assets\/images\/not-update-sort\.png"/);
});
