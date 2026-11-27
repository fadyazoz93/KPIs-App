import { KpiDefinition, MonthlyRecordsMap, OrganizationSettings } from '../types/kpi';

export const ARABIC_MONTHS = [
  { value: 1, name: 'يناير', short: 'يناير' },
  { value: 2, name: 'فبراير', short: 'فبراير' },
  { value: 3, name: 'مارس', short: 'مارس' },
  { value: 4, name: 'أبريل', short: 'أبريل' },
  { value: 5, name: 'مايو', short: 'مايو' },
  { value: 6, name: 'يونيو', short: 'يونيو' },
  { value: 7, name: 'يوليو', short: 'يوليو' },
  { value: 8, name: 'أغسطس', short: 'أغسطس' },
  { value: 9, name: 'سبتمبر', short: 'سبتمبر' },
  { value: 10, name: 'أكتوبر', short: 'أكتوبر' },
  { value: 11, name: 'نوفمبر', short: 'نوفمبر' },
  { value: 12, name: 'ديسمبر', short: 'ديسمبر' },
] as const;

export const DEFAULT_ORGANIZATION: OrganizationSettings = {
  organizationName: 'مستشفى التخصصي العام',
  departmentHeader: 'وحدة مكافحة العدوى',
  preparedBy: 'مدير وحدة مكافحة العدوى',
  approvedBy: 'مدير عام المستشفى',
  reportTitleDefault: 'تقارير متابعة مؤشرات الأداء',
  rightLogoUrl: '',
  leftLogoUrl: '',
};

export const INITIAL_KPIS: KpiDefinition[] = [
  {
    id: 'kpi-qps-01',
    name: 'نسبة الالتزام باكتمال توثيق السجلات',
    policyCode: 'QPS-01',
    definition:
      'يقيس نسبة السجلات التي تم استيفاء جميع الحقول الإلزامية والتوقيعات المعتمدة بها وفقاً لسياسة التوثيق القياسية خلال الشهر.',
    formula: '(عدد السجلات المكتملة والمطابقة للمعايير ÷ إجمالي السجلات التي تمت مراجعتها) × 100',
    department: 'الجودة والسلامة',
    target: 95,
    polarity: 'higher_better',
    unit: '%',
    numeratorLabel: 'عدد السجلات المكتملة',
    denominatorLabel: 'إجمالي السجلات المراجعة',
    createdAt: '2025-12-01T08:00:00.000Z',
  },
  {
    id: 'kpi-ipc-04',
    name: 'معدل الالتزام بإجراءات السلامة والوقاية',
    policyCode: 'IPC-04',
    definition:
      'يقيس مدى التزام فرق العمل بتطبيق معايير السلامة المهنية والوقاية المعتمدة أثناء الجولات الرقابية الدورية.',
    formula: '(عدد الملاحظات المطابقة لإجراءات السلامة ÷ إجمالي الفرص المرصودة خلال الشهر) × 100',
    department: 'السلامة والوقاية',
    target: 90,
    polarity: 'higher_better',
    unit: '%',
    numeratorLabel: 'الملاحظات المطابقة',
    denominatorLabel: 'إجمالي الفرص المرصودة',
    createdAt: '2025-12-01T08:05:00.000Z',
  },
  {
    id: 'kpi-ops-02',
    name: 'نسبة إنجاز طلبات الصيانة الوقائية في الوقت المحدد',
    policyCode: 'OPS-02',
    definition:
      'يعبر عن كفاءة فريق التشغيل في تنفيذ جدول الصيانة الوقائية للأجهزة والمرافق قبل انتهاء المدة الزمنية المحددة.',
    formula: '(عدد أوامر الصيانة الوقائية المنجزة في موعدها ÷ إجمالي الأوامر المجدولة للشهر) × 100',
    department: 'التشغيل والصيانة',
    target: 92,
    polarity: 'higher_better',
    unit: '%',
    numeratorLabel: 'الأوامر المنجزة بالموعد',
    denominatorLabel: 'إجمالي الأوامر المجدولة',
    createdAt: '2025-12-01T08:10:00.000Z',
  },
  {
    id: 'kpi-srv-07',
    name: 'مؤشر رضا المستفيدين عن جودة الخدمة',
    policyCode: 'SRV-07',
    definition:
      'يقيس نسبة المستفيدين الذين قيّموا تجربتهم الإجمالية بدرجة راضٍ أو راضٍ جداً في استبيان قياس الرضا الشهري.',
    formula: '(عدد الاستجابات الإيجابية في الاستبيان ÷ إجمالي الاستبيانات المستلمة خلال الشهر) × 100',
    department: 'تجربة المستفيد',
    target: 88,
    polarity: 'higher_better',
    unit: '%',
    numeratorLabel: 'الاستجابات الإيجابية',
    denominatorLabel: 'إجمالي الاستبيانات',
    createdAt: '2025-12-01T08:15:00.000Z',
  },
  {
    id: 'kpi-hr-03',
    name: 'نسبة إتمام برامج التدريب الإلزامي',
    policyCode: 'HR-03',
    definition:
      'يقيس نسبة الموظفين المستهدفين الذين أتموا الساعات والدورات التدريبية الإلزامية المقررة وفق خطة التأهيل السنوية.',
    formula: '(عدد الموظفين المتمّين للتدريب الإلزامي ÷ إجمالي الموظفين المستهدفين) × 100',
    department: 'الموارد البشرية',
    target: 95,
    polarity: 'higher_better',
    unit: '%',
    numeratorLabel: 'الموظفون المتمّون للتدريب',
    denominatorLabel: 'إجمالي المستهدفين',
    createdAt: '2025-12-01T08:20:00.000Z',
  },
  {
    id: 'kpi-fin-05',
    name: 'نسبة الأخطاء في الفواتير والمطالبات',
    policyCode: 'FIN-05',
    definition:
      'يقيس نسبة الفواتير والمطالبات التي أعيدت للمراجعة أو التعديل بسبب أخطاء في الإدخال أو التسعير قبل الاعتماد النهائي.',
    formula: '(عدد الفواتير المرفوضة أو المعدّلة ÷ إجمالي الفواتير الصادرة خلال الشهر) × 100',
    department: 'الشؤون المالية',
    target: 3,
    polarity: 'lower_better',
    unit: '%',
    numeratorLabel: 'الفواتير المعدّلة',
    denominatorLabel: 'إجمالي الفواتير الصادرة',
    createdAt: '2025-12-01T08:25:00.000Z',
  },
];

// Realistic 11-month record set (2026-01 to 2026-11) + 2025-12 for full 12-month trending
const SEED_SERIES: Record<string, Record<string, { val: number; num?: number; den?: number; note?: string }>> = {
  '2025-12': {
    'kpi-qps-01': { val: 91.2, num: 228, den: 250 },
    'kpi-ipc-04': { val: 86.5, num: 173, den: 200 },
    'kpi-ops-02': { val: 88.0, num: 66, den: 75 },
    'kpi-srv-07': { val: 84.3, num: 253, den: 300 },
    'kpi-hr-03': { val: 89.5, num: 179, den: 200 },
    'kpi-fin-05': { val: 4.2, num: 21, den: 500 },
  },
  '2026-01': {
    'kpi-qps-01': { val: 92.4, num: 231, den: 250 },
    'kpi-ipc-04': { val: 87.8, num: 193, den: 220 },
    'kpi-ops-02': { val: 90.1, num: 73, den: 81 },
    'kpi-srv-07': { val: 85.6, num: 274, den: 320 },
    'kpi-hr-03': { val: 91.0, num: 182, den: 200 },
    'kpi-fin-05': { val: 3.8, num: 19, den: 500 },
  },
  '2026-02': {
    'kpi-qps-01': { val: 93.0, num: 214, den: 230 },
    'kpi-ipc-04': { val: 88.4, num: 185, den: 209 },
    'kpi-ops-02': { val: 91.4, num: 74, den: 81 },
    'kpi-srv-07': { val: 86.2, num: 268, den: 311 },
    'kpi-hr-03': { val: 92.2, num: 189, den: 205 },
    'kpi-fin-05': { val: 3.5, num: 17, den: 486 },
  },
  '2026-03': {
    'kpi-qps-01': { val: 94.1, num: 240, den: 255 },
    'kpi-ipc-04': { val: 90.2, num: 203, den: 225 },
    'kpi-ops-02': { val: 92.6, num: 88, den: 95 },
    'kpi-srv-07': { val: 87.9, num: 299, den: 340 },
    'kpi-hr-03': { val: 93.5, num: 195, den: 209 },
    'kpi-fin-05': { val: 3.1, num: 16, den: 516 },
  },
  '2026-04': {
    'kpi-qps-01': { val: 94.8, num: 237, den: 250 },
    'kpi-ipc-04': { val: 89.6, num: 197, den: 220 },
    'kpi-ops-02': { val: 90.8, num: 79, den: 87 },
    'kpi-srv-07': { val: 88.5, num: 292, den: 330 },
    'kpi-hr-03': { val: 94.0, num: 198, den: 211 },
    'kpi-fin-05': { val: 2.9, num: 15, den: 517 },
  },
  '2026-05': {
    'kpi-qps-01': { val: 95.4, num: 248, den: 260 },
    'kpi-ipc-04': { val: 91.5, num: 215, den: 235 },
    'kpi-ops-02': { val: 93.2, num: 82, den: 88 },
    'kpi-srv-07': { val: 89.1, num: 303, den: 340 },
    'kpi-hr-03': { val: 94.8, num: 201, den: 212 },
    'kpi-fin-05': { val: 2.7, num: 14, den: 519 },
  },
  '2026-06': {
    'kpi-qps-01': { val: 95.8, num: 251, den: 262 },
    'kpi-ipc-04': { val: 92.1, num: 210, den: 228 },
    'kpi-ops-02': { val: 94.0, num: 94, den: 100 },
    'kpi-srv-07': { val: 89.8, num: 314, den: 350 },
    'kpi-hr-03': { val: 95.2, num: 200, den: 210 },
    'kpi-fin-05': { val: 2.5, num: 13, den: 520 },
  },
  '2026-07': {
    'kpi-qps-01': { val: 94.5, num: 227, den: 240, note: 'إجازات موسمية مؤقتة لبعض الأقسام' },
    'kpi-ipc-04': { val: 90.8, num: 198, den: 218 },
    'kpi-ops-02': { val: 91.5, num: 86, den: 94 },
    'kpi-srv-07': { val: 88.2, num: 285, den: 323 },
    'kpi-hr-03': { val: 93.8, num: 197, den: 210 },
    'kpi-fin-05': { val: 3.2, num: 16, den: 500, note: 'تحديث نظام الفوترة خلال الأسبوع الثاني' },
  },
  '2026-08': {
    'kpi-qps-01': { val: 95.6, num: 241, den: 252 },
    'kpi-ipc-04': { val: 91.9, num: 204, den: 222 },
    'kpi-ops-02': { val: 93.8, num: 91, den: 97 },
    'kpi-srv-07': { val: 90.4, num: 311, den: 344 },
    'kpi-hr-03': { val: 95.0, num: 209, den: 220 },
    'kpi-fin-05': { val: 2.6, num: 14, den: 538 },
  },
  '2026-09': {
    'kpi-qps-01': { val: 96.4, num: 265, den: 275 },
    'kpi-ipc-04': { val: 92.8, num: 219, den: 236 },
    'kpi-ops-02': { val: 94.6, num: 88, den: 93 },
    'kpi-srv-07': { val: 91.2, num: 328, den: 360 },
    'kpi-hr-03': { val: 96.1, num: 213, den: 222 },
    'kpi-fin-05': { val: 2.3, num: 12, den: 522 },
  },
  '2026-10': {
    'kpi-qps-01': { val: 96.8, num: 271, den: 280 },
    'kpi-ipc-04': { val: 93.4, num: 226, den: 242 },
    'kpi-ops-02': { val: 95.2, num: 99, den: 104 },
    'kpi-srv-07': { val: 91.8, num: 340, den: 370 },
    'kpi-hr-03': { val: 96.4, num: 216, den: 224 },
    'kpi-fin-05': { val: 2.1, num: 11, den: 524 },
  },
  '2026-11': {
    'kpi-qps-01': { val: 97.2, num: 277, den: 285, note: 'تحقيق أعلى نسبة التزام منذ بداية العام' },
    'kpi-ipc-04': { val: 94.1, num: 239, den: 254 },
    'kpi-ops-02': { val: 95.8, num: 92, den: 96 },
    'kpi-srv-07': { val: 92.5, num: 352, den: 381 },
    'kpi-hr-03': { val: 97.0, num: 223, den: 230 },
    'kpi-fin-05': { val: 1.9, num: 10, den: 526, note: 'تفعيل التدقيق الآلي قبل الإصدار' },
  },
};

export function buildInitialRecords(): MonthlyRecordsMap {
  const map: MonthlyRecordsMap = {};
  for (const [period, entries] of Object.entries(SEED_SERIES)) {
    map[period] = {};
    for (const [kpiId, item] of Object.entries(entries)) {
      map[period][kpiId] = {
        kpiId,
        value: item.val,
        numerator: item.num,
        denominator: item.den,
        note: item.note,
        updatedAt: `${period}-25T10:00:00.000Z`,
      };
    }
  }
  return map;
}
