import { SymbolView } from 'expo-symbols';
import { useState, type Ref } from 'react';
import { Pressable, StyleSheet, TextInput, View, type TextInputInstance, type TextInputProps } from 'react-native';

import { systemColor } from '@/lib/colors';

export function PasswordInput({ ref, style, value, editable, next, onInteract, onSubmit, onChangeText }: {
  ref: Ref<TextInputInstance>;
  style: TextInputProps['style'];
  value: string;
  editable: boolean;
  next: boolean;
  onInteract: () => void;
  onSubmit: () => void;
  onChangeText: (text: string) => void;
}) {
  const [showPassword, setShowPassword] = useState(false);
  return (
    <View style={styles.passwordRow}>
      <TextInput
        ref={ref}
        style={[style, styles.passwordInput]}
        value={value}
        editable={editable}
        accessibilityLabel="密碼"
        onFocus={onInteract}
        onChangeText={onChangeText}
        placeholder="密碼"
        placeholderTextColor={systemColor('placeholderText')}
        secureTextEntry={!showPassword}
        textContentType="password"
        autoComplete="current-password"
        returnKeyType={next ? 'next' : 'go'}
        onSubmitEditing={onSubmit}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={showPassword ? '隱藏密碼' : '顯示密碼'}
        hitSlop={8}
        onPress={() => {
          onInteract();
          setShowPassword((v) => !v);
        }}
        style={styles.eye}
      >
        <SymbolView
          name={showPassword ? { ios: 'eye.slash', android: 'visibility_off' } : { ios: 'eye', android: 'visibility' }}
          size={20}
          tintColor={systemColor('secondaryLabel')}
        />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  passwordRow: { justifyContent: 'center' },
  passwordInput: { paddingRight: 52 },
  eye: { position: 'absolute', right: 6, width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
});
