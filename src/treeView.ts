// 侧边栏 TreeView 提供者

import * as vscode from 'vscode';
import { Reminder, PendingReminder, formatReminderSchedule, getReminderTypeLabel } from './types';
import { ReminderScheduler } from './scheduler';

// 基础树节点类型
export type TreeItemType = ReminderTreeItem | PendingTreeItem | SectionTreeItem;

// 分组节点
export class SectionTreeItem extends vscode.TreeItem {
  constructor(
    public readonly sectionType: 'pending' | 'reminders',
    label: string,
    public readonly count: number
  ) {
    super(label, vscode.TreeItemCollapsibleState.Expanded);
    this.contextValue = 'sectionItem';

    if (sectionType === 'pending') {
      this.iconPath = new vscode.ThemeIcon('bell-dot', new vscode.ThemeColor('notificationsWarningIcon.foreground'));
    } else {
      this.iconPath = new vscode.ThemeIcon('list-unordered');
    }
  }
}

// 待确认提醒节点
export class PendingTreeItem extends vscode.TreeItem {
  constructor(
    public readonly pending: PendingReminder
  ) {
    super(pending.reminderName, vscode.TreeItemCollapsibleState.None);

    const triggeredTime = new Date(pending.triggeredAt);
    const timeStr = `${triggeredTime.getHours().toString().padStart(2, '0')}:${triggeredTime.getMinutes().toString().padStart(2, '0')}`;

    this.description = `触发于 ${timeStr}`;
    this.tooltip = `${pending.reminderName}\n内容: ${pending.message}\n触发时间: ${triggeredTime.toLocaleString()}`;
    this.contextValue = 'pendingItem';
    this.iconPath = new vscode.ThemeIcon('bell-dot', new vscode.ThemeColor('notificationsWarningIcon.foreground'));
  }
}

// 提醒节点
export class ReminderTreeItem extends vscode.TreeItem {
  constructor(
    public readonly reminder: Reminder,
    public readonly collapsibleState: vscode.TreeItemCollapsibleState
  ) {
    super(reminder.name, collapsibleState);

    this.tooltip = this.getTooltip();
    this.description = formatReminderSchedule(reminder.config);
    this.contextValue = 'reminderItem';

    // 设置图标
    if (reminder.enabled) {
      this.iconPath = new vscode.ThemeIcon('bell');
    } else {
      this.iconPath = new vscode.ThemeIcon('bell-slash');
    }
  }

  private getTooltip(): string {
    const status = this.reminder.enabled ? '已启用' : '已禁用';
    const typeLabel = getReminderTypeLabel(this.reminder.config.type);
    return `${this.reminder.name}\n类型: ${typeLabel}\n时间: ${formatReminderSchedule(this.reminder.config)}\n内容: ${this.reminder.message}\n状态: ${status}`;
  }
}

export class ReminderTreeDataProvider implements vscode.TreeDataProvider<TreeItemType> {
  private _onDidChangeTreeData: vscode.EventEmitter<TreeItemType | undefined | null | void> =
    new vscode.EventEmitter<TreeItemType | undefined | null | void>();
  readonly onDidChangeTreeData: vscode.Event<TreeItemType | undefined | null | void> =
    this._onDidChangeTreeData.event;

  constructor(private scheduler: ReminderScheduler) {}

  refresh(): void {
    this._onDidChangeTreeData.fire();
  }

  getTreeItem(element: TreeItemType): vscode.TreeItem {
    return element;
  }

  getChildren(element?: TreeItemType): Thenable<TreeItemType[]> {
    if (!element) {
      // 根节点
      const items: TreeItemType[] = [];
      const pendingReminders = this.scheduler.getPendingReminders();
      const reminders = this.scheduler.getReminders();

      // 如果有待确认的提醒，先显示待确认分组
      if (pendingReminders.length > 0) {
        items.push(new SectionTreeItem('pending', `待确认 (${pendingReminders.length})`, pendingReminders.length));
      }

      // 显示所有提醒分组
      if (reminders.length > 0) {
        items.push(new SectionTreeItem('reminders', `所有提醒 (${reminders.length})`, reminders.length));
      }

      // 如果没有任何内容
      if (items.length === 0) {
        return Promise.resolve([]);
      }

      return Promise.resolve(items);
    }

    // 分组节点的子节点
    if (element instanceof SectionTreeItem) {
      if (element.sectionType === 'pending') {
        const pendingReminders = this.scheduler.getPendingReminders();
        return Promise.resolve(pendingReminders.map(p => new PendingTreeItem(p)));
      } else {
        const reminders = this.scheduler.getReminders();
        return Promise.resolve(reminders.map(r => new ReminderTreeItem(r, vscode.TreeItemCollapsibleState.None)));
      }
    }

    return Promise.resolve([]);
  }
}
