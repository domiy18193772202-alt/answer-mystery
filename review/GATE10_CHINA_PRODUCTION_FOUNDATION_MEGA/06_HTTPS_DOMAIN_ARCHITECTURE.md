# HTTPS and Domain Architecture

## 推荐逻辑角色

本 Gate 不选择、购买或注册具体域名。建议先把角色分开，再由未来主体、备案和运维方案决定是否合并为同一 host：

| 角色                  | 用途                                    | 微信侧关系                                              |
| --------------------- | --------------------------------------- | ------------------------------------------------------- |
| 主品牌站 / Web client | 产品说明、Web 体验、隐私与联系页、SEO   | 网站备案与 HTTPS；不必等同 API host。                   |
| API origin            | 小程序登录、Guest、答题、结果、分享 API | 未来配置为微信 `request` 合法域名。                     |
| Asset origin / CDN    | 已批准人物图与静态资源                  | 未来按调用方式配置 download/image 相关合法域名。        |
| Studio/admin（可选）  | 内部内容运营                            | 最好独立访问控制；不公开给小程序，也不共享宽泛 cookie。 |

可以采用同一 registrable domain 下的不同 subdomain，降低品牌、证书与备案管理复杂度；也可在合规和云资源需要时分开。当前文档不把 `api.<domain>` 或 `assets.<domain>` 固化为必须方案。

## Origin contract

Release origin 必须：

- `https:`；
- 非 `localhost`、`127.0.0.1`、`::1`；
- 没有 username/password；
- path 必须 `/`，没有 query/hash；
- 显式注入，缺失立即失败；
- 小程序客户端只接受编译期受控 origin，不接受运行时任意 host。

负向测试覆盖 HTTP production host、production loopback、带 path、带 userinfo 和 malformed URL。WECHAT_DEV 只额外允许显式 loopback HTTP，便于开发者工具；不会把该例外带进 staging/production。

## Cookie 与 CORS

Web browser mutation 继续精确校验 configured origin；session cookie 为 `httpOnly`、`sameSite=lax`、path `/`，production 或非 loopback 时 `secure`。小程序使用 header bearer-style opaque token，不依赖跨站 cookie。未来如果 Web/API 拆 host，应保持最小 CORS allowlist，不使用 `*` + credentials，也不把 admin cookie domain 放宽到全部子域。

## TLS 与证书

未来每个公网 origin 都要有平台接受的有效 HTTPS 证书、完整链、正确 SNI/hostname 与自动续期监控。是否使用 wildcard、独立证书或云托管证书是运维选择；Gate 10 未签发任何证书。

## 域名候选的人工决策条件

- 可注册且不侵犯他人商标/域名权益；
- registrant/备案主体与未来主体方案能够保持一致；
- 支持品牌站、API、assets 的长期命名；
- 能在拟用中国大陆接入商完成所需备案/接入；
- 能配置微信后台合法域名并满足 HTTPS；
- DNS、证书、CDN、日志和事故切换有明确所有者；
- 不依赖把个人主体硬套到错误服务类目。

```text
DOMAIN_ARCHITECTURE=PASS_DESIGN_ONLY
HTTPS_ORIGIN_GUARD=PASS
PRODUCTION_LOCALHOST_ALLOWED=NO
REAL_DOMAIN=PENDING
REAL_HTTPS_DEPLOYMENT=PENDING
DOMAIN_PURCHASE_PERFORMED=NO
```
