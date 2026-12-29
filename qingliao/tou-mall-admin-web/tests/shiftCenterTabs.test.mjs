import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const tabbedSource = await readFile(new URL('../src/views/common/TabbedPage.vue', import.meta.url), 'utf8');
const shiftSource = await readFile(new URL('../src/views/appointment/ShiftCenter.vue', import.meta.url), 'utf8');

function loadTabbedOptions() {
  const context = vm.createContext({});
  vm.runInContext(tabbedSource.match(/<script>([\s\S]*?)<\/script>/)[1]
    .replace(/^import .*$/gm, '')
    .replace('export default', 'this.options ='), context);
  return context.options;
}

function loadShiftTabs() {
  const context = vm.createContext({TabbedPage: {}});
  vm.runInContext(shiftSource.match(/<script>([\s\S]*?)<\/script>/)[1]
    .replace(/^import .*$/gm, '')
    .replace('export default', 'this.options ='), context);
  return context.options.data().tabs;
}

function visibleTabNames(menus, roles = ['疗愈师']) {
  const options = loadTabbedOptions();
  const self = {
    tabs: loadShiftTabs(),
    $route: {name: 'shiftCenter', query: {}},
    $store: {getters: {menus, roles}}
  };
  return Array.from(options.computed.visibleTabs.call(self), tab => tab.name);
}

const page = {name: 'shiftCenter'};
const schedules = {name: 'shiftCenter:schedules'};
const leave = {name: 'shiftCenter:leave'};

test('疗愈师只拿到请假页签，排班页签不显示', () => {
  assert.deepEqual(visibleTabNames([page, leave], ['疗愈师']), ['leave']);
});

test('没有页签菜单行的旧环境保持回退，两个页签都可见', () => {
  assert.deepEqual(visibleTabNames([page], ['疗愈师']), ['schedules', 'leave']);
});

test('店长保留排班与请假两个页签', () => {
  assert.deepEqual(visibleTabNames([page, schedules, leave], ['店长']), ['schedules', 'leave']);
});

test('店长兼疗愈师按角色并集仍能看到排班页签', () => {
  assert.deepEqual(visibleTabNames([page, schedules, leave], ['店长', '疗愈师']), ['schedules', 'leave']);
});

test('超级管理员不受页签菜单行影响', () => {
  assert.deepEqual(visibleTabNames([], ['超级管理员']), ['schedules', 'leave']);
});
