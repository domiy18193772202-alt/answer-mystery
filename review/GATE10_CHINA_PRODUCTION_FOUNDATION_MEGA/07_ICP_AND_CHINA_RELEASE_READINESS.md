# ICP and China Release Readiness

访问日期：2026-09-08。本文是工程发行准备记录，不是法律意见；省份、主体、接入商和平台后台可能产生更具体要求，最终以主管机关、接入商和微信实际提交界面为准。

## 结论分层

### VERIFIED_OFFICIAL

1. 在中国大陆提供非经营性互联网信息服务实行备案；未经备案不得从事该服务。经营性互联网信息服务实行许可制度。来源：工业和信息化部《互联网信息服务管理办法》修订规章，以及国家市场监督管理总局公开的《互联网信息服务管理办法》文本。
2. 工信部 2023 年移动互联网应用程序备案通知覆盖 APP 分发平台，并明确小程序等属于通知语境中的分发/应用形态；境内从事互联网信息服务的 APP 主办者应履行备案手续，新开展业务应先备案后提供服务，网络接入/分发平台核验真实身份、网络资源等信息。
3. 网站备案信息与编号存在展示义务；APP 也应在显著位置标明备案编号并按要求链接备案系统。
4. 微信小程序网络请求受到平台合法域名/TLS 网络规则约束；Answer Mystery 未来必须在微信后台配置自己控制的 HTTPS request 与资源相关域名。

### LIKELY（需要具体接入商/主体确认）

1. 若主站、API 与 assets 位于同一已备案主域的子域，通常可以共享主域备案关系，但新增接入、APP 备案域名填写层级、CDN 回源和跨云接入仍可能需要接入商核验。
2. 域名持有者/实名认证信息、备案主办者和拟用接入资源需要一致或满足当地/接入商规则。腾讯云官方备案文档给出相关平台操作要求，但这属于服务商实施规则，不能替代全国统一法律结论。
3. 使用中国大陆服务器/接入资源时，域名与互联网信息服务备案是发布前关键依赖；仅在境外部署是否适合产品、微信访问质量和监管义务，需要法律与平台联合确认，不能用作规避方案。

### NEEDS_EXTERNAL_CONFIRMATION

1. Answer Mystery 当前服务究竟属于经营性还是非经营性互联网信息服务；未来会员、支付、广告、返利会改变事实基础，必须由主体/律师/接入商确认，不能由代码仓库决定。
2. 网站备案主体与小程序备案主体的最终一致性、个人转个体工商户/企业时的迁移流程，以及具体省份材料。
3. API、assets/CDN 和可选 admin host 在选定接入商处的备案/接入要求。
4. 公安机关互联网安全备案是否适用、何时办理、在哪一地办理。深圳公安公开了本地网站公安备案流程和编号展示方式，但它只能作为地方实施例，不能直接推广为本项目的全国确定结论。
5. 内容、类目、人格娱乐测试、人物 IP/素材可能需要的额外许可或资质。

## 网站、APP/小程序与域名工作流

```text
确定合法主体与真实服务类目
  -> 确定域名 registrant / 主办者
  -> 选择中国大陆接入服务与服务器架构
  -> 网站 ICP / APP(小程序)备案材料与核验
  -> 取得并展示适用备案编号
  -> HTTPS 证书、DNS、API/assets origins
  -> 微信后台合法域名、隐私与类目配置
  -> staging 联调与人工审核
```

ICP备案、APP/小程序备案、微信服务类目和微信审核是不同控制面；完成其中一个不自动完成其他事项。

## 来源台账

| SOURCE                                                                                                                                                            | ACCESS_DATE | 类型                       | CONFIDENCE  | 用途与限制                                                      |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | -------------------------- | ----------- | --------------------------------------------------------------- |
| [工信部：非经营性互联网信息服务备案管理办法（修订）](https://www.miit.gov.cn/gyhxxhb/jgsj/cyzcyfgs/bmgz/xxtxl/art/2024/art_84a0cfa0ebd049bbbe751dca9a008e56.html) | 2026-09-08  | OFFICIAL / 中国政府        | HIGH        | 核对非经营性备案、不得无备案提供服务、编号展示及法定办理条款。  |
| [工信部：关于开展移动互联网应用程序备案工作的通知](https://www.miit.gov.cn/zwgk/zcwj/wjfb/tz/art/2023/art_920db564162e4312916a01bed6540ad8.html)                  | 2026-09-08  | OFFICIAL / 中国政府        | HIGH        | 核对 APP/小程序备案范围、先备案后服务、真实身份与网络资源核验。 |
| [市场监管总局公开：互联网信息服务管理办法](https://www.samr.gov.cn/zw/zfxxgk/fdzdgknr/bgt/art/2023/art_483f0dd8eb1b4dc5961e4e008bd4a083.html)                     | 2026-09-08  | OFFICIAL / 中国政府        | HIGH        | 核对经营性许可与非经营性备案的制度区分；不据此替项目自行定性。  |
| [微信开放文档：小程序网络](https://developers.weixin.qq.com/miniprogram/dev/framework/ability/network.html)                                                       | 2026-09-08  | OFFICIAL / 微信            | HIGH        | 合法域名与网络边界；具体后台可选项仍以届时控制台为准。          |
| [腾讯云：域名与备案主体相关备案说明](https://cloud.tencent.com/document/product/243/18905)                                                                        | 2026-09-08  | OFFICIAL_VENDOR / 云服务商 | MEDIUM_HIGH | 接入商实务、域名层级和主体核验示例；不可泛化为法律意见。        |
| [腾讯云：个人备案说明](https://cloud.tencent.com/document/product/243/73180)                                                                                      | 2026-09-08  | OFFICIAL_VENDOR / 云服务商 | MEDIUM      | 个人主体接入材料与限制示例；省份差异需确认。                    |
| [腾讯云：单位备案说明](https://cloud.tencent.com/document/product/243/18911)                                                                                      | 2026-09-08  | OFFICIAL_VENDOR / 云服务商 | MEDIUM      | 企业/单位接入材料示例；以实际接入商为准。                       |
| [深圳市公安局：互联网网站安全服务平台网上办理流程](https://ga.sz.gov.cn/ZT/HLWSYSQ/WSBLLC/content/post_10206896.html)                                             | 2026-09-08  | OFFICIAL_LOCAL / 地方政府  | MEDIUM      | 仅证明深圳存在该本地流程和编号展示说明；项目适用性待属地确认。  |

## 当前回执

```text
ICP_READINESS=PASS_RESEARCH_AND_ARCHITECTURE_ONLY
REAL_DOMAIN=PENDING
ICP_FILING=PENDING
PUBLIC_SECURITY_FILING=PENDING_NEEDS_LOCAL_CONFIRMATION
REAL_HTTPS_DEPLOYMENT=PENDING
ICP_SUBMISSION_PERFORMED=NO
```
