# Remote Asset and Commercial Approval Gate

## 三态资源策略

| 环境                               | 资源行为                                                                        |
| ---------------------------------- | ------------------------------------------------------------------------------- |
| LOCAL_REVIEW                       | 允许登记过的本地 review asset，用于开发者工具与人工视觉复审；明确不是商业批准。 |
| WECHAT_DEV                         | 可使用显式配置的 HTTPS/loopback dev asset origin，并保留失败 fallback。         |
| STAGING_FUTURE / PRODUCTION_FUTURE | 只读取 production manifest 中双批准且 HTTPS 合法的 remote entry。               |

`resolveMiniappAssetUrl` 是小程序唯一资源解析入口。production manifest schema 要求 `sourceReference`、`remoteUrl`、`reviewStatus` 和 `commercialUseApproved`；只有：

```text
reviewStatus=approved
AND
commercialUseApproved=true
AND
remoteUrl is non-loopback HTTPS
```

才可进入 production resolver。重复 source reference 或非法 URL 会令 readiness/build guard 失败。

## 当前状态

`apps/wechat-miniapp/config/production-assets.json` 是空数组。这代表“没有任何图片被擅自视为可商用”，不是缺陷掩盖。当前生产构建使用文本/稳态视觉 fallback；不会把 Gate 9 的 6 张 local review 人物图复制进 dist。

诸葛亮等已有资产仍为 `pending-human-review`、`commercialUseApproved=false`，没有被改写或自动晋级。Gate 10 只实现闸门，不判断版权链或商业授权真实性。

## CDN / 合法域名

- API request origin 与 asset/download origin 可分离，但均由配置控制且 release 只接受 HTTPS non-loopback。
- 不写死云厂商；未来 CDN 要配置证书、缓存刷新、origin allowlist、日志与故障切换。
- 图片加载超时或失败时必须显示稳定 fallback；Result 主内容不能因 CDN 失败整页不可用。
- remote URL 不能由结果 payload 任意注入；只能由批准 manifest 的 `sourceReference` 解析。

## 验证证据

- production readiness：manifest 所有条目必须双批准，当前 `UNAPPROVED_PRODUCTION_ASSET_COUNT=0`。
- production dist：`assets/gate-7/` 文件数 0，图片文件数 0。
- hostile manifest test：未批准、HTTP、loopback 或不完整条目均被拒绝。
- 320/390 微信开发者工具 smoke 中 local review 人物 fallback/portrait 均 ready；该证据不构成商业授权。

```text
REMOTE_ASSET_ARCHITECTURE=PASS
COMMERCIAL_ASSET_GATE=PASS
UNAPPROVED_PRODUCTION_ASSET_COUNT=0
APPROVED_PRODUCTION_ASSET_COUNT=0
COMMERCIAL_ASSET_APPROVAL=PENDING
```
