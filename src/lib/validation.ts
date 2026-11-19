/**
 * 通用数据格式校验（前端 + 服务端共用）
 */

/** 中国大陆手机号（11 位，1 开头） */
export function isValidPhone(phone: string): boolean {
  return /^1\d{10}$/.test(phone);
}

/** 18 位身份证号：格式 + 出生日期 + 校验码（末位可 X） */
export function isValidIdCard(id: string): boolean {
  if (!/^\d{17}[\dXx]$/.test(id)) return false;
  // 出生日期（第 7-14 位 YYYYMMDD）
  const year = Number(id.slice(6, 10));
  const month = Number(id.slice(10, 12));
  const day = Number(id.slice(12, 14));
  if (year < 1900 || year > 2100 || month < 1 || month > 12) return false;
  const daysInMonth = new Date(year, month, 0).getDate();
  if (day < 1 || day > daysInMonth) return false;
  // 校验码（GB 11643-1999 加权因子 mod 11）
  const weights = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
  const checkCodes = ['1', '0', 'X', '9', '8', '7', '6', '5', '4', '3', '2'];
  let sum = 0;
  for (let i = 0; i < 17; i += 1) sum += Number(id[i]) * weights[i];
  return checkCodes[sum % 11] === id[17].toUpperCase();
}
