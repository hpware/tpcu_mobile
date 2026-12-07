import { router } from 'expo-router';

import { NavRow, Screen, Section, TextRow } from '@/components/native';
import { useSearch } from '@/components/search';
import { PACKAGES, PROJECTS } from '@/lib/licenses';

/** 授權條款: this app, the projects it's built from, and every bundled open-source package. */
export default function LicensesScreen() {
  const search = useSearch('套件或授權條款');
  const projects = PROJECTS.filter((p) => search.matches(p.name, p.detail));
  const packages = PACKAGES.map((p, i) => ({ ...p, i })).filter((p) => search.matches(p.name, p.license));
  return (
    <Screen>
      {search.bar}
      {projects.length + packages.length === 0 ? (
        <Section>
          <TextRow body={`找不到「${search.query}」。`} tone="secondary" />
        </Section>
      ) : null}
      {projects.length > 0 ? <Section title="專案">
        {projects.map((p) => (
          <NavRow key={p.id} title={p.name} subtitle={p.detail} onPress={() => router.push({ pathname: '/license', params: { project: p.id } })} />
        ))}
      </Section> : null}
      {packages.length > 0 ? <Section title={`開源套件（${packages.length}）`} footer="感謝所有開源專案的作者。">
        {packages.map(({ i, ...p }) => (
          <NavRow
            key={`${p.name}@${p.version}`}
            title={p.name}
            subtitle={`${p.version} · ${p.license}`}
            onPress={() => router.push({ pathname: '/license', params: { pkg: String(i) } })}
          />
        ))}
      </Section> : null}
    </Screen>
  );
}
