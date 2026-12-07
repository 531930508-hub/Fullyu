// 管理口径 v3 快照 · 2025-07—2026-10（旧版完整界面 + A/B 折旧视角）
// 由财务工作区 06-报表/管理报表/可视化demo_v3rich/build_presence_bundle.py 生成。
// 仅经鉴权接口下发，不进入前端静态资源。
export const MANAGEMENT_DASHBOARD_SNAPSHOT: Record<string, unknown> = {
  "meta": {
    "title": "轻疗经营透视 · 管理口径 v3",
    "status": "v3 管理口径 · A/B 折旧视角",
    "period": "2025-07—2026-10",
    "generatedAt": "2026-12-07",
    "sources": [
      "轻疗_单店管理损益_202507-202610_v3.xlsx（01/02/03/06/07 表）",
      "Full愈_收入清洗_202507-202610_v1.xlsx",
      "Full愈_成本管理口径_202507-202610_v3.1_20261206.xlsx",
      "轻疗_劳务服务费_202510-202610_v1.xlsx",
      "FY_美团收益_202507-202610_v1.xlsx"
    ],
    "revenue": 4272805.36,
    "costTotalA": 5198455.64,
    "costTotalB": 5071300.62,
    "groupContributionA": -925650.28,
    "groupContributionB": -798495.26,
    "pendingCost": 5991.93
  },
  "months": [
    "2025-07",
    "2025-08",
    "2025-09",
    "2025-10",
    "2025-11",
    "2025-12",
    "2026-01",
    "2026-02",
    "2026-03",
    "2026-04",
    "2026-05",
    "2026-06",
    "2026-07",
    "2026-08",
    "2026-09",
    "2026-10"
  ],
  "stores": {
    "FU": {
      "name": "富愈（来福士）",
      "short": "富愈",
      "full": "上海富愈（来福士）"
    },
    "SJ": {
      "name": "世纪福愈（世纪汇）",
      "short": "世纪汇",
      "full": "上海世纪福愈（世纪汇）"
    },
    "YJ": {
      "name": "云阶（西岸新店）",
      "short": "云阶",
      "full": "上海云阶（西岸新店）"
    }
  },
  "storeMonth": {
    "FU": {
      "2025-07": {
        "revenue": {
          "orders": 44.0,
          "wx": 3601.63,
          "qr": 3324.59,
          "cash": 791.0,
          "directGross": 9698.23,
          "refund": 1981.01,
          "directNet": 7717.22,
          "couponPrepaid": 39034.91,
          "couponGift": 333.32,
          "couponMarketing": 0.0,
          "coupon": 39368.23,
          "couponCount": 1477.0,
          "meituan": 15273.98,
          "total": 62359.43
        },
        "refundChannels": {
          "wx": 1584.0,
          "qr": 0.01,
          "cash": 397.0
        },
        "meituan": {
          "gross": 22435.0,
          "commission": 916.29,
          "marketing": -7161.02,
          "rebate": 0.0,
          "promo": 0.0,
          "settle": 14357.69,
          "revenue": 15273.98
        },
        "platform": {
          "commission": 1608.74,
          "promo": 5500.0,
          "total": 7108.74
        },
        "directCosts": {
          "labor": 36247.74,
          "rent": 40441.97,
          "dorm": 0.0,
          "meal": 6799.4,
          "laundry": 0.0,
          "consumables": 16828.26,
          "team": 1482.0,
          "other": 0.0,
          "total": 101799.37
        },
        "allocCosts": {
          "labor": 0.0,
          "rent": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "promo": 0.0,
          "total": 0.0
        },
        "costs": {
          "labor": 36247.74,
          "rent": 40441.97,
          "dorm": 0.0,
          "meal": 6799.4,
          "laundry": 0.0,
          "consumables": 16828.26,
          "team": 1482.0,
          "other": 0.0,
          "total": 101799.37
        },
        "contribution": -46548.68,
        "directContribution": -46548.68,
        "managementFee": 9915.14,
        "afterFeeContribution": -56463.82,
        "margin": -0.7464577530615658,
        "directMargin": -0.7464577530615658,
        "afterFeeMargin": -0.9054576028036176,
        "costTotal": 108908.11,
        "couponCount": 1477.0,
        "revenueShare": 1.0,
        "memo": {
          "revenueShare": 1.0
        }
      },
      "2025-08": {
        "revenue": {
          "orders": 77.0,
          "wx": 5036.13,
          "qr": 10424.9,
          "cash": 266.0,
          "directGross": 17222.65,
          "refund": 1495.62,
          "directNet": 15727.03,
          "couponPrepaid": 17570.96,
          "couponGift": 0.0,
          "couponMarketing": 0.0,
          "coupon": 17570.96,
          "couponCount": 426.0,
          "meituan": 94162.05,
          "total": 127460.04
        },
        "refundChannels": {
          "wx": 1225.62,
          "qr": 10.0,
          "cash": 260.0
        },
        "meituan": {
          "gross": 141454.0,
          "commission": 5524.97,
          "marketing": -47291.95,
          "rebate": 0.0,
          "promo": 0.0,
          "settle": 88637.08,
          "revenue": 94162.05
        },
        "platform": {
          "commission": 5649.72,
          "promo": 16500.0,
          "total": 22149.72
        },
        "directCosts": {
          "labor": 74088.84,
          "rent": 42494.3,
          "dorm": 0.0,
          "meal": 8856.0,
          "laundry": 1500.0,
          "consumables": 11400.36,
          "team": 2226.0,
          "other": 0.0,
          "total": 140565.5
        },
        "allocCosts": {
          "labor": 0.0,
          "rent": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "promo": 0.0,
          "total": 0.0
        },
        "costs": {
          "labor": 74088.84,
          "rent": 42494.3,
          "dorm": 0.0,
          "meal": 8856.0,
          "laundry": 1500.0,
          "consumables": 11400.36,
          "team": 2226.0,
          "other": 0.0,
          "total": 140565.5
        },
        "contribution": -35255.18,
        "directContribution": -35255.18,
        "managementFee": 20266.15,
        "afterFeeContribution": -55521.33,
        "margin": -0.27659790472370793,
        "directMargin": -0.27659790472370793,
        "afterFeeMargin": -0.43559793328167795,
        "costTotal": 162715.22,
        "couponCount": 426.0,
        "revenueShare": 1.0,
        "memo": {
          "revenueShare": 1.0
        }
      },
      "2025-09": {
        "revenue": {
          "orders": 88.0,
          "wx": 5705.09,
          "qr": 13351.5,
          "cash": 0.0,
          "directGross": 20440.25,
          "refund": 1383.66,
          "directNet": 19056.59,
          "couponPrepaid": 22336.81,
          "couponGift": 666.64,
          "couponMarketing": 0.0,
          "coupon": 23003.45,
          "couponCount": 469.0,
          "meituan": 80837.56,
          "total": 122897.6
        },
        "refundChannels": {
          "wx": 726.66,
          "qr": 259.0,
          "cash": 398.0
        },
        "meituan": {
          "gross": 122088.01,
          "commission": 4808.04,
          "marketing": -41250.45,
          "rebate": 0.0,
          "promo": 0.0,
          "settle": 76029.52,
          "revenue": 80837.56
        },
        "platform": {
          "commission": 4850.25,
          "promo": 11000.0,
          "total": 15850.25
        },
        "directCosts": {
          "labor": 71436.83,
          "rent": 11574.81,
          "dorm": 0.0,
          "meal": 10185.7,
          "laundry": 1500.0,
          "consumables": 5956.79,
          "team": 0.0,
          "other": 0.0,
          "total": 100654.13
        },
        "allocCosts": {
          "labor": 0.0,
          "rent": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "promo": 0.0,
          "total": 0.0
        },
        "costs": {
          "labor": 71436.83,
          "rent": 11574.81,
          "dorm": 0.0,
          "meal": 10185.7,
          "laundry": 1500.0,
          "consumables": 5956.79,
          "team": 0.0,
          "other": 0.0,
          "total": 100654.13
        },
        "contribution": 6393.22,
        "directContribution": 6393.22,
        "managementFee": 19540.72,
        "afterFeeContribution": -13147.5,
        "margin": 0.05202070666961763,
        "directMargin": 0.05202070666961763,
        "afterFeeMargin": -0.106979306349351,
        "costTotal": 116504.38,
        "couponCount": 469.0,
        "revenueShare": 1.0,
        "memo": {
          "revenueShare": 1.0
        }
      },
      "2025-10": {
        "revenue": {
          "orders": 97.0,
          "wx": 2652.62,
          "qr": 9721.0,
          "cash": 0.0,
          "directGross": 13929.26,
          "refund": 1555.64,
          "directNet": 12373.62,
          "couponPrepaid": 27662.95,
          "couponGift": 999.96,
          "couponMarketing": 0.0,
          "coupon": 28662.91,
          "couponCount": 684.0,
          "meituan": 93621.51,
          "total": 134658.04
        },
        "refundChannels": {
          "wx": 827.64,
          "qr": 0.0,
          "cash": 728.0
        },
        "meituan": {
          "gross": 136031.66,
          "commission": 5614.7,
          "marketing": -42410.15,
          "rebate": 0.0,
          "promo": 0.0,
          "settle": 88006.81,
          "revenue": 93621.51
        },
        "platform": {
          "commission": 5619.51,
          "promo": 22000.0,
          "total": 27619.51
        },
        "directCosts": {
          "labor": 37095.41,
          "rent": 37294.3,
          "dorm": 0.0,
          "meal": 9892.15,
          "laundry": 1500.0,
          "consumables": 15168.96,
          "team": 939.0,
          "other": 0.0,
          "total": 101889.82
        },
        "allocCosts": {
          "labor": 0.0,
          "rent": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "promo": 0.0,
          "total": 0.0
        },
        "costs": {
          "labor": 37095.41,
          "rent": 37294.3,
          "dorm": 0.0,
          "meal": 9892.15,
          "laundry": 1500.0,
          "consumables": 15168.96,
          "team": 939.0,
          "other": 0.0,
          "total": 101889.82
        },
        "contribution": 5148.71,
        "directContribution": 5148.71,
        "managementFee": 21410.63,
        "afterFeeContribution": -16261.92,
        "margin": 0.03823544438935841,
        "directMargin": 0.03823544438935841,
        "afterFeeMargin": -0.12076456778963959,
        "costTotal": 129509.33,
        "couponCount": 684.0,
        "revenueShare": 1.0,
        "memo": {
          "revenueShare": 1.0
        }
      },
      "2025-11": {
        "revenue": {
          "orders": 93.0,
          "wx": 8479.1,
          "qr": 11041.5,
          "cash": 0.0,
          "directGross": 19817.6,
          "refund": 297.0,
          "directNet": 19520.6,
          "couponPrepaid": 23243.81,
          "couponGift": 3221.91,
          "couponMarketing": 111.1,
          "coupon": 26576.82,
          "couponCount": 553.0,
          "meituan": 103727.58,
          "total": 149825.0
        },
        "refundChannels": {
          "wx": 297.0,
          "qr": 0.0,
          "cash": 0.0
        },
        "meituan": {
          "gross": 148408.5,
          "commission": 5953.38,
          "marketing": -44680.92,
          "rebate": 0.0,
          "promo": 0.0,
          "settle": 97774.2,
          "revenue": 103727.58
        },
        "platform": {
          "commission": 6223.65,
          "promo": 22000.0,
          "total": 28223.65
        },
        "directCosts": {
          "labor": 49892.48,
          "rent": 33690.41,
          "dorm": 12000.0,
          "meal": 1386.7,
          "laundry": 1500.0,
          "consumables": 3921.7,
          "team": 2669.7,
          "other": 0.0,
          "total": 105060.99
        },
        "allocCosts": {
          "labor": 0.0,
          "rent": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "promo": 0.0,
          "total": 0.0
        },
        "costs": {
          "labor": 49892.48,
          "rent": 33690.41,
          "dorm": 12000.0,
          "meal": 1386.7,
          "laundry": 1500.0,
          "consumables": 3921.7,
          "team": 2669.7,
          "other": 0.0,
          "total": 105060.99
        },
        "contribution": 16540.36,
        "directContribution": 16540.36,
        "managementFee": 23822.18,
        "afterFeeContribution": -7281.82,
        "margin": 0.11039786417487069,
        "directMargin": 0.11039786417487069,
        "afterFeeMargin": -0.04860216919739696,
        "costTotal": 133284.64,
        "couponCount": 553.0,
        "revenueShare": 1.0,
        "memo": {
          "revenueShare": 1.0
        }
      },
      "2025-12": {
        "revenue": {
          "orders": 243.0,
          "wx": 10299.67,
          "qr": 43214.0,
          "cash": 0.0,
          "directGross": 56006.63,
          "refund": 2492.96,
          "directNet": 53513.67,
          "couponPrepaid": 26413.95,
          "couponGift": 166.66,
          "couponMarketing": 111.1,
          "coupon": 26691.71,
          "couponCount": 454.0,
          "meituan": 125661.94,
          "total": 205867.32
        },
        "refundChannels": {
          "wx": 2159.96,
          "qr": 333.0,
          "cash": 0.0
        },
        "meituan": {
          "gross": 169414.0,
          "commission": 7448.34,
          "marketing": -43752.06,
          "rebate": 0.0,
          "promo": 0.0,
          "settle": 118213.6,
          "revenue": 125661.94
        },
        "platform": {
          "commission": 7560.36,
          "promo": 44000.0,
          "total": 51560.36
        },
        "directCosts": {
          "labor": 63667.67,
          "rent": 35171.96,
          "dorm": 0.0,
          "meal": 5563.4,
          "laundry": 1500.0,
          "consumables": 14060.37,
          "team": 1843.0,
          "other": 0.0,
          "total": 121806.4
        },
        "allocCosts": {
          "labor": 0.0,
          "rent": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "promo": 0.0,
          "total": 0.0
        },
        "costs": {
          "labor": 63667.67,
          "rent": 35171.96,
          "dorm": 0.0,
          "meal": 5563.4,
          "laundry": 1500.0,
          "consumables": 14060.37,
          "team": 1843.0,
          "other": 0.0,
          "total": 121806.4
        },
        "contribution": 32500.56,
        "directContribution": 32500.56,
        "managementFee": 32732.91,
        "afterFeeContribution": -232.35,
        "margin": 0.15787139017499233,
        "directMargin": 0.15787139017499233,
        "afterFeeMargin": -0.0011286395528926107,
        "costTotal": 173366.76,
        "couponCount": 454.0,
        "revenueShare": 1.0,
        "memo": {
          "revenueShare": 1.0
        }
      },
      "2026-01": {
        "revenue": {
          "orders": 194.0,
          "wx": 6779.19,
          "qr": 22175.0,
          "cash": 0.0,
          "directGross": 31581.51,
          "refund": 2627.32,
          "directNet": 28954.19,
          "couponPrepaid": 21723.48,
          "couponGift": 583.31,
          "couponMarketing": 222.2,
          "coupon": 22528.99,
          "couponCount": 365.0,
          "meituan": 137989.44,
          "total": 189472.62
        },
        "refundChannels": {
          "wx": 2627.32,
          "qr": 0.0,
          "cash": 0.0
        },
        "meituan": {
          "gross": 166752.34,
          "commission": 8270.8,
          "marketing": -28762.9,
          "rebate": 0.0,
          "promo": 0.0,
          "settle": 129718.64,
          "revenue": 137989.44
        },
        "platform": {
          "commission": 8040.91,
          "promo": 33049.28,
          "total": 41090.19
        },
        "directCosts": {
          "labor": 78670.74,
          "rent": 35507.0,
          "dorm": 6000.0,
          "meal": 9633.16,
          "laundry": 1500.0,
          "consumables": 25415.12,
          "team": 252.25,
          "other": 0.0,
          "total": 156978.27
        },
        "allocCosts": {
          "labor": 0.0,
          "rent": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "promo": 0.0,
          "total": 0.0
        },
        "costs": {
          "labor": 78670.74,
          "rent": 35507.0,
          "dorm": 6000.0,
          "meal": 9633.16,
          "laundry": 1500.0,
          "consumables": 25415.12,
          "team": 252.25,
          "other": 0.0,
          "total": 156978.27
        },
        "contribution": -8595.84,
        "directContribution": -8595.84,
        "managementFee": 30126.14,
        "afterFeeContribution": -38721.98,
        "margin": -0.045367188145706755,
        "directMargin": -0.045367188145706755,
        "afterFeeMargin": -0.20436715341773393,
        "costTotal": 198068.46,
        "couponCount": 365.0,
        "revenueShare": 0.708678697368795,
        "memo": {
          "revenueShare": 0.708678697368795
        }
      },
      "2026-02": {
        "revenue": {
          "orders": 149.0,
          "wx": 5717.66,
          "qr": 12013.02,
          "cash": 0.0,
          "directGross": 20023.02,
          "refund": 2292.34,
          "directNet": 17730.68,
          "couponPrepaid": 9852.94,
          "couponGift": 2175.63,
          "couponMarketing": 0.0,
          "coupon": 12028.57,
          "couponCount": 190.0,
          "meituan": 109309.2,
          "total": 139068.45
        },
        "refundChannels": {
          "wx": 2221.56,
          "qr": 70.78,
          "cash": 0.0
        },
        "meituan": {
          "gross": 127522.0,
          "commission": 6546.0,
          "marketing": -18212.8,
          "rebate": 0.0,
          "promo": 0.0,
          "settle": 102763.2,
          "revenue": 109309.2
        },
        "platform": {
          "commission": 6778.52,
          "promo": 20888.39,
          "total": 27666.91
        },
        "directCosts": {
          "labor": 47859.96,
          "rent": 34636.95,
          "dorm": 6000.0,
          "meal": 7380.93,
          "laundry": 1500.0,
          "consumables": 9338.33,
          "team": 1527.51,
          "other": 0.0,
          "total": 108243.68
        },
        "allocCosts": {
          "labor": 0.0,
          "rent": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "promo": 0.0,
          "total": 0.0
        },
        "costs": {
          "labor": 47859.96,
          "rent": 34636.95,
          "dorm": 6000.0,
          "meal": 7380.93,
          "laundry": 1500.0,
          "consumables": 9338.33,
          "team": 1527.51,
          "other": 0.0,
          "total": 108243.68
        },
        "contribution": 3157.86,
        "directContribution": 3157.86,
        "managementFee": 22111.89,
        "afterFeeContribution": -18954.03,
        "margin": 0.02270723517807238,
        "directMargin": 0.02270723517807238,
        "afterFeeMargin": -0.13629281120196562,
        "costTotal": 135910.59,
        "couponCount": 190.0,
        "revenueShare": 0.4747361399278435,
        "memo": {
          "revenueShare": 0.4747361399278435
        }
      },
      "2026-03": {
        "revenue": {
          "orders": 173.0,
          "wx": 3371.44,
          "qr": 13042.0,
          "cash": 0.0,
          "directGross": 17145.44,
          "refund": 732.0,
          "directNet": 16413.44,
          "couponPrepaid": 15637.22,
          "couponGift": 5611.8,
          "couponMarketing": 222.2,
          "coupon": 21471.22,
          "couponCount": 327.0,
          "meituan": 119963.28,
          "total": 157847.94
        },
        "refundChannels": {
          "wx": 732.0,
          "qr": 0.0,
          "cash": 0.0
        },
        "meituan": {
          "gross": 134341.71,
          "commission": 7185.05,
          "marketing": -14378.43,
          "rebate": 0.0,
          "promo": 0.0,
          "settle": 112778.23,
          "revenue": 119963.28
        },
        "platform": {
          "commission": 7119.21,
          "promo": 47601.2,
          "total": 54720.41
        },
        "directCosts": {
          "labor": 77702.02,
          "rent": 32094.3,
          "dorm": 6000.0,
          "meal": 553.25,
          "laundry": 1500.0,
          "consumables": 8264.51,
          "team": 99.0,
          "other": 0.0,
          "total": 126213.08
        },
        "allocCosts": {
          "labor": 0.0,
          "rent": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "promo": 0.0,
          "total": 0.0
        },
        "costs": {
          "labor": 77702.02,
          "rent": 32094.3,
          "dorm": 6000.0,
          "meal": 553.25,
          "laundry": 1500.0,
          "consumables": 8264.51,
          "team": 99.0,
          "other": 0.0,
          "total": 126213.08
        },
        "contribution": -23085.55,
        "directContribution": -23085.55,
        "managementFee": 25097.82,
        "afterFeeContribution": -48183.37,
        "margin": -0.14625182945054588,
        "directMargin": -0.14625182945054588,
        "afterFeeMargin": -0.3052518138659269,
        "costTotal": 180933.49,
        "couponCount": 327.0,
        "revenueShare": 0.4990578322782109,
        "memo": {
          "revenueShare": 0.4990578322782109
        }
      },
      "2026-04": {
        "revenue": {
          "orders": 267.0,
          "wx": 4453.56,
          "qr": 15975.01,
          "cash": 188.0,
          "directGross": 21543.19,
          "refund": 926.62,
          "directNet": 20616.57,
          "couponPrepaid": 19281.47,
          "couponGift": 2222.13,
          "couponMarketing": 222.2,
          "coupon": 21725.8,
          "couponCount": 207.0,
          "meituan": 141981.88,
          "total": 184324.25
        },
        "refundChannels": {
          "wx": 760.32,
          "qr": 166.3,
          "cash": 0.0
        },
        "meituan": {
          "gross": 169905.68,
          "commission": 8506.6,
          "marketing": -27923.8,
          "rebate": 0.0,
          "promo": 0.0,
          "settle": 133475.28,
          "revenue": 141981.88
        },
        "platform": {
          "commission": 8751.97,
          "promo": 41560.71,
          "total": 50312.68
        },
        "directCosts": {
          "labor": 84898.94,
          "rent": 32094.3,
          "dorm": 6000.0,
          "meal": 466.8,
          "laundry": 1500.0,
          "consumables": 6208.03,
          "team": 0.0,
          "other": 0.0,
          "total": 131168.07
        },
        "allocCosts": {
          "labor": 0.0,
          "rent": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "promo": 0.0,
          "total": 0.0
        },
        "costs": {
          "labor": 84898.94,
          "rent": 32094.3,
          "dorm": 6000.0,
          "meal": 466.8,
          "laundry": 1500.0,
          "consumables": 6208.03,
          "team": 0.0,
          "other": 0.0,
          "total": 131168.07
        },
        "contribution": 2843.5,
        "directContribution": 2843.5,
        "managementFee": 29307.56,
        "afterFeeContribution": -26464.06,
        "margin": 0.015426619123636744,
        "directMargin": 0.015426619123636744,
        "afterFeeMargin": -0.1435734039335573,
        "costTotal": 181480.75,
        "couponCount": 207.0,
        "revenueShare": 0.5405132018155923,
        "memo": {
          "revenueShare": 0.5405132018155923
        }
      },
      "2026-05": {
        "revenue": {
          "orders": 344.0,
          "wx": 9975.0,
          "qr": 17228.6,
          "cash": 188.0,
          "directGross": 30397.6,
          "refund": 3006.0,
          "directNet": 27391.6,
          "couponPrepaid": 16481.84,
          "couponGift": 3258.41,
          "couponMarketing": 0.0,
          "coupon": 19740.25,
          "couponCount": 158.0,
          "meituan": 165946.32,
          "total": 213078.17
        },
        "refundChannels": {
          "wx": 2052.0,
          "qr": 400.0,
          "cash": 554.0
        },
        "meituan": {
          "gross": 193738.13,
          "commission": 9934.83,
          "marketing": -27791.81,
          "rebate": 0.0,
          "promo": 0.0,
          "settle": 156011.49,
          "revenue": 165946.32
        },
        "platform": {
          "commission": 9759.18,
          "promo": 88187.16,
          "total": 97946.34
        },
        "directCosts": {
          "labor": 108382.13,
          "rent": 36291.55,
          "dorm": 6000.0,
          "meal": 15388.0,
          "laundry": 1500.0,
          "consumables": 4924.77,
          "team": 1519.0,
          "other": 0.0,
          "total": 174005.45
        },
        "allocCosts": {
          "labor": 0.0,
          "rent": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "promo": 0.0,
          "total": 0.0
        },
        "costs": {
          "labor": 108382.13,
          "rent": 36291.55,
          "dorm": 6000.0,
          "meal": 15388.0,
          "laundry": 1500.0,
          "consumables": 4924.77,
          "team": 1519.0,
          "other": 0.0,
          "total": 174005.45
        },
        "contribution": -58873.62,
        "directContribution": -58873.62,
        "managementFee": 33879.43,
        "afterFeeContribution": -92753.05,
        "margin": -0.27630057081868126,
        "directMargin": -0.27630057081868126,
        "afterFeeMargin": -0.43530057537100114,
        "costTotal": 271951.79,
        "couponCount": 158.0,
        "revenueShare": 0.5528975409107604,
        "memo": {
          "revenueShare": 0.5528975409107604
        }
      },
      "2026-06": {
        "revenue": {
          "orders": 346.0,
          "wx": 18524.0,
          "qr": 34343.0,
          "cash": 0.0,
          "directGross": 58468.0,
          "refund": 5601.0,
          "directNet": 52867.0,
          "couponPrepaid": 24733.27,
          "couponGift": 1222.18,
          "couponMarketing": 222.2,
          "coupon": 26177.65,
          "couponCount": 215.0,
          "meituan": 129453.38,
          "total": 208498.03
        },
        "refundChannels": {
          "wx": 3142.0,
          "qr": 1470.0,
          "cash": 989.0
        },
        "meituan": {
          "gross": 152684.67,
          "commission": 7755.0,
          "marketing": -23231.29,
          "rebate": 0.0,
          "promo": 0.0,
          "settle": 121698.38,
          "revenue": 129453.38
        },
        "platform": {
          "commission": 7840.94,
          "promo": 28056.4,
          "total": 35897.34
        },
        "directCosts": {
          "labor": 95415.82,
          "rent": 32094.3,
          "dorm": 6000.0,
          "meal": 926.3,
          "laundry": 1500.0,
          "consumables": 7697.88,
          "team": 564.5,
          "other": 0.0,
          "total": 144198.8
        },
        "allocCosts": {
          "labor": 0.0,
          "rent": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "promo": 0.0,
          "total": 0.0
        },
        "costs": {
          "labor": 95415.82,
          "rent": 32094.3,
          "dorm": 6000.0,
          "meal": 926.3,
          "laundry": 1500.0,
          "consumables": 7697.88,
          "team": 564.5,
          "other": 0.0,
          "total": 144198.8
        },
        "contribution": 28401.89,
        "directContribution": 28401.89,
        "managementFee": 33151.18,
        "afterFeeContribution": -4749.29,
        "margin": 0.13622138300299527,
        "directMargin": 0.13622138300299527,
        "afterFeeMargin": -0.022778584526673945,
        "costTotal": 180096.14,
        "couponCount": 215.0,
        "revenueShare": 0.5469083242620452,
        "memo": {
          "revenueShare": 0.5469083242620452
        }
      },
      "2026-07": {
        "revenue": {
          "orders": 358.0,
          "wx": 23182.34,
          "qr": 23055.5,
          "cash": 396.0,
          "directGross": 49243.04,
          "refund": 2609.2,
          "directNet": 46633.84,
          "couponPrepaid": 25910.72,
          "couponGift": 2630.7,
          "couponMarketing": 0.0,
          "coupon": 28541.42,
          "couponCount": 241.0,
          "meituan": 110940.42,
          "total": 186115.68
        },
        "refundChannels": {
          "wx": 936.2,
          "qr": 1673.0,
          "cash": 0.0
        },
        "meituan": {
          "gross": 135332.34,
          "commission": 6646.15,
          "marketing": -24391.92,
          "rebate": 0.0,
          "promo": 0.0,
          "settle": 104294.27,
          "revenue": 110940.42
        },
        "platform": {
          "commission": 6991.25,
          "promo": 49389.03,
          "total": 56380.28
        },
        "directCosts": {
          "labor": 84380.62,
          "rent": 33376.18,
          "dorm": 6000.0,
          "meal": 7332.05,
          "laundry": 1500.0,
          "consumables": 9581.27,
          "team": 0.0,
          "other": 0.0,
          "total": 142170.12
        },
        "allocCosts": {
          "labor": 0.0,
          "rent": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "promo": 0.0,
          "total": 0.0
        },
        "costs": {
          "labor": 84380.62,
          "rent": 33376.18,
          "dorm": 6000.0,
          "meal": 7332.05,
          "laundry": 1500.0,
          "consumables": 9581.27,
          "team": 0.0,
          "other": 0.0,
          "total": 142170.12
        },
        "contribution": -12434.72,
        "directContribution": -12434.72,
        "managementFee": 29592.39,
        "afterFeeContribution": -42027.11,
        "margin": -0.06681178071616534,
        "directMargin": -0.06681178071616534,
        "afterFeeMargin": -0.2258117639523978,
        "costTotal": 198550.4,
        "couponCount": 241.0,
        "revenueShare": 0.4988790641313308,
        "memo": {
          "revenueShare": 0.4988790641313308
        }
      },
      "2026-08": {
        "revenue": {
          "orders": 390.0,
          "wx": 17864.2,
          "qr": 18790.0,
          "cash": 0.0,
          "directGross": 47301.2,
          "refund": 10647.0,
          "directNet": 36654.2,
          "couponPrepaid": 27214.07,
          "couponGift": 3446.63,
          "couponMarketing": 222.2,
          "coupon": 30882.9,
          "couponCount": 257.0,
          "meituan": 146093.83,
          "total": 213630.93
        },
        "refundChannels": {
          "wx": 10515.0,
          "qr": 132.0,
          "cash": 0.0
        },
        "meituan": {
          "gross": 178145.35,
          "commission": 8753.31,
          "marketing": -32051.52,
          "rebate": 0.0,
          "promo": 0.0,
          "settle": 137340.52,
          "revenue": 146093.83
        },
        "platform": {
          "commission": 8453.9,
          "promo": 41996.32,
          "total": 50450.22
        },
        "directCosts": {
          "labor": 84229.09,
          "rent": 36636.14,
          "dorm": 6000.0,
          "meal": 7961.69,
          "laundry": 1500.0,
          "consumables": 11052.39,
          "team": 0.0,
          "other": 0.0,
          "total": 147379.31
        },
        "allocCosts": {
          "labor": 0.0,
          "rent": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "promo": 0.0,
          "total": 0.0
        },
        "costs": {
          "labor": 84229.09,
          "rent": 36636.14,
          "dorm": 6000.0,
          "meal": 7961.69,
          "laundry": 1500.0,
          "consumables": 11052.39,
          "team": 0.0,
          "other": 0.0,
          "total": 147379.31
        },
        "contribution": 15801.4,
        "directContribution": 15801.4,
        "managementFee": 33967.32,
        "afterFeeContribution": -18165.92,
        "margin": 0.07396588125137123,
        "directMargin": 0.07396588125137123,
        "afterFeeMargin": -0.08503412871909512,
        "costTotal": 197829.53,
        "couponCount": 257.0,
        "revenueShare": 0.5090463090014166,
        "memo": {
          "revenueShare": 0.5090463090014166
        }
      },
      "2026-09": {
        "revenue": {
          "orders": 455.0,
          "wx": 63154.16,
          "qr": 13036.0,
          "cash": 0.0,
          "directGross": 80129.16,
          "refund": 3939.0,
          "directNet": 76190.16,
          "couponPrepaid": 21339.33,
          "couponGift": 3113.3,
          "couponMarketing": 111.1,
          "coupon": 24563.73,
          "couponCount": 215.0,
          "meituan": 79709.65,
          "total": 180463.54
        },
        "refundChannels": {
          "wx": 3717.0,
          "qr": 222.0,
          "cash": 0.0
        },
        "meituan": {
          "gross": 95957.74,
          "commission": 4775.52,
          "marketing": -16248.09,
          "rebate": 0.0,
          "promo": 0.0,
          "settle": 74934.13,
          "revenue": 79709.65
        },
        "platform": {
          "commission": 4703.61,
          "promo": 22988.75,
          "total": 27692.36
        },
        "directCosts": {
          "labor": 75440.64,
          "rent": 49014.94,
          "dorm": 6000.0,
          "meal": 934.34,
          "laundry": 1500.0,
          "consumables": 6469.5,
          "team": 0.0,
          "other": 0.0,
          "total": 139359.42
        },
        "allocCosts": {
          "labor": 0.0,
          "rent": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "promo": 0.0,
          "total": 0.0
        },
        "costs": {
          "labor": 75440.64,
          "rent": 49014.94,
          "dorm": 6000.0,
          "meal": 934.34,
          "laundry": 1500.0,
          "consumables": 6469.5,
          "team": 0.0,
          "other": 0.0,
          "total": 139359.42
        },
        "contribution": 13411.76,
        "directContribution": 13411.76,
        "managementFee": 28693.7,
        "afterFeeContribution": -15281.94,
        "margin": 0.07431839140471255,
        "directMargin": 0.07431839140471255,
        "afterFeeMargin": -0.08468159274721088,
        "costTotal": 167051.78,
        "couponCount": 215.0,
        "revenueShare": 0.4644192144520843,
        "memo": {
          "revenueShare": 0.4644192144520843
        }
      },
      "2026-10": {
        "revenue": {
          "orders": 375.0,
          "wx": 41093.0,
          "qr": 16523.0,
          "cash": 0.0,
          "directGross": 60988.5,
          "refund": 3372.5,
          "directNet": 57616.0,
          "couponPrepaid": 16935.34,
          "couponGift": 1979.96,
          "couponMarketing": 222.2,
          "coupon": 19137.5,
          "couponCount": 155.0,
          "meituan": 66703.66,
          "total": 143457.16
        },
        "refundChannels": {
          "wx": 2252.0,
          "qr": 770.5,
          "cash": 350.0
        },
        "meituan": {
          "gross": 81600.67,
          "commission": 3989.94,
          "marketing": -14897.01,
          "rebate": 0.0,
          "promo": 0.0,
          "settle": 62713.72,
          "revenue": 66703.66
        },
        "platform": {
          "commission": 3456.7,
          "promo": 29694.64,
          "total": 33151.34
        },
        "directCosts": {
          "labor": 54254.31,
          "rent": 35237.75,
          "dorm": 0.0,
          "meal": 649.8,
          "laundry": 1500.0,
          "consumables": 43.67,
          "team": 0.0,
          "other": 0.0,
          "total": 91685.53
        },
        "allocCosts": {
          "labor": 0.0,
          "rent": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "promo": 0.0,
          "total": 0.0
        },
        "costs": {
          "labor": 54254.31,
          "rent": 35237.75,
          "dorm": 0.0,
          "meal": 649.8,
          "laundry": 1500.0,
          "consumables": 43.67,
          "team": 0.0,
          "other": 0.0,
          "total": 91685.53
        },
        "contribution": 18620.29,
        "directContribution": 18620.29,
        "managementFee": 22809.68,
        "afterFeeContribution": -4189.39,
        "margin": 0.12979686758053763,
        "directMargin": 0.12979686758053763,
        "afterFeeMargin": -0.029203073586567586,
        "costTotal": 124836.87,
        "couponCount": 155.0,
        "revenueShare": 0.49082042261207176,
        "memo": {
          "revenueShare": 0.49082042261207176
        }
      }
    },
    "SJ": {
      "2025-07": {
        "revenue": {
          "orders": 0.0,
          "wx": 0.0,
          "qr": 0.0,
          "cash": 0.0,
          "directGross": 0.0,
          "refund": 0.0,
          "directNet": 0.0,
          "couponPrepaid": 0.0,
          "couponGift": 0.0,
          "couponMarketing": 0.0,
          "coupon": 0.0,
          "couponCount": 0.0,
          "meituan": 0.0,
          "total": 0.0
        },
        "refundChannels": {
          "wx": 0.0,
          "qr": 0.0,
          "cash": 0.0
        },
        "meituan": {
          "gross": 0.0,
          "commission": 0.0,
          "marketing": 0.0,
          "rebate": 0.0,
          "promo": 0.0,
          "settle": 0.0,
          "revenue": 0.0
        },
        "platform": {
          "commission": 0.0,
          "promo": 0.0,
          "total": 0.0
        },
        "directCosts": {
          "labor": 0.0,
          "rent": 0.0,
          "dorm": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "team": 0.0,
          "other": 0.0,
          "total": 0.0
        },
        "allocCosts": {
          "labor": 0.0,
          "rent": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "promo": 0.0,
          "total": 0.0
        },
        "costs": {
          "labor": 0.0,
          "rent": 0.0,
          "dorm": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "team": 0.0,
          "other": 0.0,
          "total": 0.0
        },
        "contribution": 0.0,
        "directContribution": 0.0,
        "managementFee": 0.0,
        "afterFeeContribution": 0.0,
        "margin": 0.0,
        "directMargin": 0.0,
        "afterFeeMargin": 0.0,
        "costTotal": 0.0,
        "couponCount": 0.0,
        "revenueShare": 0.0,
        "memo": {
          "revenueShare": 0.0
        }
      },
      "2025-08": {
        "revenue": {
          "orders": 0.0,
          "wx": 0.0,
          "qr": 0.0,
          "cash": 0.0,
          "directGross": 0.0,
          "refund": 0.0,
          "directNet": 0.0,
          "couponPrepaid": 0.0,
          "couponGift": 0.0,
          "couponMarketing": 0.0,
          "coupon": 0.0,
          "couponCount": 0.0,
          "meituan": 0.0,
          "total": 0.0
        },
        "refundChannels": {
          "wx": 0.0,
          "qr": 0.0,
          "cash": 0.0
        },
        "meituan": {
          "gross": 0.0,
          "commission": 0.0,
          "marketing": 0.0,
          "rebate": 0.0,
          "promo": 0.0,
          "settle": 0.0,
          "revenue": 0.0
        },
        "platform": {
          "commission": 0.0,
          "promo": 0.0,
          "total": 0.0
        },
        "directCosts": {
          "labor": 0.0,
          "rent": 0.0,
          "dorm": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "team": 0.0,
          "other": 0.0,
          "total": 0.0
        },
        "allocCosts": {
          "labor": 0.0,
          "rent": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "promo": 0.0,
          "total": 0.0
        },
        "costs": {
          "labor": 0.0,
          "rent": 0.0,
          "dorm": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "team": 0.0,
          "other": 0.0,
          "total": 0.0
        },
        "contribution": 0.0,
        "directContribution": 0.0,
        "managementFee": 0.0,
        "afterFeeContribution": 0.0,
        "margin": 0.0,
        "directMargin": 0.0,
        "afterFeeMargin": 0.0,
        "costTotal": 0.0,
        "couponCount": 0.0,
        "revenueShare": 0.0,
        "memo": {
          "revenueShare": 0.0
        }
      },
      "2025-09": {
        "revenue": {
          "orders": 0.0,
          "wx": 0.0,
          "qr": 0.0,
          "cash": 0.0,
          "directGross": 0.0,
          "refund": 0.0,
          "directNet": 0.0,
          "couponPrepaid": 0.0,
          "couponGift": 0.0,
          "couponMarketing": 0.0,
          "coupon": 0.0,
          "couponCount": 0.0,
          "meituan": 0.0,
          "total": 0.0
        },
        "refundChannels": {
          "wx": 0.0,
          "qr": 0.0,
          "cash": 0.0
        },
        "meituan": {
          "gross": 0.0,
          "commission": 0.0,
          "marketing": 0.0,
          "rebate": 0.0,
          "promo": 0.0,
          "settle": 0.0,
          "revenue": 0.0
        },
        "platform": {
          "commission": 0.0,
          "promo": 0.0,
          "total": 0.0
        },
        "directCosts": {
          "labor": 0.0,
          "rent": 0.0,
          "dorm": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "team": 0.0,
          "other": 0.0,
          "total": 0.0
        },
        "allocCosts": {
          "labor": 0.0,
          "rent": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "promo": 0.0,
          "total": 0.0
        },
        "costs": {
          "labor": 0.0,
          "rent": 0.0,
          "dorm": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "team": 0.0,
          "other": 0.0,
          "total": 0.0
        },
        "contribution": 0.0,
        "directContribution": 0.0,
        "managementFee": 0.0,
        "afterFeeContribution": 0.0,
        "margin": 0.0,
        "directMargin": 0.0,
        "afterFeeMargin": 0.0,
        "costTotal": 0.0,
        "couponCount": 0.0,
        "revenueShare": 0.0,
        "memo": {
          "revenueShare": 0.0
        }
      },
      "2025-10": {
        "revenue": {
          "orders": 0.0,
          "wx": 0.0,
          "qr": 0.0,
          "cash": 0.0,
          "directGross": 0.0,
          "refund": 0.0,
          "directNet": 0.0,
          "couponPrepaid": 0.0,
          "couponGift": 0.0,
          "couponMarketing": 0.0,
          "coupon": 0.0,
          "couponCount": 0.0,
          "meituan": 0.0,
          "total": 0.0
        },
        "refundChannels": {
          "wx": 0.0,
          "qr": 0.0,
          "cash": 0.0
        },
        "meituan": {
          "gross": 0.0,
          "commission": 0.0,
          "marketing": 0.0,
          "rebate": 0.0,
          "promo": 0.0,
          "settle": 0.0,
          "revenue": 0.0
        },
        "platform": {
          "commission": 0.0,
          "promo": 0.0,
          "total": 0.0
        },
        "directCosts": {
          "labor": 0.0,
          "rent": 0.0,
          "dorm": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "team": 0.0,
          "other": 0.0,
          "total": 0.0
        },
        "allocCosts": {
          "labor": 0.0,
          "rent": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "promo": 0.0,
          "total": 0.0
        },
        "costs": {
          "labor": 0.0,
          "rent": 0.0,
          "dorm": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "team": 0.0,
          "other": 0.0,
          "total": 0.0
        },
        "contribution": 0.0,
        "directContribution": 0.0,
        "managementFee": 0.0,
        "afterFeeContribution": 0.0,
        "margin": 0.0,
        "directMargin": 0.0,
        "afterFeeMargin": 0.0,
        "costTotal": 0.0,
        "couponCount": 0.0,
        "revenueShare": 0.0,
        "memo": {
          "revenueShare": 0.0
        }
      },
      "2025-11": {
        "revenue": {
          "orders": 0.0,
          "wx": 0.0,
          "qr": 0.0,
          "cash": 0.0,
          "directGross": 0.0,
          "refund": 0.0,
          "directNet": 0.0,
          "couponPrepaid": 0.0,
          "couponGift": 0.0,
          "couponMarketing": 0.0,
          "coupon": 0.0,
          "couponCount": 0.0,
          "meituan": 0.0,
          "total": 0.0
        },
        "refundChannels": {
          "wx": 0.0,
          "qr": 0.0,
          "cash": 0.0
        },
        "meituan": {
          "gross": 0.0,
          "commission": 0.0,
          "marketing": 0.0,
          "rebate": 0.0,
          "promo": 0.0,
          "settle": 0.0,
          "revenue": 0.0
        },
        "platform": {
          "commission": 0.0,
          "promo": 0.0,
          "total": 0.0
        },
        "directCosts": {
          "labor": 0.0,
          "rent": 0.0,
          "dorm": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "team": 0.0,
          "other": 0.0,
          "total": 0.0
        },
        "allocCosts": {
          "labor": 0.0,
          "rent": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "promo": 0.0,
          "total": 0.0
        },
        "costs": {
          "labor": 0.0,
          "rent": 0.0,
          "dorm": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "team": 0.0,
          "other": 0.0,
          "total": 0.0
        },
        "contribution": 0.0,
        "directContribution": 0.0,
        "managementFee": 0.0,
        "afterFeeContribution": 0.0,
        "margin": 0.0,
        "directMargin": 0.0,
        "afterFeeMargin": 0.0,
        "costTotal": 0.0,
        "couponCount": 0.0,
        "revenueShare": 0.0,
        "memo": {
          "revenueShare": 0.0
        }
      },
      "2025-12": {
        "revenue": {
          "orders": 0.0,
          "wx": 0.0,
          "qr": 0.0,
          "cash": 0.0,
          "directGross": 0.0,
          "refund": 0.0,
          "directNet": 0.0,
          "couponPrepaid": 0.0,
          "couponGift": 0.0,
          "couponMarketing": 0.0,
          "coupon": 0.0,
          "couponCount": 0.0,
          "meituan": 0.0,
          "total": 0.0
        },
        "refundChannels": {
          "wx": 0.0,
          "qr": 0.0,
          "cash": 0.0
        },
        "meituan": {
          "gross": 0.0,
          "commission": 0.0,
          "marketing": 0.0,
          "rebate": 0.0,
          "promo": 0.0,
          "settle": 0.0,
          "revenue": 0.0
        },
        "platform": {
          "commission": 0.0,
          "promo": 0.0,
          "total": 0.0
        },
        "directCosts": {
          "labor": 0.0,
          "rent": 0.0,
          "dorm": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "team": 0.0,
          "other": 0.0,
          "total": 0.0
        },
        "allocCosts": {
          "labor": 0.0,
          "rent": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "promo": 0.0,
          "total": 0.0
        },
        "costs": {
          "labor": 0.0,
          "rent": 0.0,
          "dorm": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "team": 0.0,
          "other": 0.0,
          "total": 0.0
        },
        "contribution": 0.0,
        "directContribution": 0.0,
        "managementFee": 0.0,
        "afterFeeContribution": 0.0,
        "margin": 0.0,
        "directMargin": 0.0,
        "afterFeeMargin": 0.0,
        "costTotal": 0.0,
        "couponCount": 0.0,
        "revenueShare": 0.0,
        "memo": {
          "revenueShare": 0.0
        }
      },
      "2026-01": {
        "revenue": {
          "orders": 118.0,
          "wx": 8539.11,
          "qr": 10516.0,
          "cash": 0.0,
          "directGross": 20948.39,
          "refund": 1893.28,
          "directNet": 19055.11,
          "couponPrepaid": 5468.55,
          "couponGift": 2247.96,
          "couponMarketing": 0.0,
          "coupon": 7716.51,
          "couponCount": 155.0,
          "meituan": 51116.16,
          "total": 77887.78
        },
        "refundChannels": {
          "wx": 1560.28,
          "qr": 333.0,
          "cash": 0.0
        },
        "meituan": {
          "gross": 63118.81,
          "commission": 2713.68,
          "marketing": -12002.65,
          "rebate": 0.0,
          "promo": 0.0,
          "settle": 48402.48,
          "revenue": 51116.16
        },
        "platform": {
          "commission": 3305.43,
          "promo": 13585.79,
          "total": 16891.22
        },
        "directCosts": {
          "labor": 30565.21,
          "rent": 3764.0,
          "dorm": 6000.0,
          "meal": 9633.15,
          "laundry": 0.0,
          "consumables": 10447.56,
          "team": 252.25,
          "other": 0.0,
          "total": 60662.17
        },
        "allocCosts": {
          "labor": 0.0,
          "rent": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "promo": 0.0,
          "total": 0.0
        },
        "costs": {
          "labor": 30565.21,
          "rent": 3764.0,
          "dorm": 6000.0,
          "meal": 9633.15,
          "laundry": 0.0,
          "consumables": 10447.56,
          "team": 252.25,
          "other": 0.0,
          "total": 60662.17
        },
        "contribution": 334.39,
        "directContribution": 334.39,
        "managementFee": 12384.16,
        "afterFeeContribution": -12049.77,
        "margin": 0.004293228026270616,
        "directMargin": 0.004293228026270616,
        "afterFeeMargin": -0.1547068102339032,
        "costTotal": 77553.39,
        "couponCount": 155.0,
        "revenueShare": 0.29132130263120487,
        "memo": {
          "revenueShare": 0.29132130263120487
        }
      },
      "2026-02": {
        "revenue": {
          "orders": 120.0,
          "wx": 4041.18,
          "qr": 4767.68,
          "cash": 0.0,
          "directGross": 9763.25,
          "refund": 954.39,
          "directNet": 8808.86,
          "couponPrepaid": 13967.62,
          "couponGift": 2427.52,
          "couponMarketing": 0.0,
          "coupon": 16395.14,
          "couponCount": 255.0,
          "meituan": 128665.96,
          "total": 153869.96
        },
        "refundChannels": {
          "wx": 35.64,
          "qr": 0.0,
          "cash": 918.75
        },
        "meituan": {
          "gross": 150999.03,
          "commission": 7715.67,
          "marketing": -22333.07,
          "rebate": 0.0,
          "promo": 0.0,
          "settle": 120950.29,
          "revenue": 128665.96
        },
        "platform": {
          "commission": 7499.99,
          "promo": 23111.61,
          "total": 30611.6
        },
        "directCosts": {
          "labor": 56121.73,
          "rent": 32704.95,
          "dorm": 6000.0,
          "meal": 7380.93,
          "laundry": 1500.0,
          "consumables": 10332.23,
          "team": 1527.51,
          "other": 0.0,
          "total": 115567.35
        },
        "allocCosts": {
          "labor": 0.0,
          "rent": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "promo": 0.0,
          "total": 0.0
        },
        "costs": {
          "labor": 56121.73,
          "rent": 32704.95,
          "dorm": 6000.0,
          "meal": 7380.93,
          "laundry": 1500.0,
          "consumables": 10332.23,
          "team": 1527.51,
          "other": 0.0,
          "total": 115567.35
        },
        "contribution": 7691.01,
        "directContribution": 7691.01,
        "managementFee": 24465.32,
        "afterFeeContribution": -16774.31,
        "margin": 0.049983830502068116,
        "directMargin": 0.049983830502068116,
        "afterFeeMargin": -0.10901614584159248,
        "costTotal": 146178.95,
        "couponCount": 255.0,
        "revenueShare": 0.5252638600721564,
        "memo": {
          "revenueShare": 0.5252638600721564
        }
      },
      "2026-03": {
        "revenue": {
          "orders": 134.0,
          "wx": 5947.96,
          "qr": 8112.48,
          "cash": 0.0,
          "directGross": 15313.16,
          "refund": 1252.72,
          "directNet": 14060.44,
          "couponPrepaid": 25343.33,
          "couponGift": 1248.31,
          "couponMarketing": 0.0,
          "coupon": 26591.64,
          "couponCount": 423.0,
          "meituan": 117791.86,
          "total": 158443.94
        },
        "refundChannels": {
          "wx": 522.72,
          "qr": 0.0,
          "cash": 730.0
        },
        "meituan": {
          "gross": 130816.0,
          "commission": 7046.31,
          "marketing": -13024.14,
          "rebate": 0.0,
          "promo": 0.0,
          "settle": 110745.55,
          "revenue": 117791.86
        },
        "platform": {
          "commission": 7146.1,
          "promo": 47780.94,
          "total": 54927.04
        },
        "directCosts": {
          "labor": 52663.82,
          "rent": 29663.91,
          "dorm": 6000.0,
          "meal": 553.25,
          "laundry": 1500.0,
          "consumables": 8295.71,
          "team": 99.0,
          "other": 0.0,
          "total": 98775.69
        },
        "allocCosts": {
          "labor": 0.0,
          "rent": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "promo": 0.0,
          "total": 0.0
        },
        "costs": {
          "labor": 52663.82,
          "rent": 29663.91,
          "dorm": 6000.0,
          "meal": 553.25,
          "laundry": 1500.0,
          "consumables": 8295.71,
          "team": 99.0,
          "other": 0.0,
          "total": 98775.69
        },
        "contribution": 4741.21,
        "directContribution": 4741.21,
        "managementFee": 25192.59,
        "afterFeeContribution": -20451.38,
        "margin": 0.029923580542114768,
        "directMargin": 0.029923580542114768,
        "afterFeeMargin": -0.12907644180017236,
        "costTotal": 153702.73,
        "couponCount": 423.0,
        "revenueShare": 0.5009421677217891,
        "memo": {
          "revenueShare": 0.5009421677217891
        }
      },
      "2026-04": {
        "revenue": {
          "orders": 197.0,
          "wx": 3473.6,
          "qr": 4123.1,
          "cash": 0.0,
          "directGross": 11088.72,
          "refund": 3492.02,
          "directNet": 7596.7,
          "couponPrepaid": 20387.31,
          "couponGift": 824.81,
          "couponMarketing": 0.0,
          "coupon": 21212.12,
          "couponCount": 231.0,
          "meituan": 127884.04,
          "total": 156692.86
        },
        "refundChannels": {
          "wx": 2373.92,
          "qr": 386.1,
          "cash": 732.0
        },
        "meituan": {
          "gross": 153182.4,
          "commission": 7666.82,
          "marketing": -25298.36,
          "rebate": 0.0,
          "promo": 0.0,
          "settle": 120217.22,
          "revenue": 127884.04
        },
        "platform": {
          "commission": 7439.99,
          "promo": 35330.5,
          "total": 42770.49
        },
        "directCosts": {
          "labor": 41191.81,
          "rent": 32376.02,
          "dorm": 6000.0,
          "meal": 466.8,
          "laundry": 1500.0,
          "consumables": 5277.41,
          "team": 0.0,
          "other": 0.0,
          "total": 86812.04
        },
        "allocCosts": {
          "labor": 0.0,
          "rent": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "promo": 0.0,
          "total": 0.0
        },
        "costs": {
          "labor": 41191.81,
          "rent": 32376.02,
          "dorm": 6000.0,
          "meal": 466.8,
          "laundry": 1500.0,
          "consumables": 5277.41,
          "team": 0.0,
          "other": 0.0,
          "total": 86812.04
        },
        "contribution": 27110.33,
        "directContribution": 27110.33,
        "managementFee": 24914.17,
        "afterFeeContribution": 2196.16,
        "margin": 0.17301573281641552,
        "directMargin": 0.17301573281641552,
        "afterFeeMargin": 0.014015699247559844,
        "costTotal": 129582.53,
        "couponCount": 231.0,
        "revenueShare": 0.4594867981844078,
        "memo": {
          "revenueShare": 0.4594867981844078
        }
      },
      "2026-05": {
        "revenue": {
          "orders": 254.0,
          "wx": 15354.28,
          "qr": 5985.6,
          "cash": 0.0,
          "directGross": 23107.88,
          "refund": 1768.0,
          "directNet": 21339.88,
          "couponPrepaid": 20888.09,
          "couponGift": 1841.86,
          "couponMarketing": 0.0,
          "coupon": 22729.95,
          "couponCount": 173.0,
          "meituan": 128236.55,
          "total": 172306.38
        },
        "refundChannels": {
          "wx": 1580.0,
          "qr": 188.0,
          "cash": 0.0
        },
        "meituan": {
          "gross": 154229.66,
          "commission": 7671.96,
          "marketing": -25993.11,
          "rebate": 0.0,
          "promo": 0.0,
          "settle": 120564.59,
          "revenue": 128236.55
        },
        "platform": {
          "commission": 7891.79,
          "promo": 71312.84,
          "total": 79204.63
        },
        "directCosts": {
          "labor": 46028.07,
          "rent": 31301.37,
          "dorm": 6000.0,
          "meal": 15388.0,
          "laundry": 1500.0,
          "consumables": 3982.43,
          "team": 1519.0,
          "other": 0.0,
          "total": 105718.87
        },
        "allocCosts": {
          "labor": 0.0,
          "rent": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "promo": 0.0,
          "total": 0.0
        },
        "costs": {
          "labor": 46028.07,
          "rent": 31301.37,
          "dorm": 6000.0,
          "meal": 15388.0,
          "laundry": 1500.0,
          "consumables": 3982.43,
          "team": 1519.0,
          "other": 0.0,
          "total": 105718.87
        },
        "contribution": -12617.12,
        "directContribution": -12617.12,
        "managementFee": 27396.72,
        "afterFeeContribution": -40013.84,
        "margin": -0.07322491482903884,
        "directMargin": -0.07322491482903884,
        "afterFeeMargin": -0.23222494721321402,
        "costTotal": 184923.5,
        "couponCount": 173.0,
        "revenueShare": 0.4471024590892395,
        "memo": {
          "revenueShare": 0.4471024590892395
        }
      },
      "2026-06": {
        "revenue": {
          "orders": 240.0,
          "wx": 19386.28,
          "qr": 11792.0,
          "cash": 0.0,
          "directGross": 32816.28,
          "refund": 1638.0,
          "directNet": 31178.28,
          "couponPrepaid": 30513.98,
          "couponGift": 1545.83,
          "couponMarketing": 0.0,
          "coupon": 32059.81,
          "couponCount": 251.0,
          "meituan": 109494.19,
          "total": 172732.28
        },
        "refundChannels": {
          "wx": 1439.0,
          "qr": 199.0,
          "cash": 0.0
        },
        "meituan": {
          "gross": 129268.34,
          "commission": 6559.46,
          "marketing": -19774.15,
          "rebate": 0.0,
          "promo": 0.0,
          "settle": 102934.73,
          "revenue": 109494.19
        },
        "platform": {
          "commission": 6495.91,
          "promo": 23243.6,
          "total": 29739.51
        },
        "directCosts": {
          "labor": 43455.28,
          "rent": 36624.66,
          "dorm": 6000.0,
          "meal": 926.3,
          "laundry": 1500.0,
          "consumables": 6377.38,
          "team": 564.5,
          "other": 0.0,
          "total": 95448.12
        },
        "allocCosts": {
          "labor": 0.0,
          "rent": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "promo": 0.0,
          "total": 0.0
        },
        "costs": {
          "labor": 43455.28,
          "rent": 36624.66,
          "dorm": 6000.0,
          "meal": 926.3,
          "laundry": 1500.0,
          "consumables": 6377.38,
          "team": 564.5,
          "other": 0.0,
          "total": 95448.12
        },
        "contribution": 47544.65,
        "directContribution": 47544.65,
        "managementFee": 27464.43,
        "afterFeeContribution": 20080.22,
        "margin": 0.27525052063227556,
        "directMargin": 0.27525052063227556,
        "afterFeeMargin": 0.11625053522132633,
        "costTotal": 125187.63,
        "couponCount": 251.0,
        "revenueShare": 0.45309167573795484,
        "memo": {
          "revenueShare": 0.45309167573795484
        }
      },
      "2026-07": {
        "revenue": {
          "orders": 306.0,
          "wx": 12046.24,
          "qr": 15490.0,
          "cash": 0.0,
          "directGross": 28164.24,
          "refund": 628.0,
          "directNet": 27536.24,
          "couponPrepaid": 36189.27,
          "couponGift": 601.65,
          "couponMarketing": 0.0,
          "coupon": 36790.92,
          "couponCount": 311.0,
          "meituan": 122624.89,
          "total": 186952.05
        },
        "refundChannels": {
          "wx": 528.0,
          "qr": 100.0,
          "cash": 0.0
        },
        "meituan": {
          "gross": 149177.78,
          "commission": 7334.6,
          "marketing": -26552.89,
          "rebate": 0.0,
          "promo": 0.0,
          "settle": 115290.29,
          "revenue": 122624.89
        },
        "platform": {
          "commission": 7022.67,
          "promo": 49610.97,
          "total": 56633.64
        },
        "directCosts": {
          "labor": 55033.88,
          "rent": 37468.43,
          "dorm": 6000.0,
          "meal": 7332.05,
          "laundry": 1500.0,
          "consumables": 9624.33,
          "team": 0.0,
          "other": 0.0,
          "total": 116958.69
        },
        "allocCosts": {
          "labor": 0.0,
          "rent": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "promo": 0.0,
          "total": 0.0
        },
        "costs": {
          "labor": 55033.88,
          "rent": 37468.43,
          "dorm": 6000.0,
          "meal": 7332.05,
          "laundry": 1500.0,
          "consumables": 9624.33,
          "team": 0.0,
          "other": 0.0,
          "total": 116958.69
        },
        "contribution": 13359.72,
        "directContribution": 13359.72,
        "managementFee": 29725.38,
        "afterFeeContribution": -16365.66,
        "margin": 0.07146067668153412,
        "directMargin": 0.07146067668153412,
        "afterFeeMargin": -0.08753934498177475,
        "costTotal": 173592.33,
        "couponCount": 311.0,
        "revenueShare": 0.5011209358686692,
        "memo": {
          "revenueShare": 0.5011209358686692
        }
      },
      "2026-08": {
        "revenue": {
          "orders": 340.0,
          "wx": 15931.0,
          "qr": 10407.82,
          "cash": 0.0,
          "directGross": 31033.82,
          "refund": 4695.0,
          "directNet": 26338.82,
          "couponPrepaid": 47587.98,
          "couponGift": 1416.29,
          "couponMarketing": 0.0,
          "coupon": 49004.27,
          "couponCount": 449.0,
          "meituan": 130694.93,
          "total": 206038.02
        },
        "refundChannels": {
          "wx": 4035.0,
          "qr": 660.0,
          "cash": 0.0
        },
        "meituan": {
          "gross": 160416.89,
          "commission": 7835.73,
          "marketing": -29721.96,
          "rebate": 0.0,
          "promo": 0.0,
          "settle": 122859.2,
          "revenue": 130694.93
        },
        "platform": {
          "commission": 8153.43,
          "promo": 40503.68,
          "total": 48657.11
        },
        "directCosts": {
          "labor": 66265.54,
          "rent": 36750.17,
          "dorm": 6000.0,
          "meal": 7961.69,
          "laundry": 1500.0,
          "consumables": 10659.56,
          "team": 0.0,
          "other": 0.0,
          "total": 129136.96
        },
        "allocCosts": {
          "labor": 0.0,
          "rent": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "promo": 0.0,
          "total": 0.0
        },
        "costs": {
          "labor": 66265.54,
          "rent": 36750.17,
          "dorm": 6000.0,
          "meal": 7961.69,
          "laundry": 1500.0,
          "consumables": 10659.56,
          "team": 0.0,
          "other": 0.0,
          "total": 129136.96
        },
        "contribution": 28243.95,
        "directContribution": 28243.95,
        "managementFee": 32760.04,
        "afterFeeContribution": -4516.09,
        "margin": 0.13708125325607382,
        "directMargin": 0.13708125325607382,
        "afterFeeMargin": -0.021918721602935228,
        "costTotal": 177794.07,
        "couponCount": 449.0,
        "revenueShare": 0.49095369099858355,
        "memo": {
          "revenueShare": 0.49095369099858355
        }
      },
      "2026-09": {
        "revenue": {
          "orders": 611.0,
          "wx": 89716.38,
          "qr": 4908.0,
          "cash": 0.0,
          "directGross": 98893.04,
          "refund": 4268.66,
          "directNet": 94624.38,
          "couponPrepaid": 24041.12,
          "couponGift": 360.66,
          "couponMarketing": 0.0,
          "coupon": 24401.78,
          "couponCount": 210.0,
          "meituan": 89089.27,
          "total": 208115.43
        },
        "refundChannels": {
          "wx": 4268.66,
          "qr": 0.0,
          "cash": 0.0
        },
        "meituan": {
          "gross": 108063.01,
          "commission": 5331.03,
          "marketing": -18973.74,
          "rebate": 0.0,
          "promo": 0.0,
          "settle": 83758.24,
          "revenue": 89089.27
        },
        "platform": {
          "commission": 5424.33,
          "promo": 26511.25,
          "total": 31935.58
        },
        "directCosts": {
          "labor": 68265.67,
          "rent": 37267.03,
          "dorm": 6000.0,
          "meal": 934.34,
          "laundry": 1500.0,
          "consumables": 7460.81,
          "team": 0.0,
          "other": 0.0,
          "total": 121427.85
        },
        "allocCosts": {
          "labor": 0.0,
          "rent": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "promo": 0.0,
          "total": 0.0
        },
        "costs": {
          "labor": 68265.67,
          "rent": 37267.03,
          "dorm": 6000.0,
          "meal": 934.34,
          "laundry": 1500.0,
          "consumables": 7460.81,
          "team": 0.0,
          "other": 0.0,
          "total": 121427.85
        },
        "contribution": 54752.0,
        "directContribution": 54752.0,
        "managementFee": 33090.35,
        "afterFeeContribution": 21661.65,
        "margin": 0.26308476983181883,
        "directMargin": 0.26308476983181883,
        "afterFeeMargin": 0.1040847860247556,
        "costTotal": 153363.43,
        "couponCount": 210.0,
        "revenueShare": 0.5355807855479158,
        "memo": {
          "revenueShare": 0.5355807855479158
        }
      },
      "2026-10": {
        "revenue": {
          "orders": 502.0,
          "wx": 67626.0,
          "qr": 2291.0,
          "cash": 0.0,
          "directGross": 71808.0,
          "refund": 1891.0,
          "directNet": 69917.0,
          "couponPrepaid": 28009.19,
          "couponGift": 222.2,
          "couponMarketing": 0.0,
          "coupon": 28231.39,
          "couponCount": 247.0,
          "meituan": 50674.79,
          "total": 148823.18
        },
        "refundChannels": {
          "wx": 1891.0,
          "qr": 0.0,
          "cash": 0.0
        },
        "meituan": {
          "gross": 61494.69,
          "commission": 3026.22,
          "marketing": -10819.9,
          "rebate": 0.0,
          "promo": 0.0,
          "settle": 47648.57,
          "revenue": 50674.79
        },
        "platform": {
          "commission": 3586.0,
          "promo": 30805.36,
          "total": 34391.36
        },
        "directCosts": {
          "labor": 74298.46,
          "rent": 34667.45,
          "dorm": 0.0,
          "meal": 649.8,
          "laundry": 1500.0,
          "consumables": 45.3,
          "team": 0.0,
          "other": 0.0,
          "total": 111161.01
        },
        "allocCosts": {
          "labor": 0.0,
          "rent": 0.0,
          "meal": 0.0,
          "laundry": 0.0,
          "consumables": 0.0,
          "promo": 0.0,
          "total": 0.0
        },
        "costs": {
          "labor": 74298.46,
          "rent": 34667.45,
          "dorm": 0.0,
          "meal": 649.8,
          "laundry": 1500.0,
          "consumables": 45.3,
          "team": 0.0,
          "other": 0.0,
          "total": 111161.01
        },
        "contribution": 3270.81,
        "directContribution": 3270.81,
        "managementFee": 23662.89,
        "afterFeeContribution": -20392.08,
        "margin": 0.021977826303671243,
        "directMargin": 0.021977826303671243,
        "afterFeeMargin": -0.1370222031272279,
        "costTotal": 145552.37,
        "couponCount": 247.0,
        "revenueShare": 0.5091795773879283,
        "memo": {
          "revenueShare": 0.5091795773879283
        }
      }
    }
  },
  "hq": {
    "2025-07": {
      "base": {
        "salary": 15000.0,
        "other": 19708.64,
        "depA": 0.0,
        "depB": 0.0,
        "dep": 0.0,
        "rentDorm": 0.0,
        "totalA": 34708.64,
        "totalB": 34708.64,
        "total": 34708.64
      },
      "capex": {
        "sj": 0.0,
        "yj": 0.0,
        "total": 0.0,
        "bank": 0.0,
        "reimb": 0.0
      },
      "pending": {
        "total": 0.0,
        "bank": 0.0,
        "reimb": 0.0
      },
      "mgmtIncome": 9915.14,
      "netA": -24793.5,
      "netB": -24793.5,
      "net": -24793.5
    },
    "2025-08": {
      "base": {
        "salary": 15000.0,
        "other": 19708.64,
        "depA": 1358.12,
        "depB": 534.5,
        "dep": 1358.12,
        "rentDorm": 0.0,
        "totalA": 36066.76,
        "totalB": 35243.14,
        "total": 36066.76
      },
      "capex": {
        "sj": 0.0,
        "yj": 0.0,
        "total": 0.0,
        "bank": 0.0,
        "reimb": 0.0
      },
      "pending": {
        "total": 0.0,
        "bank": 0.0,
        "reimb": 0.0
      },
      "mgmtIncome": 20266.15,
      "netA": -15800.61,
      "netB": -14976.99,
      "net": -15800.61
    },
    "2025-09": {
      "base": {
        "salary": 15000.0,
        "other": 19708.64,
        "depA": 2136.01,
        "depB": 840.65,
        "dep": 2136.01,
        "rentDorm": 0.0,
        "totalA": 36844.65,
        "totalB": 35549.29,
        "total": 36844.65
      },
      "capex": {
        "sj": 0.0,
        "yj": 0.0,
        "total": 0.0,
        "bank": 0.0,
        "reimb": 0.0
      },
      "pending": {
        "total": 0.0,
        "bank": 0.0,
        "reimb": 0.0
      },
      "mgmtIncome": 19540.72,
      "netA": -17303.93,
      "netB": -16008.57,
      "net": -17303.93
    },
    "2025-10": {
      "base": {
        "salary": 15000.0,
        "other": 9107.81,
        "depA": 2185.39,
        "depB": 860.09,
        "dep": 2185.39,
        "rentDorm": 0.0,
        "totalA": 26293.2,
        "totalB": 24967.9,
        "total": 26293.2
      },
      "capex": {
        "sj": 14944.55,
        "yj": 0.0,
        "total": 14944.55,
        "bank": 0.0,
        "reimb": 0.0
      },
      "pending": {
        "total": 0.0,
        "bank": 0.0,
        "reimb": 0.0
      },
      "mgmtIncome": 21410.63,
      "netA": -4882.57,
      "netB": -3557.27,
      "net": -4882.57
    },
    "2025-11": {
      "base": {
        "salary": 15000.0,
        "other": 7074.37,
        "depA": 2743.49,
        "depB": 1079.73,
        "dep": 2743.49,
        "rentDorm": 0.0,
        "totalA": 24817.86,
        "totalB": 23154.1,
        "total": 24817.86
      },
      "capex": {
        "sj": 66149.04,
        "yj": 0.0,
        "total": 66149.04,
        "bank": 0.0,
        "reimb": 0.0
      },
      "pending": {
        "total": 0.0,
        "bank": 0.0,
        "reimb": 0.0
      },
      "mgmtIncome": 23822.18,
      "netA": -995.68,
      "netB": 668.08,
      "net": -995.68
    },
    "2025-12": {
      "base": {
        "salary": 15000.0,
        "other": 42839.92,
        "depA": 4731.47,
        "depB": 1862.13,
        "dep": 4731.47,
        "rentDorm": 0.0,
        "totalA": 62571.39,
        "totalB": 59702.05,
        "total": 62571.39
      },
      "capex": {
        "sj": 27091.49,
        "yj": 0.0,
        "total": 27091.49,
        "bank": 0.0,
        "reimb": 0.0
      },
      "pending": {
        "total": 0.0,
        "bank": 0.0,
        "reimb": 0.0
      },
      "mgmtIncome": 32732.91,
      "netA": -29838.48,
      "netB": -26969.14,
      "net": -29838.48
    },
    "2026-01": {
      "base": {
        "salary": 15000.0,
        "other": 41364.86,
        "depA": 12712.62,
        "depB": 5003.21,
        "dep": 12712.62,
        "rentDorm": 0.0,
        "totalA": 69077.48,
        "totalB": 61368.07,
        "total": 69077.48
      },
      "capex": {
        "sj": 0.0,
        "yj": 0.0,
        "total": 0.0,
        "bank": 0.0,
        "reimb": 0.0
      },
      "pending": {
        "total": 0.0,
        "bank": 0.0,
        "reimb": 0.0
      },
      "mgmtIncome": 42510.3,
      "netA": -26567.18,
      "netB": -18857.77,
      "net": -26567.18
    },
    "2026-02": {
      "base": {
        "salary": 15000.0,
        "other": 11711.73,
        "depA": 15361.24,
        "depB": 6045.6,
        "dep": 15361.24,
        "rentDorm": 0.0,
        "totalA": 42072.97,
        "totalB": 32757.33,
        "total": 42072.97
      },
      "capex": {
        "sj": 0.0,
        "yj": 0.0,
        "total": 0.0,
        "bank": 0.0,
        "reimb": 0.0
      },
      "pending": {
        "total": 0.0,
        "bank": 0.0,
        "reimb": 0.0
      },
      "mgmtIncome": 46577.21,
      "netA": 4504.24,
      "netB": 13819.88,
      "net": 4504.24
    },
    "2026-03": {
      "base": {
        "salary": 15000.0,
        "other": 22775.36,
        "depA": 18385.69,
        "depB": 7235.91,
        "dep": 18385.69,
        "rentDorm": 0.0,
        "totalA": 56161.05,
        "totalB": 45011.27,
        "total": 56161.05
      },
      "capex": {
        "sj": 0.0,
        "yj": 0.0,
        "total": 0.0,
        "bank": 0.0,
        "reimb": 0.0
      },
      "pending": {
        "total": 0.0,
        "bank": 0.0,
        "reimb": 0.0
      },
      "mgmtIncome": 50290.41,
      "netA": -5870.64,
      "netB": 5279.14,
      "net": -5870.64
    },
    "2026-04": {
      "base": {
        "salary": 15000.0,
        "other": 18865.14,
        "depA": 18416.74,
        "depB": 7248.13,
        "dep": 18416.74,
        "rentDorm": 0.0,
        "totalA": 52281.88,
        "totalB": 41113.27,
        "total": 52281.88
      },
      "capex": {
        "sj": 0.0,
        "yj": 0.0,
        "total": 0.0,
        "bank": 0.0,
        "reimb": 0.0
      },
      "pending": {
        "total": 0.0,
        "bank": 0.0,
        "reimb": 0.0
      },
      "mgmtIncome": 54221.73,
      "netA": 1939.85,
      "netB": 13108.46,
      "net": 1939.85
    },
    "2026-05": {
      "base": {
        "salary": 15000.0,
        "other": 74391.42,
        "depA": 18430.42,
        "depB": 7253.52,
        "dep": 18430.42,
        "rentDorm": 0.0,
        "totalA": 107821.84,
        "totalB": 96644.94,
        "total": 107821.84
      },
      "capex": {
        "sj": 0.0,
        "yj": 0.0,
        "total": 0.0,
        "bank": 0.0,
        "reimb": 0.0
      },
      "pending": {
        "total": 0.0,
        "bank": 0.0,
        "reimb": 0.0
      },
      "mgmtIncome": 61276.15,
      "netA": -46545.69,
      "netB": -35368.79,
      "net": -46545.69
    },
    "2026-06": {
      "base": {
        "salary": 15000.0,
        "other": 22149.8,
        "depA": 18497.07,
        "depB": 7279.75,
        "dep": 18497.07,
        "rentDorm": 2082.0,
        "totalA": 57728.87,
        "totalB": 46511.55,
        "total": 57728.87
      },
      "capex": {
        "sj": 0.0,
        "yj": 0.0,
        "total": 0.0,
        "bank": 0.0,
        "reimb": 0.0
      },
      "pending": {
        "total": 0.0,
        "bank": 0.0,
        "reimb": 0.0
      },
      "mgmtIncome": 60615.61,
      "netA": 2886.74,
      "netB": 14104.06,
      "net": 2886.74
    },
    "2026-07": {
      "base": {
        "salary": 15000.0,
        "other": 29954.61,
        "depA": 19248.65,
        "depB": 7575.54,
        "dep": 19248.65,
        "rentDorm": 0.0,
        "totalA": 64203.26,
        "totalB": 52530.15,
        "total": 64203.26
      },
      "capex": {
        "sj": 0.0,
        "yj": 0.0,
        "total": 0.0,
        "bank": 0.0,
        "reimb": 0.0
      },
      "pending": {
        "total": 0.0,
        "bank": 0.0,
        "reimb": 0.0
      },
      "mgmtIncome": 59317.77,
      "netA": -4885.49,
      "netB": 6787.62,
      "net": -4885.49
    },
    "2026-08": {
      "base": {
        "salary": 15000.0,
        "other": 46110.02,
        "depA": 19695.31,
        "depB": 7751.33,
        "dep": 19695.31,
        "rentDorm": 0.0,
        "totalA": 80805.33,
        "totalB": 68861.35,
        "total": 80805.33
      },
      "capex": {
        "sj": 0.0,
        "yj": 56635.25,
        "total": 56635.25,
        "bank": 0.0,
        "reimb": 0.0
      },
      "pending": {
        "total": 0.0,
        "bank": 0.0,
        "reimb": 0.0
      },
      "mgmtIncome": 66727.36,
      "netA": -14077.97,
      "netB": -2133.99,
      "net": -14077.97
    },
    "2026-09": {
      "base": {
        "salary": 15000.0,
        "other": 37188.92,
        "depA": 24641.51,
        "depB": 9697.97,
        "dep": 24641.51,
        "rentDorm": 0.0,
        "totalA": 76830.43,
        "totalB": 61886.89,
        "total": 76830.43
      },
      "capex": {
        "sj": 0.0,
        "yj": 0.0,
        "total": 0.0,
        "bank": 0.0,
        "reimb": 0.0
      },
      "pending": {
        "total": 0.0,
        "bank": 0.0,
        "reimb": 0.0
      },
      "mgmtIncome": 61784.05,
      "netA": -15046.38,
      "netB": -102.84,
      "net": -15046.38
    },
    "2026-10": {
      "base": {
        "salary": 15000.0,
        "other": 29788.98,
        "depA": 31131.55,
        "depB": 12252.2,
        "dep": 31131.55,
        "rentDorm": 0.0,
        "totalA": 75920.53,
        "totalB": 57041.18,
        "total": 75920.53
      },
      "capex": {
        "sj": 0.0,
        "yj": 1000.0,
        "total": 1000.0,
        "bank": 0.0,
        "reimb": 0.0
      },
      "pending": {
        "total": 0.0,
        "bank": 0.0,
        "reimb": 0.0
      },
      "mgmtIncome": 46472.57,
      "netA": -29447.96,
      "netB": -10568.61,
      "net": -29447.96
    }
  },
  "group": {
    "2025-07": {
      "revenue": 73897.73,
      "storeRevenue": 62359.43,
      "accountRevenue": 11538.3,
      "accountCommission": 0.0,
      "accountNet": 11538.3,
      "coupon": 39368.23,
      "refund": 1981.01,
      "meituan": 15273.98,
      "storeContribution": -46548.68,
      "contribution": -35010.38,
      "hqBaseA": 34708.64,
      "hqBaseB": 34708.64,
      "hqBase": 34708.64,
      "capex": 0.0,
      "pending": 0.0,
      "unmarked": 0.0,
      "groupBaseA": -69719.02,
      "groupBaseB": -69719.02,
      "groupBase": -69719.02,
      "groupInclCapexA": -69719.02,
      "groupInclCapexB": -69719.02,
      "groupInclCapex": -69719.02,
      "groupCashA": -69719.02,
      "groupCashB": -69719.02,
      "groupCash": -69719.02,
      "groupAllA": -69719.02,
      "groupAllB": -69719.02,
      "groupAll": -69719.02,
      "conservativeA": -69719.02,
      "conservativeB": -69719.02,
      "conservative": -69719.02,
      "marginA": -0.9434527961819668,
      "marginB": -0.9434527961819668,
      "margin": -0.9434527961819668,
      "mgmtIncome": 9915.14
    },
    "2025-08": {
      "revenue": 127460.04,
      "storeRevenue": 127460.04,
      "accountRevenue": 0.0,
      "accountCommission": 0.0,
      "accountNet": 0.0,
      "coupon": 17570.96,
      "refund": 1495.62,
      "meituan": 94162.05,
      "storeContribution": -35255.18,
      "contribution": -35255.18,
      "hqBaseA": 36066.76,
      "hqBaseB": 35243.14,
      "hqBase": 36066.76,
      "capex": 0.0,
      "pending": 0.0,
      "unmarked": 0.0,
      "groupBaseA": -71321.94,
      "groupBaseB": -70498.32,
      "groupBase": -71321.94,
      "groupInclCapexA": -71321.94,
      "groupInclCapexB": -70498.32,
      "groupInclCapex": -71321.94,
      "groupCashA": -71321.94,
      "groupCashB": -70498.32,
      "groupCash": -71321.94,
      "groupAllA": -71321.94,
      "groupAllB": -70498.32,
      "groupAll": -71321.94,
      "conservativeA": -71321.94,
      "conservativeB": -70498.32,
      "conservative": -71321.94,
      "marginA": -0.5595631383765454,
      "marginB": -0.5531013484696852,
      "margin": -0.5595631383765454,
      "mgmtIncome": 20266.15
    },
    "2025-09": {
      "revenue": 122897.6,
      "storeRevenue": 122897.6,
      "accountRevenue": 0.0,
      "accountCommission": 0.0,
      "accountNet": 0.0,
      "coupon": 23003.45,
      "refund": 1383.66,
      "meituan": 80837.56,
      "storeContribution": 6393.22,
      "contribution": 6393.22,
      "hqBaseA": 36844.65,
      "hqBaseB": 35549.29,
      "hqBase": 36844.65,
      "capex": 0.0,
      "pending": 0.0,
      "unmarked": 0.0,
      "groupBaseA": -30451.43,
      "groupBaseB": -29156.07,
      "groupBase": -30451.43,
      "groupInclCapexA": -30451.43,
      "groupInclCapexB": -29156.07,
      "groupInclCapex": -30451.43,
      "groupCashA": -30451.43,
      "groupCashB": -29156.07,
      "groupCash": -30451.43,
      "groupAllA": -30451.43,
      "groupAllB": -29156.07,
      "groupAll": -30451.43,
      "conservativeA": -30451.43,
      "conservativeB": -29156.07,
      "conservative": -30451.43,
      "marginA": -0.24777888258192185,
      "marginB": -0.2372387255731601,
      "margin": -0.24777888258192185,
      "mgmtIncome": 19540.72
    },
    "2025-10": {
      "revenue": 134695.02,
      "storeRevenue": 134658.04,
      "accountRevenue": 36.98,
      "accountCommission": 0.0,
      "accountNet": 36.98,
      "coupon": 28662.91,
      "refund": 1555.64,
      "meituan": 93621.51,
      "storeContribution": 5148.71,
      "contribution": 5185.69,
      "hqBaseA": 26293.2,
      "hqBaseB": 24967.9,
      "hqBase": 26293.2,
      "capex": 14944.55,
      "pending": 0.0,
      "unmarked": 0.0,
      "groupBaseA": -21107.51,
      "groupBaseB": -19782.21,
      "groupBase": -21107.51,
      "groupInclCapexA": -36052.06,
      "groupInclCapexB": -34726.76,
      "groupInclCapex": -36052.06,
      "groupCashA": -36052.06,
      "groupCashB": -34726.76,
      "groupCash": -36052.06,
      "groupAllA": -36052.06,
      "groupAllB": -34726.76,
      "groupAll": -36052.06,
      "conservativeA": -36052.06,
      "conservativeB": -34726.76,
      "conservative": -36052.06,
      "marginA": -0.2676569631156371,
      "marginB": -0.25781769808564564,
      "margin": -0.2676569631156371,
      "mgmtIncome": 21410.63
    },
    "2025-11": {
      "revenue": 149825.0,
      "storeRevenue": 149825.0,
      "accountRevenue": 0.0,
      "accountCommission": 0.0,
      "accountNet": 0.0,
      "coupon": 26576.82,
      "refund": 297.0,
      "meituan": 103727.58,
      "storeContribution": 16540.36,
      "contribution": 16540.36,
      "hqBaseA": 24817.86,
      "hqBaseB": 23154.1,
      "hqBase": 24817.86,
      "capex": 66149.04,
      "pending": 0.0,
      "unmarked": 0.0,
      "groupBaseA": -8277.5,
      "groupBaseB": -6613.74,
      "groupBase": -8277.5,
      "groupInclCapexA": -74426.54,
      "groupInclCapexB": -72762.78,
      "groupInclCapex": -74426.54,
      "groupCashA": -74426.54,
      "groupCashB": -72762.78,
      "groupCash": -74426.54,
      "groupAllA": -74426.54,
      "groupAllB": -72762.78,
      "groupAll": -74426.54,
      "conservativeA": -74426.54,
      "conservativeB": -72762.78,
      "conservative": -74426.54,
      "marginA": -0.4967564825629901,
      "marginB": -0.48565179375938594,
      "margin": -0.4967564825629901,
      "mgmtIncome": 23822.18
    },
    "2025-12": {
      "revenue": 206211.32,
      "storeRevenue": 205867.32,
      "accountRevenue": 344.0,
      "accountCommission": 0.0,
      "accountNet": 344.0,
      "coupon": 26691.71,
      "refund": 2492.96,
      "meituan": 125661.94,
      "storeContribution": 32500.56,
      "contribution": 32844.56,
      "hqBaseA": 62571.39,
      "hqBaseB": 59702.05,
      "hqBase": 62571.39,
      "capex": 27091.49,
      "pending": 0.0,
      "unmarked": 0.0,
      "groupBaseA": -29726.83,
      "groupBaseB": -26857.49,
      "groupBase": -29726.83,
      "groupInclCapexA": -56818.32,
      "groupInclCapexB": -53948.98,
      "groupInclCapex": -56818.32,
      "groupCashA": -56818.32,
      "groupCashB": -53948.98,
      "groupCash": -56818.32,
      "groupAllA": -56818.32,
      "groupAllB": -53948.98,
      "groupAll": -56818.32,
      "conservativeA": -56818.32,
      "conservativeB": -53948.98,
      "conservative": -56818.32,
      "marginA": -0.27553443719772513,
      "marginB": -0.2616198761542286,
      "margin": -0.27553443719772513,
      "mgmtIncome": 32732.91
    },
    "2026-01": {
      "revenue": 267360.4,
      "storeRevenue": 267360.4,
      "accountRevenue": 0.0,
      "accountCommission": 0.0,
      "accountNet": 0.0,
      "coupon": 30245.5,
      "refund": 4520.6,
      "meituan": 189105.6,
      "storeContribution": -8261.45,
      "contribution": -8261.45,
      "hqBaseA": 69077.48,
      "hqBaseB": 61368.07,
      "hqBase": 69077.48,
      "capex": 0.0,
      "pending": 0.0,
      "unmarked": 0.0,
      "groupBaseA": -77338.93,
      "groupBaseB": -69629.52,
      "groupBase": -77338.93,
      "groupInclCapexA": -77338.93,
      "groupInclCapexB": -69629.52,
      "groupInclCapex": -77338.93,
      "groupCashA": -77338.93,
      "groupCashB": -69629.52,
      "groupCash": -77338.93,
      "groupAllA": -77338.93,
      "groupAllB": -69629.52,
      "groupAll": -77338.93,
      "conservativeA": -77338.93,
      "conservativeB": -69629.52,
      "conservative": -77338.93,
      "marginA": -0.28926845561272346,
      "marginB": -0.26043318307423236,
      "margin": -0.28926845561272346,
      "mgmtIncome": 42510.3
    },
    "2026-02": {
      "revenue": 292938.41,
      "storeRevenue": 292938.41,
      "accountRevenue": 0.0,
      "accountCommission": 0.0,
      "accountNet": 0.0,
      "coupon": 28423.71,
      "refund": 3246.73,
      "meituan": 237975.16,
      "storeContribution": 10848.87,
      "contribution": 10848.87,
      "hqBaseA": 42072.97,
      "hqBaseB": 32757.33,
      "hqBase": 42072.97,
      "capex": 0.0,
      "pending": 0.0,
      "unmarked": 0.0,
      "groupBaseA": -31224.1,
      "groupBaseB": -21908.46,
      "groupBase": -31224.1,
      "groupInclCapexA": -31224.1,
      "groupInclCapexB": -21908.46,
      "groupInclCapex": -31224.1,
      "groupCashA": -31224.1,
      "groupCashB": -21908.46,
      "groupCash": -31224.1,
      "groupAllA": -31224.1,
      "groupAllB": -21908.46,
      "groupAll": -31224.1,
      "conservativeA": -31224.1,
      "conservativeB": -21908.46,
      "conservative": -31224.1,
      "marginA": -0.10658929977806599,
      "marginB": -0.07478862194957636,
      "margin": -0.10658929977806599,
      "mgmtIncome": 46577.21
    },
    "2026-03": {
      "revenue": 316291.88,
      "storeRevenue": 316291.88,
      "accountRevenue": 0.0,
      "accountCommission": 0.0,
      "accountNet": 0.0,
      "coupon": 48062.86,
      "refund": 1984.72,
      "meituan": 237755.14,
      "storeContribution": -18344.34,
      "contribution": -18344.34,
      "hqBaseA": 56161.05,
      "hqBaseB": 45011.27,
      "hqBase": 56161.05,
      "capex": 0.0,
      "pending": 0.0,
      "unmarked": 0.0,
      "groupBaseA": -74505.39,
      "groupBaseB": -63355.61,
      "groupBase": -74505.39,
      "groupInclCapexA": -74505.39,
      "groupInclCapexB": -63355.61,
      "groupInclCapex": -74505.39,
      "groupCashA": -74505.39,
      "groupCashB": -63355.61,
      "groupCash": -74505.39,
      "groupAllA": -74505.39,
      "groupAllB": -63355.61,
      "groupAll": -74505.39,
      "conservativeA": -74505.39,
      "conservativeB": -63355.61,
      "conservative": -74505.39,
      "marginA": -0.2355589716688269,
      "marginB": -0.20030741857805517,
      "margin": -0.2355589716688269,
      "mgmtIncome": 50290.41
    },
    "2026-04": {
      "revenue": 341017.11,
      "storeRevenue": 341017.11,
      "accountRevenue": 0.0,
      "accountCommission": 0.0,
      "accountNet": 0.0,
      "coupon": 42937.92,
      "refund": 4418.64,
      "meituan": 269865.92,
      "storeContribution": 29953.83,
      "contribution": 29953.83,
      "hqBaseA": 52281.88,
      "hqBaseB": 41113.27,
      "hqBase": 52281.88,
      "capex": 0.0,
      "pending": 0.0,
      "unmarked": 0.0,
      "groupBaseA": -22328.05,
      "groupBaseB": -11159.44,
      "groupBase": -22328.05,
      "groupInclCapexA": -22328.05,
      "groupInclCapexB": -11159.44,
      "groupInclCapex": -22328.05,
      "groupCashA": -22328.05,
      "groupCashB": -11159.44,
      "groupCash": -22328.05,
      "groupAllA": -22328.05,
      "groupAllB": -11159.44,
      "groupAll": -22328.05,
      "conservativeA": -22328.05,
      "conservativeB": -11159.44,
      "conservative": -22328.05,
      "marginA": -0.06547486722880269,
      "marginB": -0.03272398854122012,
      "margin": -0.06547486722880269,
      "mgmtIncome": 54221.73
    },
    "2026-05": {
      "revenue": 385384.55,
      "storeRevenue": 385384.55,
      "accountRevenue": 0.0,
      "accountCommission": 0.0,
      "accountNet": 0.0,
      "coupon": 42470.2,
      "refund": 4774.0,
      "meituan": 294182.87,
      "storeContribution": -71490.74,
      "contribution": -71490.74,
      "hqBaseA": 107821.84,
      "hqBaseB": 96644.94,
      "hqBase": 107821.84,
      "capex": 0.0,
      "pending": 0.0,
      "unmarked": 0.0,
      "groupBaseA": -179312.58,
      "groupBaseB": -168135.68,
      "groupBase": -179312.58,
      "groupInclCapexA": -179312.58,
      "groupInclCapexB": -168135.68,
      "groupInclCapex": -179312.58,
      "groupCashA": -179312.58,
      "groupCashB": -168135.68,
      "groupCash": -179312.58,
      "groupAllA": -179312.58,
      "groupAllB": -168135.68,
      "groupAll": -179312.58,
      "conservativeA": -179312.58,
      "conservativeB": -168135.68,
      "conservative": -179312.58,
      "marginA": -0.4652822226526725,
      "marginB": -0.436280281604439,
      "margin": -0.4652822226526725,
      "mgmtIncome": 61276.15
    },
    "2026-06": {
      "revenue": 381230.31,
      "storeRevenue": 381230.31,
      "accountRevenue": 0.0,
      "accountCommission": 0.0,
      "accountNet": 0.0,
      "coupon": 58237.46,
      "refund": 7239.0,
      "meituan": 238947.57,
      "storeContribution": 75946.54,
      "contribution": 75946.54,
      "hqBaseA": 57728.87,
      "hqBaseB": 46511.55,
      "hqBase": 57728.87,
      "capex": 0.0,
      "pending": 0.0,
      "unmarked": 0.0,
      "groupBaseA": 18217.67,
      "groupBaseB": 29434.99,
      "groupBase": 18217.67,
      "groupInclCapexA": 18217.67,
      "groupInclCapexB": 29434.99,
      "groupInclCapex": 18217.67,
      "groupCashA": 18217.67,
      "groupCashB": 29434.99,
      "groupCash": 18217.67,
      "groupAllA": 18217.67,
      "groupAllB": 29434.99,
      "groupAll": 18217.67,
      "conservativeA": 18217.67,
      "conservativeB": 29434.99,
      "conservative": 18217.67,
      "marginA": 0.047786520436950565,
      "marginB": 0.0772105187543981,
      "margin": 0.047786520436950565,
      "mgmtIncome": 60615.61
    },
    "2026-07": {
      "revenue": 373067.73,
      "storeRevenue": 373067.73,
      "accountRevenue": 0.0,
      "accountCommission": 0.0,
      "accountNet": 0.0,
      "coupon": 65332.34,
      "refund": 3237.2,
      "meituan": 233565.31,
      "storeContribution": 925.0,
      "contribution": 925.0,
      "hqBaseA": 64203.26,
      "hqBaseB": 52530.15,
      "hqBase": 64203.26,
      "capex": 0.0,
      "pending": 0.0,
      "unmarked": 0.0,
      "groupBaseA": -63278.26,
      "groupBaseB": -51605.15,
      "groupBase": -63278.26,
      "groupInclCapexA": -63278.26,
      "groupInclCapexB": -51605.15,
      "groupInclCapex": -63278.26,
      "groupCashA": -63278.26,
      "groupCashB": -51605.15,
      "groupCash": -63278.26,
      "groupAllA": -63278.26,
      "groupAllB": -51605.15,
      "groupAll": -63278.26,
      "conservativeA": -63278.26,
      "conservativeB": -51605.15,
      "conservative": -63278.26,
      "marginA": -0.16961601047616745,
      "marginB": -0.13832649101009087,
      "margin": -0.16961601047616745,
      "mgmtIncome": 59317.77
    },
    "2026-08": {
      "revenue": 419668.95,
      "storeRevenue": 419668.95,
      "accountRevenue": 0.0,
      "accountCommission": 0.0,
      "accountNet": 0.0,
      "coupon": 79887.17,
      "refund": 15342.0,
      "meituan": 276788.76,
      "storeContribution": 44045.35,
      "contribution": 44045.35,
      "hqBaseA": 80805.33,
      "hqBaseB": 68861.35,
      "hqBase": 80805.33,
      "capex": 56635.25,
      "pending": 0.0,
      "unmarked": 0.0,
      "groupBaseA": -36759.98,
      "groupBaseB": -24816.0,
      "groupBase": -36759.98,
      "groupInclCapexA": -93395.23,
      "groupInclCapexB": -81451.25,
      "groupInclCapex": -93395.23,
      "groupCashA": -93395.23,
      "groupCashB": -81451.25,
      "groupCash": -93395.23,
      "groupAllA": -93395.23,
      "groupAllB": -81451.25,
      "groupAll": -93395.23,
      "conservativeA": -93395.23,
      "conservativeB": -81451.25,
      "conservative": -93395.23,
      "marginA": -0.22254500839292493,
      "marginB": -0.1940845278165087,
      "margin": -0.22254500839292493,
      "mgmtIncome": 66727.36
    },
    "2026-09": {
      "revenue": 388578.97,
      "storeRevenue": 388578.97,
      "accountRevenue": 0.0,
      "accountCommission": 0.0,
      "accountNet": 0.0,
      "coupon": 48965.51,
      "refund": 8207.66,
      "meituan": 168798.92,
      "storeContribution": 68163.76,
      "contribution": 68163.76,
      "hqBaseA": 76830.43,
      "hqBaseB": 61886.89,
      "hqBase": 76830.43,
      "capex": 0.0,
      "pending": 0.0,
      "unmarked": 0.0,
      "groupBaseA": -8666.67,
      "groupBaseB": 6276.87,
      "groupBase": -8666.67,
      "groupInclCapexA": -8666.67,
      "groupInclCapexB": 6276.87,
      "groupInclCapex": -8666.67,
      "groupCashA": -8666.67,
      "groupCashB": 6276.87,
      "groupCash": -8666.67,
      "groupAllA": -8666.67,
      "groupAllB": 6276.87,
      "groupAll": -8666.67,
      "conservativeA": -8666.67,
      "conservativeB": 6276.87,
      "conservative": -8666.67,
      "marginA": -0.02230349727881568,
      "marginB": 0.016153396052287647,
      "margin": -0.02230349727881568,
      "mgmtIncome": 61784.05
    },
    "2026-10": {
      "revenue": 292280.34,
      "storeRevenue": 292280.34,
      "accountRevenue": 0.0,
      "accountCommission": 0.0,
      "accountNet": 0.0,
      "coupon": 47368.89,
      "refund": 5263.5,
      "meituan": 117378.45,
      "storeContribution": 21891.1,
      "contribution": 21891.1,
      "hqBaseA": 75920.53,
      "hqBaseB": 57041.18,
      "hqBase": 75920.53,
      "capex": 1000.0,
      "pending": 0.0,
      "unmarked": 0.0,
      "groupBaseA": -54029.43,
      "groupBaseB": -35150.08,
      "groupBase": -54029.43,
      "groupInclCapexA": -55029.43,
      "groupInclCapexB": -36150.08,
      "groupInclCapex": -55029.43,
      "groupCashA": -55029.43,
      "groupCashB": -36150.08,
      "groupCash": -55029.43,
      "groupAllA": -55029.43,
      "groupAllB": -36150.08,
      "groupAll": -55029.43,
      "conservativeA": -55029.43,
      "conservativeB": -36150.08,
      "conservative": -55029.43,
      "marginA": -0.18827619401291237,
      "marginB": -0.12368289978039576,
      "margin": -0.18827619401291237,
      "mgmtIncome": 46472.57
    }
  },
  "totals": {
    "revenue": 4272805.36,
    "storeRevenue": 4260886.08,
    "accountRevenue": 11919.28,
    "storeContribution": 132456.91,
    "accountNet": 11919.28,
    "contribution": 144376.19,
    "hqBase": 904206.14,
    "capex": 165820.33,
    "pending": 5991.93,
    "groupBase": -759829.95,
    "groupInclCapex": -925650.28,
    "groupCash": -925650.28,
    "groupAll": -931642.21,
    "conservative": -931642.21,
    "margin": -0.21663759568023014,
    "mgmtIncome": 677480.89,
    "storeAfterFee": -545023.98,
    "costTotal": 5198455.64,
    "hqNet": -226725.25,
    "dep": 209675.28,
    "depExcluded": 127155.02
  },
  "totalsA": {
    "revenue": 4272805.36,
    "storeRevenue": 4260886.08,
    "accountRevenue": 11919.28,
    "storeContribution": 132456.91,
    "accountNet": 11919.28,
    "contribution": 144376.19,
    "hqBase": 904206.14,
    "capex": 165820.33,
    "pending": 5991.93,
    "groupBase": -759829.95,
    "groupInclCapex": -925650.28,
    "groupCash": -925650.28,
    "groupAll": -931642.21,
    "conservative": -931642.21,
    "margin": -0.21663759568023014,
    "mgmtIncome": 677480.89,
    "storeAfterFee": -545023.98,
    "costTotal": 5198455.64,
    "hqNet": -226725.25,
    "dep": 209675.28,
    "depExcluded": 127155.02
  },
  "totalsB": {
    "revenue": 4272805.36,
    "storeRevenue": 4260886.08,
    "accountRevenue": 11919.28,
    "storeContribution": 132456.91,
    "accountNet": 11919.28,
    "contribution": 144376.19,
    "hqBase": 777051.12,
    "capex": 165820.33,
    "pending": 5991.93,
    "groupBase": -632674.93,
    "groupInclCapex": -798495.26,
    "groupCash": -798495.26,
    "groupAll": -804487.19,
    "conservative": -804487.19,
    "margin": -0.1868784540187902,
    "mgmtIncome": 677480.89,
    "storeAfterFee": -545023.98,
    "costTotal": 5071300.62,
    "hqNet": -99570.23,
    "dep": 82520.26,
    "depExcluded": 127155.02
  },
  "pending": [
    {
      "no": "V3-01",
      "priority": "P1",
      "category": "未计入",
      "object": "待确认成本 5,991.93 未进主口径",
      "amount": "5,991.93 元",
      "question": "C-07 3,813.31 + C-21 2,178.62；未归类前不硬摊门店。若计入，A 集团 -931,642.21、B -804,487.19。",
      "current": "v3 管理口径已按此列示",
      "options": "确认归属 / 合同 / 票据后调整",
      "impact": "若计入，A 集团 -931,642.21、B -804,487.19"
    },
    {
      "no": "V3-02",
      "priority": "P2",
      "category": "开办期",
      "object": "世纪汇开办费 108,185.08",
      "amount": "108,185.08 元",
      "question": "2025-10～12 人工 42,358.04 + 租金物业 65,827.04；2026-01 开业后经营期成本从 0 起算。2025 年租金可能含 2026 年预付，严格按期间需合同拆分，总额不变。",
      "current": "v3 管理口径已按此列示",
      "options": "确认归属 / 合同 / 票据后调整",
      "impact": "经营期从 2026-01 起算，总额不变"
    },
    {
      "no": "V3-03",
      "priority": "P2",
      "category": "单列",
      "object": "云阶房租 57,635.25",
      "amount": "57,635.25 元",
      "question": "传希房租 2026-08 起租；新店未开业、无收入，单列开办期成本。若改为资本化/递延，当期亏损减少，开业后增加折旧。",
      "current": "v3 管理口径已按此列示",
      "options": "确认归属 / 合同 / 票据后调整",
      "impact": "若资本化/递延，当期亏损减少、开业后折旧增加"
    },
    {
      "no": "V3-04",
      "priority": "P2",
      "category": "合同口径",
      "object": "租金 = max(保底, 含税收入×12%) + 固定物业",
      "amount": "—",
      "question": "来福士保底 23,609.6、物业 8,484.7；世纪汇保底 14,311.04、物业 10,915.6；实付差异含水电/一次性/预付，见工作簿 07 表。",
      "current": "v3 管理口径已按此列示",
      "options": "确认归属 / 合同 / 票据后调整",
      "impact": "跨期拆分只影响月份归属"
    },
    {
      "no": "V3-05",
      "priority": "P3",
      "category": "视角",
      "object": "A/B 差异 127,155.02",
      "amount": "127,155.02 元",
      "question": "A 含全部折旧摊销 209,675.28；B 只剔除装修摊销 86,657.80 + 软件摊销 40,497.22，保留设备/其他折旧 82,520.26。B 不是现金口径。",
      "current": "v3 管理口径已按此列示",
      "options": "确认归属 / 合同 / 票据后调整",
      "impact": "B 不是现金口径，只剔除装修/软件摊销"
    },
    {
      "no": "V3-06",
      "priority": "P2",
      "category": "未分摊",
      "object": "美团账户级收入 11,919.28",
      "amount": "11,919.28 元",
      "question": "未打标门店，保留账户级，不硬分门店；管理费不按此收费，门店收入合计与集团差此数。",
      "current": "v3 管理口径已按此列示",
      "options": "确认归属 / 合同 / 票据后调整",
      "impact": "不硬分门店，不影响集团总额"
    },
    {
      "no": "V3-07",
      "priority": "P1",
      "category": "口径",
      "object": "2025Q3 劳务 181,773.41",
      "amount": "181,773.41 元",
      "question": "仅有平台发票合计，系统月度明细缺失；暂按富愈 7–9 月收入比例归集，未来拆店只影响两店之间。",
      "current": "v3 管理口径已按此列示",
      "options": "确认归属 / 合同 / 票据后调整",
      "impact": "拆店只影响两店之间"
    },
    {
      "no": "V3-08",
      "priority": "P1",
      "category": "计提",
      "object": "美团技术费 167,374.06",
      "amount": "167,374.06 元",
      "question": "按集团美团收入 ×6% 计提后按门店收入比例分摊；等实际账单出来再做轧差。",
      "current": "v3 管理口径已按此列示",
      "options": "确认归属 / 合同 / 票据后调整",
      "impact": "实际账单出来后轧差 1,151.42"
    },
    {
      "no": "V3-09",
      "priority": "P1",
      "category": "内部",
      "object": "管理费 677,480.89 尚未四件套",
      "amount": "677,480.89 元",
      "question": "S-16 口径为门店含税收入 ×15% 净额再加 6% 增值税；目前缺合同、定价依据、服务证据、发票，先按内部管理口径列示。",
      "current": "v3 管理口径已按此列示",
      "options": "确认归属 / 合同 / 票据后调整",
      "impact": "缺合同/定价/服务证据/发票，先按内部口径列示"
    },
    {
      "no": "V3-10",
      "priority": "P3",
      "category": "资金",
      "object": "内部划拨 1,920,210 不进成本",
      "amount": "1,920,210 元",
      "question": "C-13 是资金归集/代付，不是费用，也不是欠款；本表只把 677,480.89 管理费作为内部交易。",
      "current": "v3 管理口径已按此列示",
      "options": "确认归属 / 合同 / 票据后调整",
      "impact": "资金归集/代付，不是费用"
    },
    {
      "no": "V3-11",
      "priority": "P2",
      "category": "平台",
      "object": "美团代扣三项（总数 167,373.14）",
      "amount": "167,373.14 元",
      "question": "外卖费用→员工餐费、到店餐费→业务招待费、打车费用→总部管理费用；总数按对美团单独充值口径 167,373.14（2025-07～2026-10，绍兴美团 156,050 + 汉海 11,323.14），明细待分，未计入 A/B；到账后核对是否已从收入扣除，避免重复。",
      "current": "v3 管理口径已按此列示",
      "options": "确认归属 / 合同 / 票据后调整",
      "impact": "到账后核对是否已从收入扣除，避免重复"
    },
    {
      "no": "V3-12",
      "priority": "P3",
      "category": "边界",
      "object": "不是金蝶法定账",
      "amount": "—",
      "question": "金蝶 7 本账簿仍未结束初始化、当前期间 0 凭证；本表是管理口径，法定凭证后续通过金蝶生成。",
      "current": "v3 管理口径已按此列示",
      "options": "确认归属 / 合同 / 票据后调整",
      "impact": "不用于申报、缴款、关账"
    }
  ],
  "questions": [
    {
      "no": "Q-01",
      "question": "待确认成本 5,991.93 元应归门店还是总部？",
      "why": "C-07 3,813.31 + C-21 2,178.62 目前未归类，未进入主口径。",
      "risk": "不确认则集团经营贡献少计费用，A/B 均偏高。",
      "default": "暂不计入，单独列示；若计入 A -931,642.21、B -804,487.19。",
      "needed": "两笔付款的用途、归属门店/总部、对应合同或发票。"
    },
    {
      "no": "Q-02",
      "question": "世纪汇 2025 年租金是否含 2026 年预付，是否需要按合同期间拆分？",
      "why": "2025-11/12 开办期租金 65,827.04，可能跨期。",
      "risk": "跨期不拆会把 2026 年费用提前计入 2025 年，影响月度归属。",
      "default": "按实际付款月列示，开办费总额 108,185.08 不变。",
      "needed": "租赁合同起租日、免租期、付款周期与预付期间。"
    },
    {
      "no": "Q-03",
      "question": "云阶房租 57,635.25 是费用化还是资本化/递延？",
      "why": "新店未开业、无收入，2026-08 起租，2026-10 另有 1,000。",
      "risk": "费用化会放大当期亏损；资本化会推迟到开业后折旧。",
      "default": "按开办期费用单列，进入集团经营贡献。",
      "needed": "新店开业计划、租赁合同、会计处理意见。"
    },
    {
      "no": "Q-04",
      "question": "管理费 677,480.89 的合同、定价依据、服务证据、发票何时补齐？",
      "why": "S-16 口径为门店含税收入×15% 净额再加 6% 增值税，目前只有内部计算。",
      "risk": "缺四件套，内部管理费可能被税务挑战；集团层虽抵销，但门店单店口径会受影响。",
      "default": "先按内部管理口径列示，集团层抵销。",
      "needed": "管理服务合同、定价依据、服务记录、发票开具计划。"
    },
    {
      "no": "Q-05",
      "question": "美团技术费按 6% 计提 167,374.06 与实际账单 166,222.64 的差额 1,151.42 如何处理？",
      "why": "v3 为统一口径按集团美团收入×6% 计提后分摊，实际平台账单略低。",
      "risk": "不轧差会让门店成本略高，影响单店贡献。",
      "default": "按 6% 计提列示，待实际账单完整后做轧差。",
      "needed": "各月平台账单、门店归属、轧差期间。"
    },
    {
      "no": "Q-06",
      "question": "美团账户级收入 11,919.28 能否在后续打标归店？",
      "why": "平台账单未标注门店，保留账户级，不硬分。",
      "risk": "不归店会让两店收入合计与集团差 11,919.28，管理费也不按此收费。",
      "default": "保留账户级，不摊门店。",
      "needed": "平台订单/门店映射或后续打标规则。"
    },
    {
      "no": "Q-07",
      "question": "2025Q3 劳务 181,773.41 能否补到月度/门店明细？",
      "why": "仅有平台发票合计，系统月度明细缺失，现按富愈 7-9 月收入比例分月归集。",
      "risk": "未来开世纪汇时若拆店，会影响两店之间劳务归属。",
      "default": "按收入比例分月归集，Q3 合计不变。",
      "needed": "劳务平台 2025-07~09 月度明细或门店派单记录。"
    },
    {
      "no": "Q-08",
      "question": "美团代扣三项 167,373.14 是否已从收入中扣除，如何避免重复计入？",
      "why": "外卖费用→员工餐费、到店餐费→业务招待费、打车→总部管理费，目前未计入 A/B。",
      "risk": "若已从收入扣除又计入成本，会重复扣减。",
      "default": "未计入 A/B，待明细和对账后处理。",
      "needed": "美团充值/代扣明细、对应会计科目、是否已在收入侧抵减。"
    }
  ],
  "notes": [
    "收入 4,272,805.36 = 富愈 2,619,024.20 + 世纪汇 1,641,861.88 + 账户级美团 11,919.28。",
    "两店直接成本 4,128,429.17，直接贡献 132,456.91；管理费 677,480.89 是内部交易，集团层抵销。",
    "A 总部费用 904,206.14，含全部折旧 209,675.28；B 777,051.12，剔除装修 86,657.80 + 软件 40,497.22，保留设备/其他 82,520.26。B 不是现金口径。",
    "开办费：世纪汇 108,185.08 + 云阶 57,635.25 = 165,820.33，单列进入集团经营贡献。",
    "集团经营贡献 A -925,650.28 / B -798,495.26；待确认成本 5,991.93 未计入，若计入 A -931,642.21 / B -804,487.19。",
    "2025Q3 劳务 181,773.41 仅有平台发票合计，按富愈 7-9 月收入比例分月归集；2025Q3 其他公共支出 59,125.92 按月均摊。",
    "美团技术费按集团美团收入×6% 计提 167,374.06，实际账单 166,222.64，差 1,151.42 待轧差。",
    "本看板是管理口径，不替代金蝶法定账；不用于申报、缴款、关账。缺失数据不按 0，统一列为待确认。"
  ],
  "help": {
    "overview": {
      "title": "两种视角与总口径",
      "body": [
        "本驾驶舱是管理口径，不是金蝶法定账；收入为轻疗系统确认收入（含美团），含税。",
        "视角 A（含折旧摊销）：把装修、软件、设备等长期投入按 36 个月直线摊销后全部计入；集团经营贡献 -925,650.28。",
        "视角 B（剔除装修和软件摊销）：只剔除装修摊销 86,657.80 和软件摊销 40,497.22，保留设备/软装等其他折旧 82,520.26；集团经营贡献 -798,495.26。",
        "待确认成本 5,991.93 未计入主口径；若计入，A 为 -931,642.21、B 为 -804,487.19。",
        "世纪汇 2026-01 开业：2025-07～12 直接人工 42,358.04、租金物业 65,827.04 单列开办费 108,185.08；开业前宿舍/餐费/团建归富愈。云阶房租 57,635.25 单列。"
      ]
    },
    "revenue": {
      "title": "集团确认收入",
      "body": [
        "来源：轻疗系统确认收入（含美团渠道），不是银行流水；含税金额。",
        "集团确认收入 = 富愈 2,619,024.20 + 世纪福愈 1,641,861.88 + 未分摊美团账户级收入 11,919.28 = 4,272,805.36。",
        "世纪汇 2025 年开办期无收入；云阶暂无收入，未来收入直接进云阶列，不并回总部。",
        "未打标门店的美团收入 11,919.28 保留在“未分摊”，不硬分到门店，也不收管理费。",
        "预售/卡券按轻疗系统实际核销确认；不按收款时点确认。"
      ]
    },
    "storeDirect": {
      "title": "两店经营期直接贡献（不含管理费）",
      "body": [
        "口径：两店确认收入 − 两店经营期直接成本；不含总部费用、折旧摊销、世纪汇开办费、云阶房租和未分摊收入。",
        "直接成本包括：疗愈师人工、房租物业、宿舍、员工餐费、洗涤、耗材、美团推广、美团技术服务费、团建福利。",
        "结果：富愈 -41,974.04 + 世纪福愈 174,430.95 = +132,456.91，贡献率 3.11%。",
        "世纪汇 2025 年开办期人工/租金不在本口径；已单列开办费 108,185.08。"
      ]
    },
    "storeAfter": {
      "title": "两店管理费后贡献",
      "body": [
        "在经营期直接贡献基础上，再扣 S-16 内部管理费：门店含税收入 ×15% 净额，再加 6% 增值税。",
        "富愈 -416,424.84、世纪福愈 -261,056.05，合计 -677,480.89；门店计成本、总部计收入、集团抵销。",
        "管理费后两店合计 -545,023.98：富愈 -458,398.88、世纪福愈 -86,625.10；这是总部向门店收费后的门店结果，不是集团新增亏损。",
        "管理费目前缺合同、定价依据、服务证据、发票四件套，先按内部管理口径列示。"
      ]
    },
    "openingCost": {
      "title": "开办费：世纪汇 + 云阶",
      "body": [
        "世纪汇开办费 108,185.08：2025-10～12 筹备人员 42,358.04 + 2025-11 租金 55,269.54 + 2025-12 服务费 10,557.50。",
        "世纪汇 2026-01 开业；2025 年直接发生的人工/租金物业不进 2026 年经营损益，单列开办费；集团合计仍包含。",
        "云阶开办费 57,635.25：传希房租 2026-08 起租；新店未开业、无收入，单列。未投用设备 11,605 是资产，不在本表。",
        "开办费不是“消失的成本”；它只是从门店经营损益里拿出来单列，便于看开业前投入和经营期回报。"
      ]
    },
    "hqNet": {
      "title": "总部净贡献",
      "body": [
        "口径：管理费收入 − 总部费用；待确认成本 5,991.93 未计入。",
        "视角 A：677,480.89 − 904,206.14 = -226,725.25。",
        "视角 B：677,480.89 − 777,051.12 = -99,570.23。",
        "总部费用包括管理岗人工 240,000、其他公共支出 452,448.86、折旧摊销 209,675.28（A）/ 82,520.26（B）、仓储房租 2,082；当前不摊门店。"
      ]
    },
    "groupContribution": {
      "title": "集团经营贡献",
      "body": [
        "口径：集团确认收入 − 全部成本费用；管理费在集团层已抵销，不重复计算。",
        "视角 A：4,272,805.36 − 5,198,455.64 = -925,650.28，整体亏损。",
        "视角 B：4,272,805.36 − 5,071,300.62 = -798,495.26，剔除装修/软件摊销后仍亏损。",
        "桥：两店经营期直接贡献 132,456.91 − 世纪汇开办 108,185.08 − 云阶开办 57,635.25 − 总部费用 904,206.14 + 未分摊美团 11,919.28 = -925,650.28。"
      ]
    },
    "trend": {
      "title": "月度收入、门店贡献与开办费",
      "body": [
        "柱为两店确认收入（富愈 + 世纪汇），线为两店合计直接贡献与管理费后贡献，金色线为当月开办费（世纪汇 + 云阶，负数）。",
        "门店线是经营期口径，不含总部费用、折旧摊销、开办费和未分摊收入；A/B 切换不改变本图。",
        "2025-07～09 劳务系统月度明细缺失，仅按平台发票合计 181,773.41 暂按富愈归集，早期单月波动大。",
        "房租、美团推广、餐费等付款不均，单月波动大，累计看总表。"
      ]
    },
    "groupBridge": {
      "title": "集团经营贡献桥",
      "body": [
        "从两店经营期直接贡献出发，逐项减去世纪汇开办费、云阶开办费、总部费用，再加未分摊美团收入，得到集团经营贡献。",
        "视角 A：132,456.91 − 108,185.08 − 57,635.25 − 904,206.14 + 11,919.28 = -925,650.28。",
        "视角 B：总部费用改为 777,051.12（剔除装修/软件摊销 127,155.02），集团 = -798,495.26。",
        "总部费用和两家新店的先期投入是集团亏损主因；两店经营期直接贡献已转正。"
      ]
    },
    "storeBridge": {
      "title": "单店经营期贡献桥",
      "body": [
        "分别看富愈、世纪汇经营期：收入 → 减直接成本 → 减 S-16 管理费 → 管理费后贡献。",
        "富愈：收入 2,619,024.20 − 直接成本 2,660,998.24 = -41,974.04；再减管理费 416,424.84 = -458,398.88。",
        "世纪福愈：收入 1,641,861.88 − 直接成本 1,467,430.93 = +174,430.95；再减管理费 261,056.05 = -86,625.10。",
        "世纪汇 2025 年开办费 108,185.08 不在本桥，已单列；管理费是内部交易，集团层抵销。"
      ]
    },
    "cost": {
      "title": "成本费用构成",
      "body": [
        "按管理口径归集，含税；合计等于集团全部成本费用。",
        "视角 A 合计 5,198,455.64：疗愈师人工、房租物业（经营期）、世纪汇开办费、云阶开办费、美团推广、总部费用（含折旧 209,675.28）、耗材、美团技术服务费、餐费、宿舍、洗涤、团建。",
        "视角 B 合计 5,071,300.62：总部费用剔除装修/软件摊销 127,155.02，保留设备/其他折旧 82,520.26。",
        "房租物业已扣除集团仓储 2,082，避免与总部费用重复；世纪汇开办费和云阶开办费单列，不再混在经营房租里。"
      ]
    },
    "managementFee": {
      "title": "内部管理费桥",
      "body": [
        "S-16：门店含税收入 ×15% 净额，再加 6% 增值税；门店计成本、总部计收入、集团抵销。",
        "富愈 -416,424.84、世纪福愈 -261,056.05，合计 -677,480.89；总部管理费收入 +677,480.89；集团抵销 0。",
        "管理费不是集团外部收入或成本，不改变集团经营贡献；它改变的是门店与总部之间的利润分布。",
        "C-13 内部划拨 1,920,210 是资金归集/代付，不是管理费，不进入本表成本。"
      ]
    },
    "heat": {
      "title": "门店 × 月贡献热力图",
      "body": [
        "每格为某店某月的贡献；可切换“含管理费 / 不含管理费”。",
        "不含管理费看门店自身经营；含管理费看总部收费后的门店结果。",
        "A/B 视角不改变本图，因为折旧摊销全部在总部、不摊门店；世纪汇开办费、云阶房租也不在本图。",
        "颜色按全期统一刻度，红为亏损、绿为盈利；空白数字表示绝对值小于 1 万元。"
      ]
    },
    "table": {
      "title": "月度单店损益 / 开办费",
      "body": [
        "列：确认收入、直接成本、直接贡献、管理费、管理费后贡献、后贡献率。",
        "可按两店合计 / 富愈 / 世纪汇 / 开办费切换；开办费页签把世纪汇开办期人工、租金和云阶房租按月列出。",
        "管理费按当月门店收入 ×15% 净额再加 6% 增值税；零管理费月份显示“—”。",
        "A/B 视角不改变本表；本表是门店/开办费口径。"
      ]
    },
    "caveats": {
      "title": "口径边界与待确认",
      "body": [
        "这些不是脚注，是会改变结论的变量；对外引用前逐条确认。",
        "待确认成本 5,991.93 未计入主口径；若计入，A 为 -931,642.21、B 为 -804,487.19。",
        "世纪汇 2025 年租金/服务费含可能预付 2026 年 1-2 月的部分；严格按租赁期间需合同/房东账单，当前总额不变。",
        "云阶房租 57,635.25 列当期开办成本；若资本化/递延，当期亏损减少、开业后折旧增加。",
        "金蝶 7 本账簿仍未结束初始化、当前期间 0 凭证；本表不是法定账。"
      ]
    }
  },
  "caveats": [
    {
      "tag": "未计入",
      "title": "待确认成本 5,991.93 未进主口径",
      "body": "C-07 3,813.31 + C-21 2,178.62；未归类前不硬摊门店。若计入，A 集团 -931,642.21、B -804,487.19。"
    },
    {
      "tag": "开办期",
      "title": "世纪汇开办费 108,185.08",
      "body": "2025-10～12 人工 42,358.04 + 租金物业 65,827.04；2026-01 开业后经营期成本从 0 起算。2025 年租金可能含 2026 年预付，严格按期间需合同拆分，总额不变。"
    },
    {
      "tag": "单列",
      "title": "云阶房租 57,635.25",
      "body": "传希房租 2026-08 起租；新店未开业、无收入，单列开办期成本。若改为资本化/递延，当期亏损减少，开业后增加折旧。"
    },
    {
      "tag": "合同口径",
      "title": "租金 = max(保底, 含税收入×12%) + 固定物业",
      "body": "来福士保底 23,609.6、物业 8,484.7；世纪汇保底 14,311.04、物业 10,915.6；实付差异含水电/一次性/预付，见工作簿 07 表。"
    },
    {
      "tag": "视角",
      "title": "A/B 差异 127,155.02",
      "body": "A 含全部折旧摊销 209,675.28；B 只剔除装修摊销 86,657.80 + 软件摊销 40,497.22，保留设备/其他折旧 82,520.26。B 不是现金口径。"
    },
    {
      "tag": "未分摊",
      "title": "美团账户级收入 11,919.28",
      "body": "未打标门店，保留账户级，不硬分门店；管理费不按此收费，门店收入合计与集团差此数。"
    },
    {
      "tag": "口径",
      "title": "2025Q3 劳务 181,773.41",
      "body": "仅有平台发票合计，系统月度明细缺失；暂按富愈 7–9 月收入比例归集，未来拆店只影响两店之间。"
    },
    {
      "tag": "计提",
      "title": "美团技术费 167,374.06",
      "body": "按集团美团收入 ×6% 计提后按门店收入比例分摊；等实际账单出来再做轧差。"
    },
    {
      "tag": "内部",
      "title": "管理费 677,480.89 尚未四件套",
      "body": "S-16 口径为门店含税收入 ×15% 净额再加 6% 增值税；目前缺合同、定价依据、服务证据、发票，先按内部管理口径列示。"
    },
    {
      "tag": "资金",
      "title": "内部划拨 1,920,210 不进成本",
      "body": "C-13 是资金归集/代付，不是费用，也不是欠款；本表只把 677,480.89 管理费作为内部交易。"
    },
    {
      "tag": "平台",
      "title": "美团代扣三项（总数 167,373.14）",
      "body": "外卖费用→员工餐费、到店餐费→业务招待费、打车费用→总部管理费用；总数按对美团单独充值口径 167,373.14（2025-07～2026-10，绍兴美团 156,050 + 汉海 11,323.14），明细待分，未计入 A/B；到账后核对是否已从收入扣除，避免重复。"
    },
    {
      "tag": "边界",
      "title": "不是金蝶法定账",
      "body": "金蝶 7 本账簿仍未结束初始化、当前期间 0 凭证；本表是管理口径，法定凭证后续通过金蝶生成。"
    }
  ],
  "sources": [
    "轻疗_单店管理损益_202507-202610_v3.xlsx（01/02/03/06/07 表）",
    "Full愈_收入清洗_202507-202610_v1.xlsx",
    "Full愈_成本管理口径_202507-202610_v3.1_20261206.xlsx",
    "轻疗_劳务服务费_202510-202610_v1.xlsx",
    "FY_美团收益_202507-202610_v1.xlsx"
  ],
  "summary": {
    "revenue": {
      "FU": 2619024.2,
      "SJ": 1641861.88,
      "stores": 4260886.08,
      "sjOpening": 0.0,
      "yj": 0.0,
      "hq": 0.0,
      "unallocated": 11919.28,
      "group": 4272805.36
    },
    "directCost": {
      "FU": 2660998.24,
      "SJ": 1467430.93,
      "stores": 4128429.17,
      "sjOpening": 108185.08,
      "yj": 57635.25,
      "hq": 0.0,
      "unallocated": 0.0,
      "group": 4294249.5
    },
    "hqCost": {
      "FU": 0.0,
      "SJ": 0.0,
      "stores": 0.0,
      "sjOpening": 0.0,
      "yj": 0.0,
      "hq": 904206.14,
      "unallocated": 0.0,
      "group": 904206.14
    },
    "managementFee": {
      "FU": -416424.84,
      "SJ": -261056.05,
      "stores": -677480.89,
      "sjOpening": 0.0,
      "yj": 0.0,
      "hq": 677480.89,
      "unallocated": 0.0,
      "group": 0.0
    },
    "contributionBefore": {
      "FU": -41974.04,
      "SJ": 174430.95,
      "stores": 132456.91,
      "sjOpening": -108185.08,
      "yj": -57635.25,
      "hq": -904206.14,
      "unallocated": 11919.28,
      "group": -925650.28
    },
    "contributionAfter": {
      "FU": -458398.88,
      "SJ": -86625.1,
      "stores": -545023.98,
      "sjOpening": -108185.08,
      "yj": -57635.25,
      "hq": -226725.25,
      "unallocated": 11919.28,
      "group": -925650.28
    },
    "opening": {
      "sjLabor": 42358.04,
      "sjRent": 65827.04,
      "sjTotal": 108185.08,
      "yjRent": 57635.25,
      "yjTotal": 57635.25,
      "total": 165820.33
    },
    "costTotal": 5198455.64,
    "costTotalB": 5071300.62,
    "costStructure": [
      {
        "name": "疗愈师人工",
        "value": 1657552.71,
        "kind": "门店"
      },
      {
        "name": "房租物业（经营期）",
        "value": 870239.15,
        "kind": "门店"
      },
      {
        "name": "世纪汇开办费",
        "value": 108185.08,
        "kind": "开办",
        "note": "人工 42,358.04 + 租金物业 65,827.04；不进经营损益"
      },
      {
        "name": "云阶开办费",
        "value": 57635.25,
        "kind": "开办",
        "note": "传希房租 57,635.25；新店未开业，无收入"
      },
      {
        "name": "美团推广",
        "value": 886208.42,
        "kind": "门店"
      },
      {
        "name": "总部费用",
        "value": 904206.14,
        "kind": "总部"
      },
      {
        "name": "耗材",
        "value": 228834.63,
        "kind": "门店"
      },
      {
        "name": "美团技术服务费",
        "value": 167374.06,
        "kind": "门店"
      },
      {
        "name": "员工餐费",
        "value": 145135.98,
        "kind": "门店"
      },
      {
        "name": "宿舍费",
        "value": 120000.0,
        "kind": "门店"
      },
      {
        "name": "洗涤费",
        "value": 36000.0,
        "kind": "门店"
      },
      {
        "name": "团建福利",
        "value": 17084.22,
        "kind": "门店"
      }
    ],
    "costStructureB": [
      {
        "name": "疗愈师人工",
        "value": 1657552.71,
        "kind": "门店"
      },
      {
        "name": "房租物业（经营期）",
        "value": 870239.15,
        "kind": "门店"
      },
      {
        "name": "世纪汇开办费",
        "value": 108185.08,
        "kind": "开办",
        "note": "人工 42,358.04 + 租金物业 65,827.04；不进经营损益"
      },
      {
        "name": "云阶开办费",
        "value": 57635.25,
        "kind": "开办",
        "note": "传希房租 57,635.25；新店未开业，无收入"
      },
      {
        "name": "美团推广",
        "value": 886208.42,
        "kind": "门店"
      },
      {
        "name": "总部费用",
        "value": 777051.12,
        "kind": "总部",
        "note": "已剔除装修/软件摊销 127,155.02"
      },
      {
        "name": "耗材",
        "value": 228834.63,
        "kind": "门店"
      },
      {
        "name": "美团技术服务费",
        "value": 167374.06,
        "kind": "门店"
      },
      {
        "name": "员工餐费",
        "value": 145135.98,
        "kind": "门店"
      },
      {
        "name": "宿舍费",
        "value": 120000.0,
        "kind": "门店"
      },
      {
        "name": "洗涤费",
        "value": 36000.0,
        "kind": "门店"
      },
      {
        "name": "团建福利",
        "value": 17084.22,
        "kind": "门店"
      }
    ],
    "hqBreakdown": [
      {
        "name": "管理岗人工",
        "value": 240000.0,
        "note": "Fiona 8,000 工资 + 7,000 泰柏服务费；社保个税在内"
      },
      {
        "name": "其他公共支出",
        "value": 452448.86,
        "note": "服务/IT/物流/小额归集/招聘/营销/smsh/曾师兄/游沐/办公/保险等"
      },
      {
        "name": "折旧摊销",
        "value": 209675.28,
        "note": "资本性支出 1,178,046.46 按 36 个月直线；装修 86,657.80 + 软件 40,497.22 + 设备/其他 82,520.26"
      },
      {
        "name": "仓储房租",
        "value": 2082.0,
        "note": "道冲仓储，总部自用，不摊门店"
      }
    ],
    "hqBreakdownB": [
      {
        "name": "管理岗人工",
        "value": 240000.0,
        "note": "Fiona 8,000 工资 + 7,000 泰柏服务费；社保个税在内"
      },
      {
        "name": "其他公共支出",
        "value": 452448.86,
        "note": "服务/IT/物流/小额归集/招聘/营销/smsh/曾师兄/游沐/办公/保险等"
      },
      {
        "name": "折旧摊销（仅设备/其他）",
        "value": 82520.26,
        "note": "已剔除装修摊销 86,657.80 与软件摊销 40,497.22；保留设备/软装等其他折旧 82,520.26"
      },
      {
        "name": "仓储房租",
        "value": 2082.0,
        "note": "道冲仓储，总部自用，不摊门店"
      }
    ],
    "groupBridge": [
      {
        "name": "两店经营期直接贡献",
        "delta": 132456.91,
        "kind": "start",
        "note": "富愈 -41,974.04 + 世纪福愈 174,430.95；不含开办费、总部、未分摊"
      },
      {
        "name": "世纪汇开办费",
        "delta": -108185.08,
        "kind": "neg",
        "note": "2025-07～12 人工 42,358.04 + 租金物业 65,827.04；不进经营损益"
      },
      {
        "name": "云阶开办费",
        "delta": -57635.25,
        "kind": "neg",
        "note": "传希房租 57,635.25；新店未开业，无收入"
      },
      {
        "name": "总部费用",
        "delta": -904206.14,
        "kind": "neg",
        "note": "管理岗 240,000 + 其他公共 452,448.86 + 折旧 209,675.28 + 仓储 2,082"
      },
      {
        "name": "未分摊美团收入",
        "delta": 11919.28,
        "kind": "pos",
        "note": "账户级 11,919.28，不硬分到门店"
      },
      {
        "name": "集团经营贡献",
        "delta": -925650.28,
        "kind": "total",
        "note": "4,272,805.36 − 5,198,455.64"
      }
    ],
    "groupBridgeB": [
      {
        "name": "两店经营期直接贡献",
        "delta": 132456.91,
        "kind": "start",
        "note": "富愈 -41,974.04 + 世纪福愈 174,430.95；不含开办费、总部、未分摊"
      },
      {
        "name": "世纪汇开办费",
        "delta": -108185.08,
        "kind": "neg",
        "note": "2025-07～12 人工 42,358.04 + 租金物业 65,827.04；不进经营损益"
      },
      {
        "name": "云阶开办费",
        "delta": -57635.25,
        "kind": "neg",
        "note": "传希房租 57,635.25；新店未开业，无收入"
      },
      {
        "name": "总部费用",
        "delta": -777051.12,
        "kind": "neg",
        "note": "管理岗 240,000 + 其他公共 452,448.86 + 设备/其他折旧 82,520.26 + 仓储 2,082；已剔除装修/软件摊销 127,155.02"
      },
      {
        "name": "未分摊美团收入",
        "delta": 11919.28,
        "kind": "pos",
        "note": "账户级 11,919.28，不硬分到门店"
      },
      {
        "name": "集团经营贡献",
        "delta": -798495.26,
        "kind": "total",
        "note": "4,272,805.36 − 5,071,300.62（已剔除装修/软件摊销 127,155.02）"
      }
    ],
    "managementBridge": [
      {
        "name": "富愈管理费",
        "value": 416424.84,
        "side": "门店成本"
      },
      {
        "name": "世纪福愈管理费",
        "value": 261056.05,
        "side": "门店成本"
      },
      {
        "name": "门店合计",
        "value": 677480.89,
        "side": "门店成本"
      },
      {
        "name": "总部管理费收入",
        "value": 677480.89,
        "side": "总部收入"
      },
      {
        "name": "集团抵销",
        "value": 0.0,
        "side": "合并"
      }
    ],
    "pendingCost": 5991.93,
    "pendingIncluded": false,
    "depreciation": {
      "total": 209675.28,
      "renovation": 86657.8,
      "software": 40497.22,
      "equipmentOther": 82520.26,
      "excludedB": 127155.02
    }
  },
  "views": {
    "A": {
      "key": "A",
      "label": "含折旧摊销",
      "short": "全成本",
      "note": "含装修、软件、设备等长期投入的 36 个月折旧摊销；回答整体赚亏。",
      "costTotal": 5198455.64,
      "hqCost": 904206.14,
      "hqNet": -226725.25,
      "groupContribution": -925650.28,
      "depreciation": {
        "total": 209675.28,
        "renovation": 86657.8,
        "software": 40497.22,
        "equipmentOther": 82520.26,
        "excluded": 0
      },
      "pendingCost": 0.0,
      "pendingIncluded": false,
      "pendingImpact": -931642.21,
      "costStructure": [
        {
          "name": "疗愈师人工",
          "value": 1657552.71,
          "kind": "门店"
        },
        {
          "name": "房租物业（经营期）",
          "value": 870239.15,
          "kind": "门店"
        },
        {
          "name": "世纪汇开办费",
          "value": 108185.08,
          "kind": "开办",
          "note": "人工 42,358.04 + 租金物业 65,827.04；不进经营损益"
        },
        {
          "name": "云阶开办费",
          "value": 57635.25,
          "kind": "开办",
          "note": "传希房租 57,635.25；新店未开业，无收入"
        },
        {
          "name": "美团推广",
          "value": 886208.42,
          "kind": "门店"
        },
        {
          "name": "总部费用",
          "value": 904206.14,
          "kind": "总部"
        },
        {
          "name": "耗材",
          "value": 228834.63,
          "kind": "门店"
        },
        {
          "name": "美团技术服务费",
          "value": 167374.06,
          "kind": "门店"
        },
        {
          "name": "员工餐费",
          "value": 145135.98,
          "kind": "门店"
        },
        {
          "name": "宿舍费",
          "value": 120000.0,
          "kind": "门店"
        },
        {
          "name": "洗涤费",
          "value": 36000.0,
          "kind": "门店"
        },
        {
          "name": "团建福利",
          "value": 17084.22,
          "kind": "门店"
        }
      ],
      "hqBreakdown": [
        {
          "name": "管理岗人工",
          "value": 240000.0,
          "note": "Fiona 8,000 工资 + 7,000 泰柏服务费；社保个税在内"
        },
        {
          "name": "其他公共支出",
          "value": 452448.86,
          "note": "服务/IT/物流/小额归集/招聘/营销/smsh/曾师兄/游沐/办公/保险等"
        },
        {
          "name": "折旧摊销",
          "value": 209675.28,
          "note": "资本性支出 1,178,046.46 按 36 个月直线；装修 86,657.80 + 软件 40,497.22 + 设备/其他 82,520.26"
        },
        {
          "name": "仓储房租",
          "value": 2082.0,
          "note": "道冲仓储，总部自用，不摊门店"
        }
      ],
      "groupBridge": [
        {
          "name": "两店经营期直接贡献",
          "delta": 132456.91,
          "kind": "start",
          "note": "富愈 -41,974.04 + 世纪福愈 174,430.95；不含开办费、总部、未分摊"
        },
        {
          "name": "世纪汇开办费",
          "delta": -108185.08,
          "kind": "neg",
          "note": "2025-07～12 人工 42,358.04 + 租金物业 65,827.04；不进经营损益"
        },
        {
          "name": "云阶开办费",
          "delta": -57635.25,
          "kind": "neg",
          "note": "传希房租 57,635.25；新店未开业，无收入"
        },
        {
          "name": "总部费用",
          "delta": -904206.14,
          "kind": "neg",
          "note": "管理岗 240,000 + 其他公共 452,448.86 + 折旧 209,675.28 + 仓储 2,082"
        },
        {
          "name": "未分摊美团收入",
          "delta": 11919.28,
          "kind": "pos",
          "note": "账户级 11,919.28，不硬分到门店"
        },
        {
          "name": "集团经营贡献",
          "delta": -925650.28,
          "kind": "total",
          "note": "4,272,805.36 − 5,198,455.64"
        }
      ]
    },
    "B": {
      "key": "B",
      "label": "剔除装修/软件摊销",
      "short": "日常经营",
      "note": "剔除装修摊销与软件摊销，保留设备等其他折旧；看日常经营能否覆盖日常成本。",
      "costTotal": 5071300.62,
      "hqCost": 777051.12,
      "hqNet": -99570.23,
      "groupContribution": -798495.26,
      "depreciation": {
        "total": 82520.26,
        "renovation": 0,
        "software": 0,
        "equipmentOther": 82520.26,
        "excluded": 127155.02
      },
      "pendingCost": 0.0,
      "pendingIncluded": false,
      "pendingImpact": -804487.19,
      "costStructure": [
        {
          "name": "疗愈师人工",
          "value": 1657552.71,
          "kind": "门店"
        },
        {
          "name": "房租物业（经营期）",
          "value": 870239.15,
          "kind": "门店"
        },
        {
          "name": "世纪汇开办费",
          "value": 108185.08,
          "kind": "开办",
          "note": "人工 42,358.04 + 租金物业 65,827.04；不进经营损益"
        },
        {
          "name": "云阶开办费",
          "value": 57635.25,
          "kind": "开办",
          "note": "传希房租 57,635.25；新店未开业，无收入"
        },
        {
          "name": "美团推广",
          "value": 886208.42,
          "kind": "门店"
        },
        {
          "name": "总部费用",
          "value": 777051.12,
          "kind": "总部",
          "note": "已剔除装修/软件摊销 127,155.02"
        },
        {
          "name": "耗材",
          "value": 228834.63,
          "kind": "门店"
        },
        {
          "name": "美团技术服务费",
          "value": 167374.06,
          "kind": "门店"
        },
        {
          "name": "员工餐费",
          "value": 145135.98,
          "kind": "门店"
        },
        {
          "name": "宿舍费",
          "value": 120000.0,
          "kind": "门店"
        },
        {
          "name": "洗涤费",
          "value": 36000.0,
          "kind": "门店"
        },
        {
          "name": "团建福利",
          "value": 17084.22,
          "kind": "门店"
        }
      ],
      "hqBreakdown": [
        {
          "name": "管理岗人工",
          "value": 240000.0,
          "note": "Fiona 8,000 工资 + 7,000 泰柏服务费；社保个税在内"
        },
        {
          "name": "其他公共支出",
          "value": 452448.86,
          "note": "服务/IT/物流/小额归集/招聘/营销/smsh/曾师兄/游沐/办公/保险等"
        },
        {
          "name": "折旧摊销（仅设备/其他）",
          "value": 82520.26,
          "note": "已剔除装修摊销 86,657.80 与软件摊销 40,497.22；保留设备/软装等其他折旧 82,520.26"
        },
        {
          "name": "仓储房租",
          "value": 2082.0,
          "note": "道冲仓储，总部自用，不摊门店"
        }
      ],
      "groupBridge": [
        {
          "name": "两店经营期直接贡献",
          "delta": 132456.91,
          "kind": "start",
          "note": "富愈 -41,974.04 + 世纪福愈 174,430.95；不含开办费、总部、未分摊"
        },
        {
          "name": "世纪汇开办费",
          "delta": -108185.08,
          "kind": "neg",
          "note": "2025-07～12 人工 42,358.04 + 租金物业 65,827.04；不进经营损益"
        },
        {
          "name": "云阶开办费",
          "delta": -57635.25,
          "kind": "neg",
          "note": "传希房租 57,635.25；新店未开业，无收入"
        },
        {
          "name": "总部费用",
          "delta": -777051.12,
          "kind": "neg",
          "note": "管理岗 240,000 + 其他公共 452,448.86 + 设备/其他折旧 82,520.26 + 仓储 2,082；已剔除装修/软件摊销 127,155.02"
        },
        {
          "name": "未分摊美团收入",
          "delta": 11919.28,
          "kind": "pos",
          "note": "账户级 11,919.28，不硬分到门店"
        },
        {
          "name": "集团经营贡献",
          "delta": -798495.26,
          "kind": "total",
          "note": "4,272,805.36 − 5,071,300.62（已剔除装修/软件摊销 127,155.02）"
        }
      ]
    }
  },
  "opening": {
    "sjLabor": 42358.04,
    "sjRent": 65827.04,
    "sjTotal": 108185.08,
    "yjRent": 57635.25,
    "yjTotal": 57635.25,
    "total": 165820.33
  }
}
