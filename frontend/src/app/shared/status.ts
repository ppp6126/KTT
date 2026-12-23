/** สีของ chip สถานะ ใช้คู่กับ class .chip.ok / .warn / .danger ใน styles.scss */
export type Tone = '' | 'ok' | 'warn' | 'danger';

/** ข้อความไทยและสีของสถานะหนึ่งค่า */
export interface StatusInfo {
  label: string;
  tone: Tone;
}
