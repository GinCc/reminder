// 提醒类型定义

export type ReminderType =
  | 'interval'      // 间隔时间：每30分钟、每小时等
  | 'daily'         // 每天固定时间
  | 'weekly'        // 每周某天
  | 'monthly'       // 每月某日
  | 'yearly'        // 每年某月某日
  | 'yearly_lunar'  // 农历每年某月某日
  | 'once';         // 一次性定时任务

export type WeekDay = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0=周日, 1=周一, ..., 6=周六

export interface IntervalConfig {
  type: 'interval';
  minutes: number; // 间隔分钟数
}

export interface DailyConfig {
  type: 'daily';
  hour: number;    // 0-23
  minute: number;  // 0-59
}

export interface WeeklyConfig {
  type: 'weekly';
  weekDay: WeekDay;
  hour: number;
  minute: number;
}

export interface MonthlyConfig {
  type: 'monthly';
  day: number;     // 1-31
  hour: number;
  minute: number;
}

export interface YearlyConfig {
  type: 'yearly';
  month: number;   // 1-12
  day: number;     // 1-31
  hour: number;
  minute: number;
}

export interface YearlyLunarConfig {
  type: 'yearly_lunar';
  lunarMonth: number;  // 农历月份 1-12
  lunarDay: number;    // 农历日期 1-30
  hour: number;
  minute: number;
  isLeapMonth?: boolean; // 是否闰月
}

// 一次性定时任务配置
export interface OnceConfig {
  type: 'once';
  targetTime: number;        // 目标触发时间戳
  repeatInterval: number;    // 未确认时的重复提醒间隔（分钟），0表示不重复
  autoDisable: boolean;      // 确认后是否自动禁用（单次执行）
}

export type ReminderConfig =
  | IntervalConfig
  | DailyConfig
  | WeeklyConfig
  | MonthlyConfig
  | YearlyConfig
  | YearlyLunarConfig
  | OnceConfig;

export interface Reminder {
  id: string;
  name: string;           // 提醒名称
  message: string;        // 提醒内容
  config: ReminderConfig; // 定时配置
  enabled: boolean;       // 是否启用
  createdAt: number;      // 创建时间戳
  lastTriggered?: number; // 上次触发时间戳
}

// 未确认的提醒记录
export interface PendingReminder {
  id: string;             // 唯一ID
  reminderId: string;     // 关联的提醒ID
  reminderName: string;   // 提醒名称
  message: string;        // 提醒内容
  triggeredAt: number;    // 触发时间戳
  expiresAt: number;      // 过期时间戳（超时后转为角标）
}

export interface ReminderStorage {
  reminders: Reminder[];
  pendingReminders?: PendingReminder[];
}

// 工具函数：生成唯一ID
export function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).substr(2);
}

// 获取类型的中文描述
export function getReminderTypeLabel(type: ReminderType): string {
  const labels: Record<ReminderType, string> = {
    'interval': '间隔时间',
    'daily': '每天',
    'weekly': '每周',
    'monthly': '每月',
    'yearly': '每年',
    'yearly_lunar': '农历每年',
    'once': '一次性'
  };
  return labels[type];
}

// 获取星期的中文描述
export function getWeekDayLabel(day: WeekDay): string {
  const labels = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  return labels[day];
}

// 格式化提醒配置描述
export function formatReminderSchedule(config: ReminderConfig): string {
  switch (config.type) {
    case 'interval':
      if (config.minutes >= 60) {
        const hours = Math.floor(config.minutes / 60);
        const mins = config.minutes % 60;
        return mins > 0 ? `每 ${hours} 小时 ${mins} 分钟` : `每 ${hours} 小时`;
      }
      return `每 ${config.minutes} 分钟`;

    case 'daily':
      return `每天 ${padZero(config.hour)}:${padZero(config.minute)}`;

    case 'weekly':
      return `每${getWeekDayLabel(config.weekDay)} ${padZero(config.hour)}:${padZero(config.minute)}`;

    case 'monthly':
      return `每月 ${config.day} 日 ${padZero(config.hour)}:${padZero(config.minute)}`;

    case 'yearly':
      return `每年 ${config.month} 月 ${config.day} 日 ${padZero(config.hour)}:${padZero(config.minute)}`;

    case 'yearly_lunar':
      const leapStr = config.isLeapMonth ? '闰' : '';
      return `农历每年 ${leapStr}${config.lunarMonth} 月 ${config.lunarDay} 日 ${padZero(config.hour)}:${padZero(config.minute)}`;

    case 'once':
      const targetDate = new Date(config.targetTime);
      const dateStr = `${targetDate.getFullYear()}/${padZero(targetDate.getMonth() + 1)}/${padZero(targetDate.getDate())} ${padZero(targetDate.getHours())}:${padZero(targetDate.getMinutes())}`;
      let desc = dateStr;
      if (config.repeatInterval > 0) {
        desc += ` (未确认每${config.repeatInterval}分钟重复)`;
      }
      if (config.autoDisable) {
        desc += ' [单次]';
      }
      return desc;
  }
}

function padZero(num: number): string {
  return num.toString().padStart(2, '0');
}
