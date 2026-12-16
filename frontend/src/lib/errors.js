/** Turns Supabase / network errors into a readable Thai message. */
export function errorMessage(err) {
  if (!err) return 'เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ';
  const msg = String(err.message || err.error_description || err || '');
  const code = err.code || '';
  if (/Invalid login credentials/i.test(msg)) return 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง';
  if (/User already registered|already been registered/i.test(msg)) return 'Username นี้ถูกใช้งานแล้ว';
  if (/Database error saving new user/i.test(msg)) return 'Username นี้ถูกใช้งานแล้ว หรือข้อมูลไม่ถูกต้อง';
  if (/Email rate limit|rate limit|too many/i.test(msg)) return 'มีการลองหลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่';
  if (/row-level security|permission denied/i.test(msg) || code === '42501' && !/[฀-๿]/.test(msg)) {
    return 'คุณไม่มีสิทธิ์ดำเนินการนี้';
  }
  if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) return 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาตรวจสอบอินเทอร์เน็ต';
  if (/JWT expired|invalid JWT/i.test(msg)) return 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่';
  if (/violates check constraint/i.test(msg)) return 'ข้อมูลบางช่องไม่ถูกต้องตามรูปแบบที่กำหนด';
  if (/value too long|char_length/i.test(msg)) return 'ข้อมูลบางช่องยาวเกินกำหนด';
  if (/The resource already exists/i.test(msg)) return 'มีไฟล์ชื่อนี้อยู่แล้ว';
  if (/Payload too large|exceeded the maximum allowed size/i.test(msg)) return 'ไฟล์มีขนาดใหญ่เกิน 10MB';
  if (/mime type .* is not supported/i.test(msg)) return 'ไม่รองรับไฟล์ประเภทนี้';
  return msg || 'เกิดข้อผิดพลาด';
}
