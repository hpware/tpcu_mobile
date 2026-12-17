import Constants from 'expo-constants';
import { router } from 'expo-router';

import { openInApp } from '@/lib/browser';
import { NavRow, Screen, Section, ValueRow } from '@/components/native';

/** Ports `/platform/about`. */
export default function AboutScreen() {
  return (
    <Screen>
      <Section footer="管城市直接連線到學校的校務系統，不經過中介伺服器。它並非學校或廠商開發，校務系統改版都可能影響它的運作。">
        <ValueRow label="版本" value={`${Constants.expoConfig?.version ?? ''} (${Constants.expoConfig?.ios?.buildNumber ?? '1'})`} />
      </Section>
      <Section>
        <NavRow
          title="GitHub 原始碼"
          icon="chevron.left.forwardslash.chevron.right"
          external
          onPress={() => openInApp('https://github.com/hpware/hong_chiao_mobile')}
        />
        <NavRow title="授權條款" icon="doc.text" onPress={() => router.push('/licenses')} />
      </Section>
    </Screen>
  );
}
