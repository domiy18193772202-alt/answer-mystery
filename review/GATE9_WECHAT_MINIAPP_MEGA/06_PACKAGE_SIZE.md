# WeApp Package Size

审计命令：`pnpm gate9:package-size`。对象是最新 `apps/wechat-miniapp/dist`，不是 H5 产物。

## 完整性

```text
compileType=miniprogram
miniprogramRoot=./dist
appid_mode=TOURIST_PLACEHOLDER
page_count=7
tab_paths=pages/home/index,pages/mine/index
missing_page_outputs=0
page_webviews=0
```

## 真实体积

| 指标                   |                      数值 |
| ---------------------- | ------------------------: |
| 总产物                 |              769019 bytes |
| 主包                   | 757016 bytes / 739.27 KiB |
| `package-profile` 分包 |               12003 bytes |
| 文件数                 |                        38 |

## 主包构成

| 类别          |  Bytes | 主包占比 |
| ------------- | -----: | -------: |
| JavaScript    | 680940 |   89.95% |
| Styles        |  16287 |    2.15% |
| Markup        |  56634 |    7.48% |
| Configuration |   1755 |    0.23% |
| Images        |      0 |    0.00% |
| Other         |   1400 |    0.18% |

最大文件：

| 文件         |  Bytes |
| ------------ | -----: |
| `common.js`  | 311046 |
| `taro.js`    | 133000 |
| `vendors.js` | 102062 |
| `app.js`     |  96811 |
| `base.wxml`  |  56094 |

## 治理判断

- 当前主包远小于微信常见上限，Gate 9 审查范围内可接受。
- 人物/世界高清图没有被塞进主包；图片占用为 0。
- timeline/profile 已拆到 `package-profile`，避免主导航首次加载无关画像页面。
- Taro 构建警告指出 `common.js` 约 304 KiB 且没有异步 chunk；它不是构建失败，但生产扩展前应持续监控。
- 未来图片应使用经过来源/IP 审查的 CDN/合法 request-download 域名或按需分包，不能把六世界全部高清素材一次性塞入主包。
- 王者荣耀等 IP 相关素材继续遵守既有来源与二创边界；本 Gate 未生成替代人物并混入正式内容。

```text
WEAPP_MAIN_PACKAGE_SIZE=757016_BYTES_739.27_KiB
WEAPP_IMAGE_BYTES=0
```
