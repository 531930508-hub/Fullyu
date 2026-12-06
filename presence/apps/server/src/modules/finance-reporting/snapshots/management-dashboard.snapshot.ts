// 管理口径快照 · 2025-07—2026-10（收入清洗 v1.1 + 成本管理口径 v2.2 + 劳务服务费 v1）
// 由财务工作区 build_real_data.py 生成；仅经鉴权接口下发，不进入前端静态资源。
export const MANAGEMENT_DASHBOARD_SNAPSHOT: Record<string, unknown> = {
  "meta": {
    "title": "轻疗门店与总部管理损益",
    "period": "2025-07 至 2026-10",
    "periodLabel": "16个月 · 2025Q3合并",
    "currency": "人民币元",
    "asOf": "2026-12-06",
    "status": "管理口径 v2.2 · 未入账 · 待确认",
    "source": "收入清洗 v1.1 + 成本管理口径 v2.2 + 劳务服务费 v1",
    "basis": "收入按 R-09 确认收入；成本按成本管理口径 v2.2；2025Q3 劳务未拆门店；账户级推广按门店收入占比分摊；总部/宿舍房租与总部管理费不摊门店。"
  },
  "months": [
    "2025Q3",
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
      "name": "来福士店",
      "full": "上海富愈（来福士）",
      "short": "来福士"
    },
    "SJ": {
      "name": "世纪汇店",
      "full": "上海世纪福愈（世纪汇）",
      "short": "世纪汇"
    }
  },
  "storeMonth": {
    "FU": {
      "2025Q3": {
        "revenue": {
          "orders": 209,
          "wx": 14342.85,
          "qr": 27100.99,
          "cash": 1057,
          "directGross": 47361.130000000005,
          "refund": 4860.29,
          "directNet": 42500.84,
          "couponPrepaid": 78942.68000000001,
          "couponGift": 999.96,
          "couponMarketing": 0,
          "coupon": 79942.64,
          "couponCount": 2372,
          "meituan": 190273.59,
          "total": 312717.07
        },
        "refundChannels": {
          "wx": 3536.28,
          "qr": 269.01,
          "cash": 1055
        },
        "meituan": {
          "gross": 285977.01,
          "commission": 11249.3,
          "marketing": -95703.42,
          "rebate": 0,
          "promo": 0,
          "settle": 179024.29,
          "revenue": 190273.59
        },
        "platform": {
          "commission": 11249.3,
          "promo": 33000,
          "total": 44249.3
        },
        "directCosts": {
          "labor": 0,
          "rent": 26000,
          "meal": 10715.75,
          "laundry": 3000,
          "consumables": 1880.1,
          "other": 0,
          "total": 41595.85
        },
        "allocCosts": {
          "labor": 181773.41,
          "rent": 0,
          "meal": 15125.35,
          "laundry": 0,
          "consumables": 32305.31,
          "promo": 33000,
          "total": 262204.07
        },
        "costs": {
          "labor": 181773.41,
          "rent": 26000,
          "meal": 25841.1,
          "laundry": 3000,
          "consumables": 34185.41,
          "other": 0,
          "total": 270799.92
        },
        "contribution": -2332.15,
        "directContribution": 259871.92,
        "margin": -0.0074576997028016415,
        "directMargin": 0.8310129024936183,
        "memo": {
          "revenueShare": 1,
          "allocTotal": 262204.07,
          "directTotal": 41595.85,
          "centralPool": 262204.07,
          "commissionRate": 0.03933637882289908
        }
      },
      "2025-10": {
        "revenue": {
          "orders": 97,
          "wx": 2652.62,
          "qr": 9721,
          "cash": 0,
          "directGross": 13929.26,
          "refund": 1555.64,
          "directNet": 12373.62,
          "couponPrepaid": 27662.95,
          "couponGift": 999.96,
          "couponMarketing": 0,
          "coupon": 28662.91,
          "couponCount": 684,
          "meituan": 93621.51,
          "total": 134658.04
        },
        "refundChannels": {
          "wx": 827.64,
          "qr": 0,
          "cash": 728
        },
        "meituan": {
          "gross": 136031.66,
          "commission": 5614.7,
          "marketing": -42410.15,
          "rebate": 0,
          "promo": 0,
          "settle": 88006.81,
          "revenue": 93621.51
        },
        "platform": {
          "commission": 5614.7,
          "promo": 22000,
          "total": 27614.7
        },
        "directCosts": {
          "labor": 37095.42,
          "rent": 5200,
          "meal": 9892.15,
          "laundry": 1500,
          "consumables": 2303.7,
          "other": 0,
          "total": 55991.27
        },
        "allocCosts": {
          "labor": 0,
          "rent": 0,
          "meal": 0,
          "laundry": 0,
          "consumables": 12865.26,
          "promo": 22000,
          "total": 34865.26
        },
        "costs": {
          "labor": 37095.42,
          "rent": 5200,
          "meal": 9892.15,
          "laundry": 1500,
          "consumables": 15168.96,
          "other": 0,
          "total": 68856.53
        },
        "contribution": 38186.81,
        "directContribution": 73052.07,
        "margin": 0.28358358698819613,
        "directMargin": 0.5425006186039839,
        "memo": {
          "revenueShare": 1,
          "allocTotal": 34865.26,
          "directTotal": 55991.27,
          "centralPool": 34865.26,
          "commissionRate": 0.0412749502579032
        }
      },
      "2025-11": {
        "revenue": {
          "orders": 93,
          "wx": 8479.1,
          "qr": 11041.5,
          "cash": 0,
          "directGross": 19817.6,
          "refund": 297,
          "directNet": 19520.6,
          "couponPrepaid": 23243.81,
          "couponGift": 3221.91,
          "couponMarketing": 111.1,
          "coupon": 26576.82,
          "couponCount": 553,
          "meituan": 103727.58,
          "total": 149825
        },
        "refundChannels": {
          "wx": 297,
          "qr": 0,
          "cash": 0
        },
        "meituan": {
          "gross": 148408.5,
          "commission": 5953.38,
          "marketing": -44680.92,
          "rebate": 0,
          "promo": 0,
          "settle": 97774.2,
          "revenue": 103727.58
        },
        "platform": {
          "commission": 5953.38,
          "promo": 22000,
          "total": 27953.38
        },
        "directCosts": {
          "labor": 49892.49,
          "rent": 0,
          "meal": 1176.6,
          "laundry": 1500,
          "consumables": 1165.7,
          "other": 0,
          "total": 53734.79
        },
        "allocCosts": {
          "labor": 0,
          "rent": 0,
          "meal": 210.1,
          "laundry": 0,
          "consumables": 2756,
          "promo": 22000,
          "total": 24966.1
        },
        "costs": {
          "labor": 49892.49,
          "rent": 0,
          "meal": 1386.7,
          "laundry": 1500,
          "consumables": 3921.7,
          "other": 0,
          "total": 56700.89
        },
        "contribution": 65170.73,
        "directContribution": 90136.83,
        "margin": 0.4349790088436509,
        "directMargin": 0.6016140830969464,
        "memo": {
          "revenueShare": 1,
          "allocTotal": 24966.1,
          "directTotal": 53734.79,
          "centralPool": 24966.1,
          "commissionRate": 0.04011481822132829
        }
      },
      "2025-12": {
        "revenue": {
          "orders": 243,
          "wx": 10299.67,
          "qr": 43214,
          "cash": 0,
          "directGross": 56006.63,
          "refund": 2492.96,
          "directNet": 53513.67,
          "couponPrepaid": 26413.95,
          "couponGift": 166.66,
          "couponMarketing": 111.1,
          "coupon": 26691.71,
          "couponCount": 454,
          "meituan": 125661.94,
          "total": 205867.32
        },
        "refundChannels": {
          "wx": 2159.96,
          "qr": 333,
          "cash": 0
        },
        "meituan": {
          "gross": 169414,
          "commission": 7448.34,
          "marketing": -43752.06,
          "rebate": 0,
          "promo": 0,
          "settle": 118213.6,
          "revenue": 125661.94
        },
        "platform": {
          "commission": 7448.34,
          "promo": 44000,
          "total": 51448.34
        },
        "directCosts": {
          "labor": 63667.67,
          "rent": 0,
          "meal": 3722.4,
          "laundry": 1500,
          "consumables": 546.52,
          "other": 0,
          "total": 69436.59
        },
        "allocCosts": {
          "labor": 0,
          "rent": 0,
          "meal": 1841,
          "laundry": 0,
          "consumables": 13513.85,
          "promo": 44000,
          "total": 59354.85
        },
        "costs": {
          "labor": 63667.67,
          "rent": 0,
          "meal": 5563.4,
          "laundry": 1500,
          "consumables": 14060.37,
          "other": 0,
          "total": 84791.44
        },
        "contribution": 69627.54,
        "directContribution": 128982.39,
        "margin": 0.33821560410851026,
        "directMargin": 0.6265316418361108,
        "memo": {
          "revenueShare": 1,
          "allocTotal": 59354.85,
          "directTotal": 69436.59,
          "centralPool": 59354.85,
          "commissionRate": 0.04396531573541738
        }
      },
      "2026-01": {
        "revenue": {
          "orders": 194,
          "wx": 6779.19,
          "qr": 22175,
          "cash": 0,
          "directGross": 31581.51,
          "refund": 2627.32,
          "directNet": 28954.19,
          "couponPrepaid": 21723.48,
          "couponGift": 583.31,
          "couponMarketing": 222.2,
          "coupon": 22528.99,
          "couponCount": 365,
          "meituan": 137989.44,
          "total": 189472.62
        },
        "refundChannels": {
          "wx": 2627.32,
          "qr": 0,
          "cash": 0
        },
        "meituan": {
          "gross": 166752.34,
          "commission": 8270.8,
          "marketing": -28762.9,
          "rebate": 0,
          "promo": 0,
          "settle": 129718.64,
          "revenue": 137989.44
        },
        "platform": {
          "commission": 8270.8,
          "promo": 33049.28,
          "total": 41320.08
        },
        "directCosts": {
          "labor": 78670.74,
          "rent": 0,
          "meal": 9544.1,
          "laundry": 0,
          "consumables": 1280,
          "other": 0,
          "total": 89494.84
        },
        "allocCosts": {
          "labor": 0,
          "rent": 0,
          "meal": 6889.92,
          "laundry": 0,
          "consumables": 24508.01,
          "promo": 33049.28,
          "total": 64447.21
        },
        "costs": {
          "labor": 78670.74,
          "rent": 0,
          "meal": 16434.02,
          "laundry": 0,
          "consumables": 25788.01,
          "other": 0,
          "total": 120892.77
        },
        "contribution": 27259.77,
        "directContribution": 91706.98,
        "margin": 0.14387181641336885,
        "directMargin": 0.4840117796439401,
        "memo": {
          "revenueShare": 0.708678697368795,
          "allocTotal": 64447.21,
          "directTotal": 89494.84,
          "centralPool": 90939.96,
          "commissionRate": 0.049599303973785314
        }
      },
      "2026-02": {
        "revenue": {
          "orders": 149,
          "wx": 5717.66,
          "qr": 12013.02,
          "cash": 0,
          "directGross": 20023.02,
          "refund": 2292.34,
          "directNet": 17730.68,
          "couponPrepaid": 9852.94,
          "couponGift": 2175.63,
          "couponMarketing": 0,
          "coupon": 12028.57,
          "couponCount": 190,
          "meituan": 109309.2,
          "total": 139068.45
        },
        "refundChannels": {
          "wx": 2221.56,
          "qr": 70.78,
          "cash": 0
        },
        "meituan": {
          "gross": 127522,
          "commission": 6546,
          "marketing": -18212.8,
          "rebate": 0,
          "promo": 0,
          "settle": 102763.2,
          "revenue": 109309.2
        },
        "platform": {
          "commission": 6546,
          "promo": 20888.39,
          "total": 27434.39
        },
        "directCosts": {
          "labor": 47859.95,
          "rent": 0,
          "meal": 9168,
          "laundry": 3000,
          "consumables": 175,
          "other": 0,
          "total": 60202.95
        },
        "allocCosts": {
          "labor": 0,
          "rent": 0,
          "meal": 253.51,
          "laundry": 0,
          "consumables": 8041.82,
          "promo": 20888.39,
          "total": 29183.72
        },
        "costs": {
          "labor": 47859.95,
          "rent": 0,
          "meal": 9421.51,
          "laundry": 3000,
          "consumables": 8216.82,
          "other": 0,
          "total": 68498.28
        },
        "contribution": 43135.78,
        "directContribution": 72319.5,
        "margin": 0.3101766072750505,
        "directMargin": 0.5200280868881475,
        "memo": {
          "revenueShare": 0.4747361399278435,
          "allocTotal": 29183.72,
          "directTotal": 60202.95,
          "centralPool": 61473.56,
          "commissionRate": 0.05133231912924829
        }
      },
      "2026-03": {
        "revenue": {
          "orders": 173,
          "wx": 3371.44,
          "qr": 13042,
          "cash": 0,
          "directGross": 17145.44,
          "refund": 732,
          "directNet": 16413.44,
          "couponPrepaid": 15637.22,
          "couponGift": 5611.8,
          "couponMarketing": 222.2,
          "coupon": 21471.22,
          "couponCount": 327,
          "meituan": 119963.28,
          "total": 157847.94
        },
        "refundChannels": {
          "wx": 732,
          "qr": 0,
          "cash": 0
        },
        "meituan": {
          "gross": 134341.71,
          "commission": 7185.05,
          "marketing": -14378.43,
          "rebate": 0,
          "promo": 0,
          "settle": 112778.23,
          "revenue": 119963.28
        },
        "platform": {
          "commission": 7185.05,
          "promo": 47601.2,
          "total": 54786.25
        },
        "directCosts": {
          "labor": 77702.02,
          "rent": 0,
          "meal": 0,
          "laundry": 1500,
          "consumables": 0,
          "other": 0,
          "total": 79202.02
        },
        "allocCosts": {
          "labor": 0,
          "rent": 0,
          "meal": 552.21,
          "laundry": 0,
          "consumables": 7756.67,
          "promo": 47601.2,
          "total": 55910.08
        },
        "costs": {
          "labor": 77702.02,
          "rent": 0,
          "meal": 552.21,
          "laundry": 1500,
          "consumables": 7756.67,
          "other": 0,
          "total": 87510.9
        },
        "contribution": 15550.79,
        "directContribution": 71460.87,
        "margin": 0.09851753529377703,
        "directMargin": 0.4527196870608511,
        "memo": {
          "revenueShare": 0.4990578322782109,
          "allocTotal": 55910.08,
          "directTotal": 79202.02,
          "centralPool": 112031.26,
          "commissionRate": 0.05348338948491872
        }
      },
      "2026-04": {
        "revenue": {
          "orders": 267,
          "wx": 4453.56,
          "qr": 15975.01,
          "cash": 188,
          "directGross": 21543.19,
          "refund": 926.62,
          "directNet": 20616.57,
          "couponPrepaid": 19281.47,
          "couponGift": 2222.13,
          "couponMarketing": 222.2,
          "coupon": 21725.8,
          "couponCount": 207,
          "meituan": 141981.88,
          "total": 184324.25
        },
        "refundChannels": {
          "wx": 760.32,
          "qr": 166.3,
          "cash": 0
        },
        "meituan": {
          "gross": 169905.68,
          "commission": 8506.6,
          "marketing": -27923.8,
          "rebate": 0,
          "promo": 0,
          "settle": 133475.28,
          "revenue": 141981.88
        },
        "platform": {
          "commission": 8506.6,
          "promo": 41560.71,
          "total": 50067.31
        },
        "directCosts": {
          "labor": 84898.94,
          "rent": 0,
          "meal": 0,
          "laundry": 1500,
          "consumables": 0,
          "other": 0,
          "total": 86398.94
        },
        "allocCosts": {
          "labor": 0,
          "rent": 0,
          "meal": 504.62,
          "laundry": 0,
          "consumables": 6208.03,
          "promo": 41560.71,
          "total": 48273.36
        },
        "costs": {
          "labor": 84898.94,
          "rent": 0,
          "meal": 504.62,
          "laundry": 1500,
          "consumables": 6208.03,
          "other": 0,
          "total": 93111.59
        },
        "contribution": 41145.35,
        "directContribution": 89418.71,
        "margin": 0.22322266332292143,
        "directMargin": 0.4851163642331381,
        "memo": {
          "revenueShare": 0.5405132018155923,
          "allocTotal": 48273.36,
          "directTotal": 86398.94,
          "centralPool": 89310.25,
          "commissionRate": 0.05006660165804934
        }
      },
      "2026-05": {
        "revenue": {
          "orders": 344,
          "wx": 9975,
          "qr": 17228.6,
          "cash": 188,
          "directGross": 30397.6,
          "refund": 3006,
          "directNet": 27391.6,
          "couponPrepaid": 16481.84,
          "couponGift": 3258.41,
          "couponMarketing": 0,
          "coupon": 19740.25,
          "couponCount": 158,
          "meituan": 165946.32,
          "total": 213078.17
        },
        "refundChannels": {
          "wx": 2052,
          "qr": 400,
          "cash": 554
        },
        "meituan": {
          "gross": 193738.13,
          "commission": 9934.83,
          "marketing": -27791.81,
          "rebate": 0,
          "promo": 0,
          "settle": 156011.49,
          "revenue": 165946.32
        },
        "platform": {
          "commission": 9934.83,
          "promo": 88187.16,
          "total": 98121.99
        },
        "directCosts": {
          "labor": 108382.18,
          "rent": 0,
          "meal": 18888,
          "laundry": 1500,
          "consumables": 250,
          "other": 0,
          "total": 129020.18
        },
        "allocCosts": {
          "labor": 0,
          "rent": 0,
          "meal": 570.59,
          "laundry": 0,
          "consumables": 4569.26,
          "promo": 88187.16,
          "total": 93327.01
        },
        "costs": {
          "labor": 108382.18,
          "rent": 0,
          "meal": 19458.59,
          "laundry": 1500,
          "consumables": 4819.26,
          "other": 0,
          "total": 134160.03
        },
        "contribution": -19203.85,
        "directContribution": 74123.16,
        "margin": -0.0901258444260151,
        "directMargin": 0.3478683902719833,
        "memo": {
          "revenueShare": 0.5528975409107604,
          "allocTotal": 93327.01,
          "directTotal": 129020.18,
          "centralPool": 168796.2,
          "commissionRate": 0.05127968356048445
        }
      },
      "2026-06": {
        "revenue": {
          "orders": 346,
          "wx": 18524,
          "qr": 34343,
          "cash": 0,
          "directGross": 58468,
          "refund": 5601,
          "directNet": 52867,
          "couponPrepaid": 24733.27,
          "couponGift": 1222.18,
          "couponMarketing": 222.2,
          "coupon": 26177.65,
          "couponCount": 215,
          "meituan": 129453.38,
          "total": 208498.03
        },
        "refundChannels": {
          "wx": 3142,
          "qr": 1470,
          "cash": 989
        },
        "meituan": {
          "gross": 152684.67,
          "commission": 7755,
          "marketing": -23231.29,
          "rebate": 0,
          "promo": 0,
          "settle": 121698.38,
          "revenue": 129453.38
        },
        "platform": {
          "commission": 7755,
          "promo": 28056.4,
          "total": 35811.4
        },
        "directCosts": {
          "labor": 95415.82,
          "rent": 0,
          "meal": 371.6,
          "laundry": 0,
          "consumables": 1909,
          "other": 0,
          "total": 97696.42
        },
        "allocCosts": {
          "labor": 0,
          "rent": 0,
          "meal": 583.55,
          "laundry": 0,
          "consumables": 5609.78,
          "promo": 28056.4,
          "total": 34249.73
        },
        "costs": {
          "labor": 95415.82,
          "rent": 0,
          "meal": 955.15,
          "laundry": 0,
          "consumables": 7518.78,
          "other": 0,
          "total": 103889.75
        },
        "contribution": 68796.88,
        "directContribution": 103046.61,
        "margin": 0.3299641728029757,
        "directMargin": 0.4942330150553461,
        "memo": {
          "revenueShare": 0.5469083242620452,
          "allocTotal": 34249.73,
          "directTotal": 97696.42,
          "centralPool": 62624.26,
          "commissionRate": 0.05079095366941553
        }
      },
      "2026-07": {
        "revenue": {
          "orders": 358,
          "wx": 23182.34,
          "qr": 23055.5,
          "cash": 396,
          "directGross": 49243.04,
          "refund": 2609.2,
          "directNet": 46633.84,
          "couponPrepaid": 25910.72,
          "couponGift": 2630.7,
          "couponMarketing": 0,
          "coupon": 28541.42,
          "couponCount": 241,
          "meituan": 110940.42,
          "total": 186115.68
        },
        "refundChannels": {
          "wx": 936.2,
          "qr": 1673,
          "cash": 0
        },
        "meituan": {
          "gross": 135332.34,
          "commission": 6646.15,
          "marketing": -24391.92,
          "rebate": 0,
          "promo": 0,
          "settle": 104294.27,
          "revenue": 110940.42
        },
        "platform": {
          "commission": 6646.15,
          "promo": 49389.03,
          "total": 56035.18
        },
        "directCosts": {
          "labor": 84380.62,
          "rent": 0,
          "meal": 6768,
          "laundry": 3000,
          "consumables": 0,
          "other": 0,
          "total": 94148.62
        },
        "allocCosts": {
          "labor": 0,
          "rent": 0,
          "meal": 600.2,
          "laundry": 0,
          "consumables": 8757.12,
          "promo": 49389.03,
          "total": 58746.35
        },
        "costs": {
          "labor": 84380.62,
          "rent": 0,
          "meal": 7368.2,
          "laundry": 3000,
          "consumables": 8757.12,
          "other": 0,
          "total": 103505.94
        },
        "contribution": 26574.56,
        "directContribution": 85320.91,
        "margin": 0.14278517532751675,
        "directMargin": 0.45842945634671944,
        "memo": {
          "revenueShare": 0.4988790641313308,
          "allocTotal": 58746.35,
          "directTotal": 94148.62,
          "centralPool": 117756.7,
          "commissionRate": 0.049109843220031514
        }
      },
      "2026-08": {
        "revenue": {
          "orders": 390,
          "wx": 17864.2,
          "qr": 18790,
          "cash": 0,
          "directGross": 47301.2,
          "refund": 10647,
          "directNet": 36654.2,
          "couponPrepaid": 27214.07,
          "couponGift": 3446.63,
          "couponMarketing": 222.2,
          "coupon": 30882.9,
          "couponCount": 257,
          "meituan": 146093.83,
          "total": 213630.93
        },
        "refundChannels": {
          "wx": 10515,
          "qr": 132,
          "cash": 0
        },
        "meituan": {
          "gross": 178145.35,
          "commission": 8753.31,
          "marketing": -32051.52,
          "rebate": 0,
          "promo": 0,
          "settle": 137340.52,
          "revenue": 146093.83
        },
        "platform": {
          "commission": 8753.31,
          "promo": 41996.32,
          "total": 50749.63
        },
        "directCosts": {
          "labor": 84229.09,
          "rent": 0,
          "meal": 7920,
          "laundry": 1500,
          "consumables": 250,
          "other": 0,
          "total": 93899.09
        },
        "allocCosts": {
          "labor": 0,
          "rent": 0,
          "meal": 198.72,
          "laundry": 0,
          "consumables": 10925.13,
          "promo": 41996.32,
          "total": 53120.17
        },
        "costs": {
          "labor": 84229.09,
          "rent": 0,
          "meal": 8118.72,
          "laundry": 1500,
          "consumables": 11175.13,
          "other": 0,
          "total": 105022.94
        },
        "contribution": 57858.36,
        "directContribution": 110978.53,
        "margin": 0.2708332543419626,
        "directMargin": 0.519487182871881,
        "memo": {
          "revenueShare": 0.5090463090014166,
          "allocTotal": 53120.17,
          "directTotal": 93899.09,
          "centralPool": 104352.33,
          "commissionRate": 0.04913577592679236
        }
      },
      "2026-09": {
        "revenue": {
          "orders": 455,
          "wx": 63154.16,
          "qr": 13036,
          "cash": 0,
          "directGross": 80129.16,
          "refund": 3939,
          "directNet": 76190.16,
          "couponPrepaid": 21339.33,
          "couponGift": 3113.3,
          "couponMarketing": 111.1,
          "coupon": 24563.73,
          "couponCount": 215,
          "meituan": 79709.65,
          "total": 180463.54
        },
        "refundChannels": {
          "wx": 3717,
          "qr": 222,
          "cash": 0
        },
        "meituan": {
          "gross": 95957.74,
          "commission": 4775.52,
          "marketing": -16248.09,
          "rebate": 0,
          "promo": 0,
          "settle": 74934.13,
          "revenue": 79709.65
        },
        "platform": {
          "commission": 4775.52,
          "promo": 22988.75,
          "total": 27764.27
        },
        "directCosts": {
          "labor": 75440.64,
          "rent": 0,
          "meal": 0,
          "laundry": 1500,
          "consumables": 405,
          "other": 0,
          "total": 77345.64
        },
        "allocCosts": {
          "labor": 0,
          "rent": 0,
          "meal": 867.85,
          "laundry": 0,
          "consumables": 6281.41,
          "promo": 22988.75,
          "total": 30138.01
        },
        "costs": {
          "labor": 75440.64,
          "rent": 0,
          "meal": 867.85,
          "laundry": 1500,
          "consumables": 6686.41,
          "other": 0,
          "total": 84494.9
        },
        "contribution": 68204.37,
        "directContribution": 98342.38,
        "margin": 0.37793988746979024,
        "directMargin": 0.5449432057023817,
        "memo": {
          "revenueShare": 0.4644192144520843,
          "allocTotal": 30138.01,
          "directTotal": 77345.64,
          "centralPool": 64893.99,
          "commissionRate": 0.049766907807541116
        }
      },
      "2026-10": {
        "revenue": {
          "orders": 375,
          "wx": 41093,
          "qr": 16523,
          "cash": 0,
          "directGross": 60988.5,
          "refund": 3372.5,
          "directNet": 57616,
          "couponPrepaid": 16935.34,
          "couponGift": 1979.96,
          "couponMarketing": 222.2,
          "coupon": 19137.5,
          "couponCount": 155,
          "meituan": 66703.66,
          "total": 143457.16
        },
        "refundChannels": {
          "wx": 2252,
          "qr": 770.5,
          "cash": 350
        },
        "meituan": {
          "gross": 81600.67,
          "commission": 3989.94,
          "marketing": -14897.01,
          "rebate": 0,
          "promo": 0,
          "settle": 62713.72,
          "revenue": 66703.66
        },
        "platform": {
          "commission": 3989.94,
          "promo": 29694.64,
          "total": 33684.58
        },
        "directCosts": {
          "labor": 54254.28,
          "rent": 0,
          "meal": 0,
          "laundry": 0,
          "consumables": 0,
          "other": 0,
          "total": 54254.28
        },
        "allocCosts": {
          "labor": 0,
          "rent": 0,
          "meal": 637.87,
          "laundry": 0,
          "consumables": 43.67,
          "promo": 29694.64,
          "total": 30376.18
        },
        "costs": {
          "labor": 54254.28,
          "rent": 0,
          "meal": 637.87,
          "laundry": 0,
          "consumables": 43.67,
          "other": 0,
          "total": 54935.82
        },
        "contribution": 54836.76,
        "directContribution": 85212.94,
        "margin": 0.38225181650048,
        "directMargin": 0.5939957266685051,
        "memo": {
          "revenueShare": 0.49082042261207176,
          "allocTotal": 30376.18,
          "directTotal": 54254.28,
          "centralPool": 61888.57,
          "commissionRate": 0.04889592205554195
        }
      }
    },
    "SJ": {
      "2025Q3": {
        "revenue": {
          "orders": 0,
          "wx": 0,
          "qr": 0,
          "cash": 0,
          "directGross": 0,
          "refund": 0,
          "directNet": 0,
          "couponPrepaid": 0,
          "couponGift": 0,
          "couponMarketing": 0,
          "coupon": 0,
          "couponCount": 0,
          "meituan": 0,
          "total": 0
        },
        "refundChannels": {
          "wx": 0,
          "qr": 0,
          "cash": 0
        },
        "meituan": {
          "gross": 0,
          "commission": 0,
          "marketing": 0,
          "rebate": 0,
          "promo": 0,
          "settle": 0,
          "revenue": 0
        },
        "platform": {
          "commission": 0,
          "promo": 0,
          "total": 0
        },
        "directCosts": {
          "labor": 0,
          "rent": 0,
          "meal": 0,
          "laundry": 0,
          "consumables": 0,
          "other": 0,
          "total": 0
        },
        "allocCosts": {
          "labor": 0,
          "rent": 0,
          "meal": 0,
          "laundry": 0,
          "consumables": 0,
          "promo": 0,
          "total": 0
        },
        "costs": {
          "labor": 0,
          "rent": 0,
          "meal": 0,
          "laundry": 0,
          "consumables": 0,
          "other": 0,
          "total": 0
        },
        "contribution": 0,
        "directContribution": 0,
        "margin": 0,
        "directMargin": 0,
        "memo": {
          "revenueShare": 0,
          "allocTotal": 0,
          "directTotal": 0,
          "centralPool": 262204.07,
          "commissionRate": 0
        }
      },
      "2025-10": {
        "revenue": {
          "orders": 0,
          "wx": 0,
          "qr": 0,
          "cash": 0,
          "directGross": 0,
          "refund": 0,
          "directNet": 0,
          "couponPrepaid": 0,
          "couponGift": 0,
          "couponMarketing": 0,
          "coupon": 0,
          "couponCount": 0,
          "meituan": 0,
          "total": 0
        },
        "refundChannels": {
          "wx": 0,
          "qr": 0,
          "cash": 0
        },
        "meituan": {
          "gross": 0,
          "commission": 0,
          "marketing": 0,
          "rebate": 0,
          "promo": 0,
          "settle": 0,
          "revenue": 0
        },
        "platform": {
          "commission": 0,
          "promo": 0,
          "total": 0
        },
        "directCosts": {
          "labor": 14944.54,
          "rent": 0,
          "meal": 0,
          "laundry": 0,
          "consumables": 0,
          "other": 0,
          "total": 14944.54
        },
        "allocCosts": {
          "labor": 0,
          "rent": 0,
          "meal": 0,
          "laundry": 0,
          "consumables": 0,
          "promo": 0,
          "total": 0
        },
        "costs": {
          "labor": 14944.54,
          "rent": 0,
          "meal": 0,
          "laundry": 0,
          "consumables": 0,
          "other": 0,
          "total": 14944.54
        },
        "contribution": -14944.54,
        "directContribution": -14944.54,
        "margin": 0,
        "directMargin": 0,
        "memo": {
          "revenueShare": 0,
          "allocTotal": 0,
          "directTotal": 14944.54,
          "centralPool": 34865.26,
          "commissionRate": 0
        }
      },
      "2025-11": {
        "revenue": {
          "orders": 0,
          "wx": 0,
          "qr": 0,
          "cash": 0,
          "directGross": 0,
          "refund": 0,
          "directNet": 0,
          "couponPrepaid": 0,
          "couponGift": 0,
          "couponMarketing": 0,
          "coupon": 0,
          "couponCount": 0,
          "meituan": 0,
          "total": 0
        },
        "refundChannels": {
          "wx": 0,
          "qr": 0,
          "cash": 0
        },
        "meituan": {
          "gross": 0,
          "commission": 0,
          "marketing": 0,
          "rebate": 0,
          "promo": 0,
          "settle": 0,
          "revenue": 0
        },
        "platform": {
          "commission": 0,
          "promo": 0,
          "total": 0
        },
        "directCosts": {
          "labor": 10879.49,
          "rent": 55269.54,
          "meal": 0,
          "laundry": 0,
          "consumables": 0,
          "other": 0,
          "total": 66149.03
        },
        "allocCosts": {
          "labor": 0,
          "rent": 0,
          "meal": 0,
          "laundry": 0,
          "consumables": 0,
          "promo": 0,
          "total": 0
        },
        "costs": {
          "labor": 10879.49,
          "rent": 55269.54,
          "meal": 0,
          "laundry": 0,
          "consumables": 0,
          "other": 0,
          "total": 66149.03
        },
        "contribution": -66149.03,
        "directContribution": -66149.03,
        "margin": 0,
        "directMargin": 0,
        "memo": {
          "revenueShare": 0,
          "allocTotal": 0,
          "directTotal": 66149.03,
          "centralPool": 24966.1,
          "commissionRate": 0
        }
      },
      "2025-12": {
        "revenue": {
          "orders": 0,
          "wx": 0,
          "qr": 0,
          "cash": 0,
          "directGross": 0,
          "refund": 0,
          "directNet": 0,
          "couponPrepaid": 0,
          "couponGift": 0,
          "couponMarketing": 0,
          "coupon": 0,
          "couponCount": 0,
          "meituan": 0,
          "total": 0
        },
        "refundChannels": {
          "wx": 0,
          "qr": 0,
          "cash": 0
        },
        "meituan": {
          "gross": 0,
          "commission": 0,
          "marketing": 0,
          "rebate": 0,
          "promo": 0,
          "settle": 0,
          "revenue": 0
        },
        "platform": {
          "commission": 0,
          "promo": 0,
          "total": 0
        },
        "directCosts": {
          "labor": 16533.99,
          "rent": 10557.5,
          "meal": 0,
          "laundry": 0,
          "consumables": 0,
          "other": 0,
          "total": 27091.49
        },
        "allocCosts": {
          "labor": 0,
          "rent": 0,
          "meal": 0,
          "laundry": 0,
          "consumables": 0,
          "promo": 0,
          "total": 0
        },
        "costs": {
          "labor": 16533.99,
          "rent": 10557.5,
          "meal": 0,
          "laundry": 0,
          "consumables": 0,
          "other": 0,
          "total": 27091.49
        },
        "contribution": -27091.49,
        "directContribution": -27091.49,
        "margin": 0,
        "directMargin": 0,
        "memo": {
          "revenueShare": 0,
          "allocTotal": 0,
          "directTotal": 27091.49,
          "centralPool": 59354.85,
          "commissionRate": 0
        }
      },
      "2026-01": {
        "revenue": {
          "orders": 118,
          "wx": 8539.11,
          "qr": 10516,
          "cash": 0,
          "directGross": 20948.39,
          "refund": 1893.28,
          "directNet": 19055.11,
          "couponPrepaid": 5468.55,
          "couponGift": 2247.96,
          "couponMarketing": 0,
          "coupon": 7716.51,
          "couponCount": 155,
          "meituan": 51116.16,
          "total": 77887.78
        },
        "refundChannels": {
          "wx": 1560.28,
          "qr": 333,
          "cash": 0
        },
        "meituan": {
          "gross": 63118.81,
          "commission": 2713.68,
          "marketing": -12002.65,
          "rebate": 0,
          "promo": 0,
          "settle": 48402.48,
          "revenue": 51116.16
        },
        "platform": {
          "commission": 2713.68,
          "promo": 13585.79,
          "total": 16299.47
        },
        "directCosts": {
          "labor": 30565.2,
          "rent": 3764,
          "meal": 0,
          "laundry": 0,
          "consumables": 0,
          "other": 0,
          "total": 34329.2
        },
        "allocCosts": {
          "labor": 0,
          "rent": 0,
          "meal": 2832.29,
          "laundry": 0,
          "consumables": 10074.67,
          "promo": 13585.79,
          "total": 26492.75
        },
        "costs": {
          "labor": 30565.2,
          "rent": 3764,
          "meal": 2832.29,
          "laundry": 0,
          "consumables": 10074.67,
          "other": 0,
          "total": 47236.16
        },
        "contribution": 14352.15,
        "directContribution": 40844.9,
        "margin": 0.184267031362301,
        "directMargin": 0.5244070379204543,
        "memo": {
          "revenueShare": 0.29132130263120487,
          "allocTotal": 26492.75,
          "directTotal": 34329.2,
          "centralPool": 90939.96,
          "commissionRate": 0.04299320598724849
        }
      },
      "2026-02": {
        "revenue": {
          "orders": 120,
          "wx": 4041.18,
          "qr": 4767.68,
          "cash": 0,
          "directGross": 9763.25,
          "refund": 954.39,
          "directNet": 8808.86,
          "couponPrepaid": 13967.62,
          "couponGift": 2427.52,
          "couponMarketing": 0,
          "coupon": 16395.14,
          "couponCount": 255,
          "meituan": 128665.96,
          "total": 153869.96
        },
        "refundChannels": {
          "wx": 35.64,
          "qr": 0,
          "cash": 918.75
        },
        "meituan": {
          "gross": 150999.03,
          "commission": 7715.67,
          "marketing": -22333.07,
          "rebate": 0,
          "promo": 0,
          "settle": 120950.29,
          "revenue": 128665.96
        },
        "platform": {
          "commission": 7715.67,
          "promo": 23111.61,
          "total": 30827.28
        },
        "directCosts": {
          "labor": 56121.73,
          "rent": 32704.95,
          "meal": 5059.86,
          "laundry": 1000,
          "consumables": 1500,
          "other": 0,
          "total": 96386.54
        },
        "allocCosts": {
          "labor": 0,
          "rent": 0,
          "meal": 280.49,
          "laundry": 0,
          "consumables": 8897.74,
          "promo": 23111.61,
          "total": 32289.84
        },
        "costs": {
          "labor": 56121.73,
          "rent": 32704.95,
          "meal": 5340.35,
          "laundry": 1000,
          "consumables": 10397.74,
          "other": 0,
          "total": 105564.77
        },
        "contribution": 17477.91,
        "directContribution": 49767.75,
        "margin": 0.11358883826316717,
        "directMargin": 0.3234403258439789,
        "memo": {
          "revenueShare": 0.5252638600721564,
          "allocTotal": 32289.84,
          "directTotal": 96386.54,
          "centralPool": 61473.56,
          "commissionRate": 0.051097480559974456
        }
      },
      "2026-03": {
        "revenue": {
          "orders": 134,
          "wx": 5947.96,
          "qr": 8112.48,
          "cash": 0,
          "directGross": 15313.16,
          "refund": 1252.72,
          "directNet": 14060.44,
          "couponPrepaid": 25343.33,
          "couponGift": 1248.31,
          "couponMarketing": 0,
          "coupon": 26591.64,
          "couponCount": 423,
          "meituan": 117791.86,
          "total": 158443.94
        },
        "refundChannels": {
          "wx": 522.72,
          "qr": 0,
          "cash": 730
        },
        "meituan": {
          "gross": 130816,
          "commission": 7046.31,
          "marketing": -13024.14,
          "rebate": 0,
          "promo": 0,
          "settle": 110745.55,
          "revenue": 117791.86
        },
        "platform": {
          "commission": 7046.31,
          "promo": 47780.94,
          "total": 54827.25
        },
        "directCosts": {
          "labor": 52663.82,
          "rent": 29663.91,
          "meal": 0,
          "laundry": 1500,
          "consumables": 1017.6,
          "other": 0,
          "total": 84845.33
        },
        "allocCosts": {
          "labor": 0,
          "rent": 0,
          "meal": 554.29,
          "laundry": 0,
          "consumables": 7785.95,
          "promo": 47780.94,
          "total": 56121.18
        },
        "costs": {
          "labor": 52663.82,
          "rent": 29663.91,
          "meal": 554.29,
          "laundry": 1500,
          "consumables": 8803.55,
          "other": 0,
          "total": 93185.57
        },
        "contribution": 10431.12,
        "directContribution": 66552.3,
        "margin": 0.06583476780494098,
        "directMargin": 0.4200368912815473,
        "memo": {
          "revenueShare": 0.5009421677217891,
          "allocTotal": 56121.18,
          "directTotal": 84845.33,
          "centralPool": 112031.26,
          "commissionRate": 0.053864282656555774
        }
      },
      "2026-04": {
        "revenue": {
          "orders": 197,
          "wx": 3473.6,
          "qr": 4123.1,
          "cash": 0,
          "directGross": 11088.72,
          "refund": 3492.02,
          "directNet": 7596.7,
          "couponPrepaid": 20387.31,
          "couponGift": 824.81,
          "couponMarketing": 0,
          "coupon": 21212.12,
          "couponCount": 231,
          "meituan": 127884.04,
          "total": 156692.86
        },
        "refundChannels": {
          "wx": 2373.92,
          "qr": 386.1,
          "cash": 732
        },
        "meituan": {
          "gross": 153182.4,
          "commission": 7666.82,
          "marketing": -25298.36,
          "rebate": 0,
          "promo": 0,
          "settle": 120217.22,
          "revenue": 127884.04
        },
        "platform": {
          "commission": 7666.82,
          "promo": 35330.5,
          "total": 42997.32
        },
        "directCosts": {
          "labor": 41191.81,
          "rent": 32376.02,
          "meal": 0,
          "laundry": 1500,
          "consumables": 0,
          "other": 0,
          "total": 75067.83
        },
        "allocCosts": {
          "labor": 0,
          "rent": 0,
          "meal": 428.98,
          "laundry": 0,
          "consumables": 5277.41,
          "promo": 35330.5,
          "total": 41036.89
        },
        "costs": {
          "labor": 41191.81,
          "rent": 32376.02,
          "meal": 428.98,
          "laundry": 1500,
          "consumables": 5277.41,
          "other": 0,
          "total": 80774.22
        },
        "contribution": 32921.32,
        "directContribution": 73958.21,
        "margin": 0.21010095801429626,
        "directMargin": 0.47199476734294094,
        "memo": {
          "revenueShare": 0.4594867981844078,
          "allocTotal": 41036.89,
          "directTotal": 75067.83,
          "centralPool": 89310.25,
          "commissionRate": 0.05005026687138992
        }
      },
      "2026-05": {
        "revenue": {
          "orders": 254,
          "wx": 15354.28,
          "qr": 5985.6,
          "cash": 0,
          "directGross": 23107.88,
          "refund": 1768,
          "directNet": 21339.88,
          "couponPrepaid": 20888.09,
          "couponGift": 1841.86,
          "couponMarketing": 0,
          "coupon": 22729.95,
          "couponCount": 173,
          "meituan": 128236.55,
          "total": 172306.38
        },
        "refundChannels": {
          "wx": 1580,
          "qr": 188,
          "cash": 0
        },
        "meituan": {
          "gross": 154229.66,
          "commission": 7671.96,
          "marketing": -25993.11,
          "rebate": 0,
          "promo": 0,
          "settle": 120564.59,
          "revenue": 128236.55
        },
        "platform": {
          "commission": 7671.96,
          "promo": 71312.84,
          "total": 78984.8
        },
        "directCosts": {
          "labor": 46028.07,
          "rent": 31301.37,
          "meal": 10856,
          "laundry": 1500,
          "consumables": 393,
          "other": 0,
          "total": 90078.44
        },
        "allocCosts": {
          "labor": 0,
          "rent": 0,
          "meal": 461.41,
          "laundry": 0,
          "consumables": 3694.94,
          "promo": 71312.84,
          "total": 75469.19
        },
        "costs": {
          "labor": 46028.07,
          "rent": 31301.37,
          "meal": 11317.41,
          "laundry": 1500,
          "consumables": 4087.94,
          "other": 0,
          "total": 94234.79
        },
        "contribution": -913.21,
        "directContribution": 74555.98,
        "margin": -0.005299919828853697,
        "directMargin": 0.43269425078746354,
        "memo": {
          "revenueShare": 0.4471024590892395,
          "allocTotal": 75469.19,
          "directTotal": 90078.44,
          "centralPool": 168796.2,
          "commissionRate": 0.04974373930410013
        }
      },
      "2026-06": {
        "revenue": {
          "orders": 240,
          "wx": 19386.28,
          "qr": 11792,
          "cash": 0,
          "directGross": 32816.28,
          "refund": 1638,
          "directNet": 31178.28,
          "couponPrepaid": 30513.98,
          "couponGift": 1545.83,
          "couponMarketing": 0,
          "coupon": 32059.81,
          "couponCount": 251,
          "meituan": 109494.19,
          "total": 172732.28
        },
        "refundChannels": {
          "wx": 1439,
          "qr": 199,
          "cash": 0
        },
        "meituan": {
          "gross": 129268.34,
          "commission": 6559.46,
          "marketing": -19774.15,
          "rebate": 0,
          "promo": 0,
          "settle": 102934.73,
          "revenue": 109494.19
        },
        "platform": {
          "commission": 6559.46,
          "promo": 23243.6,
          "total": 29803.06
        },
        "directCosts": {
          "labor": 43455.28,
          "rent": 36624.66,
          "meal": 414,
          "laundry": 0,
          "consumables": 1909,
          "other": 0,
          "total": 82402.94
        },
        "allocCosts": {
          "labor": 0,
          "rent": 0,
          "meal": 483.45,
          "laundry": 0,
          "consumables": 4647.48,
          "promo": 23243.6,
          "total": 28374.53
        },
        "costs": {
          "labor": 43455.28,
          "rent": 36624.66,
          "meal": 897.45,
          "laundry": 0,
          "consumables": 6556.48,
          "other": 0,
          "total": 87533.87
        },
        "contribution": 55395.35,
        "directContribution": 83769.88,
        "margin": 0.3207006241103284,
        "directMargin": 0.48496945678016873,
        "memo": {
          "revenueShare": 0.45309167573795484,
          "allocTotal": 28374.53,
          "directTotal": 82402.94,
          "centralPool": 62624.26,
          "commissionRate": 0.05074297387898692
        }
      },
      "2026-07": {
        "revenue": {
          "orders": 306,
          "wx": 12046.24,
          "qr": 15490,
          "cash": 0,
          "directGross": 28164.24,
          "refund": 628,
          "directNet": 27536.24,
          "couponPrepaid": 36189.27,
          "couponGift": 601.65,
          "couponMarketing": 0,
          "coupon": 36790.92,
          "couponCount": 311,
          "meituan": 122624.89,
          "total": 186952.05
        },
        "refundChannels": {
          "wx": 528,
          "qr": 100,
          "cash": 0
        },
        "meituan": {
          "gross": 149177.78,
          "commission": 7334.6,
          "marketing": -26552.89,
          "rebate": 0,
          "promo": 0,
          "settle": 115290.29,
          "revenue": 122624.89
        },
        "platform": {
          "commission": 7334.6,
          "promo": 49610.97,
          "total": 56945.57
        },
        "directCosts": {
          "labor": 55033.88,
          "rent": 37468.43,
          "meal": 6693,
          "laundry": 3000,
          "consumables": 0,
          "other": 0,
          "total": 102195.31
        },
        "allocCosts": {
          "labor": 0,
          "rent": 0,
          "meal": 602.9,
          "laundry": 0,
          "consumables": 8796.48,
          "promo": 49610.97,
          "total": 59010.35
        },
        "costs": {
          "labor": 55033.88,
          "rent": 37468.43,
          "meal": 7295.9,
          "laundry": 3000,
          "consumables": 8796.48,
          "other": 0,
          "total": 111594.69
        },
        "contribution": 18411.79,
        "directContribution": 77422.14,
        "margin": 0.09848402304227208,
        "directMargin": 0.41412832862758125,
        "memo": {
          "revenueShare": 0.5011209358686692,
          "allocTotal": 59010.35,
          "directTotal": 102195.31,
          "centralPool": 117756.7,
          "commissionRate": 0.04916683972639893
        }
      },
      "2026-08": {
        "revenue": {
          "orders": 340,
          "wx": 15931,
          "qr": 10407.82,
          "cash": 0,
          "directGross": 31033.82,
          "refund": 4695,
          "directNet": 26338.82,
          "couponPrepaid": 47587.98,
          "couponGift": 1416.29,
          "couponMarketing": 0,
          "coupon": 49004.27,
          "couponCount": 449,
          "meituan": 130694.93,
          "total": 206038.02
        },
        "refundChannels": {
          "wx": 4035,
          "qr": 660,
          "cash": 0
        },
        "meituan": {
          "gross": 160416.89,
          "commission": 7835.73,
          "marketing": -29721.96,
          "rebate": 0,
          "promo": 0,
          "settle": 122859.2,
          "revenue": 130694.93
        },
        "platform": {
          "commission": 7835.73,
          "promo": 40503.68,
          "total": 48339.41
        },
        "directCosts": {
          "labor": 66265.54,
          "rent": 36750.17,
          "meal": 7613,
          "laundry": 1500,
          "consumables": 0,
          "other": 0,
          "total": 112128.71
        },
        "allocCosts": {
          "labor": 0,
          "rent": 0,
          "meal": 191.66,
          "laundry": 0,
          "consumables": 10536.82,
          "promo": 40503.68,
          "total": 51232.16
        },
        "costs": {
          "labor": 66265.54,
          "rent": 36750.17,
          "meal": 7804.66,
          "laundry": 1500,
          "consumables": 10536.82,
          "other": 0,
          "total": 122857.19
        },
        "contribution": 34841.42,
        "directContribution": 86073.58,
        "margin": 0.16910189682467341,
        "directMargin": 0.41775581031112613,
        "memo": {
          "revenueShare": 0.49095369099858355,
          "allocTotal": 51232.16,
          "directTotal": 112128.71,
          "centralPool": 104352.33,
          "commissionRate": 0.048846041087070066
        }
      },
      "2026-09": {
        "revenue": {
          "orders": 611,
          "wx": 89716.38,
          "qr": 4908,
          "cash": 0,
          "directGross": 98893.04,
          "refund": 4268.66,
          "directNet": 94624.38,
          "couponPrepaid": 24041.12,
          "couponGift": 360.66,
          "couponMarketing": 0,
          "coupon": 24401.78,
          "couponCount": 210,
          "meituan": 89089.27,
          "total": 208115.43
        },
        "refundChannels": {
          "wx": 4268.66,
          "qr": 0,
          "cash": 0
        },
        "meituan": {
          "gross": 108063.01,
          "commission": 5331.03,
          "marketing": -18973.74,
          "rebate": 0,
          "promo": 0,
          "settle": 83758.24,
          "revenue": 89089.27
        },
        "platform": {
          "commission": 5331.03,
          "promo": 26511.25,
          "total": 31842.28
        },
        "directCosts": {
          "labor": 68265.67,
          "rent": 37267.03,
          "meal": 0,
          "laundry": 1500,
          "consumables": 0,
          "other": 0,
          "total": 107032.7
        },
        "allocCosts": {
          "labor": 0,
          "rent": 0,
          "meal": 1000.83,
          "laundry": 0,
          "consumables": 7243.9,
          "promo": 26511.25,
          "total": 34755.98
        },
        "costs": {
          "labor": 68265.67,
          "rent": 37267.03,
          "meal": 1000.83,
          "laundry": 1500,
          "consumables": 7243.9,
          "other": 0,
          "total": 115277.43
        },
        "contribution": 60995.72,
        "directContribution": 95751.7,
        "margin": 0.293086005203939,
        "directMargin": 0.4600893840499957,
        "memo": {
          "revenueShare": 0.5355807855479158,
          "allocTotal": 34755.98,
          "directTotal": 107032.7,
          "centralPool": 64893.99,
          "commissionRate": 0.049332606966990836
        }
      },
      "2026-10": {
        "revenue": {
          "orders": 502,
          "wx": 67626,
          "qr": 2291,
          "cash": 0,
          "directGross": 71808,
          "refund": 1891,
          "directNet": 69917,
          "couponPrepaid": 28009.19,
          "couponGift": 222.2,
          "couponMarketing": 0,
          "coupon": 28231.39,
          "couponCount": 247,
          "meituan": 50674.79,
          "total": 148823.18
        },
        "refundChannels": {
          "wx": 1891,
          "qr": 0,
          "cash": 0
        },
        "meituan": {
          "gross": 61494.69,
          "commission": 3026.22,
          "marketing": -10819.9,
          "rebate": 0,
          "promo": 0,
          "settle": 47648.57,
          "revenue": 50674.79
        },
        "platform": {
          "commission": 3026.22,
          "promo": 30805.36,
          "total": 33831.58
        },
        "directCosts": {
          "labor": 74298.46,
          "rent": 34667.45,
          "meal": 0,
          "laundry": 0,
          "consumables": 0,
          "other": 0,
          "total": 108965.91
        },
        "allocCosts": {
          "labor": 0,
          "rent": 0,
          "meal": 661.73,
          "laundry": 0,
          "consumables": 45.3,
          "promo": 30805.36,
          "total": 31512.39
        },
        "costs": {
          "labor": 74298.46,
          "rent": 34667.45,
          "meal": 661.73,
          "laundry": 0,
          "consumables": 45.3,
          "other": 0,
          "total": 109672.94
        },
        "contribution": 5318.66,
        "directContribution": 36831.05,
        "margin": 0.03573811552743329,
        "directMargin": 0.24748194468092943,
        "memo": {
          "revenueShare": 0.5091795773879283,
          "allocTotal": 31512.39,
          "directTotal": 108965.91,
          "centralPool": 61888.57,
          "commissionRate": 0.04921107822480282
        }
      }
    }
  },
  "centralMonth": {
    "2025Q3": {
      "laborUnalloc": 181773.41,
      "meal": 15125.35,
      "laundry": 0,
      "consumables": 32305.31,
      "promo": 33000,
      "total": 262204.07
    },
    "2025-10": {
      "laborUnalloc": 0,
      "meal": 0,
      "laundry": 0,
      "consumables": 12865.26,
      "promo": 22000,
      "total": 34865.26
    },
    "2025-11": {
      "laborUnalloc": 0,
      "meal": 210.1,
      "laundry": 0,
      "consumables": 2756,
      "promo": 22000,
      "total": 24966.1
    },
    "2025-12": {
      "laborUnalloc": 0,
      "meal": 1841,
      "laundry": 0,
      "consumables": 13513.85,
      "promo": 44000,
      "total": 59354.85
    },
    "2026-01": {
      "laborUnalloc": 0,
      "meal": 9722.21,
      "laundry": 0,
      "consumables": 34582.68,
      "promo": 46635.07,
      "total": 90939.96
    },
    "2026-02": {
      "laborUnalloc": 0,
      "meal": 534,
      "laundry": 0,
      "consumables": 16939.56,
      "promo": 44000,
      "total": 61473.56
    },
    "2026-03": {
      "laborUnalloc": 0,
      "meal": 1106.5,
      "laundry": 0,
      "consumables": 15542.62,
      "promo": 95382.14,
      "total": 112031.26
    },
    "2026-04": {
      "laborUnalloc": 0,
      "meal": 933.6,
      "laundry": 0,
      "consumables": 11485.44,
      "promo": 76891.21,
      "total": 89310.25
    },
    "2026-05": {
      "laborUnalloc": 0,
      "meal": 1032,
      "laundry": 0,
      "consumables": 8264.2,
      "promo": 159500,
      "total": 168796.2
    },
    "2026-06": {
      "laborUnalloc": 0,
      "meal": 1067,
      "laundry": 0,
      "consumables": 10257.26,
      "promo": 51300,
      "total": 62624.26
    },
    "2026-07": {
      "laborUnalloc": 0,
      "meal": 1203.1,
      "laundry": 0,
      "consumables": 17553.6,
      "promo": 99000,
      "total": 117756.7
    },
    "2026-08": {
      "laborUnalloc": 0,
      "meal": 390.38,
      "laundry": 0,
      "consumables": 21461.95,
      "promo": 82500,
      "total": 104352.33
    },
    "2026-09": {
      "laborUnalloc": 0,
      "meal": 1868.68,
      "laundry": 0,
      "consumables": 13525.31,
      "promo": 49500,
      "total": 64893.99
    },
    "2026-10": {
      "laborUnalloc": 0,
      "meal": 1299.6,
      "laundry": 0,
      "consumables": 88.97,
      "promo": 60500,
      "total": 61888.57
    }
  },
  "hq": {
    "2025Q3": {
      "base": {
        "salary": 45000,
        "other": 57144.31,
        "dep": 3494.13,
        "rentDorm": 68511.08,
        "total": 174149.52
      },
      "capex": {
        "total": 78673.41,
        "bank": 71822.5,
        "reimb": 6850.91
      },
      "pending": {
        "total": 8041.51,
        "bank": 1198,
        "reimb": 6843.51
      }
    },
    "2025-10": {
      "base": {
        "salary": 15000,
        "other": 8027.48,
        "dep": 2185.39,
        "rentDorm": 32094.3,
        "total": 57307.17
      },
      "capex": {
        "total": 20091.44,
        "bank": 19022.85,
        "reimb": 1068.59
      },
      "pending": {
        "total": 2019.33,
        "bank": 0,
        "reimb": 2019.33
      }
    },
    "2025-11": {
      "base": {
        "salary": 15000,
        "other": 9379.17,
        "dep": 2743.49,
        "rentDorm": 45690.41,
        "total": 72813.07
      },
      "capex": {
        "total": 71567.4,
        "bank": 71000,
        "reimb": 567.4
      },
      "pending": {
        "total": 364.9,
        "bank": 0,
        "reimb": 364.9
      }
    },
    "2025-12": {
      "base": {
        "salary": 15000,
        "other": 43213.79,
        "dep": 4731.47,
        "rentDorm": 35171.96,
        "total": 98117.22
      },
      "capex": {
        "total": 307321.66,
        "bank": 287192,
        "reimb": 20129.66
      },
      "pending": {
        "total": 1469.13,
        "bank": 117.59,
        "reimb": 1351.54
      }
    },
    "2026-01": {
      "base": {
        "salary": 15000,
        "other": 37391.15,
        "dep": 12712.62,
        "rentDorm": 47507,
        "total": 112610.77
      },
      "capex": {
        "total": 95349.87,
        "bank": 69447.2,
        "reimb": 25902.67
      },
      "pending": {
        "total": 4478.21,
        "bank": 0,
        "reimb": 4478.21
      }
    },
    "2026-02": {
      "base": {
        "salary": 15000,
        "other": 14377.85,
        "dep": 15361.24,
        "rentDorm": 46636.95,
        "total": 91376.04
      },
      "capex": {
        "total": 108880,
        "bank": 107000,
        "reimb": 1880
      },
      "pending": {
        "total": 1444.9,
        "bank": 1056,
        "reimb": 388.9
      }
    },
    "2026-03": {
      "base": {
        "salary": 15000,
        "other": 22270.56,
        "dep": 18385.69,
        "rentDorm": 44094.3,
        "total": 99750.55
      },
      "capex": {
        "total": 1117.4,
        "bank": 950,
        "reimb": 167.4
      },
      "pending": {
        "total": 702.8,
        "bank": 0,
        "reimb": 702.8
      }
    },
    "2026-04": {
      "base": {
        "salary": 15000,
        "other": 18252.05,
        "dep": 18416.74,
        "rentDorm": 44094.3,
        "total": 95763.09
      },
      "capex": {
        "total": 30492.6,
        "bank": 30000,
        "reimb": 492.6
      },
      "pending": {
        "total": 613.09,
        "bank": 0,
        "reimb": 613.09
      }
    },
    "2026-05": {
      "base": {
        "salary": 15000,
        "other": 76822.42,
        "dep": 18430.42,
        "rentDorm": 48291.55,
        "total": 158544.39
      },
      "capex": {
        "total": 32399.78,
        "bank": 30000,
        "reimb": 2399.78
      },
      "pending": {
        "total": 607,
        "bank": 0,
        "reimb": 607
      }
    },
    "2026-06": {
      "base": {
        "salary": 15000,
        "other": 22475.52,
        "dep": 18497.07,
        "rentDorm": 46176.3,
        "total": 102148.89
      },
      "capex": {
        "total": 27057,
        "bank": 27000,
        "reimb": 57
      },
      "pending": {
        "total": 2264.69,
        "bank": 0,
        "reimb": 2264.69
      }
    },
    "2026-07": {
      "base": {
        "salary": 15000,
        "other": 28296.29,
        "dep": 19248.65,
        "rentDorm": 45376.18,
        "total": 107921.12
      },
      "capex": {
        "total": 16080,
        "bank": 16080,
        "reimb": 0
      },
      "pending": {
        "total": 3310.32,
        "bank": 2912,
        "reimb": 398.32
      }
    },
    "2026-08": {
      "base": {
        "salary": 15000,
        "other": 45131.62,
        "dep": 19695.31,
        "rentDorm": 105271.39,
        "total": 185098.32
      },
      "capex": {
        "total": 178063.4,
        "bank": 178063.4,
        "reimb": 0
      },
      "pending": {
        "total": 1228.4,
        "bank": 660.2,
        "reimb": 568.2
      }
    },
    "2026-09": {
      "base": {
        "salary": 15000,
        "other": 35070.57,
        "dep": 24641.51,
        "rentDorm": 61014.94,
        "total": 135727.02
      },
      "capex": {
        "total": 153652.5,
        "bank": 153172.5,
        "reimb": 480
      },
      "pending": {
        "total": 6618.35,
        "bank": 5899.15,
        "reimb": 719.2
      }
    },
    "2026-10": {
      "base": {
        "salary": 15000,
        "other": 29311.48,
        "dep": 31131.55,
        "rentDorm": 36237.75,
        "total": 111680.78
      },
      "capex": {
        "total": 57300,
        "bank": 57300,
        "reimb": 0
      },
      "pending": {
        "total": 20411.12,
        "bank": 18005,
        "reimb": 2406.12
      }
    }
  },
  "group": {
    "2025Q3": {
      "storeRevenue": 312717.07,
      "accountRevenue": 11538.3,
      "accountCommission": 692.24,
      "accountNet": 10846.06,
      "revenue": 324255.37,
      "storeContribution": -2332.15,
      "contribution": 8513.91,
      "hqBase": 174149.52,
      "groupBase": -165635.61,
      "capex": 78673.41,
      "pending": 8041.51,
      "groupCash": -244309.02,
      "conservative": -252350.53,
      "margin": -0.5108184021748043
    },
    "2025-10": {
      "storeRevenue": 134658.04,
      "accountRevenue": 36.98,
      "accountCommission": 0,
      "accountNet": 36.98,
      "revenue": 134695.02,
      "storeContribution": 23242.27,
      "contribution": 23279.25,
      "hqBase": 57307.17,
      "groupBase": -34027.92,
      "capex": 20091.44,
      "pending": 2019.33,
      "groupCash": -54119.36,
      "conservative": -56138.69,
      "margin": -0.2526293845162204
    },
    "2025-11": {
      "storeRevenue": 149825,
      "accountRevenue": 0,
      "accountCommission": 0,
      "accountNet": 0,
      "revenue": 149825,
      "storeContribution": -978.3,
      "contribution": -978.3,
      "hqBase": 72813.07,
      "groupBase": -73791.37,
      "capex": 71567.4,
      "pending": 364.9,
      "groupCash": -145358.77,
      "conservative": -145723.67,
      "margin": -0.4925170699149007
    },
    "2025-12": {
      "storeRevenue": 205867.32,
      "accountRevenue": 344,
      "accountCommission": 0,
      "accountNet": 344,
      "revenue": 206211.32,
      "storeContribution": 42536.05,
      "contribution": 42880.05,
      "hqBase": 98117.22,
      "groupBase": -55237.17,
      "capex": 307321.66,
      "pending": 1469.13,
      "groupCash": -362558.83,
      "conservative": -364027.96,
      "margin": -0.2678668173987732
    },
    "2026-01": {
      "storeRevenue": 267360.4,
      "accountRevenue": 0,
      "accountCommission": 0,
      "accountNet": 0,
      "revenue": 267360.4,
      "storeContribution": 41611.92,
      "contribution": 41611.92,
      "hqBase": 112610.77,
      "groupBase": -70998.85,
      "capex": 95349.87,
      "pending": 4478.21,
      "groupCash": -166348.72,
      "conservative": -170826.93,
      "margin": -0.26555484656665684
    },
    "2026-02": {
      "storeRevenue": 292938.41,
      "accountRevenue": 0,
      "accountCommission": 0,
      "accountNet": 0,
      "revenue": 292938.41,
      "storeContribution": 60613.69,
      "contribution": 60613.69,
      "hqBase": 91376.04,
      "groupBase": -30762.35,
      "capex": 108880,
      "pending": 1444.9,
      "groupCash": -139642.35,
      "conservative": -141087.25,
      "margin": -0.10501302987204716
    },
    "2026-03": {
      "storeRevenue": 316291.88,
      "accountRevenue": 0,
      "accountCommission": 0,
      "accountNet": 0,
      "revenue": 316291.88,
      "storeContribution": 25981.91,
      "contribution": 25981.91,
      "hqBase": 99750.55,
      "groupBase": -73768.64,
      "capex": 1117.4,
      "pending": 702.8,
      "groupCash": -74886.04,
      "conservative": -75588.84,
      "margin": -0.23322963586671905
    },
    "2026-04": {
      "storeRevenue": 341017.11,
      "accountRevenue": 0,
      "accountCommission": 0,
      "accountNet": 0,
      "revenue": 341017.11,
      "storeContribution": 74066.67,
      "contribution": 74066.67,
      "hqBase": 95763.09,
      "groupBase": -21696.42,
      "capex": 30492.6,
      "pending": 613.09,
      "groupCash": -52189.02,
      "conservative": -52802.11,
      "margin": -0.0636226727743954
    },
    "2026-05": {
      "storeRevenue": 385384.55,
      "accountRevenue": 0,
      "accountCommission": 0,
      "accountNet": 0,
      "revenue": 385384.55,
      "storeContribution": -20117.06,
      "contribution": -20117.06,
      "hqBase": 158544.39,
      "groupBase": -178661.45,
      "capex": 32399.78,
      "pending": 607,
      "groupCash": -211061.23,
      "conservative": -211668.23,
      "margin": -0.46359266348378525
    },
    "2026-06": {
      "storeRevenue": 381230.31,
      "accountRevenue": 0,
      "accountCommission": 0,
      "accountNet": 0,
      "revenue": 381230.31,
      "storeContribution": 124192.23,
      "contribution": 124192.23,
      "hqBase": 102148.89,
      "groupBase": 22043.34,
      "capex": 27057,
      "pending": 2264.69,
      "groupCash": -5013.66,
      "conservative": -7278.35,
      "margin": 0.05782158296909813
    },
    "2026-07": {
      "storeRevenue": 373067.73,
      "accountRevenue": 0,
      "accountCommission": 0,
      "accountNet": 0,
      "revenue": 373067.73,
      "storeContribution": 44986.35,
      "contribution": 44986.35,
      "hqBase": 107921.12,
      "groupBase": -62934.77,
      "capex": 16080,
      "pending": 3310.32,
      "groupCash": -79014.77,
      "conservative": -82325.09,
      "margin": -0.16869529294318755
    },
    "2026-08": {
      "storeRevenue": 419668.95,
      "accountRevenue": 0,
      "accountCommission": 0,
      "accountNet": 0,
      "revenue": 419668.95,
      "storeContribution": 92699.78,
      "contribution": 92699.78,
      "hqBase": 185098.32,
      "groupBase": -92398.54,
      "capex": 178063.4,
      "pending": 1228.4,
      "groupCash": -270461.94,
      "conservative": -271690.34,
      "margin": -0.22017006500004346
    },
    "2026-09": {
      "storeRevenue": 388578.97,
      "accountRevenue": 0,
      "accountCommission": 0,
      "accountNet": 0,
      "revenue": 388578.97,
      "storeContribution": 129200.09,
      "contribution": 129200.09,
      "hqBase": 135727.02,
      "groupBase": -6526.93,
      "capex": 153652.5,
      "pending": 6618.35,
      "groupCash": -160179.43,
      "conservative": -166797.78,
      "margin": -0.016796920327417617
    },
    "2026-10": {
      "storeRevenue": 292280.34,
      "accountRevenue": 0,
      "accountCommission": 0,
      "accountNet": 0,
      "revenue": 292280.34,
      "storeContribution": 60155.42,
      "contribution": 60155.42,
      "hqBase": 111680.78,
      "groupBase": -51525.36,
      "capex": 57300,
      "pending": 20411.12,
      "groupCash": -108825.36,
      "conservative": -129236.48,
      "margin": -0.17628746428856623
    }
  },
  "totals": {
    "storeRevenue": 4260886.08,
    "accountRevenue": 11919.28,
    "accountCommission": 692.24,
    "accountNet": 11227.04,
    "revenue": 4272805.36,
    "storeContribution": 695858.87,
    "contribution": 707085.91,
    "hqBase": 1603007.95,
    "groupBase": -895922.04,
    "capex": 1178046.46,
    "pending": 53573.75,
    "groupCash": -2073968.5,
    "conservative": -2127542.25,
    "hq_salary": 240000,
    "hq_other": 447164.26,
    "hq_dep": 209675.28,
    "hq_rentDorm": 706168.41,
    "hq_total": 1603007.95,
    "direct_labor": 1518137.34,
    "cost_labor": 1699910.75,
    "direct_rent": 409615.03,
    "cost_rent": 409615.03,
    "direct_meal": 108802.46,
    "cost_meal": 145135.98,
    "direct_laundry": 32500,
    "cost_laundry": 32500,
    "direct_consumables": 14984.62,
    "cost_consumables": 226126.63,
    "direct_total": 2084039.45,
    "cost_total": 2513288.39,
    "commission": 165530.4,
    "promo": 886208.42,
    "coupon": 653805.64,
    "refund": 67439.94,
    "couponCount": 9098,
    "orders": 6515,
    "directContribution": 2011316.23,
    "central_laborUnalloc": 181773.41,
    "central_meal": 36333.52,
    "central_laundry": 0,
    "central_consumables": 211142.01,
    "central_promo": 886208.42,
    "central_total": 1315457.36,
    "margin": -0.2096800496430757,
    "costTotal": 5002504.76,
    "storeCostInclCommission": 3565027.21,
    "groupCostInclCommission": 5168035.16
  },
  "pending": [
    {
      "no": "C-06",
      "priority": "P2",
      "category": "报销分类",
      "object": "报销其他/待归类",
      "amount": "17,733.88 元 / 236 行",
      "question": "236 行报销未细分用途，含老张 616、AI 额度 422.20、摆台 367.60、海报架 310、无票报销 286.82 等。",
      "current": "暂计入“其他/待归类”，未并入主表费用。",
      "options": "按发票/用途逐笔复核；无票/替票单列。",
      "impact": "影响费用归集与总部成本，不影响现金。"
    },
    {
      "no": "C-07",
      "priority": "P1",
      "category": "报销待确认",
      "object": "待确认大额报销",
      "amount": "3,813.31 元（余田青 2,351.90 + 老张 1,461.41）",
      "question": "smsh 10,560、曾师兄 6,041、游沐 3,000 已确认；剩余两笔用途未明。",
      "current": "余款挂“待确认-大额”，未计入成本。",
      "options": "营销/服务/会议/其他。",
      "impact": "确认后并入对应费用，主表成本增加。"
    },
    {
      "no": "C-08",
      "priority": "P2",
      "category": "银行待确认",
      "object": "银行付款待确认",
      "amount": "28,611.00 元 / 10 笔",
      "question": "比得兔 10,900、佰里川 7,105、铭响 4,500、秦明 2,708 等，可能为货款/服务/平台费。",
      "current": "未计入成本。",
      "options": "耗材/服务/平台费/押金。",
      "impact": "影响费用分类与成本总额。"
    },
    {
      "no": "C-09",
      "priority": "P3",
      "category": "银行待归类",
      "object": "银行付款待归类",
      "amount": "1,236.94 元",
      "question": "王岚 270、秉航 399、新轩阳 310、蔓萱 257.79 等；含代发手续费 2.50。",
      "current": "未计入成本。",
      "options": "手续费归财务费用；其余待查。",
      "impact": "金额小，影响尾差。"
    },
    {
      "no": "C-10",
      "priority": "P1",
      "category": "房租水电",
      "object": "房租/物业中的水电未拆",
      "amount": "明示水电 14,307.70；总部房租 586,168.41 未拆",
      "question": "大量无摘要行仍含水电/物业/提成租金；总部与门店租金未完全分离。",
      "current": "房租物业整体列示；总部/宿舍房租留在总部成本。",
      "options": "按出租方账单拆水电/物业/提成。",
      "impact": "门店可控成本与总部成本会重分类，集团利润不变。"
    },
    {
      "no": "C-11",
      "priority": "P2",
      "category": "洗涤",
      "object": "洗涤费与 1,500/店/月差异",
      "amount": "实付 32,500；理论 36,000；差 3,500",
      "question": "2026-11 另付 6,000 期间外；可能有漏记/预付/免租期。",
      "current": "按实付计入，不预提。",
      "options": "补 2026-11 付款；核对枫染账单。",
      "impact": "影响门店洗涤成本与期间归属。"
    },
    {
      "no": "C-12",
      "priority": "P2",
      "category": "美团费用",
      "object": "美团技术服务费列示",
      "amount": "166,222.64 元",
      "question": "平台技术服务费为负数，是收入抵减；若再列费用会重复/错配。",
      "current": "收入按 R-09 总额列示，故在成本页单列扣减；不并入成本 v2.2 合计。",
      "options": "净额法/总额法，待财务确认。",
      "impact": "不影响集团利润，影响收入/费用列示。"
    },
    {
      "no": "C-13",
      "priority": "P1",
      "category": "内部往来",
      "object": "内部管理费与内部划拨",
      "amount": "银行划拨 1,920,210；S-16 净额 639,132.91；发票 677,480.89",
      "question": "差额约 124 万，可能是预缴/期间/主体错分；合并口径需抵销。",
      "current": "集团表剔除；单店表保留并标注。",
      "options": "逐笔拆预缴与所属期；确认管理费定价。",
      "impact": "不影响集团利润，影响单店/总部费用。"
    },
    {
      "no": "C-14",
      "priority": "P1",
      "category": "资本性",
      "object": "资本性支出与押金",
      "amount": "资本性 1,178,046.46；押金 332,897.89；折旧 209,675.28",
      "question": "验收/投用日期未全，2025-07 前资产未纳入；峻语 100,000 已资本化。",
      "current": "36 个月直线摊销；押金为资产。",
      "options": "补验收/投用日期与前期资产台账。",
      "impact": "影响折旧与利润，不影响本期现金。"
    },
    {
      "no": "C-15",
      "priority": "P2",
      "category": "餐费宿舍",
      "object": "员工餐费/团建/宿舍归集",
      "amount": "餐费 145,135.98；团建 17,084.22；宿舍 120,000",
      "question": "门店/总部/福利划分影响单店成本；宿舍未按人数分摊。",
      "current": "餐费按付款门店归集；宿舍留在总部。",
      "options": "按实际用餐门店/人数分摊。",
      "impact": "影响单店贡献与总部成本，集团利润不变。"
    },
    {
      "no": "C-17",
      "priority": "P2",
      "category": "劳务发票",
      "object": "劳务平台发票缺口",
      "amount": "系统成本 1,699,910.75；已收发票约 1,086,537.40；缺口约 431,599.94",
      "question": "天津腾石 2026-08~10 发票未到，税前扣除/合规风险。",
      "current": "管理口径按系统成本；发票台账另补。",
      "options": "催票/补票；确认平台服务费税率。",
      "impact": "不影响管理利润，影响税务扣除。"
    },
    {
      "no": "C-18",
      "priority": "P2",
      "category": "劳务明细",
      "object": "2025-07~09 劳务系统月度明细",
      "amount": "181,773.41 元",
      "question": "仅有平台发票合计，系统月度从 2025-10 起；无法看单月/单店。",
      "current": "合并为 2025Q3；按收入分摊给当期唯一门店。",
      "options": "补平台月度明细后重算。",
      "impact": "影响 2025Q3 单月/单店成本。"
    },
    {
      "no": "C-20",
      "priority": "P2",
      "category": "门店归属",
      "object": "门店/总部归属",
      "amount": "银行流水多数仅标 FY 总部",
      "question": "房租/餐费/耗材按供应商与用途推断，门店标签不足。",
      "current": "先按供应商/用途归集；总部房租留总部。",
      "options": "补门店标签/门店确认。",
      "impact": "单店损益可能失真。"
    },
    {
      "no": "C-21",
      "priority": "P2",
      "category": "未报销",
      "object": "未报销/未支付报销款",
      "amount": "2,178.62 元 / 5 笔",
      "question": "rituals 精油 250、AI 包月 402.92、AI 资源包 1,341.70、世纪汇图纸 86、过路费 98，均无银行流水。",
      "current": "现金口径暂不计入。",
      "options": "确认已发生/待付后并入相应类别。",
      "impact": "影响成本与现金口径。"
    }
  ],
  "questions": [
    {
      "no": "Q-R06",
      "question": "非预收来源券如何确认收入？",
      "why": "礼品卡/手工券核销 44,369.63，营销赠券 1,666.50，无 source order。",
      "risk": "若全部确认收入，可能缺少售卡收款匹配；若不计，门店耗卡收入少计。",
      "default": "礼品卡走 2204.01 并匹配售卡收款；赠券走营销费用；未匹配部分挂待确认。",
      "needed": "确认礼品卡售卡/发放台账与赠券税务处理。"
    },
    {
      "no": "Q-R09",
      "question": "美团 38 元会员卡收入是否纳入？",
      "why": "当前美团明细只有团购/预订，38 元卡不在单张团购券内。",
      "risk": "会员卡收入与核销缺失，美团收入可能少计。",
      "default": "暂不纳入，新建 S-21 待补。",
      "needed": "向美团导出会员卡订单/核销明细。"
    },
    {
      "no": "Q-R10",
      "question": "美团账户级 11,919.28 如何归属？",
      "why": "账户级推广/返利行，未标门店；门店收入合计少此数。",
      "risk": "若摊入门店，单店收入虚增；若不摊，集团收入与门店合计不平。",
      "default": "保留账户级，集团收入单列；管理费不按未分摊收费。",
      "needed": "确认是否按门店活动归集。"
    },
    {
      "no": "Q-R12",
      "question": "礼品卡台账缺口 195,900 如何处理？",
      "why": "194 张无发放时间/台账；D-35 100,702.84 vs 台账 81,237.74；银行到账 12,997.56。",
      "risk": "售卡收款与核销无法闭环，预收/收入可能错配。",
      "default": "未匹配挂 2204.01，不确认收入。",
      "needed": "补礼品卡销售/发放/核销台账，逐笔认领银行到账。"
    },
    {
      "no": "Q-R14",
      "question": "2025-07 前是否有线下收入？",
      "why": "系统首笔订单 2025-07-02；开业前可能已有线下收款。",
      "risk": "若存在，历史收入少计。",
      "default": "暂不补假数据，标注待确认。",
      "needed": "提供 2025-07 前银行/手工台账。"
    },
    {
      "no": "Q-R15",
      "question": "美团提现超额 27,503.89 如何处理？",
      "why": "R-09 已列收入；提现大于结算，累计差 -27,503.89（2026-10 为 -11,799.14）。",
      "risk": "若直接补收入会重复；若不查，银行与收入桥无法闭合。",
      "default": "保留 1012 归零 + 1221/2241 调平，不直接补收入。",
      "needed": "确认提现超额性质（预提/跨期/错账）。"
    },
    {
      "no": "Q-R17",
      "question": "直接退款无汇付流水 666.00 是否冲减？",
      "why": "订单 29409 退款申请已通过，但无 refund_hf_seq_id，可能线下退/改单。",
      "risk": "若实际退款未冲，收入高估；若未退，冲减会少计收入。",
      "default": "未见流水前不冲减。",
      "needed": "确认是否实际退款并提供凭证。"
    },
    {
      "no": "Q-R18",
      "question": "待审批退款 2,387.92 是否计提？",
      "why": "12 笔 refund_status=0，pass_time 为空，未实际退款。",
      "risk": "提前冲减会少计收入。",
      "default": "审批通过后按退款日期冲减，当前不处理。",
      "needed": "确认审批进度。"
    },
    {
      "no": "Q-R20",
      "question": "现金退款 6,056.75 如何核对？",
      "why": "s_order.has_refund_amount 对现金不记退款；refund_apply 有 pass_time。",
      "risk": "现金退款未冲减，现金收入高估。",
      "default": "按退款申请日期冲减现金收入，保留门店签字单。",
      "needed": "提供现金退款签字单/门店确认。"
    },
    {
      "no": "Q-R21",
      "question": "礼品卡/手工券无源单 44,369.63 如何匹配？",
      "why": "type=4 券 state=0，source order_id 为空，与售卡收款无法一一对应。",
      "risk": "预收与收入无法闭环。",
      "default": "未匹配挂 2204.01。",
      "needed": "建立券-售卡-银行到账匹配。"
    }
  ],
  "notes": [
    "2025-07~09 劳务仅有平台发票合计 181,773.41，系统月度明细缺失，合并为 2025Q3（C-18）。",
    "美团推广 886,208.42 为账户级投放，按门店收入占比分摊；不是门店实际推广消耗（Q-R10 / 成本 05）。",
    "总部/宿舍房租 706,168.41 未拆门店，留在总部成本；总部房租 586,168.41、宿舍 120,000（C-10/C-15/C-20）。",
    "2025Q3 劳务未拆门店，按收入分摊给当期唯一门店来福士；2026-01 起世纪汇开业，按门店收入占比分摊。",
    "资本性支出 1,178,046.46 为资产，不进入利润；本期折旧 209,675.28 已计入总部成本（C-14）。",
    "待确认 53,573.75 未入账，主表不含；银行 29,847.94 + 报销 23,725.81（C-06/C-07/C-08/C-09/C-21）。",
    "内部管理费 677,480.89、内部划拨 1,920,210 为集团内部，合并口径剔除；单店表保留并标注（C-13）。",
    "美团技术服务费 166,222.64 为收入抵减；收入按 R-09 总额列示，故在成本页单列扣减，不并入成本 v2.2 合计（C-12）。",
    "卡券耗卡 653,805.64 为券核销确认收入，不是估算；其中预收来源 607,769.51、礼品卡/手工 44,369.63、营销赠券 1,666.50（Q-R06/Q-R21）。",
    "收入 4,272,805.36 = 门店 4,260,886.08 + 账户级美团 11,919.28；成本 5,002,504.76；集团经营利润 -895,922.04。"
  ]
}
