// 管理口径 v3 快照 · 2025-07—2026-10（D-55/D-56：世纪汇开办费与云阶单列、宿舍 50/50、总部代付划转）
// 由财务工作区 06-报表/管理报表/可视化demo_v3/build_presence_bundle.py 生成。
// 仅经鉴权接口下发，不进入前端静态资源。
export const MANAGEMENT_DASHBOARD_SNAPSHOT: Record<string, unknown> = {
  "meta": {
    "title": "Full愈 管理损益驾驶舱",
    "subtitle": "轻疗两家在营门店 · 世纪汇开办费 · 云阶",
    "period": "2025-07 至 2026-10",
    "periodLabel": "16 个月",
    "currency": "人民币元",
    "asOf": "2026-12-07",
    "status": "管理口径 v3 · D-55/D-56 · 未入账 · 待确认",
    "source": "单店管理损益 v3 + 收入清洗 v1 + 成本管理口径 v3.1 + 劳务服务费 v1",
    "basis": "D-55/D-56：世纪汇 2026-01 开业，开业前直接人工/租金进开办费；开业前共同费用归富愈；云阶单列；租金 max(保底, 12%含税收入)+固定物业；宿舍/餐费/团建开业后 50/50；15% 管理费进门店、总部计收入、集团抵销。"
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
  "monthly": {
    "FU": {
      "2025-07": {
        "revenue": 62359.43,
        "directCost": 108908.11,
        "directContribution": -46548.68,
        "managementFee": 9915.14,
        "afterFeeContribution": -56463.82
      },
      "2025-08": {
        "revenue": 127460.04,
        "directCost": 162715.22,
        "directContribution": -35255.18,
        "managementFee": 20266.15,
        "afterFeeContribution": -55521.33
      },
      "2025-09": {
        "revenue": 122897.6,
        "directCost": 116504.38,
        "directContribution": 6393.22,
        "managementFee": 19540.72,
        "afterFeeContribution": -13147.5
      },
      "2025-10": {
        "revenue": 134658.04,
        "directCost": 129509.33,
        "directContribution": 5148.71,
        "managementFee": 21410.63,
        "afterFeeContribution": -16261.92
      },
      "2025-11": {
        "revenue": 149825.0,
        "directCost": 133284.64,
        "directContribution": 16540.36,
        "managementFee": 23822.18,
        "afterFeeContribution": -7281.82
      },
      "2025-12": {
        "revenue": 205867.32,
        "directCost": 173366.76,
        "directContribution": 32500.56,
        "managementFee": 32732.91,
        "afterFeeContribution": -232.35
      },
      "2026-01": {
        "revenue": 189472.62,
        "directCost": 198068.46,
        "directContribution": -8595.84,
        "managementFee": 30126.14,
        "afterFeeContribution": -38721.98
      },
      "2026-02": {
        "revenue": 139068.45,
        "directCost": 135910.59,
        "directContribution": 3157.86,
        "managementFee": 22111.89,
        "afterFeeContribution": -18954.03
      },
      "2026-03": {
        "revenue": 157847.94,
        "directCost": 180933.49,
        "directContribution": -23085.55,
        "managementFee": 25097.82,
        "afterFeeContribution": -48183.37
      },
      "2026-04": {
        "revenue": 184324.25,
        "directCost": 181480.75,
        "directContribution": 2843.5,
        "managementFee": 29307.56,
        "afterFeeContribution": -26464.06
      },
      "2026-05": {
        "revenue": 213078.17,
        "directCost": 271951.79,
        "directContribution": -58873.62,
        "managementFee": 33879.43,
        "afterFeeContribution": -92753.05
      },
      "2026-06": {
        "revenue": 208498.03,
        "directCost": 180096.14,
        "directContribution": 28401.89,
        "managementFee": 33151.18,
        "afterFeeContribution": -4749.29
      },
      "2026-07": {
        "revenue": 186115.68,
        "directCost": 198550.4,
        "directContribution": -12434.72,
        "managementFee": 29592.39,
        "afterFeeContribution": -42027.11
      },
      "2026-08": {
        "revenue": 213630.93,
        "directCost": 197829.53,
        "directContribution": 15801.4,
        "managementFee": 33967.32,
        "afterFeeContribution": -18165.92
      },
      "2026-09": {
        "revenue": 180463.54,
        "directCost": 167051.78,
        "directContribution": 13411.76,
        "managementFee": 28693.7,
        "afterFeeContribution": -15281.94
      },
      "2026-10": {
        "revenue": 143457.16,
        "directCost": 124836.87,
        "directContribution": 18620.29,
        "managementFee": 22809.68,
        "afterFeeContribution": -4189.39
      }
    },
    "SJ": {
      "2025-07": {
        "revenue": 0.0,
        "directCost": 0.0,
        "directContribution": 0.0,
        "managementFee": 0.0,
        "afterFeeContribution": 0.0
      },
      "2025-08": {
        "revenue": 0.0,
        "directCost": 0.0,
        "directContribution": 0.0,
        "managementFee": 0.0,
        "afterFeeContribution": 0.0
      },
      "2025-09": {
        "revenue": 0.0,
        "directCost": 0.0,
        "directContribution": 0.0,
        "managementFee": 0.0,
        "afterFeeContribution": 0.0
      },
      "2025-10": {
        "revenue": 0.0,
        "directCost": 0.0,
        "directContribution": 0.0,
        "managementFee": 0.0,
        "afterFeeContribution": 0.0
      },
      "2025-11": {
        "revenue": 0.0,
        "directCost": 0.0,
        "directContribution": 0.0,
        "managementFee": 0.0,
        "afterFeeContribution": 0.0
      },
      "2025-12": {
        "revenue": 0.0,
        "directCost": 0.0,
        "directContribution": 0.0,
        "managementFee": 0.0,
        "afterFeeContribution": 0.0
      },
      "2026-01": {
        "revenue": 77887.78,
        "directCost": 77553.39,
        "directContribution": 334.39,
        "managementFee": 12384.16,
        "afterFeeContribution": -12049.77
      },
      "2026-02": {
        "revenue": 153869.96,
        "directCost": 146178.95,
        "directContribution": 7691.01,
        "managementFee": 24465.32,
        "afterFeeContribution": -16774.31
      },
      "2026-03": {
        "revenue": 158443.94,
        "directCost": 153702.73,
        "directContribution": 4741.21,
        "managementFee": 25192.59,
        "afterFeeContribution": -20451.38
      },
      "2026-04": {
        "revenue": 156692.86,
        "directCost": 129582.53,
        "directContribution": 27110.33,
        "managementFee": 24914.17,
        "afterFeeContribution": 2196.16
      },
      "2026-05": {
        "revenue": 172306.38,
        "directCost": 184923.5,
        "directContribution": -12617.12,
        "managementFee": 27396.72,
        "afterFeeContribution": -40013.84
      },
      "2026-06": {
        "revenue": 172732.28,
        "directCost": 125187.63,
        "directContribution": 47544.65,
        "managementFee": 27464.43,
        "afterFeeContribution": 20080.22
      },
      "2026-07": {
        "revenue": 186952.05,
        "directCost": 173592.33,
        "directContribution": 13359.72,
        "managementFee": 29725.38,
        "afterFeeContribution": -16365.66
      },
      "2026-08": {
        "revenue": 206038.02,
        "directCost": 177794.07,
        "directContribution": 28243.95,
        "managementFee": 32760.04,
        "afterFeeContribution": -4516.09
      },
      "2026-09": {
        "revenue": 208115.43,
        "directCost": 153363.43,
        "directContribution": 54752.0,
        "managementFee": 33090.35,
        "afterFeeContribution": 21661.65
      },
      "2026-10": {
        "revenue": 148823.18,
        "directCost": 145552.37,
        "directContribution": 3270.81,
        "managementFee": 23662.89,
        "afterFeeContribution": -20392.08
      }
    },
    "YJ": {
      "2025-07": {
        "revenue": 0.0,
        "directCost": 0.0,
        "directContribution": 0.0,
        "managementFee": 0.0,
        "afterFeeContribution": 0.0
      },
      "2025-08": {
        "revenue": 0.0,
        "directCost": 0.0,
        "directContribution": 0.0,
        "managementFee": 0.0,
        "afterFeeContribution": 0.0
      },
      "2025-09": {
        "revenue": 0.0,
        "directCost": 0.0,
        "directContribution": 0.0,
        "managementFee": 0.0,
        "afterFeeContribution": 0.0
      },
      "2025-10": {
        "revenue": 0.0,
        "directCost": 0.0,
        "directContribution": 0.0,
        "managementFee": 0.0,
        "afterFeeContribution": 0.0
      },
      "2025-11": {
        "revenue": 0.0,
        "directCost": 0.0,
        "directContribution": 0.0,
        "managementFee": 0.0,
        "afterFeeContribution": 0.0
      },
      "2025-12": {
        "revenue": 0.0,
        "directCost": 0.0,
        "directContribution": 0.0,
        "managementFee": 0.0,
        "afterFeeContribution": 0.0
      },
      "2026-01": {
        "revenue": 0.0,
        "directCost": 0.0,
        "directContribution": 0.0,
        "managementFee": 0.0,
        "afterFeeContribution": 0.0
      },
      "2026-02": {
        "revenue": 0.0,
        "directCost": 0.0,
        "directContribution": 0.0,
        "managementFee": 0.0,
        "afterFeeContribution": 0.0
      },
      "2026-03": {
        "revenue": 0.0,
        "directCost": 0.0,
        "directContribution": 0.0,
        "managementFee": 0.0,
        "afterFeeContribution": 0.0
      },
      "2026-04": {
        "revenue": 0.0,
        "directCost": 0.0,
        "directContribution": 0.0,
        "managementFee": 0.0,
        "afterFeeContribution": 0.0
      },
      "2026-05": {
        "revenue": 0.0,
        "directCost": 0.0,
        "directContribution": 0.0,
        "managementFee": 0.0,
        "afterFeeContribution": 0.0
      },
      "2026-06": {
        "revenue": 0.0,
        "directCost": 0.0,
        "directContribution": 0.0,
        "managementFee": 0.0,
        "afterFeeContribution": 0.0
      },
      "2026-07": {
        "revenue": 0.0,
        "directCost": 0.0,
        "directContribution": 0.0,
        "managementFee": 0.0,
        "afterFeeContribution": 0.0
      },
      "2026-08": {
        "revenue": 0.0,
        "directCost": 56635.25,
        "directContribution": -56635.25,
        "managementFee": 0.0,
        "afterFeeContribution": -56635.25
      },
      "2026-09": {
        "revenue": 0.0,
        "directCost": 0.0,
        "directContribution": 0.0,
        "managementFee": 0.0,
        "afterFeeContribution": 0.0
      },
      "2026-10": {
        "revenue": 0.0,
        "directCost": 1000.0,
        "directContribution": -1000.0,
        "managementFee": 0.0,
        "afterFeeContribution": -1000.0
      }
    },
    "OPEN": {
      "2025-10": {
        "sjLabor": 14944.55,
        "sjRent": 0.0,
        "sjTotal": 14944.55,
        "yjRent": 0.0,
        "total": 14944.55,
        "revenue": 0.0,
        "directCost": 14944.55,
        "directContribution": -14944.55,
        "managementFee": 0.0,
        "afterFeeContribution": -14944.55
      },
      "2025-11": {
        "sjLabor": 10879.5,
        "sjRent": 55269.54,
        "sjTotal": 66149.04,
        "yjRent": 0.0,
        "total": 66149.04,
        "revenue": 0.0,
        "directCost": 66149.04,
        "directContribution": -66149.04,
        "managementFee": 0.0,
        "afterFeeContribution": -66149.04
      },
      "2025-12": {
        "sjLabor": 16533.99,
        "sjRent": 10557.5,
        "sjTotal": 27091.49,
        "yjRent": 0.0,
        "total": 27091.49,
        "revenue": 0.0,
        "directCost": 27091.49,
        "directContribution": -27091.49,
        "managementFee": 0.0,
        "afterFeeContribution": -27091.49
      },
      "2026-08": {
        "yjRent": 56635.25,
        "sjLabor": 0.0,
        "sjRent": 0.0,
        "sjTotal": 0.0,
        "total": 56635.25,
        "revenue": 0.0,
        "directCost": 56635.25,
        "directContribution": -56635.25,
        "managementFee": 0.0,
        "afterFeeContribution": -56635.25
      },
      "2026-10": {
        "yjRent": 1000.0,
        "sjLabor": 0.0,
        "sjRent": 0.0,
        "sjTotal": 0.0,
        "total": 1000.0,
        "revenue": 0.0,
        "directCost": 1000.0,
        "directContribution": -1000.0,
        "managementFee": 0.0,
        "afterFeeContribution": -1000.0
      },
      "2025-07": {
        "sjLabor": 0.0,
        "sjRent": 0.0,
        "sjTotal": 0.0,
        "yjRent": 0.0,
        "total": 0.0,
        "revenue": 0.0,
        "directCost": 0.0,
        "directContribution": 0.0,
        "managementFee": 0.0,
        "afterFeeContribution": 0.0
      },
      "2025-08": {
        "sjLabor": 0.0,
        "sjRent": 0.0,
        "sjTotal": 0.0,
        "yjRent": 0.0,
        "total": 0.0,
        "revenue": 0.0,
        "directCost": 0.0,
        "directContribution": 0.0,
        "managementFee": 0.0,
        "afterFeeContribution": 0.0
      },
      "2025-09": {
        "sjLabor": 0.0,
        "sjRent": 0.0,
        "sjTotal": 0.0,
        "yjRent": 0.0,
        "total": 0.0,
        "revenue": 0.0,
        "directCost": 0.0,
        "directContribution": 0.0,
        "managementFee": 0.0,
        "afterFeeContribution": 0.0
      },
      "2026-01": {
        "sjLabor": 0.0,
        "sjRent": 0.0,
        "sjTotal": 0.0,
        "yjRent": 0.0,
        "total": 0.0,
        "revenue": 0.0,
        "directCost": 0.0,
        "directContribution": 0.0,
        "managementFee": 0.0,
        "afterFeeContribution": 0.0
      },
      "2026-02": {
        "sjLabor": 0.0,
        "sjRent": 0.0,
        "sjTotal": 0.0,
        "yjRent": 0.0,
        "total": 0.0,
        "revenue": 0.0,
        "directCost": 0.0,
        "directContribution": 0.0,
        "managementFee": 0.0,
        "afterFeeContribution": 0.0
      },
      "2026-03": {
        "sjLabor": 0.0,
        "sjRent": 0.0,
        "sjTotal": 0.0,
        "yjRent": 0.0,
        "total": 0.0,
        "revenue": 0.0,
        "directCost": 0.0,
        "directContribution": 0.0,
        "managementFee": 0.0,
        "afterFeeContribution": 0.0
      },
      "2026-04": {
        "sjLabor": 0.0,
        "sjRent": 0.0,
        "sjTotal": 0.0,
        "yjRent": 0.0,
        "total": 0.0,
        "revenue": 0.0,
        "directCost": 0.0,
        "directContribution": 0.0,
        "managementFee": 0.0,
        "afterFeeContribution": 0.0
      },
      "2026-05": {
        "sjLabor": 0.0,
        "sjRent": 0.0,
        "sjTotal": 0.0,
        "yjRent": 0.0,
        "total": 0.0,
        "revenue": 0.0,
        "directCost": 0.0,
        "directContribution": 0.0,
        "managementFee": 0.0,
        "afterFeeContribution": 0.0
      },
      "2026-06": {
        "sjLabor": 0.0,
        "sjRent": 0.0,
        "sjTotal": 0.0,
        "yjRent": 0.0,
        "total": 0.0,
        "revenue": 0.0,
        "directCost": 0.0,
        "directContribution": 0.0,
        "managementFee": 0.0,
        "afterFeeContribution": 0.0
      },
      "2026-07": {
        "sjLabor": 0.0,
        "sjRent": 0.0,
        "sjTotal": 0.0,
        "yjRent": 0.0,
        "total": 0.0,
        "revenue": 0.0,
        "directCost": 0.0,
        "directContribution": 0.0,
        "managementFee": 0.0,
        "afterFeeContribution": 0.0
      },
      "2026-09": {
        "sjLabor": 0.0,
        "sjRent": 0.0,
        "sjTotal": 0.0,
        "yjRent": 0.0,
        "total": 0.0,
        "revenue": 0.0,
        "directCost": 0.0,
        "directContribution": 0.0,
        "managementFee": 0.0,
        "afterFeeContribution": 0.0
      }
    },
    "ALL": {
      "2025-07": {
        "revenue": 62359.43,
        "directCost": 108908.11,
        "directContribution": -46548.68,
        "managementFee": 9915.14,
        "afterFeeContribution": -56463.82
      },
      "2025-08": {
        "revenue": 127460.04,
        "directCost": 162715.22,
        "directContribution": -35255.18,
        "managementFee": 20266.15,
        "afterFeeContribution": -55521.33
      },
      "2025-09": {
        "revenue": 122897.6,
        "directCost": 116504.38,
        "directContribution": 6393.22,
        "managementFee": 19540.72,
        "afterFeeContribution": -13147.5
      },
      "2025-10": {
        "revenue": 134658.04,
        "directCost": 129509.33,
        "directContribution": 5148.71,
        "managementFee": 21410.63,
        "afterFeeContribution": -16261.92
      },
      "2025-11": {
        "revenue": 149825.0,
        "directCost": 133284.64,
        "directContribution": 16540.36,
        "managementFee": 23822.18,
        "afterFeeContribution": -7281.82
      },
      "2025-12": {
        "revenue": 205867.32,
        "directCost": 173366.76,
        "directContribution": 32500.56,
        "managementFee": 32732.91,
        "afterFeeContribution": -232.35
      },
      "2026-01": {
        "revenue": 267360.4,
        "directCost": 275621.85,
        "directContribution": -8261.45,
        "managementFee": 42510.3,
        "afterFeeContribution": -50771.75
      },
      "2026-02": {
        "revenue": 292938.41,
        "directCost": 282089.54,
        "directContribution": 10848.87,
        "managementFee": 46577.21,
        "afterFeeContribution": -35728.34
      },
      "2026-03": {
        "revenue": 316291.88,
        "directCost": 334636.22,
        "directContribution": -18344.34,
        "managementFee": 50290.41,
        "afterFeeContribution": -68634.75
      },
      "2026-04": {
        "revenue": 341017.11,
        "directCost": 311063.28,
        "directContribution": 29953.83,
        "managementFee": 54221.73,
        "afterFeeContribution": -24267.9
      },
      "2026-05": {
        "revenue": 385384.55,
        "directCost": 456875.29,
        "directContribution": -71490.74,
        "managementFee": 61276.15,
        "afterFeeContribution": -132766.89
      },
      "2026-06": {
        "revenue": 381230.31,
        "directCost": 305283.77,
        "directContribution": 75946.54,
        "managementFee": 60615.61,
        "afterFeeContribution": 15330.93
      },
      "2026-07": {
        "revenue": 373067.73,
        "directCost": 372142.73,
        "directContribution": 925.0,
        "managementFee": 59317.77,
        "afterFeeContribution": -58392.77
      },
      "2026-08": {
        "revenue": 419668.95,
        "directCost": 375623.6,
        "directContribution": 44045.35,
        "managementFee": 66727.36,
        "afterFeeContribution": -22682.01
      },
      "2026-09": {
        "revenue": 388578.97,
        "directCost": 320415.21,
        "directContribution": 68163.76,
        "managementFee": 61784.05,
        "afterFeeContribution": 6379.71
      },
      "2026-10": {
        "revenue": 292280.34,
        "directCost": 270389.24,
        "directContribution": 21891.1,
        "managementFee": 46472.57,
        "afterFeeContribution": -24581.47
      }
    }
  },
  "opening": {
    "sjLabor": 42358.04,
    "sjRent": 65827.04,
    "sjTotal": 108185.08,
    "yjRent": 57635.25,
    "yjTotal": 57635.25,
    "total": 165820.33
  },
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
  ]
}
