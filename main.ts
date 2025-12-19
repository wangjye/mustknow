import {
	App,
	Modal,
	Notice,
	Plugin,
	PluginSettingTab,
	Setting,
	ItemView,
	WorkspaceLeaf,
	Menu,
	TFile,
} from "obsidian";

// ============= 自定义下拉选择器 =============
class CustomSelect {
	private container: HTMLElement;
	private button: HTMLElement;
	private dropdown: HTMLElement;
	private options: { value: string; text: string }[] = [];
	private currentValue: string = "";
	private onChangeCallback: ((value: string) => void) | null = null;
	private isOpen: boolean = false;

	constructor(parentEl: HTMLElement) {
		this.container = parentEl.createDiv("custom-select-container");
		this.button = this.container.createDiv("custom-select-button");
		this.dropdown = this.container.createDiv("custom-select-dropdown");
		this.dropdown.style.display = "none";

		this.button.addEventListener("click", (e) => {
			e.stopPropagation();
			this.toggle();
		});

		document.addEventListener("click", () => this.close());
	}

	addOption(value: string, text: string): CustomSelect {
		this.options.push({ value, text });
		const item = this.dropdown.createDiv("custom-select-item");
		item.textContent = text;
		item.dataset.value = value;
		item.addEventListener("click", (e) => {
			e.stopPropagation();
			this.setValue(value);
			this.close();
			if (this.onChangeCallback) {
				this.onChangeCallback(value);
			}
		});
		return this;
	}

	setValue(value: string): CustomSelect {
		this.currentValue = value;
		const option = this.options.find(o => o.value === value);
		this.button.textContent = option ? option.text : "";
		// 更新选中状态
		this.dropdown.querySelectorAll(".custom-select-item").forEach(item => {
			item.removeClass("selected");
			if ((item as HTMLElement).dataset.value === value) {
				item.addClass("selected");
			}
		});
		return this;
	}

	getValue(): string {
		return this.currentValue;
	}

	onChange(callback: (value: string) => void): CustomSelect {
		this.onChangeCallback = callback;
		return this;
	}

	private toggle() {
		if (this.isOpen) {
			this.close();
		} else {
			this.open();
		}
	}

	private open() {
		this.isOpen = true;
		this.dropdown.style.display = "block";
		this.button.addClass("open");
	}

	private close() {
		this.isOpen = false;
		this.dropdown.style.display = "none";
		this.button.removeClass("open");
	}
}

// 声明 moment 类型（Obsidian 全局提供）
declare global {
	interface Window {
		moment: typeof import("moment");
	}
}
const moment = window.moment;

// ============= 类型定义 =============

// 提醒模式
type ReminderMode = "fixed" | "interval";

// 重复类型
type RepeatType = "none" | "daily" | "weekly" | "monthly" | "yearly" | "custom";

interface Reminder {
	id: string;
	title: string;
	description: string;
	datetime: string; // ISO 格式的日期时间（下次提醒时间）
	acknowledged: boolean;
	acknowledgedAt?: string;
	createdAt: string;
	// 提醒模式
	mode: ReminderMode;
	// 重复设置
	repeat: RepeatType;
	customDays?: number; // 自定义天数（当 repeat 为 custom 时使用）
	// 周期详细设置
	weekDay?: number; // 周几 (0-6, 0=周日)
	monthDay?: number; // 每月几号 (1-31)
	yearMonth?: number; // 每年几月 (1-12)
	// 固定模式的时间设置
	fixedTime?: string; // HH:mm 格式，用于周期性提醒的固定时间点
	linkedFile?: string; // 关联的文件路径
}

// 星期名称
const WEEKDAY_NAMES = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

// 月份名称
const MONTH_NAMES = ["一月", "二月", "三月", "四月", "五月", "六月", "七月", "八月", "九月", "十月", "十一月", "十二月"];

interface MustKnowSettings {
	reminders: Reminder[];
	checkIntervalSeconds: number;
	showNotificationSound: boolean;
	blockingMode: boolean; // 是否开启阻断模式
}

const DEFAULT_SETTINGS: MustKnowSettings = {
	reminders: [],
	checkIntervalSeconds: 30,
	showNotificationSound: true,
	blockingMode: true,
};

const REMINDER_VIEW_TYPE = "mustknow-reminder-view";

// ============= 主插件类 =============

export default class MustKnowPlugin extends Plugin {
	settings: MustKnowSettings;
	private checkInterval: number | null = null;
	private blockingModal: BlockingReminderModal | null = null;

	async onload() {
		await this.loadSettings();

		// 注册视图
		this.registerView(
			REMINDER_VIEW_TYPE,
			(leaf) => new ReminderListView(leaf, this)
		);

		// 添加左侧图标
		this.addRibbonIcon("bell", "MustKnow 提醒", () => {
			this.activateView();
		});

		// 添加命令
		this.addCommand({
			id: "open-reminder-list",
			name: "打开提醒列表",
			callback: () => {
				this.activateView();
			},
		});

		this.addCommand({
			id: "create-new-reminder",
			name: "创建新提醒",
			callback: () => {
				new ReminderEditModal(this.app, this, null).open();
			},
		});

		// 添加设置页
		this.addSettingTab(new MustKnowSettingTab(this.app, this));

		// 启动时立即检查过期提醒
		this.app.workspace.onLayoutReady(() => {
			this.checkOverdueReminders();
			this.startReminderCheck();
		});
	}

	onunload() {
		this.stopReminderCheck();
	}

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings() {
		await this.saveData(this.settings);
		// 刷新视图
		this.app.workspace.getLeavesOfType(REMINDER_VIEW_TYPE).forEach((leaf) => {
			if (leaf.view instanceof ReminderListView) {
				leaf.view.refresh();
			}
		});
	}

	// 启动定时检查
	startReminderCheck() {
		this.stopReminderCheck();
		this.checkInterval = window.setInterval(() => {
			this.checkReminders();
		}, this.settings.checkIntervalSeconds * 1000);
		this.registerInterval(this.checkInterval);
	}

	stopReminderCheck() {
		if (this.checkInterval) {
			window.clearInterval(this.checkInterval);
			this.checkInterval = null;
		}
	}

	// 检查是否有需要提醒的事项
	checkReminders() {
		const now = moment();
		const pendingReminders = this.settings.reminders.filter((r) => {
			if (r.acknowledged) return false;
			const reminderTime = moment(r.datetime);
			return reminderTime.isSameOrBefore(now);
		});

		if (pendingReminders.length > 0 && !this.blockingModal) {
			this.showBlockingReminder(pendingReminders);
		}
	}

	// 检查过期但未确认的提醒（启动时调用）
	checkOverdueReminders() {
		const now = moment();
		const overdueReminders = this.settings.reminders.filter((r) => {
			if (r.acknowledged) return false;
			const reminderTime = moment(r.datetime);
			return reminderTime.isSameOrBefore(now);
		});

		if (overdueReminders.length > 0) {
			// 延迟一小段时间确保 UI 已加载
			setTimeout(() => {
				this.showBlockingReminder(overdueReminders);
			}, 500);
		}
	}

	// 显示阻断式提醒
	showBlockingReminder(reminders: Reminder[]) {
		if (this.blockingModal) {
			this.blockingModal.close();
		}
		this.blockingModal = new BlockingReminderModal(this.app, this, reminders);
		this.blockingModal.open();
	}

	// 确认提醒
	async acknowledgeReminder(id: string) {
		const reminder = this.settings.reminders.find((r) => r.id === id);
		if (reminder) {
			reminder.acknowledged = true;
			reminder.acknowledgedAt = moment().toISOString();

			// 处理重复提醒
			if (reminder.repeat && reminder.repeat !== "none") {
				const newReminder = this.createNextRepeatReminder(reminder);
				if (newReminder) {
					this.settings.reminders.push(newReminder);
				}
			}

			await this.saveSettings();
		}
	}

	// 创建下一个重复提醒
	createNextRepeatReminder(reminder: Reminder): Reminder | null {
		if (reminder.repeat === "none") {
			return null;
		}

		const currentTime = moment(reminder.datetime);
		let nextTime: moment.Moment;

		switch (reminder.repeat) {
			case "daily":
				nextTime = currentTime.clone().add(1, "day");
				break;
			case "weekly":
				// 下一个指定的周几
				nextTime = currentTime.clone().add(1, "week");
				if (reminder.weekDay !== undefined) {
					nextTime.day(reminder.weekDay);
				}
				break;
			case "monthly":
				// 下个月的指定日期
				nextTime = currentTime.clone().add(1, "month");
				if (reminder.monthDay !== undefined) {
					// 处理月末情况（如2月没有30号）
					const daysInMonth = nextTime.daysInMonth();
					const targetDay = Math.min(reminder.monthDay, daysInMonth);
					nextTime.date(targetDay);
				}
				break;
			case "yearly":
				// 下一年的指定月份和日期
				nextTime = currentTime.clone().add(1, "year");
				if (reminder.yearMonth !== undefined) {
					nextTime.month(reminder.yearMonth - 1); // moment 月份从0开始
				}
				if (reminder.monthDay !== undefined) {
					const daysInMonth = nextTime.daysInMonth();
					const targetDay = Math.min(reminder.monthDay, daysInMonth);
					nextTime.date(targetDay);
				}
				break;
			case "custom":
				if (reminder.customDays && reminder.customDays > 0) {
					nextTime = currentTime.clone().add(reminder.customDays, "days");
				} else {
					return null;
				}
				break;
			default:
				return null;
		}

		// 如果有固定时间，应用固定时间
		if (reminder.fixedTime) {
			const [hours, minutes] = reminder.fixedTime.split(":").map(Number);
			nextTime.hours(hours).minutes(minutes).seconds(0);
		}

		return {
			id: this.generateId(),
			title: reminder.title,
			description: reminder.description,
			datetime: nextTime.toISOString(),
			acknowledged: false,
			createdAt: moment().toISOString(),
			mode: reminder.mode,
			repeat: reminder.repeat,
			customDays: reminder.customDays,
			weekDay: reminder.weekDay,
			monthDay: reminder.monthDay,
			yearMonth: reminder.yearMonth,
			fixedTime: reminder.fixedTime,
			linkedFile: reminder.linkedFile,
		};
	}

	// 添加新提醒
	async addReminder(reminder: Omit<Reminder, "id" | "createdAt" | "acknowledged">) {
		const newReminder: Reminder = {
			...reminder,
			id: this.generateId(),
			createdAt: moment().toISOString(),
			acknowledged: false,
		};
		this.settings.reminders.push(newReminder);
		await this.saveSettings();
		new Notice("提醒已创建");
	}

	// 更新提醒
	async updateReminder(id: string, updates: Partial<Reminder>) {
		const index = this.settings.reminders.findIndex((r) => r.id === id);
		if (index !== -1) {
			this.settings.reminders[index] = {
				...this.settings.reminders[index],
				...updates,
			};
			await this.saveSettings();
			new Notice("提醒已更新");
		}
	}

	// 删除提醒
	async deleteReminder(id: string) {
		this.settings.reminders = this.settings.reminders.filter((r) => r.id !== id);
		await this.saveSettings();
		new Notice("提醒已删除");
	}

	// 生成唯一ID
	generateId(): string {
		return Date.now().toString(36) + Math.random().toString(36).substr(2);
	}

	// 激活视图
	async activateView() {
		const { workspace } = this.app;

		let leaf: WorkspaceLeaf | null = null;
		const leaves = workspace.getLeavesOfType(REMINDER_VIEW_TYPE);

		if (leaves.length > 0) {
			leaf = leaves[0];
		} else {
			leaf = workspace.getRightLeaf(false);
			if (leaf) {
				await leaf.setViewState({ type: REMINDER_VIEW_TYPE, active: true });
			}
		}

		if (leaf) {
			workspace.revealLeaf(leaf);
		}
	}

	// 清除阻断模态框引用
	clearBlockingModal() {
		this.blockingModal = null;
	}
}

// ============= 阻断式提醒模态框 =============

class BlockingReminderModal extends Modal {
	plugin: MustKnowPlugin;
	reminders: Reminder[];
	private escapeHandler: (e: KeyboardEvent) => void;
	private outsideClickPreventer: (e: MouseEvent) => void;

	constructor(app: App, plugin: MustKnowPlugin, reminders: Reminder[]) {
		super(app);
		this.plugin = plugin;
		this.reminders = reminders;

		// 阻止 ESC 关闭
		this.escapeHandler = (e: KeyboardEvent) => {
			if (e.key === "Escape") {
				e.preventDefault();
				e.stopPropagation();
			}
		};

		// 阻止点击外部关闭
		this.outsideClickPreventer = (e: MouseEvent) => {
			const modalEl = this.containerEl.querySelector(".modal");
			if (modalEl && !modalEl.contains(e.target as Node)) {
				e.preventDefault();
				e.stopPropagation();
			}
		};
	}

	onOpen() {
		const { contentEl, modalEl } = this;

		// 添加阻断样式
		this.containerEl.addClass("mustknow-blocking-overlay");
		modalEl.addClass("mustknow-blocking-modal");

		// 移除关闭按钮
		const closeButton = modalEl.querySelector(".modal-close-button");
		if (closeButton) {
			closeButton.remove();
		}

		// 阻止各种关闭方式
		document.addEventListener("keydown", this.escapeHandler, true);
		this.containerEl.addEventListener("click", this.outsideClickPreventer, true);

		// 标题
		contentEl.createEl("h2", {
			text: "⚠️ 重要提醒",
			cls: "mustknow-blocking-title",
		});

		contentEl.createEl("p", {
			text: "以下提醒需要您确认后才能继续使用 Obsidian：",
			cls: "mustknow-blocking-subtitle",
		});

		// 提醒列表
		const listContainer = contentEl.createDiv("mustknow-blocking-list");

		this.reminders.forEach((reminder) => {
			const itemEl = listContainer.createDiv("mustknow-blocking-item");

			const headerEl = itemEl.createDiv("mustknow-blocking-item-header");
			headerEl.createEl("h3", { text: reminder.title });

			const timeEl = headerEl.createEl("span", {
				text: moment(reminder.datetime).format("YYYY-MM-DD HH:mm"),
				cls: "mustknow-blocking-time",
			});

			// 检查是否过期
			if (moment(reminder.datetime).isBefore(moment())) {
				const overdueEl = headerEl.createEl("span", {
					text: "已过期",
					cls: "mustknow-overdue-badge",
				});
			}

			if (reminder.description) {
				itemEl.createEl("p", {
					text: reminder.description,
					cls: "mustknow-blocking-description",
				});
			}

			// 确认按钮
			const buttonEl = itemEl.createEl("button", {
				text: "✓ 确认已知",
				cls: "mustknow-acknowledge-btn",
			});
			buttonEl.addEventListener("click", async () => {
				await this.plugin.acknowledgeReminder(reminder.id);
				itemEl.addClass("mustknow-acknowledged");
				buttonEl.setText("已确认");
				buttonEl.disabled = true;

				// 检查是否所有提醒都已确认
				this.checkAllAcknowledged();
			});
		});

		// 全部确认按钮
		if (this.reminders.length > 1) {
			const allBtnContainer = contentEl.createDiv("mustknow-all-btn-container");
			const allBtn = allBtnContainer.createEl("button", {
				text: "全部确认已知",
				cls: "mustknow-acknowledge-all-btn",
			});
			allBtn.addEventListener("click", async () => {
				for (const reminder of this.reminders) {
					await this.plugin.acknowledgeReminder(reminder.id);
				}
				this.close();
			});
		}
	}

	checkAllAcknowledged() {
		const allAcknowledged = this.reminders.every((r) => {
			const reminder = this.plugin.settings.reminders.find((pr) => pr.id === r.id);
			return reminder?.acknowledged;
		});

		if (allAcknowledged) {
			setTimeout(() => this.close(), 300);
		}
	}

	onClose() {
		document.removeEventListener("keydown", this.escapeHandler, true);
		this.containerEl.removeEventListener("click", this.outsideClickPreventer, true);
		this.contentEl.empty();
		this.plugin.clearBlockingModal();
	}
}

// ============= 提醒编辑模态框 =============

class ReminderEditModal extends Modal {
	plugin: MustKnowPlugin;
	reminder: Reminder | null;
	onSave: (() => void) | null;

	// 基本信息
	private titleInput: HTMLInputElement;
	private descriptionInput: HTMLTextAreaElement;

	// 模式选择
	private currentMode: ReminderMode = "fixed";

	// 固定日期模式
	private fixedDateInput: HTMLInputElement;
	private fixedTimeInput: HTMLInputElement;

	// 周期模式
	private repeatSelect: CustomSelect;
	private customDaysInput: HTMLInputElement;
	private intervalTimeInput: HTMLInputElement;
	private weekDaySelect: CustomSelect;
	private monthDaySelect: CustomSelect;
	private yearMonthSelect: CustomSelect;

	// 容器引用
	private fixedModeContainer: HTMLElement;
	private intervalModeContainer: HTMLElement;
	private customDaysContainer: HTMLElement;
	private weekDayContainer: HTMLElement;
	private monthDayContainer: HTMLElement;
	private yearMonthContainer: HTMLElement;

	constructor(
		app: App,
		plugin: MustKnowPlugin,
		reminder: Reminder | null,
		onSave?: () => void
	) {
		super(app);
		this.plugin = plugin;
		this.reminder = reminder;
		this.onSave = onSave || null;
		// 根据现有提醒确定模式
		if (reminder) {
			this.currentMode = reminder.mode || "fixed";
		}
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.addClass("mustknow-edit-modal");

		contentEl.createEl("h2", {
			text: this.reminder ? "编辑提醒" : "创建新提醒",
		});

		// ===== 标题 =====
		const titleGroup = contentEl.createDiv("mustknow-form-group");
		titleGroup.createEl("label", { text: "标题", cls: "mustknow-label" });
		this.titleInput = titleGroup.createEl("input", {
			type: "text",
			cls: "mustknow-input",
			placeholder: "输入提醒标题",
		});
		this.titleInput.value = this.reminder?.title || "";

		// ===== 描述 =====
		const descGroup = contentEl.createDiv("mustknow-form-group");
		descGroup.createEl("label", { text: "描述（可选）", cls: "mustknow-label" });
		this.descriptionInput = descGroup.createEl("textarea", {
			cls: "mustknow-textarea",
			placeholder: "输入详细描述",
		});
		this.descriptionInput.value = this.reminder?.description || "";

		// ===== 模式选择 =====
		contentEl.createEl("h3", { text: "提醒时间设置", cls: "mustknow-section-title" });

		const modeContainer = contentEl.createDiv("mustknow-mode-selector");

		const fixedModeBtn = modeContainer.createEl("button", {
			text: "📅 固定日期时间",
			cls: `mustknow-mode-btn ${this.currentMode === "fixed" ? "active" : ""}`,
		});

		const intervalModeBtn = modeContainer.createEl("button", {
			text: "🔄 周期性提醒",
			cls: `mustknow-mode-btn ${this.currentMode === "interval" ? "active" : ""}`,
		});

		// ===== 固定日期模式容器 =====
		this.fixedModeContainer = contentEl.createDiv("mustknow-mode-content");
		this.fixedModeContainer.style.display = this.currentMode === "fixed" ? "block" : "none";

		const dateGroup = this.fixedModeContainer.createDiv("mustknow-form-group");
		dateGroup.createEl("label", { text: "日期", cls: "mustknow-label" });
		this.fixedDateInput = dateGroup.createEl("input", {
			type: "date",
			cls: "mustknow-input",
		});

		const timeGroup = this.fixedModeContainer.createDiv("mustknow-form-group");
		timeGroup.createEl("label", { text: "时间", cls: "mustknow-label" });
		this.fixedTimeInput = timeGroup.createEl("input", {
			type: "time",
			cls: "mustknow-input",
		});

		// 设置固定模式的初始值
		if (this.reminder && this.reminder.mode === "fixed") {
			this.fixedDateInput.value = moment(this.reminder.datetime).format("YYYY-MM-DD");
			this.fixedTimeInput.value = moment(this.reminder.datetime).format("HH:mm");
		} else {
			this.fixedDateInput.value = moment().format("YYYY-MM-DD");
			this.fixedTimeInput.value = moment().add(1, "hour").format("HH:mm");
		}

		// ===== 周期模式容器 =====
		this.intervalModeContainer = contentEl.createDiv("mustknow-mode-content");
		this.intervalModeContainer.style.display = this.currentMode === "interval" ? "block" : "none";

		const repeatGroup = this.intervalModeContainer.createDiv("mustknow-form-group");
		repeatGroup.createEl("label", { text: "提醒周期", cls: "mustknow-label" });
		this.repeatSelect = new CustomSelect(repeatGroup);
		this.repeatSelect
			.addOption("daily", "每天")
			.addOption("weekly", "每周")
			.addOption("monthly", "每月")
			.addOption("yearly", "每年")
			.addOption("custom", "自定义天数")
			.setValue(this.reminder?.repeat || "monthly")
			.onChange(() => this.updateExtraOptionsVisibility());

		// ===== 每周 - 周几选择 =====
		this.weekDayContainer = this.intervalModeContainer.createDiv("mustknow-extra-options");
		const weekDayGroup = this.weekDayContainer.createDiv("mustknow-form-group");
		weekDayGroup.createEl("label", { text: "周几", cls: "mustknow-label" });
		this.weekDaySelect = new CustomSelect(weekDayGroup);
		WEEKDAY_NAMES.forEach((name, index) => {
			this.weekDaySelect.addOption(index.toString(), name);
		});
		this.weekDaySelect.setValue((this.reminder?.weekDay ?? moment().day()).toString());

		// ===== 每月 - 几号选择 =====
		this.monthDayContainer = this.intervalModeContainer.createDiv("mustknow-extra-options");
		const monthDayGroup = this.monthDayContainer.createDiv("mustknow-form-group");
		monthDayGroup.createEl("label", { text: "几号", cls: "mustknow-label" });
		this.monthDaySelect = new CustomSelect(monthDayGroup);
		for (let i = 1; i <= 31; i++) {
			this.monthDaySelect.addOption(i.toString(), `${i}号`);
		}
		this.monthDaySelect.setValue((this.reminder?.monthDay ?? moment().date()).toString());

		// ===== 每年 - 月份选择 =====
		this.yearMonthContainer = this.intervalModeContainer.createDiv("mustknow-extra-options");
		const yearMonthGroup = this.yearMonthContainer.createDiv("mustknow-form-group");
		yearMonthGroup.createEl("label", { text: "月份", cls: "mustknow-label" });
		this.yearMonthSelect = new CustomSelect(yearMonthGroup);
		MONTH_NAMES.forEach((name, index) => {
			this.yearMonthSelect.addOption((index + 1).toString(), name);
		});
		this.yearMonthSelect.setValue((this.reminder?.yearMonth ?? (moment().month() + 1)).toString());

		// ===== 自定义天数输入 =====
		this.customDaysContainer = this.intervalModeContainer.createDiv("mustknow-extra-options");
		const customDaysGroup = this.customDaysContainer.createDiv("mustknow-form-group");
		customDaysGroup.createEl("label", { text: "每隔多少天", cls: "mustknow-label" });
		this.customDaysInput = customDaysGroup.createEl("input", {
			type: "number",
			cls: "mustknow-input mustknow-number-input",
			attr: { min: "1", max: "365" },
			placeholder: "15",
		});
		this.customDaysInput.value = this.reminder?.customDays?.toString() || "15";

		// 根据当前选择显示/隐藏额外选项
		this.updateExtraOptionsVisibility();

		// ===== 每天提醒时间 =====
		const intervalTimeGroup = this.intervalModeContainer.createDiv("mustknow-form-group");
		intervalTimeGroup.createEl("label", { text: "提醒时间", cls: "mustknow-label" });
		this.intervalTimeInput = intervalTimeGroup.createEl("input", {
			type: "time",
			cls: "mustknow-input",
		});
		this.intervalTimeInput.value = this.reminder?.fixedTime || "09:00";

		// ===== 事件绑定 =====

		// 模式切换
		fixedModeBtn.addEventListener("click", () => {
			this.currentMode = "fixed";
			fixedModeBtn.addClass("active");
			intervalModeBtn.removeClass("active");
			this.fixedModeContainer.style.display = "block";
			this.intervalModeContainer.style.display = "none";
		});

		intervalModeBtn.addEventListener("click", () => {
			this.currentMode = "interval";
			intervalModeBtn.addClass("active");
			fixedModeBtn.removeClass("active");
			this.fixedModeContainer.style.display = "none";
			this.intervalModeContainer.style.display = "block";
		});


		// ===== 按钮 =====
		const buttonContainer = contentEl.createDiv("mustknow-button-container");

		const cancelBtn = buttonContainer.createEl("button", {
			text: "取消",
			cls: "mustknow-cancel-btn",
		});
		cancelBtn.addEventListener("click", () => this.close());

		const saveBtn = buttonContainer.createEl("button", {
			text: this.reminder ? "保存" : "创建",
			cls: "mustknow-save-btn",
		});
		saveBtn.addEventListener("click", () => this.save());
	}

	// 更新额外选项的可见性
	updateExtraOptionsVisibility() {
		const repeat = this.repeatSelect.getValue();
		this.weekDayContainer.style.display = repeat === "weekly" ? "block" : "none";
		this.monthDayContainer.style.display = (repeat === "monthly" || repeat === "yearly") ? "block" : "none";
		this.yearMonthContainer.style.display = repeat === "yearly" ? "block" : "none";
		this.customDaysContainer.style.display = repeat === "custom" ? "block" : "none";
	}

	async save() {
		const title = this.titleInput.value.trim();
		if (!title) {
			new Notice("请输入标题");
			return;
		}

		let datetime: string;
		let repeat: RepeatType;
		let customDays: number | undefined;
		let weekDay: number | undefined;
		let monthDay: number | undefined;
		let yearMonth: number | undefined;
		let fixedTime: string | undefined;

		if (this.currentMode === "fixed") {
			// 固定日期模式
			const dateStr = this.fixedDateInput.value;
			const timeStr = this.fixedTimeInput.value;
			if (!dateStr || !timeStr) {
				new Notice("请选择日期和时间");
				return;
			}
			datetime = moment(`${dateStr} ${timeStr}`, "YYYY-MM-DD HH:mm").toISOString();
			repeat = "none";
		} else {
			// 周期模式
			repeat = this.repeatSelect.getValue() as RepeatType;
			fixedTime = this.intervalTimeInput.value;

			if (!fixedTime) {
				new Notice("请选择提醒时间");
				return;
			}

			const [hours, minutes] = fixedTime.split(":").map(Number);
			let firstReminder = moment().hours(hours).minutes(minutes).seconds(0);
			const now = moment();

			switch (repeat) {
				case "daily":
					if (firstReminder.isSameOrBefore(now)) {
						firstReminder.add(1, "day");
					}
					break;
				case "weekly":
					weekDay = parseInt(this.weekDaySelect.getValue(), 10);
					firstReminder.day(weekDay);
					if (firstReminder.isSameOrBefore(now)) {
						firstReminder.add(1, "week");
					}
					break;
				case "monthly":
					monthDay = parseInt(this.monthDaySelect.getValue(), 10);
					firstReminder.date(Math.min(monthDay, firstReminder.daysInMonth()));
					if (firstReminder.isSameOrBefore(now)) {
						firstReminder.add(1, "month");
						firstReminder.date(Math.min(monthDay, firstReminder.daysInMonth()));
					}
					break;
				case "yearly":
					yearMonth = parseInt(this.yearMonthSelect.getValue(), 10);
					monthDay = parseInt(this.monthDaySelect.getValue(), 10);
					firstReminder.month(yearMonth - 1);
					firstReminder.date(Math.min(monthDay, firstReminder.daysInMonth()));
					if (firstReminder.isSameOrBefore(now)) {
						firstReminder.add(1, "year");
						firstReminder.month(yearMonth - 1);
						firstReminder.date(Math.min(monthDay, firstReminder.daysInMonth()));
					}
					break;
				case "custom":
					customDays = parseInt(this.customDaysInput.value, 10);
					if (!customDays || customDays < 1) {
						new Notice("请输入有效的天数（至少1天）");
						return;
					}
					if (firstReminder.isSameOrBefore(now)) {
						firstReminder.add(customDays, "days");
					}
					break;
			}

			datetime = firstReminder.toISOString();
		}

		const reminderData = {
			title,
			description: this.descriptionInput.value.trim(),
			datetime,
			mode: this.currentMode,
			repeat,
			customDays,
			weekDay,
			monthDay,
			yearMonth,
			fixedTime,
		};

		if (this.reminder) {
			await this.plugin.updateReminder(this.reminder.id, {
				...reminderData,
				acknowledged: false,
			});
		} else {
			await this.plugin.addReminder(reminderData);
		}

		if (this.onSave) {
			this.onSave();
		}
		this.close();
	}

	onClose() {
		this.contentEl.empty();
	}
}

// ============= 提醒列表视图 =============

class ReminderListView extends ItemView {
	plugin: MustKnowPlugin;

	constructor(leaf: WorkspaceLeaf, plugin: MustKnowPlugin) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string {
		return REMINDER_VIEW_TYPE;
	}

	getDisplayText(): string {
		return "MustKnow 提醒";
	}

	getIcon(): string {
		return "bell";
	}

	async onOpen() {
		this.refresh();
	}

	refresh() {
		const container = this.containerEl.children[1];
		container.empty();

		container.createEl("div", { cls: "mustknow-view-container" });
		const viewContainer = container.querySelector(".mustknow-view-container") as HTMLElement;

		// 头部
		const header = viewContainer.createDiv("mustknow-view-header");
		header.createEl("h4", { text: "MustKnow 提醒" });

		const addBtn = header.createEl("button", {
			text: "+ 新建",
			cls: "mustknow-add-btn",
		});
		addBtn.addEventListener("click", () => {
			new ReminderEditModal(this.app, this.plugin, null, () => this.refresh()).open();
		});

		// 筛选标签
		const tabs = viewContainer.createDiv("mustknow-tabs");
		const tabAll = tabs.createEl("span", { text: "全部", cls: "mustknow-tab active" });
		const tabPending = tabs.createEl("span", { text: "待处理", cls: "mustknow-tab" });
		const tabDone = tabs.createEl("span", { text: "已完成", cls: "mustknow-tab" });

		let currentFilter = "all";

		const setActiveTab = (tab: HTMLElement, filter: string) => {
			tabs.querySelectorAll(".mustknow-tab").forEach((t) => t.removeClass("active"));
			tab.addClass("active");
			currentFilter = filter;
			renderList();
		};

		tabAll.addEventListener("click", () => setActiveTab(tabAll, "all"));
		tabPending.addEventListener("click", () => setActiveTab(tabPending, "pending"));
		tabDone.addEventListener("click", () => setActiveTab(tabDone, "done"));

		// 列表容器
		const listContainer = viewContainer.createDiv("mustknow-list-container");

		const renderList = () => {
			listContainer.empty();

			let reminders = [...this.plugin.settings.reminders];

			// 筛选
			if (currentFilter === "pending") {
				reminders = reminders.filter((r) => !r.acknowledged);
			} else if (currentFilter === "done") {
				reminders = reminders.filter((r) => r.acknowledged);
			}

			// 排序：未确认的在前，按时间排序
			reminders.sort((a, b) => {
				if (a.acknowledged !== b.acknowledged) {
					return a.acknowledged ? 1 : -1;
				}
				return moment(a.datetime).valueOf() - moment(b.datetime).valueOf();
			});

			if (reminders.length === 0) {
				listContainer.createEl("p", {
					text: "暂无提醒",
					cls: "mustknow-empty-message",
				});
				return;
			}

			reminders.forEach((reminder) => {
				const itemEl = listContainer.createDiv("mustknow-list-item");
				if (reminder.acknowledged) {
					itemEl.addClass("mustknow-acknowledged");
				}

				// 状态指示器
				const statusEl = itemEl.createDiv("mustknow-status");
				if (!reminder.acknowledged && moment(reminder.datetime).isBefore(moment())) {
					statusEl.addClass("overdue");
					statusEl.setAttribute("title", "已过期");
				} else if (reminder.acknowledged) {
					statusEl.addClass("done");
					statusEl.setAttribute("title", "已确认");
				} else {
					statusEl.addClass("pending");
					statusEl.setAttribute("title", "待处理");
				}

				// 内容
				const contentEl = itemEl.createDiv("mustknow-item-content");
				contentEl.createEl("div", { text: reminder.title, cls: "mustknow-item-title" });

				const metaEl = contentEl.createDiv("mustknow-item-meta");
				metaEl.createEl("span", {
					text: moment(reminder.datetime).format("MM-DD HH:mm"),
				});
				if (reminder.repeat && reminder.repeat !== "none") {
					let repeatText: string;
					switch (reminder.repeat) {
						case "daily":
							repeatText = "每天";
							break;
						case "weekly":
							repeatText = `每周${reminder.weekDay !== undefined ? WEEKDAY_NAMES[reminder.weekDay] : ""}`;
							break;
						case "monthly":
							repeatText = `每月${reminder.monthDay || ""}号`;
							break;
						case "yearly":
							repeatText = `每年${reminder.yearMonth || ""}月${reminder.monthDay || ""}日`;
							break;
						case "custom":
							repeatText = `每${reminder.customDays || 0}天`;
							break;
						default:
							repeatText = "";
					}
					if (repeatText) {
						metaEl.createEl("span", { text: `🔄 ${repeatText}`, cls: "mustknow-repeat-badge" });
					}
				}

				// 操作按钮
				const actionsEl = itemEl.createDiv("mustknow-item-actions");

				if (!reminder.acknowledged) {
					const ackBtn = actionsEl.createEl("button", {
						text: "✓",
						cls: "mustknow-action-btn",
						attr: { title: "确认已知" },
					});
					ackBtn.addEventListener("click", async (e) => {
						e.stopPropagation();
						await this.plugin.acknowledgeReminder(reminder.id);
						this.refresh();
					});
				}

				const editBtn = actionsEl.createEl("button", {
					text: "✎",
					cls: "mustknow-action-btn",
					attr: { title: "编辑" },
				});
				editBtn.addEventListener("click", (e) => {
					e.stopPropagation();
					new ReminderEditModal(this.app, this.plugin, reminder, () =>
						this.refresh()
					).open();
				});

				const deleteBtn = actionsEl.createEl("button", {
					text: "✕",
					cls: "mustknow-action-btn delete",
					attr: { title: "删除" },
				});
				deleteBtn.addEventListener("click", async (e) => {
					e.stopPropagation();
					if (confirm("确定要删除这个提醒吗？")) {
						await this.plugin.deleteReminder(reminder.id);
						this.refresh();
					}
				});

				// 右键菜单
				itemEl.addEventListener("contextmenu", (e) => {
					const menu = new Menu();
					menu.addItem((item) =>
						item
							.setTitle("编辑")
							.setIcon("pencil")
							.onClick(() => {
								new ReminderEditModal(this.app, this.plugin, reminder, () =>
									this.refresh()
								).open();
							})
					);
					if (!reminder.acknowledged) {
						menu.addItem((item) =>
							item
								.setTitle("确认已知")
								.setIcon("check")
								.onClick(async () => {
									await this.plugin.acknowledgeReminder(reminder.id);
									this.refresh();
								})
						);
					}
					menu.addSeparator();
					menu.addItem((item) =>
						item
							.setTitle("删除")
							.setIcon("trash")
							.onClick(async () => {
								await this.plugin.deleteReminder(reminder.id);
								this.refresh();
							})
					);
					menu.showAtMouseEvent(e);
				});
			});
		};

		renderList();
	}

	async onClose() {
		// 清理
	}
}

// ============= 设置页 =============

class MustKnowSettingTab extends PluginSettingTab {
	plugin: MustKnowPlugin;

	constructor(app: App, plugin: MustKnowPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		containerEl.createEl("h2", { text: "MustKnow 设置" });

		new Setting(containerEl)
			.setName("检查间隔（秒）")
			.setDesc("多久检查一次是否有需要提醒的事项")
			.addText((text) =>
				text
					.setPlaceholder("30")
					.setValue(this.plugin.settings.checkIntervalSeconds.toString())
					.onChange(async (value) => {
						const num = parseInt(value, 10);
						if (!isNaN(num) && num >= 5) {
							this.plugin.settings.checkIntervalSeconds = num;
							await this.plugin.saveSettings();
							this.plugin.startReminderCheck();
						}
					})
			);

		new Setting(containerEl)
			.setName("阻断模式")
			.setDesc("开启后，未确认的提醒将阻止 Obsidian 的正常使用")
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.blockingMode)
					.onChange(async (value) => {
						this.plugin.settings.blockingMode = value;
						await this.plugin.saveSettings();
					})
			);

		containerEl.createEl("h3", { text: "数据管理" });

		new Setting(containerEl)
			.setName("导出提醒数据")
			.setDesc("将所有提醒导出为 JSON 文件")
			.addButton((btn) =>
				btn.setButtonText("导出").onClick(() => {
					const data = JSON.stringify(this.plugin.settings.reminders, null, 2);
					const blob = new Blob([data], { type: "application/json" });
					const url = URL.createObjectURL(blob);
					const a = document.createElement("a");
					a.href = url;
					a.download = `mustknow-reminders-${moment().format("YYYY-MM-DD")}.json`;
					a.click();
					URL.revokeObjectURL(url);
				})
			);

		new Setting(containerEl)
			.setName("清除已完成的提醒")
			.setDesc("删除所有已确认的提醒")
			.addButton((btn) =>
				btn
					.setButtonText("清除")
					.setWarning()
					.onClick(async () => {
						if (confirm("确定要删除所有已确认的提醒吗？")) {
							this.plugin.settings.reminders = this.plugin.settings.reminders.filter(
								(r) => !r.acknowledged
							);
							await this.plugin.saveSettings();
							new Notice("已清除所有已完成的提醒");
						}
					})
			);

		// 统计信息
		containerEl.createEl("h3", { text: "统计" });
		const stats = containerEl.createDiv("mustknow-stats");
		const total = this.plugin.settings.reminders.length;
		const pending = this.plugin.settings.reminders.filter((r) => !r.acknowledged).length;
		const done = total - pending;

		stats.createEl("p", { text: `总计: ${total} 个提醒` });
		stats.createEl("p", { text: `待处理: ${pending} 个` });
		stats.createEl("p", { text: `已完成: ${done} 个` });
	}
}
