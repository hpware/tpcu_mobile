import { useQuery } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useState } from 'react';

import { ActionRow, Loading, LoadingRow, PickerRow, Screen, Section, StatsRow, Status, TextRow, ValueRow } from '@/components/native';
import { useSearch } from '@/components/search';
import { getCurriculum, getGrades, type CurriculumCourse, type GradeEntry } from '@/lib/old/api';

type Progress = { status: 'passed' | 'failed' | 'todo'; score?: string };
type Filter = 'all' | 'todo' | 'passed';

/** Folds full-width letters and brackets (NFKC), case and spaces so 「程式設計（Ⅰ）」 matches 「程式設計(I)」. */
const normalize = (name: string) => name.normalize('NFKC').replace(/\s+/g, '').toLowerCase();

const sum = (courses: CurriculumCourse[]) => courses.reduce((n, c) => n + c.credits, 0);

/**
 * Each named course against the transcript. Grades are used up as they match, so a course the
 * plan lists twice needs two passes.
 */
function matchProgress(courses: CurriculumCourse[], grades: GradeEntry[]) {
  const passed = new Map<string, GradeEntry[]>();
  const failed = new Set<string>();
  for (const g of grades) {
    if (!g.score) continue;
    const key = normalize(g.course);
    if (g.passed) passed.set(key, [...(passed.get(key) ?? []), g]);
    else failed.add(key);
  }
  return courses.map((c): Progress | null => {
    if (c.placeholder) return null;
    const key = normalize(c.name);
    const hit = passed.get(key)?.shift();
    if (hit) return { status: 'passed', score: hit.score };
    return { status: failed.has(key) ? 'failed' : 'todo' };
  });
}

/** 課程規劃表 (AG305) checked against 歷年成績: what's passed, failed and still to take. */
export default function CurriculumScreen() {
  const curriculum = useQuery({
    queryKey: ['legacy', 'curriculum'],
    queryFn: getCurriculum,
    staleTime: 24 * 60 * 60 * 1000,
  });
  // Keep both requests parallel unless an idle plan has nothing to match.
  const emptyPlan =
    curriculum.isSuccess && curriculum.fetchStatus === 'idle' && curriculum.data.courses.length === 0;
  // Same query as 成績, so the two screens share the cache.
  const grades = useQuery({
    queryKey: ['legacy', 'grades'],
    queryFn: getGrades,
    staleTime: 30 * 60 * 1000,
    enabled: !emptyPlan,
  });
  const [filter, setFilter] = useState<Filter>('all');
  const search = useSearch('搜尋科目');
  const title = <Stack.Screen options={{ title: '課程規劃' }} />;

  if (curriculum.isPending) {
    return (
      <>
        {title}
        {search.bar}
        <Loading text="正在取得課程規劃…" />
      </>
    );
  }
  if (!curriculum.data) {
    return (
      <>
        {title}
        {search.bar}
        <Status title="無法載入課程規劃" message={curriculum.error.message} actionTitle="重試" onAction={() => curriculum.refetch()} />
      </>
    );
  }

  const { program, department, courses } = curriculum.data;
  if (courses.length === 0) {
    return (
      <>
        {title}
        {search.bar}
        <Status title="沒有課程規劃" icon="list.bullet.clipboard" />
      </>
    );
  }

  const progress = grades.data ? matchProgress(courses, grades.data.entries) : courses.map(() => null);
  const required = courses.filter((c) => c.required && !c.placeholder);
  const requiredPassed = courses.filter((c, i) => c.required && !c.placeholder && progress[i]?.status === 'passed').length;
  const earned = grades.data?.entries.filter((g) => g.score && g.passed).reduce((n, g) => n + (Number(g.credits) || 0), 0);
  const counts = {
    todo: progress.filter((p) => p && p.status !== 'passed').length,
    passed: progress.filter((p) => p?.status === 'passed').length,
  };
  const options = [
    { label: `全部（${courses.length}）`, value: 'all' as const },
    ...(counts.todo ? [{ label: `未修（${counts.todo}）`, value: 'todo' as const }] : []),
    ...(counts.passed ? [{ label: `已通過（${counts.passed}）`, value: 'passed' as const }] : []),
  ];
  const shown = options.some((o) => o.value === filter) ? filter : 'all';

  const visible = (c: CurriculumCourse, i: number) => {
    if (!search.matches(c.name, c.category)) return false;
    if (shown === 'all') return true;
    const p = progress[i];
    return !!p && (shown === 'passed' ? p.status === 'passed' : p.status !== 'passed');
  };
  type Group = { semester: string; credits: number; rows: { course: CurriculumCourse; progress: Progress | null; i: number }[] };
  const bySemester = new Map<string, Group>();
  courses.forEach((course, i) => {
    let group = bySemester.get(course.semester);
    if (!group) {
      group = { semester: course.semester, credits: 0, rows: [] };
      bySemester.set(course.semester, group);
    }
    group.credits += course.credits;
    if (visible(course, i)) group.rows.push({ course, progress: progress[i], i });
  });
  const groups = [...bySemester.values()].filter((g) => g.rows.length > 0);

  return (
    <Screen onRefresh={() => Promise.all([curriculum.refetch(), grades.refetch()])}>
      {title}
      {search.bar}
      <Section footer={[program, department].filter(Boolean).join(' · ') || undefined}>
        {grades.data ? (
          <StatsRow
            stats={[
              {
                label: '必修已過',
                value: `${requiredPassed}/${required.length} 科`,
                tone: required.length && requiredPassed === required.length ? 'success' : undefined,
              },
              { label: '已得 / 規劃學分', value: `${earned} / ${sum(courses)}` },
            ]}
          />
        ) : grades.isPending ? (
          <LoadingRow />
        ) : (
          <ActionRow title={`無法載入成績：${grades.error?.message}（點此重試）`} onPress={() => grades.refetch()} />
        )}
        {options.length > 1 ? (
          <PickerRow label="顯示" icon="line.3.horizontal.decrease" selection={shown} options={options} onChange={setFilter} />
        ) : null}
      </Section>

      {groups.length === 0 ? (
        <Section>
          <TextRow body={search.active ? `找不到「${search.query}」。` : '沒有符合的科目。'} tone="secondary" />
        </Section>
      ) : (
        groups.map((g) => (
          <Section key={g.semester} title={`${g.semester} · ${g.credits} 學分`}>
            {g.rows.map(({ course: c, progress: p, i }) =>
              c.placeholder ? (
                <ValueRow key={i} label={`選修 ${c.credits} 學分`} subtitle={c.category} tone="secondary" />
              ) : (
                <ValueRow
                  key={i}
                  label={c.name}
                  subtitle={`${c.category} · ${c.credits} 學分`}
                  value={!p ? '—' : p.status === 'passed' ? p.score : p.status === 'failed' ? '不及格' : '未修'}
                  tone={!p ? 'secondary' : p.status === 'passed' ? 'success' : p.status === 'failed' ? 'destructive' : 'secondary'}
                />
              ),
            )}
          </Section>
        ))
      )}
    </Screen>
  );
}
