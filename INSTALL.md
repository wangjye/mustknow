# MustKnow 安装部署指南

## 快速安装（3 步，1 分钟）

### 第一步：下载插件文件

下载以下三个文件：
- `main.js`
- `manifest.json`
- `styles.css`

### 第二步：放入插件目录

1. 找到你的 Obsidian 库文件夹
2. 进入 `.obsidian/plugins/` 目录（如果没有 `plugins` 文件夹，手动创建）
3. 创建新文件夹 `mustknow-reminder`
4. 将下载的三个文件放入该文件夹

最终目录结构：
```
你的Obsidian库/
├── .obsidian/
│   └── plugins/
│       └── mustknow-reminder/
│           ├── main.js
│           ├── manifest.json
│           └── styles.css
```

### 第三步：启用插件

1. 打开 Obsidian
2. 进入 设置 → 第三方插件
3. 关闭「安全模式」（如果还没关闭的话）
4. 点击「已安装插件」旁边的刷新按钮
5. 找到「MustKnow Reminder」，打开开关

完成！你会在左侧边栏看到一个 🔔 图标。

---

## 从源码构建

如果你想自己编译，按以下步骤操作：

### 环境要求

- Node.js 16+
- npm 或 yarn

### 构建步骤

```bash
# 1. 克隆代码
git clone https://github.com/your-repo/mustknow-reminder
cd mustknow-reminder

# 2. 安装依赖
npm install

# 3. 构建
npm run build

# 4. 复制文件到 Obsidian 插件目录
# Windows:
copy main.js manifest.json styles.css "你的库路径\.obsidian\plugins\mustknow-reminder\"

# Mac/Linux:
cp main.js manifest.json styles.css ~/你的库路径/.obsidian/plugins/mustknow-reminder/
```

### 开发模式

```bash
# 监听文件变化，自动重新构建
npm run dev
```

---

## 创建第一个提醒（30 秒）

1. 点击侧边栏 🔔 图标，打开提醒列表
2. 点击「+ 新建提醒」按钮
3. 填写：
   - **标题**：例如「VPS 登录」
   - **描述**（可选）：例如「登录 lunes.host 控制台」
4. 选择提醒模式：
   - **固定日期时间**：选择具体日期和时间
   - **周期性提醒**：选择周期（每天/每周/每月/每年/自定义天数）
5. 点击「创建」

搞定！

---

## 提醒触发机制

- 插件每分钟检查一次是否有到期提醒
- 打开 Obsidian 时，如果有未确认的逾期提醒，会立即弹出阻断窗口
- 阻断窗口无法通过 ESC 或点击外部关闭
- 必须对每个提醒点击「确认已知」
- 周期性提醒确认后，会自动创建下一次提醒

---

## 常见问题

### Q: 插件没有出现在列表中？

A: 检查以下几点：
1. 确保三个文件都放在 `mustknow-reminder` 文件夹中
2. 点击「已安装插件」旁边的刷新按钮
3. 确认已关闭「安全模式」

### Q: 提醒没有弹出？

A: 检查以下几点：
1. 提醒时间是否已到？
2. 提醒是否已被确认？（已确认的不会再弹出）
3. 尝试重启 Obsidian

### Q: 如何备份提醒数据？

A: 提醒数据存储在：
```
你的库/.obsidian/plugins/mustknow-reminder/data.json
```
备份这个文件即可。

### Q: 如何完全卸载？

A: 删除整个 `mustknow-reminder` 文件夹即可：
```
你的库/.obsidian/plugins/mustknow-reminder/
```

---

## 我的使用场景

| 提醒事项 | 设置方式 | 说明 |
|---------|---------|------|
| VPS 登录 | 每 14 天 | 免费 VPS 要求每 15 天登录，设 14 天有余量 |
| 还房贷 | 每月 19 号 | 每月固定日期 |
| 域名到期 | 固定日期 | 到期前 7 天设置提醒 |
| Medium 订阅 | 固定日期 | 到期前 3 天设置提醒 |
| 周报 | 每周五 | 每周五下午提醒写周报 |

---

## 反馈与建议

如果遇到问题或有功能建议，欢迎提 Issue。
