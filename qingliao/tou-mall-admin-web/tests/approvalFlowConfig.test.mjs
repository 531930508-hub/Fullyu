import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const indexSource = await readFile(new URL('../src/views/ums/approvalCategory/index.vue', import.meta.url), 'utf8');
const formSource = await readFile(new URL('../src/views/ums/approvalCategory/ApprovalCategoryForm.vue', import.meta.url), 'utf8');
const cardSource = await readFile(new URL('../src/views/ums/approvalCategory/FlowNodeCard.vue', import.meta.url), 'utf8');

const plain = value => JSON.parse(JSON.stringify(value));

function loadOptions(source, ctx) {
  vm.runInContext(source.match(/<script>([\s\S]*?)<\/script>/)[1]
    .replace(/\bimport\s+[^;\n]*(?:;|\n)/g, '').replace('export default', 'this.options='), ctx);
  return ctx.options;
}

function formState(extra = {}) {
  const updates = [];
  const adds = [];
  const ctx = vm.createContext({
    mapGetters: () => ({}),
    FlowNodeCard: {},
    massagistApi: {
      identityOptions: async () => ({data: [{value: 'SHOP_MANAGER', label: '店长'}, {value: 'TRAINER', label: '内训师'}]}),
    },
    approvalCategoryApi: {
      update: async request => { updates.push(request); },
      add: async request => { adds.push(request); },
    },
    ...extra,
  });
  const options = loadOptions(formSource, ctx);
  const state = Object.assign(options.data(), options.methods, {
    $set: (obj, key, value) => { obj[key] = value; },
    showFullLoading: () => {}, hideFullLoading: () => {},
    $notify: {success: () => {}},
    $emit: () => {},
    $message: {warning: message => { state.warnings.push(message); }},
    $store: {dispatch: () => {}},
    warnings: [],
    updates,
    adds,
  });
  for (const key of Object.keys(options.computed || {})) {
    const def = options.computed[key];
    Object.defineProperty(state, key, {
      get: () => (typeof def === 'function' ? def.call(state) : def.get.call(state)),
      configurable: true,
    });
  }
  return state;
}

test('legacy per-level approvers are converted into ordered nodes', () => {
  const state = formState();
  const nodes = state.buildNodes({approvalIds: '[11,12]', ccIds: '[9]'});
  assert.equal(nodes.length, 2);
  assert.deepEqual(plain(nodes.map(node => node.approveMode)), ['ANY', 'ANY']);
  assert.deepEqual(plain(nodes.map(node => node.targets[0].adminId)), [11, 12]);
  assert.deepEqual(plain(nodes.map(node => node.condition)), [
    {logic: 'ALL', items: []},
    {logic: 'ALL', items: []},
  ]);
  state.open({id: 3, code: 'refund', title: '退款审批', approvalIds: '[11]', ccIds: '[9]'});
  assert.deepEqual(plain(state.form.ccIdList), [9]);
  assert.equal(state.form.nodes.length, 1);
  assert.equal(state.form.nodes[0].targets[0].adminId, 11);
});

test('stale legacy leave approvers do not replace the leave condition template', () => {
  const state = formState();
  state.open({id: 5, code: 'askForLeave', title: '请假审批', approvalIds: '[20]', secondApproverAdminId: 20});
  assert.equal(state.form.nodes.length, 2);
  assert.equal(state.form.nodes[0].nodeName, '店长审批');
  assert.equal(state.form.nodes[1].nodeName, '总部CEO审批');
  assert.equal(state.form.nodes[1].targets[0].adminId, 20);
});

test('new leave configuration starts with the builtin two-node template', () => {
  const state = formState();
  state.open({code: 'askForLeave', title: '请假审批', secondApproverAdminId: 20});
  assert.equal(state.form.nodes.length, 2);
  assert.equal(state.form.nodes[0].nodeName, '店长审批');
  assert.equal(state.form.nodes[0].targets[0].type, 'IDENTITY');
  assert.equal(state.form.nodes[0].targets[0].code, 'SHOP_MANAGER');
  assert.equal(state.form.nodes[0].targets[0].scope, 'SHOP');
  assert.deepEqual(plain(state.form.nodes[0].condition), {
    logic: 'ALL',
    items: [{field: 'requester.shopManager', op: 'eq', value: false}],
  });
  assert.equal(state.form.nodes[1].nodeName, '总部CEO审批');
  assert.equal(state.form.nodes[1].targets[0].type, 'USER');
  assert.equal(state.form.nodes[1].targets[0].adminId, 20);
  assert.deepEqual(plain(state.form.nodes[1].condition), {
    logic: 'OR',
    items: [
      {field: 'leave.sameDay', op: 'eq', value: true},
      {field: 'requester.shopManager', op: 'eq', value: true},
    ],
  });
});

test('new non-leave configuration still starts with a single identity node', () => {
  const state = formState();
  state.open({code: 'refund', title: '退款审批'});
  assert.equal(state.form.nodes.length, 1);
  assert.equal(state.form.nodes[0].targets[0].type, 'IDENTITY');
  assert.deepEqual(plain(state.form.nodes[0].condition), {logic: 'ALL', items: []});
});

test('validation blocks empty nodes and missing approvers', () => {
  const state = formState();
  state.open({code: 'askForLeave', title: '请假审批'});
  state.form.nodes[0].targets[0].code = null;
  assert.match(state.validateNodes(), /请选择身份/);

  state.form.nodes = [{nodeName: '店长审批', approveMode: 'ANY', targets: [{type: 'USER', adminId: null}]}];
  assert.match(state.validateNodes(), /请选择审批人/);

  state.form.nodes = [];
  assert.match(state.validateNodes(), /至少配置一个审批节点/);
});

test('submit sends nodes instead of per-level approver ids', async () => {
  const state = formState();
  state.open({id: 8, code: 'askForLeave', title: '请假审批', approvalIds: '[11]', ccIds: '[9]'});
  state.form.nodes = [
    {nodeName: '店长审批', approveMode: 'ANY', targets: [{type: 'IDENTITY', code: 'SHOP_MANAGER', scope: 'SHOP'}]},
    {nodeName: '复核', approveMode: 'ALL', targets: [{type: 'USER', adminId: 21}, {type: 'IDENTITY', code: 'TRAINER', scope: 'ALL'}]},
  ];
  await state.onSubmit();
  const request = state.updates[0];
  assert.equal(request.id, 8);
  assert.equal('approvalIdList' in request, false);
  assert.equal(request.nodes.length, 2);
  assert.equal(request.nodes[1].approveMode, 'ALL');
  assert.deepEqual(plain(request.nodes[1].targets), [
    {type: 'USER', adminId: 21},
    {type: 'IDENTITY', code: 'TRAINER', scope: 'ALL'},
  ]);
  assert.deepEqual(plain(request.ccIdList), [9]);
});

test('leave template submits node conditions and no legacy second approver field', async () => {
  const state = formState();
  state.open({id: 8, code: 'askForLeave', title: '请假审批', secondApproverAdminId: 20});
  await state.onSubmit();
  const request = state.updates[0];
  assert.equal('secondApproverAdminId' in request, false);
  assert.equal(request.nodes.length, 2);
  assert.deepEqual(plain(request.nodes[0].condition), {
    logic: 'ALL',
    items: [{field: 'requester.shopManager', op: 'eq', value: false}],
  });
  assert.deepEqual(plain(request.nodes[1].condition), {
    logic: 'OR',
    items: [
      {field: 'leave.sameDay', op: 'eq', value: true},
      {field: 'requester.shopManager', op: 'eq', value: true},
    ],
  });
});

test('refund amount condition is validated and submitted as number threshold', async () => {
  const state = formState();
  state.open({id: 9, code: 'refund', title: '退款审批'});
  state.form.nodes = [
    {
      nodeName: '店长审批', approveMode: 'ANY',
      targets: [{type: 'IDENTITY', code: 'SHOP_MANAGER', scope: 'SHOP'}],
      condition: {logic: 'ALL', items: [{field: 'refund.amount', op: 'lte', value: 500}]},
    },
    {
      nodeName: '总部审批', approveMode: 'ANY',
      targets: [{type: 'USER', adminId: 21}],
      condition: {logic: 'ALL', items: [{field: 'refund.amount', op: 'gt', value: 500}]},
    },
  ];
  await state.onSubmit();
  const request = state.updates[0];
  assert.equal(request.nodes[1].condition.items[0].op, 'gt');
  assert.equal(request.nodes[1].condition.items[0].value, 500);
});

test('invalid node condition is blocked before submit', () => {
  const state = formState();
  state.open({code: 'refund', title: '退款审批'});
  state.form.nodes[0].condition = {logic: 'ALL', items: [{field: 'leave.sameDay', op: 'eq', value: true}]};
  assert.match(state.validateNodes(), /生效条件字段无效/);

  state.form.nodes[0].condition = {logic: 'ALL', items: [{field: 'refund.amount', op: 'like', value: 1}]};
  assert.match(state.validateNodes(), /比较方式无效/);

  state.form.nodes[0].condition = {logic: 'ALL', items: [{field: 'refund.amount', op: 'gt', value: null}]};
  assert.match(state.validateNodes(), /填写数字金额/);

  state.open({code: 'askForLeave', title: '请假审批'});
  state.form.nodes[0].condition = {logic: 'ALL', items: [{field: 'leave.sameDay', op: 'gt', value: true}]};
  assert.match(state.validateNodes(), /只支持等于判断/);
});

test('list page renders condition summary for configured nodes', () => {
  assert.match(indexSource, /flow-node-condition/);
  const ctx = vm.createContext({
    mapGetters: () => ({}),
    ApprovalCategoryForm: {},
    massagistApi: {identityOptions: async () => ({data: []})},
    approvalCategoryApi: {list: async () => ({data: []})},
  });
  const options = loadOptions(indexSource, ctx);
  const state = Object.assign({}, options.methods);
  assert.equal(state.conditionText({condition: null}), '');
  assert.equal(state.conditionText({
    condition: {logic: 'ALL', items: [{field: 'refund.amount', op: 'gt', value: 500}]},
  }), '退款金额（元） 大于 500');
  assert.equal(state.conditionText({
    conditionJson: JSON.stringify({
      logic: 'OR',
      items: [
        {field: 'leave.sameDay', op: 'eq', value: true},
        {field: 'requester.shopManager', op: 'eq', value: true},
      ],
    }),
  }), '请假日期含今天 等于 是 或 申请人本人是本店店长 等于 是');
});

test('node card edits condition rows with type-aware defaults', () => {
  const ctx = vm.createContext({AdminUserSelector: {}});
  const options = loadOptions(cardSource, ctx);
  const state = Object.assign({}, options.methods);
  for (const key of Object.keys(options.computed || {})) {
    const def = options.computed[key];
    if (typeof def === 'function') {
      Object.defineProperty(state, key, {get: () => def.call(state), configurable: true});
    } else {
      Object.defineProperty(state, key, {
        get: () => def.get.call(state),
        set: value => def.set.call(state, value),
        configurable: true,
      });
    }
  }
  state.conditionFields = [
    {value: 'leave.sameDay', label: '请假日期含今天', type: 'BOOL'},
    {value: 'refund.amount', label: '退款金额（元）', type: 'NUMBER'},
  ];
  const node = {approveMode: 'ANY', targets: [], condition: {logic: 'ALL', items: []}};
  state.node = node;
  state.addCondition();
  assert.deepEqual(plain(node.condition.items), [{field: 'leave.sameDay', op: 'eq', value: true}]);
  assert.deepEqual(plain(state.opsForField('leave.sameDay')), [{value: 'eq', label: '等于'}]);
  assert.equal(state.opsForField('refund.amount').some(opt => opt.value === 'gt'), true);

  const item = node.condition.items[0];
  item.field = 'refund.amount';
  state.onConditionFieldChange(item);
  assert.equal(item.op, 'eq');
  assert.equal(item.value, null);
  assert.equal(state.isBoolField('refund.amount'), false);

  state.removeCondition(0);
  assert.equal(node.condition.items.length, 0);

  node.condition.items.push({field: 'leave.sameDay', op: 'eq', value: true});
  assert.equal(state.conditionItems.length, 1);
  state.conditionLogic = 'OR';
  assert.equal(node.condition.logic, 'OR');
  assert.equal(state.conditionLogic, 'OR');
  state.conditionLogic = 'ALL';
  assert.equal(node.condition.logic, 'ALL');
  state.addCondition();
  assert.equal(node.condition.items.length, 2);
});

test('list page renders nodes and drops the manager rule table', () => {
  assert.equal(indexSource.includes('approvalShopManagerApi'), false);
  assert.match(indexSource, /node\.approveMode === 'ALL'[\s\S]*?会签/);
  assert.match(indexSource, /target\.type === 'IDENTITY'[\s\S]*?全部门店/);
  assert.match(indexSource, /旧版逐级审批/);
});

test('node card resets stale target values when switching type', () => {
  const ctx = vm.createContext({AdminUserSelector: {}});
  const options = loadOptions(cardSource, ctx);
  const state = Object.assign(options.data ? options.data() : {}, options.methods);
  state.identityOptions = [{value: 'SHOP_MANAGER'}];
  const toUser = {type: 'USER', adminId: 5, code: 'TRAINER', scope: 'ALL'};
  state.changeType(toUser);
  assert.equal(toUser.adminId, null);
  assert.equal(toUser.code, null);
  assert.equal(toUser.scope, 'SHOP');

  const toIdentity = {type: 'IDENTITY', adminId: 5, code: null, scope: 'ALL'};
  state.changeType(toIdentity);
  assert.equal(toIdentity.code, 'SHOP_MANAGER');
});
