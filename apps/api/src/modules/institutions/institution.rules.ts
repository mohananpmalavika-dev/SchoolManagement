import { defaultGradeBands, institutionResources, institutionTypes } from '@krypton/types';
import { BadRequestException } from '@nestjs/common';
export function institutionDay(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function validateProfile(input: any) {
  if (
    !input ||
    Object.keys(input).some(
      (key) => !['types', 'gradeBands', 'version', 'gradingConfirmed'].includes(key)
    )
  )
    throw new BadRequestException('Invalid institution settings');
  if (
    !Array.isArray(input.types) ||
    !input.types.length ||
    input.types.length > 6 ||
    new Set(input.types).size !== input.types.length ||
    input.types.some(
      (type: string) => !Object.prototype.hasOwnProperty.call(institutionTypes, type)
    )
  )
    throw new BadRequestException('Choose valid institution types');
  if (typeof input.gradingConfirmed !== 'boolean')
    throw new BadRequestException('Review the grading policy');
  const bands = input.gradeBands;
  if (
    !Array.isArray(bands) ||
    !bands.length ||
    bands.length > 20 ||
    bands.some(
      (band: any, index: number) =>
        !band ||
        Object.keys(band).some((key) => !['minimum', 'grade', 'points'].includes(key)) ||
        !Number.isFinite(band.minimum) ||
        band.minimum < 0 ||
        band.minimum > 100 ||
        !Number.isFinite(band.points) ||
        band.points < 0 ||
        band.points > 10 ||
        typeof band.grade !== 'string' ||
        !/^[A-Za-z0-9+\- ]{1,12}$/.test(band.grade) ||
        (index > 0 &&
          (band.minimum >= bands[index - 1].minimum || band.points > bands[index - 1].points))
    ) ||
    bands[bands.length - 1].minimum !== 0 ||
    bands[bands.length - 1].points !== 0
  )
    throw new BadRequestException(
      'Grade bands must descend to a zero-point band at 0%, with points between 0 and 10'
    );
  return { types: input.types, gradeBands: bands, gradingConfirmed: input.gradingConfirmed };
}
export function validateInstitutionData(kind: string, input: any) {
  const config = institutionResources[kind];
  if (
    !config ||
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    Object.keys(input).some((key) => !config.fields.some((field) => field.key === key))
  )
    throw new BadRequestException('Unknown record fields');
  const clean: Record<string, any> = {};
  for (const field of config.fields) {
    const value = input[field.key];
    if (value === undefined || value === null || value === '') {
      if (!field.optional) throw new BadRequestException(field.label + ' is required');
      continue;
    }
    if (field.type === 'number') {
      if (
        typeof value !== 'number' ||
        !Number.isFinite(value) ||
        (field.integer && !Number.isSafeInteger(value)) ||
        value < (field.min ?? 0) ||
        value > (field.max ?? Number.MAX_SAFE_INTEGER)
      )
        throw new BadRequestException('Invalid ' + field.label.toLowerCase());
      clean[field.key] = value;
    } else {
      if (
        typeof value !== 'string' ||
        value.length > (field.type === 'textarea' ? 5000 : 255) ||
        !value.trim()
      )
        throw new BadRequestException('Invalid ' + field.label.toLowerCase());
      const text = value.trim();
      if (field.key === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text))
        throw new BadRequestException('Invalid email address');
      if (
        ['date', 'datetime-local'].includes(field.type || '') &&
        (!/^\d{4}-\d{2}-\d{2}/.test(text) ||
          !Number.isFinite(Date.parse(text.slice(0, 10))) ||
          new Date(text.slice(0, 10)).toISOString().slice(0, 10) !== text.slice(0, 10))
      )
        throw new BadRequestException('Invalid calendar date');
      if (field.options && !field.options.includes(text))
        throw new BadRequestException('Invalid ' + field.label.toLowerCase());
      if (
        field.type === 'date' &&
        (!/^\d{4}-\d{2}-\d{2}$/.test(text) ||
          !Number.isFinite(Date.parse(text)) ||
          new Date(text).toISOString().slice(0, 10) !== text)
      )
        throw new BadRequestException('Invalid calendar date');
      if (
        field.type === 'datetime-local' &&
        (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:\.\d{3})?(?:Z|[+-]\d{2}:\d{2})$/.test(
          text
        ) ||
          !Number.isFinite(Date.parse(text)))
      )
        throw new BadRequestException('Session times must include a timezone');
      if (field.type === 'url') {
        try {
          const url = new URL(text);
          if (url.protocol !== 'https:' || url.username || url.password) throw new Error();
        } catch {
          throw new BadRequestException('Evidence must be an HTTPS URL');
        }
      }
      clean[field.key] = text;
    }
  }
  if (
    (clean.endDate && clean.startDate && clean.endDate < clean.startDate) ||
    (clean.endsAt && Date.parse(clean.endsAt) <= Date.parse(clean.startsAt))
  )
    throw new BadRequestException('End must be after start');
  if (kind === 'courses' && clean.internalMax + clean.externalMax + clean.practicalMax <= 0)
    throw new BadRequestException('At least one assessment component is required');
  if (kind === 'internships' && clean.completedHours > clean.requiredHours)
    throw new BadRequestException('Completed hours exceed the training requirement');
  return clean;
}
export function scoreInstitutionResult(marks: any, course: any, bands = defaultGradeBands) {
  for (const key of ['internal', 'external', 'practical'])
    if (!Number.isFinite(marks[key]) || marks[key] < 0 || marks[key] > course[key + 'Max'])
      throw new BadRequestException(key + ' marks are outside the course maximum');
  const maximum = course.internalMax + course.externalMax + course.practicalMax;
  if (!(maximum > 0)) throw new BadRequestException('Invalid course maxima');
  const percentage = ((marks.internal + marks.external + marks.practical) * 100) / maximum;
  const band = bands.find((value) => percentage >= value.minimum);
  const passed =
    percentage >= course.passPercent &&
    (!course.externalMax ||
      (marks.external * 100) / course.externalMax >= course.externalPassPercent) &&
    (!course.practicalMax ||
      (marks.practical * 100) / course.practicalMax >= course.practicalPassPercent) &&
    (band?.points || 0) > 0;
  return {
    percentage: Math.round(percentage * 100) / 100,
    passed,
    grade: passed ? band!.grade : 'F',
    points: passed ? band!.points : 0,
    credits: course.credits,
    earnedCredits: passed ? course.credits : 0,
  };
}
export function institutionTranscript(records: any[]) {
  const latest = new Map<string, any>();
  for (const row of records.filter(
    (row) => row.kind === 'results' && row.status === 'ACTIVE' && row.data.snapshot
  )) {
    const value = row.data.snapshot,
      key = [row.studentId, value.batchId, value.courseId].join(':');
    const previous = latest.get(key);
    if (
      !previous ||
      row.data.attempt > previous.data.attempt ||
      (row.data.attempt === previous.data.attempt &&
        new Date(row.updatedAt) > new Date(previous.updatedAt))
    )
      latest.set(key, row);
  }
  const groups = new Map<string, any>();
  for (const row of latest.values()) {
    const s = row.data.snapshot,
      key = row.studentId + ':' + s.batchId;
    if (!groups.has(key))
      groups.set(key, {
        studentId: row.studentId,
        batchId: s.batchId,
        programme: s.programmeName,
        batch: s.batchName,
        attemptedCredits: 0,
        earnedCredits: 0,
        weightedPoints: 0,
        backlogs: 0,
        semesters: {},
        courses: [],
      });
    const group = groups.get(key);
    const semester = (group.semesters[s.semester] ||= {
      semester: s.semester,
      attemptedCredits: 0,
      earnedCredits: 0,
      weightedPoints: 0,
      backlogs: 0,
    });
    for (const target of [group, semester]) {
      target.attemptedCredits += s.credits;
      target.earnedCredits += s.earnedCredits;
      target.weightedPoints += s.points * s.credits;
      target.backlogs += Number(!s.passed);
    }
    group.courses.push({ ...s, attempt: row.data.attempt, resultId: row.id });
  }
  return [...groups.values()].map(({ weightedPoints, ...group }) => ({
    ...group,
    cgpa: group.attemptedCredits
      ? Math.round((weightedPoints / group.attemptedCredits) * 100) / 100
      : null,
    semesters: Object.values(group.semesters).map((value: any) => {
      const { weightedPoints, ...semester } = value;
      return {
        ...semester,
        sgpa: value.attemptedCredits
          ? Math.round((weightedPoints / value.attemptedCredits) * 100) / 100
          : null,
      };
    }),
  }));
}
