# 微信小程序错题本 (My Incorrect Questions Book)

## 项目简介
这是一个基于微信小程序云开发打造的“错题本”应用。旨在帮助学生和家长快速录入纸质错题，并通过 OCR 智能提取文字内容，支持按学科、掌握程度等维度进行科学分类管理和高效复习。

## 核心功能

### 1. 错题录入与智能识别
- **相册/拍照导入**：对接原生相册选择能力。
- **图片预处理**：支持预处理进入编辑模式（预留设计）。
- **OCR 智能识别**：对接**腾讯云通用文字识别（高精度版）**，精准提取题目文字，支持多段自动拼接；识别失败或特殊凭证自动降级到基础版兜底。即使 OCR 验证失败或无图片情况也支持手动录入。

### 2. 错题管理
- **多维度筛选**：支持按学科（语文、数学、英语等）、掌握程度（未掌握、模糊、已掌握）、时间范围（近7天、近30天、本月）等条件进行组合筛选。
- **关键字搜索**：支持搜索错题内容或学科名。
- **批量操作**：长按进入批量模式，支持批量删除、批量移动文件夹和批量标记掌握程度（比如：直接标记为5星已掌握）。
- **详细信息查看**：点击错题卡片放大查看题干详情与原图片。

## 目录结构
```text
/
├── cloudfunctions/             # 云函数核心逻辑目录
│   ├── errorQuestion/          # 错题核心 CRUD 及批量操作接口
│   ├── upload/                 # 腾讯云 OCR 接口调用与健康检查 (通用文字识别高精度版)
│   └── user/                   # 用户自动注册与状态静默登录
├── components/                 # 微信小程序自定义公共组件
│   ├── batch-toolbar/          # 底部批量操作工具栏
│   ├── empty-state/            # 列表空状态友好提示
│   ├── filter-drawer/          # 右侧边栏高级组合筛选抽屉
│   └── mistake-card/           # 错题列表流展示卡片（核心复用）
├── docs/                       # 项目文档与设计图目录
│   └── 微信小程序前端功能设计文档.md # 早期前端功能需求提炼
├── pages/                      # 应用程序页面
│   ├── home/                   # 首页模块
│   ├── mistake/                # 错题管理模块
│   │   ├── detail/             # 错题详情页
│   │   └── list/               # 错题列表页
│   ├── upload/                 # 错题录入模块
│   │   ├── edit/               # 图片编辑预处理页
│   │   ├── index/              # 上传引导入口页
│   │   └── ocr/                # OCR 识别结果校对与存库发布页
│   └── user/                   # 个人中心模块
│       ├── profile/            # 个人主页（修身）
│       ├── account/            # 账号管理（身份凭证）
│       ├── stats/              # 过往砚史（错题统计数据）
│       └── feedback/           # 飞鸽传书（意见反馈）
├── scripts/                    # 开发者脚本工具目录
│   └── generate_scaffold.js    # 页面/组件一键初始化生成脚手架
├── app.js                      # 小程序逻辑主入口（包含云开发环境挂载 wx.cloud.init）
├── app.json                    # 小程序全局路由配置与网络声明
└── project.config.json         # 开发者工具工程及库版本配置
```

## 技术栈
- **前端框架**：微信小程序原生语法 (`WXML`, `WXSS`, `JS`, `JSON`)
- **云端服务**：微信官方云开发 (`CloudBase`)
  - 云函数：纯 `Node.js` (`wx-server-sdk`)
  - 云数据库：基于文档的 `JSON NoSQL` 数据库
  - 云存储：原生态图片文件自动托管与权限管控
- **第三方集成**：腾讯云人工智能官方 SDK (`tencentcloud-sdk-nodejs-ocr`)

## 环境配置与部署操作指引

1. **开发者工具导入项目**：优先通过微信官方开发者工具打开此代码目录。
2. **云开发环境预置**：
   - 确认 `app.js` 中的 `wx.cloud.init` 里的 `env` 已切换为你的生产/测试云环境 ID（默认示例为 `cloud1-0gwu3bf11c4b8a03`）。
3. **云函数一键部署**：
   - 分别右键点击 `cloudfunctions` 目录下的子文件夹（`errorQuestion`, `upload`, `user`），选择“**上传并部署：所有文件**”以将 Node 逻辑云端化。
4. **腾讯云 OCR 接口层鉴权配置**：
   - 在微信开发者工具-云开发控制台，进入【云函数 -> 环境变量】，在 `upload` 云函数中新增配置环境变量：
     - `TENCENT_SECRET_ID`: 你的腾讯云账户 API 密钥 SecretId
     - `TENCENT_SECRET_KEY`: 你的腾讯云账户 API 密钥 SecretKey
     - `TENCENT_REGION`: (选填) 可以设为 `ap-guangzhou` 等。
   - 保障云开发根配置的 OpenAPI 限制权限清单（见 `upload/config.json` 开发态声明）。

## 数据模型设计 (Database Schema)

系统基于微信免鉴权云体系构建（OpenID 作为用户唯一识别），核心操作均为用户隔离态读写。

### 1. 核心集合 `error_questions` (错题文档表)
| 核心实体字段名 | 类型 | 核心业务意义 |
| :--- | :--- | :--- |
| `_id` | String | 错题唯一系统 ID |
| `_openid` | String | 所属微信用户唯一 OpenID |
| `content` | String | 题目提取文本（OCR捕获或手工抄发文本） |
| `subject` | String | 所属学科 (如: 语文、数学、英语 等) |
| `subjectType` | String | 学科路由强类型标识 (如: `chinese`) |
| `mastery` | Number | 掌握程度判定值 (1: 未掌握, 3: 模糊, 5: 已掌握) |
| `imageFileID` | String | 原图存放在原生云托管环境的云端绝对 URI |
| `createdAt` | Date | 流水与排序：首次生成创建时间 |
| `updatedAt` | Date | 操作变动时间跟踪 |

### 2. 核心集合 `users` (微信访问用户表)
系统通过前置 `user`云函数中的 `login` 方法自动建立或更新活跃记录与基础账户体系。
| 核心实体字段名 | 类型 | 核心业务意义 |
| :--- | :--- | :--- |
| `_id` | String | 系统赋予的用户记录短 ID |
| `_openid` | String | 微信颁布的安全免签发 OpenID |
| `nickName` | String | 社交化显示名称 |
| `avatarUrl` | String | 用户头像地址 |
| `studentId` | String | 6位随机学号（首次登录自动生成） |
| `email` | String | 绑定邮箱（可选） |
| `phone` | String | 绑定手机号（可选） |
| `createdAt` | Date | 新用户云端首次授权时间 |
| `updatedAt` | Date | 最后一次静默激活签到时间 |

### 3. 核心集合 `feedbacks` (意见反馈表)
| 核心实体字段名 | 类型 | 核心业务意义 |
| :--- | :--- | :--- |
| `_id` | String | 反馈记录唯一 ID |
| `_openid` | String | 提交用户 OpenID |
| `type` | String | 反馈类型（bug / feature / other） |
| `content` | String | 反馈内容（最长 1000 字） |
| `contact` | String | 联系方式（可选） |
| `status` | String | 处理状态（pending / replied） |
| `createdAt` | Date | 提交时间 |

## 界面 & 交互设计业务亮点

- 深度采用了**微信现代化设计规范**并融入自定义元素，顶部自带状态栏自适应计算与沉浸式 Navbar 导航头。
- 数据加载采用无感触底滚动刷新 (`onReachBottom` 无缝叠加)，保障超宽屏、超大量错题浏览场景下的高性能翻页展现。
- 集成了手势与微交互弹层体验：
  - 组合筛选面板采用 RightDrawer 右侧推拉抽屉动画浮现。
  - 批量执行工具栏在进入编辑态时从底部悬浮且平顺入场。
- 柔性降级和容错保障体系：当腾讯云 OCR 接口临时熔断、云函数配额耗尽等异常情况时，完整拦截并向用户静默转入**纯手工填表录入模式**，任何情况不阻塞核心用户加题动作链路。
