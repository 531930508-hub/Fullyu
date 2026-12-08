/**
 * 解析小程序启动参数里的商品直达标识，供小程序码（自定义页面路径 ?p=<id>）
 * 与 getUnlimited 的 scene（decode 后是 query 串）共用。
 */
export function deepProductId(options) {
  if (!options) return '';
  const direct = options.p || options.product;
  if (direct) return String(direct);
  if (!options.scene) return '';
  try {
    const scene = decodeURIComponent(String(options.scene));
    const match = scene.match(/(?:^|&)(?:p|product)=([^&]+)/);
    return match ? decodeURIComponent(match[1]) : '';
  } catch (error) {
    return '';
  }
}