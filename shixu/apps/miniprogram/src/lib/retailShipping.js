/**
 * 「带回家」快递到家的运费与收货信息规则。
 * 与服务端 retail-shipping.policy / normalizeReceiver 保持同一口径：
 * 运费只按券后商品金额判断满额包邮，不含运费本身；表单校验只做本地拦截，
 * 最终金额与库存仍以下单服务端核验为准。
 */

export const DEFAULT_RETAIL_SHIPPING = { flatFeeCents: 0, freeThresholdCents: 0 };

function cents(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return 0;
  return Math.round(number);
}

/** 后台未配置或配置损坏时回落到包邮，界面不因设置缺失而报错。 */
export function normalizeRetailShipping(input) {
  const raw = input || {};
  return {
    flatFeeCents: cents(raw.flatFeeCents),
    freeThresholdCents: cents(raw.freeThresholdCents)
  };
}

/** 商品券后净额达到门槛时免运费；门槛为 0 表示未启用满额包邮。 */
export function retailShipFeeCents(policy, goodsNetCents) {
  const normalized = normalizeRetailShipping(policy);
  const net = cents(goodsNetCents);
  if (normalized.freeThresholdCents > 0 && net >= normalized.freeThresholdCents) return 0;
  return normalized.flatFeeCents;
}

export function normalizeReceiver(input) {
  const raw = input || {};
  return {
    name: String(raw.name || '').trim(),
    phone: String(raw.phone || '').replace(/\s+/g, ''),
    address: String(raw.address || '').trim()
  };
}

/** 返回第一个不合格字段（name/phone/address）；全部合格时返回空字符串。 */
export function receiverProblem(receiver) {
  const { name, phone, address } = normalizeReceiver(receiver);
  if (!name || name.length > 30) return 'name';
  if (!/^[0-9+-]{6,20}$/.test(phone)) return 'phone';
  if (address.length < 5 || address.length > 200) return 'address';
  return '';
}

/**
 * 零售商品是否可购买：任一门店有提货库存，或品牌仓有快递库存即可。
 * 零售支持快递后，「本店售罄」不再等于商品售罄，已售罄只在两条渠道都没货时成立。
 */
export function retailAvailable(item) {
  if (!item) return false;
  const pickup = Number(item.totalStock) > 0;
  const ship = Boolean(item.shipEnabled) && Number(item.shipStock) > 0;
  return pickup || ship;
}

/** 购物袋是否可以走快递：全部商品支持快递，且品牌仓库存够本单数量。 */
export function canShipCart(lines) {
  const list = Array.isArray(lines) ? lines : [];
  if (!list.length) return false;
  return list.every(
    (line) =>
      line &&
      line.item &&
      line.item.shipEnabled &&
      Number(line.item.shipStock) >= Number(line.qty)
  );
}