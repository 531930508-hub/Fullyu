/**
 * 地理换算：前后端共用同一份距离公式。
 *
 * 前端要「点之前」就把距离和有效半径算给店员看，服务端要「点之后」重算做判定。
 * 两处若各写一份，浮点舍入稍有不同就会出现「界面说在范围内、服务端说超范围」，
 * 店员会反复重试并最终放弃使用。所以公式只保留这一份，服务端的结果才是权威。
 */

export type GeoPoint = { lat: number; lng: number };

const EARTH_RADIUS_M = 6_371_000;
const toRad = (deg: number) => (deg * Math.PI) / 180;

/** 球面两点距离（米）。门店尺度下 haversine 足够，误差远小于 GPS 自身漂移。 */
export function haversineMeters(a: GeoPoint, b: GeoPoint): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * 有效围栏半径 = 门店半径 + min(定位精度, 补偿上限)。
 * 精度补偿是为了商场/地下层那种动辄 200m 的漂移；补偿上限则防止一个 ±800m 的读数
 * 把 100m 围栏撑成 900m——那等于没有围栏。
 */
export function effectiveRadiusM(input: {
  radiusM: number;
  accuracyM?: number | null;
  accuracyAllowanceM: number;
}): number {
  const radius = Math.max(0, Math.round(input.radiusM));
  const accuracy = input.accuracyM == null ? 0 : Math.max(0, Math.min(input.accuracyM, input.accuracyAllowanceM));
  return radius + Math.round(accuracy);
}

/* ---- 坐标系 ----
 * 门店坐标按高德取点维护，是 GCJ-02。客户端上报的坐标基准面却因设备而异：
 * 小程序 uni.getLocation({type:'gcj02'})、微信 JS-SDK 是 GCJ-02；
 * 浏览器的 navigator.geolocation 在 iOS Safari / Chrome 上是 WGS-84，
 * 在部分安卓 WebView（含安卓微信）上直接是 GCJ-02，且浏览器没有任何 API 能告知是哪种。
 * 两者在华东相差约 500m，所以判定时两种解释各算一遍（见 evaluateGate），不能只做单向转换。
 */
const GCJ_A = 6_378_245.0;
const GCJ_EE = 0.00669342162296594323;

const outOfChina = (lng: number, lat: number) =>
  lng < 73.66 || lng > 135.05 || lat < 3.86 || lat > 53.55;

const transformLat = (x: number, y: number) => {
  let ret = -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
  ret += ((20 * Math.sin(6 * x * Math.PI) + 20 * Math.sin(2 * x * Math.PI)) * 2) / 3;
  ret += ((20 * Math.sin(y * Math.PI) + 40 * Math.sin((y / 3) * Math.PI)) * 2) / 3;
  ret += ((160 * Math.sin((y / 12) * Math.PI) + 320 * Math.sin((y * Math.PI) / 30)) * 2) / 3;
  return ret;
};

const transformLng = (x: number, y: number) => {
  let ret = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  ret += ((20 * Math.sin(6 * x * Math.PI) + 20 * Math.sin(2 * x * Math.PI)) * 2) / 3;
  ret += ((20 * Math.sin(x * Math.PI) + 40 * Math.sin((x / 3) * Math.PI)) * 2) / 3;
  ret += ((150 * Math.sin((x / 12) * Math.PI) + 300 * Math.sin((x / 30) * Math.PI)) * 2) / 3;
  return ret;
};

/** WGS-84 → GCJ-02。境外坐标按原样返回（火星坐标只在国内偏移）。 */
export function wgs84ToGcj02(point: GeoPoint): GeoPoint {
  if (outOfChina(point.lng, point.lat)) return point;
  const dLat0 = transformLat(point.lng - 105, point.lat - 35);
  const dLng0 = transformLng(point.lng - 105, point.lat - 35);
  const radLat = toRad(point.lat);
  const magic = 1 - GCJ_EE * Math.sin(radLat) ** 2;
  const sqrtMagic = Math.sqrt(magic);
  return {
    lat: point.lat + (dLat0 * 180) / (((GCJ_A * (1 - GCJ_EE)) / (magic * sqrtMagic)) * Math.PI),
    lng: point.lng + (dLng0 * 180) / ((GCJ_A / sqrtMagic) * Math.cos(radLat) * Math.PI)
  };
}