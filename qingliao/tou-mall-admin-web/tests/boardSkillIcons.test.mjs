import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const line = await readFile(new URL('../src/views/home/SchedulesLine.vue', import.meta.url), 'utf8');
const board = await readFile(new URL('../src/views/home/Board.vue', import.meta.url), 'utf8');
const lineTemplate = line.slice(0, line.indexOf('<script>'));
const lineScript = line.match(/<script>([\s\S]*?)<\/script>/)[1];

function lineOptions() {
  const context = vm.createContext({mapGetters: () => ({}), console: {log() {}}});
  for (const [, name] of lineScript.matchAll(/import\s+(\w+)\s+from/g)) if (!(name in context)) context[name] = {};
  vm.runInContext(lineScript.replace(/\bimport\s+[^;\n]*(?:;|\n)/g, '').replace('export default', 'this.options ='), context);
  return context.options;
}

test('看板把疗愈师技能配置传给卡片', () => {
  assert.match(board, /:project-arr="item\.projectArr"/);
});

test('技能图标在头像上方，且只渲染已配置的技能', () => {
  assert.match(lineTemplate, /v-for="skill in skillIcons"[\s\S]*?skill\.title/);
  assert.match(lineTemplate, /v-if="skillIcons\.length"[\s\S]*?<img class="icon"/);
});

test('技能按项目标题映射到对应图标', () => {
  const {skillIconKey} = lineOptions().methods;
  assert.equal(skillIconKey('全感悦耳'), 'ear');
  assert.equal(skillIconKey('采耳'), 'ear');
  assert.equal(skillIconKey('头部水疗'), 'water');
  assert.equal(skillIconKey('全感舒筋'), 'body');
  assert.equal(skillIconKey('其他项目'), 'sparkle');
});

test('技能 id 只输出存在的项目并去重，空配置或脏数据不显示', () => {
  const {methods, computed} = lineOptions();
  const projects = [
    {id: 1, title: '头部水疗'},
    {id: 2, title: '全感舒筋'},
    {id: 4, title: '全感悦耳'},
  ];
  const ctx = {projectArr: '[1, 2, 4, 4, 99]', projectList: projects, skillIconKey: methods.skillIconKey};
  const icons = computed.skillIcons.call(ctx);
  assert.deepEqual(Array.from(icons, i => i.id), [1, 2, 4]);
  assert.deepEqual(Array.from(icons, i => i.iconKey), ['water', 'body', 'ear']);
  assert.equal(computed.skillIcons.call({...ctx, projectArr: ''}).length, 0);
  assert.equal(computed.skillIcons.call({...ctx, projectArr: 'bad json'}).length, 0);
});
