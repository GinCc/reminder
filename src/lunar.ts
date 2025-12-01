// 农历转换工具
// 使用 lunar-javascript 库进行农历转换

interface LunarDate {
  year: number;
  month: number;
  day: number;
  isLeapMonth: boolean;
}

interface SolarDate {
  year: number;
  month: number;
  day: number;
}

// 动态导入 lunar-javascript
let Lunar: any = null;
let Solar: any = null;

async function ensureLunarLoaded(): Promise<void> {
  if (!Lunar) {
    try {
      const lunarJs = await import('lunar-javascript');
      Lunar = lunarJs.Lunar;
      Solar = lunarJs.Solar;
    } catch (e) {
      console.error('无法加载 lunar-javascript 库:', e);
      throw new Error('农历功能需要 lunar-javascript 库');
    }
  }
}

/**
 * 农历转公历
 * @param lunarYear 农历年
 * @param lunarMonth 农历月 (1-12)
 * @param lunarDay 农历日 (1-30)
 * @param isLeapMonth 是否闰月
 * @returns 公历日期
 */
export async function lunarToSolar(
  lunarYear: number,
  lunarMonth: number,
  lunarDay: number,
  isLeapMonth: boolean = false
): Promise<SolarDate> {
  await ensureLunarLoaded();

  try {
    const lunar = Lunar.fromYmd(lunarYear, isLeapMonth ? -lunarMonth : lunarMonth, lunarDay);
    const solar = lunar.getSolar();
    return {
      year: solar.getYear(),
      month: solar.getMonth(),
      day: solar.getDay()
    };
  } catch (e) {
    console.error('农历转换失败:', e);
    throw new Error(`无效的农历日期: ${lunarYear}年${isLeapMonth ? '闰' : ''}${lunarMonth}月${lunarDay}日`);
  }
}

/**
 * 公历转农历
 * @param solarYear 公历年
 * @param solarMonth 公历月 (1-12)
 * @param solarDay 公历日
 * @returns 农历日期
 */
export async function solarToLunar(
  solarYear: number,
  solarMonth: number,
  solarDay: number
): Promise<LunarDate> {
  await ensureLunarLoaded();

  try {
    const solar = Solar.fromYmd(solarYear, solarMonth, solarDay);
    const lunar = solar.getLunar();
    return {
      year: lunar.getYear(),
      month: Math.abs(lunar.getMonth()),
      day: lunar.getDay(),
      isLeapMonth: lunar.getMonth() < 0
    };
  } catch (e) {
    console.error('公历转换失败:', e);
    throw new Error(`无效的公历日期: ${solarYear}年${solarMonth}月${solarDay}日`);
  }
}

/**
 * 获取指定年份的农历日期对应的公历日期
 * 用于计算某个农历生日/纪念日在指定年份的公历日期
 * @param year 公历年份
 * @param lunarMonth 农历月
 * @param lunarDay 农历日
 * @param isLeapMonth 是否闰月
 * @returns 该年份对应的公历日期，如果该年没有对应的闰月则返回非闰月的日期
 */
export async function getLunarDateInYear(
  year: number,
  lunarMonth: number,
  lunarDay: number,
  isLeapMonth: boolean = false
): Promise<SolarDate> {
  await ensureLunarLoaded();

  try {
    // 先尝试使用指定的闰月设置
    const lunar = Lunar.fromYmd(year, isLeapMonth ? -lunarMonth : lunarMonth, lunarDay);
    const solar = lunar.getSolar();
    return {
      year: solar.getYear(),
      month: solar.getMonth(),
      day: solar.getDay()
    };
  } catch (e) {
    // 如果指定了闰月但该年没有这个闰月，使用非闰月
    if (isLeapMonth) {
      try {
        const lunar = Lunar.fromYmd(year, lunarMonth, lunarDay);
        const solar = lunar.getSolar();
        return {
          year: solar.getYear(),
          month: solar.getMonth(),
          day: solar.getDay()
        };
      } catch (e2) {
        throw new Error(`无法计算农历日期: ${year}年${lunarMonth}月${lunarDay}日`);
      }
    }
    throw new Error(`无法计算农历日期: ${year}年${isLeapMonth ? '闰' : ''}${lunarMonth}月${lunarDay}日`);
  }
}

/**
 * 获取农历月份名称
 */
export function getLunarMonthName(month: number): string {
  const names = ['', '正', '二', '三', '四', '五', '六', '七', '八', '九', '十', '冬', '腊'];
  return names[month] || month.toString();
}

/**
 * 获取农历日期名称
 */
export function getLunarDayName(day: number): string {
  const tens = ['初', '十', '廿', '三'];
  const ones = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];

  if (day === 10) return '初十';
  if (day === 20) return '二十';
  if (day === 30) return '三十';

  const tenIndex = Math.floor(day / 10);
  const oneIndex = day % 10;
  return tens[tenIndex] + ones[oneIndex];
}
