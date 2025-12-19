# MustKnow - Obsidian Reminder Plugin

A **blocking reminder plugin** for Obsidian that ensures you never miss important tasks.

## Why MustKnow?

Traditional reminders are too easy to dismiss. Phone calendar notifications? Swipe away and forget. Dedicated reminder apps? Yet another app to maintain.

MustKnow takes a different approach: **reminders you can't ignore**.

When a reminder is due, it blocks your Obsidian workflow until you acknowledge it. No more "I'll deal with it later" - you must confirm before continuing.

## Features

### Two Reminder Modes

- **Fixed Date/Time**: For one-time events (domain expiry, subscription renewal)
- **Periodic Reminders**:
  - Daily
  - Weekly (choose specific day)
  - Monthly (choose specific date)
  - Yearly (choose month and date)
  - Custom interval (every N days)

### Blocking Modal

- Pops up when Obsidian opens if reminders are overdue
- Cannot be dismissed by pressing ESC or clicking outside
- Must click "Acknowledge" to continue using Obsidian

### Sidebar View

- Quick overview of all reminders
- Filter by: All / Pending / Completed
- Edit or delete reminders with one click

## Use Cases

| Reminder | Setting |
|----------|---------|
| VPS login (prevent suspension) | Every 14 days |
| Mortgage payment | Monthly, 19th |
| Domain renewal | Fixed date, 7 days before expiry |
| Subscription renewal | Fixed date, 3 days before expiry |

## Installation

### Manual Installation

1. Download `main.js`, `manifest.json`, and `styles.css`
2. Create folder: `<your-vault>/.obsidian/plugins/mustknow-reminder/`
3. Copy the files into this folder
4. Open Obsidian Settings > Community Plugins
5. Enable "MustKnow Reminder"

### From Source

```bash
git clone https://github.com/your-repo/mustknow-reminder
cd mustknow-reminder
npm install
npm run build
```

Then copy `main.js`, `manifest.json`, and `styles.css` to your plugins folder.

## Usage

1. Click the 🔔 icon in the left sidebar
2. Click "+ New Reminder"
3. Enter title and description
4. Choose reminder mode:
   - **Fixed Date/Time**: Select specific date and time
   - **Periodic**: Select cycle type and time
5. Click "Create"

When a reminder is due and you open Obsidian, a blocking modal will appear. You must acknowledge each reminder before continuing.

## Why Not Other Tools?

| Tool | Problem |
|------|---------|
| Phone Calendar | Too easy to dismiss, not in computer workflow |
| Notion/Calendar Apps | Requires opening separately, reminders aren't "blocking" |
| Dedicated Reminder Apps | Yet another app to maintain |

**MustKnow Advantages:**
- Embedded in Obsidian (your daily workflow)
- Blocking confirmation (can't ignore)
- Local data storage (privacy-safe)
- Lightweight and non-intrusive

## License

MIT License
