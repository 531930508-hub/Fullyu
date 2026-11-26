/**
 * 门店距离：只做本地球面距离估算，用于「就近选店」排序与展示。
 * 门店坐标来自后台维护的经纬度；顾客坐标来自 uni.getLocation。
 * 任意一端缺失时返回 null，调用方按无距离处理，不显示 0 或编造数值。
 */

const EARTH_RADIUS_KM = 6371;
const toRad = (value) => (value * Math.PI) / 180;

const coordOf = (point) => {
  if (!point) return null;
  const lat = Number(point.lat ?? point.latitude);
  const lng = Number(point.lng ?? point.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
};

/** 两点球面距离（公里）；坐标缺失或非法时返回 null。 */
export function distanceKm(from, to) {
  const a = coordOf(from);
  const b = coordOf(to);
  if (!a || !b) return null;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/* ---- 坐标系 ----
 * 门店坐标是 GCJ-02（后台按高德取点维护），小程序端 uni.getLocation({type:'gcj02'}) 也是 GCJ-02。
 * H5 只能走 navigator.geolocation，而它返回的基准面因浏览器/系统而异：
 * iOS Safari 与微信 iOS 给 WGS-84，部分安卓浏览器和微信安卓 WebView 直接给 GCJ-02。
 * 因此调用方（pages/index）保留「原值」与「按 WGS-84 转换后的值」两个候选、取更近者，
 * 不要只做单向转换——那会让另半边场景恒定偏约 500m。
 */
const GCJ_A = 6378245.0;
const GCJ_EE = 0.00669342162296594323;

const outOfChina = (lng, lat) => lng < 73.66 || lng > 135.05 || lat < 3.86 || lat > 53.55;

const transformLat = (x, y) => {
  let ret = -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
  ret += ((20 * Math.sin(6 * x * Math.PI) + 20 * Math.sin(2 * x * Math.PI)) * 2) / 3;
  ret += ((20 * Math.sin(y * Math.PI) + 40 * Math.sin((y / 3) * Math.PI)) * 2) / 3;
  ret += ((160 * Math.sin((y / 12) * Math.PI) + 320 * Math.sin((y * Math.PI) / 30)) * 2) / 3;
  return ret;
};

const transformLng = (x, y) => {
  let ret = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  ret += ((20 * Math.sin(6 * x * Math.PI) + 20 * Math.sin(2 * x * Math.PI)) * 2) / 3;
  ret += ((20 * Math.sin(x * Math.PI) + 40 * Math.sin((x / 3) * Math.PI)) * 2) / 3;
  ret += ((150 * Math.sin((x / 12) * Math.PI) + 300 * Math.sin((x / 30) * Math.PI)) * 2) / 3;
  return ret;
};

/** WGS-84 → GCJ-02；坐标非法返回 null，境外原样返回。 */
export function wgs84ToGcj02(point) {
  const p = coordOf(point);
  if (!p) return null;
  if (outOfChina(p.lng, p.lat)) return p;
  const dLat0 = transformLat(p.lng - 105, p.lat - 35);
  const dLng0 = transformLng(p.lng - 105, p.lat - 35);
  const radLat = toRad(p.lat);
  const magic = 1 - GCJ_EE * Math.sin(radLat) ** 2;
  const sqrtMagic = Math.sqrt(magic);
  const dLat = (dLat0 * 180) / (((GCJ_A * (1 - GCJ_EE)) / (magic * sqrtMagic)) * Math.PI);
  const dLng = (dLng0 * 180) / ((GCJ_A / sqrtMagic) * Math.cos(radLat) * Math.PI);
  return { lat: p.lat + dLat, lng: p.lng + dLng };
}

/** 展示文案：1km 内用米并取整到 10m，超过 1km 保留一位小数；无有效距离返回空串。 */
export function formatDistance(km) {
  if (km == null || !Number.isFinite(km) || km < 0) return '';
  if (km < 1) {
    const meters = Math.max(10, Math.round((km * 1000) / 10) * 10);
    return `${meters}m`;
  }
  return `${km.toFixed(km < 10 ? 1 : 0)}km`;
}
