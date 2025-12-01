// 提醒调度器

import * as vscode from 'vscode';
import { Reminder, PendingReminder, generateId } from './types';
import { getLunarDateInYear } from './lunar';

export class ReminderScheduler {
  private timers: Map<string, NodeJS.Timeout> = new Map();
  private checkInterval: NodeJS.Timeout | null = null;
  private context: vscode.ExtensionContext;
  private onReminderTriggered: (reminder: Reminder, pendingId: string) => void;
  private onPendingChanged: () => void;

  constructor(
    context: vscode.ExtensionContext,
    onReminderTriggered: (reminder: Reminder, pendingId: string) => void,
    onPendingChanged: () => void
  ) {
    this.context = context;
    this.onReminderTriggered = onReminderTriggered;
    this.onPendingChanged = onPendingChanged;
  }

  /**
   * 启动调度器
   */
  start(): void {
    // 清除可能存在的旧定时器
    if (this.checkInterval) {
      clearInterval(this.checkInterval);
    }

    // 每10秒检查一次提醒
    this.checkInterval = setInterval(() => {
      this.checkReminders();
    }, 10 * 1000);

    // 立即检查一次
    this.checkReminders();
  }

  /**
   * 停止调度器
   */
  stop(): void {
    if (this.checkInterval) {
      clearInterval(this.checkInterval);
      this.checkInterval = null;
    }

    // 清除所有定时器
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
  }

  /**
   * 获取所有提醒
   */
  getReminders(): Reminder[] {
    return this.context.globalState.get<Reminder[]>('reminders', []);
  }

  /**
   * 保存提醒
   */
  async saveReminders(reminders: Reminder[]): Promise<void> {
    await this.context.globalState.update('reminders', reminders);
  }

  /**
   * 添加提醒
   */
  async addReminder(reminder: Reminder): Promise<void> {
    const reminders = this.getReminders();
    reminders.push(reminder);
    await this.saveReminders(reminders);
  }

  /**
   * 更新提醒
   */
  async updateReminder(reminder: Reminder): Promise<void> {
    const reminders = this.getReminders();
    const index = reminders.findIndex(r => r.id === reminder.id);
    if (index !== -1) {
      reminders[index] = reminder;
      await this.saveReminders(reminders);
    }
  }

  /**
   * 删除提醒
   */
  async deleteReminder(id: string): Promise<void> {
    const reminders = this.getReminders();
    const filtered = reminders.filter(r => r.id !== id);
    await this.saveReminders(filtered);
  }

  /**
   * 获取待确认的提醒列表
   */
  getPendingReminders(): PendingReminder[] {
    return this.context.globalState.get<PendingReminder[]>('pendingReminders', []);
  }

  /**
   * 保存待确认提醒
   */
  async savePendingReminders(pending: PendingReminder[]): Promise<void> {
    await this.context.globalState.update('pendingReminders', pending);
    this.onPendingChanged();
  }

  /**
   * 添加待确认提醒
   */
  async addPendingReminder(reminder: Reminder): Promise<string> {
    const config = vscode.workspace.getConfiguration('reminder');
    const timeoutSeconds = config.get<number>('notificationTimeout', 30);

    const pending: PendingReminder = {
      id: generateId(),
      reminderId: reminder.id,
      reminderName: reminder.name,
      message: reminder.message,
      triggeredAt: Date.now(),
      expiresAt: Date.now() + timeoutSeconds * 1000
    };

    const pendingList = this.getPendingReminders();
    pendingList.push(pending);
    await this.savePendingReminders(pendingList);

    return pending.id;
  }

  /**
   * 确认单个提醒（从待确认列表移除）
   */
  async confirmPendingReminder(pendingId: string): Promise<void> {
    const pendingList = this.getPendingReminders();
    const filtered = pendingList.filter(p => p.id !== pendingId);
    await this.savePendingReminders(filtered);
  }

  /**
   * 一键清除所有待确认提醒
   */
  async clearAllPendingReminders(): Promise<number> {
    const pendingList = this.getPendingReminders();
    const count = pendingList.length;
    await this.savePendingReminders([]);
    return count;
  }

  /**
   * 获取待确认提醒数量
   */
  getPendingCount(): number {
    return this.getPendingReminders().length;
  }

  /**
   * 检查所有提醒
   */
  async checkReminders(): Promise<void> {
    const config = vscode.workspace.getConfiguration('reminder');
    if (!config.get<boolean>('enabled', true)) {
      return;
    }

    const reminders = this.getReminders();
    const now = new Date();

    for (const reminder of reminders) {
      if (!reminder.enabled) {
        continue;
      }

      const shouldTrigger = await this.shouldTrigger(reminder, now);
      if (shouldTrigger) {
        await this.triggerReminder(reminder);
      }
    }
  }

  /**
   * 判断是否应该触发提醒
   */
  private async shouldTrigger(reminder: Reminder, now: Date): Promise<boolean> {
    const config = reminder.config;
    const lastTriggered = reminder.lastTriggered || 0;

    switch (config.type) {
      case 'interval':
        return this.checkInterval_trigger(config.minutes, lastTriggered, now);

      case 'daily':
        return this.checkDaily(config.hour, config.minute, lastTriggered, now);

      case 'weekly':
        return this.checkWeekly(config.weekDay, config.hour, config.minute, lastTriggered, now);

      case 'monthly':
        return this.checkMonthly(config.day, config.hour, config.minute, lastTriggered, now);

      case 'yearly':
        return this.checkYearly(config.month, config.day, config.hour, config.minute, lastTriggered, now);

      case 'yearly_lunar':
        return await this.checkYearlyLunar(
          config.lunarMonth,
          config.lunarDay,
          config.hour,
          config.minute,
          config.isLeapMonth || false,
          lastTriggered,
          now
        );

      case 'once':
        return this.checkOnce(config.targetTime, config.repeatInterval, lastTriggered, now, reminder.id);

      default:
        return false;
    }
  }

  /**
   * 检查一次性定时任务触发
   */
  private checkOnce(targetTime: number, repeatInterval: number, lastTriggered: number, now: Date, reminderId?: string): boolean {
    const nowMs = now.getTime();

    // 如果当前时间还没到目标时间，不触发
    if (nowMs < targetTime) {
      return false;
    }

    // 如果从未触发过，且当前时间已到达或超过目标时间，应该触发
    if (!lastTriggered || lastTriggered === 0) {
      return true;
    }

    // 如果已经触发过，检查是否需要重复提醒
    if (repeatInterval > 0) {
      // 检查是否有该提醒的待确认记录（如果有则继续重复提醒）
      if (reminderId) {
        const pendingList = this.getPendingReminders();
        const hasPending = pendingList.some(p => p.reminderId === reminderId);
        if (!hasPending) {
          // 用户已确认，不再重复提醒
          return false;
        }
      }

      const intervalMs = repeatInterval * 60 * 1000;
      // 距离上次触发已超过重复间隔时间，再次触发
      if ((nowMs - lastTriggered) >= intervalMs) {
        return true;
      }
    }

    return false;
  }

  /**
   * 检查间隔时间触发
   */
  private checkInterval_trigger(minutes: number, lastTriggered: number | undefined, now: Date): boolean {
    const intervalMs = minutes * 60 * 1000;
    const nowMs = now.getTime();

    // 如果从未触发过，或者距离上次触发已超过间隔时间
    if (!lastTriggered || lastTriggered === 0 || (nowMs - lastTriggered) >= intervalMs) {
      return true;
    }
    return false;
  }

  /**
   * 检查每天触发
   */
  private checkDaily(hour: number, minute: number, lastTriggered: number, now: Date): boolean {
    if (now.getHours() !== hour || now.getMinutes() !== minute) {
      return false;
    }

    // 如果从未触发过，则应该触发
    if (!lastTriggered || lastTriggered === 0) {
      return true;
    }

    // 检查今天是否已触发
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    return lastTriggered < today;
  }

  /**
   * 检查每周触发
   */
  private checkWeekly(weekDay: number, hour: number, minute: number, lastTriggered: number, now: Date): boolean {
    if (now.getDay() !== weekDay) {
      return false;
    }
    return this.checkDaily(hour, minute, lastTriggered, now);
  }

  /**
   * 检查每月触发
   */
  private checkMonthly(day: number, hour: number, minute: number, lastTriggered: number, now: Date): boolean {
    if (now.getDate() !== day) {
      return false;
    }
    return this.checkDaily(hour, minute, lastTriggered, now);
  }

  /**
   * 检查每年触发
   */
  private checkYearly(month: number, day: number, hour: number, minute: number, lastTriggered: number, now: Date): boolean {
    if (now.getMonth() + 1 !== month || now.getDate() !== day) {
      return false;
    }
    return this.checkDaily(hour, minute, lastTriggered, now);
  }

  /**
   * 检查农历每年触发
   */
  private async checkYearlyLunar(
    lunarMonth: number,
    lunarDay: number,
    hour: number,
    minute: number,
    isLeapMonth: boolean,
    lastTriggered: number,
    now: Date
  ): Promise<boolean> {
    try {
      // 获取今年农历日期对应的公历日期
      const solarDate = await getLunarDateInYear(now.getFullYear(), lunarMonth, lunarDay, isLeapMonth);

      // 检查今天是否是该农历日期
      if (now.getMonth() + 1 !== solarDate.month || now.getDate() !== solarDate.day) {
        return false;
      }

      return this.checkDaily(hour, minute, lastTriggered, now);
    } catch (e) {
      console.error('检查农历日期失败:', e);
      return false;
    }
  }

  /**
   * 触发提醒
   */
  private async triggerReminder(reminder: Reminder): Promise<void> {
    // 更新最后触发时间
    reminder.lastTriggered = Date.now();
    await this.updateReminder(reminder);

    // 添加到待确认列表
    const pendingId = await this.addPendingReminder(reminder);

    // 调用回调
    this.onReminderTriggered(reminder, pendingId);
  }
}
