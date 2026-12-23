import { queryParams } from './query-params';

describe('queryParams', () => {
  it('ใส่เฉพาะค่าที่กรอก ตามลำดับ key', () => {
    const p = queryParams({ page: 0, size: 20, q: 'abc', status: '', projectId: undefined, customerId: null });
    expect(p.toString()).toBe('page=0&size=20&q=abc');
  });

  it('boolean true ส่งเป็น true ส่วน false ไม่ส่ง', () => {
    expect(queryParams({ open: true, low: false }).toString()).toBe('open=true');
  });

  it('ไม่มีค่าเลยได้ params ว่าง', () => {
    expect(queryParams({}).keys()).toEqual([]);
  });
});
