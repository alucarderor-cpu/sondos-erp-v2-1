export function getShiftClockHours(startValue: string, endValue: string, fallbackHours: number): number {
  const parse = (value: string): number | null => {
    const match = String(value || '').match(/^(\d{1,2}):(\d{2})$/);
    if (!match) return null;
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    return hour <= 23 && minute <= 59 ? hour * 60 + minute : null;
  };
  const start = parse(startValue);
  const end = parse(endValue);
  if (start === null || end === null) return Math.max(0, fallbackHours);
  let minutes = end - start;
  if (minutes <= 0) minutes += 24 * 60;
  return Number((minutes / 60).toFixed(2));
}

export function isValidProductionParticipantRole(
  employeeRoleType: string | undefined,
  participantRole: string,
): boolean {
  return employeeRoleType === participantRole ||
    (participantRole === 'weaver' && employeeRoleType === 'assistant');
}
