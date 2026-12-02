import Ionicons from '@expo/vector-icons/Ionicons';
import { formatPhone, normalizePhone } from '@gym/shared';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useRef, useState, type ComponentProps, type ComponentRef, type ReactNode, type Ref } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Polyline } from 'react-native-svg';
import { ApiError } from '../api';
import { MOCK_ACCOUNTS } from '../api/mock';
import { BRAND, USE_MOCK_API } from '../config';
import { homeFor } from '../lib/routes';
import { useSession } from '../lib/session';
import { t } from '../strings';
import { fonts, radius, space, TOUCH } from '../theme';

// ---------- Dark palette, local to this screen ----------

/** Relative luminance (WCAG 2) of a #RRGGBB colour. */
function luminance(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return 0;
  const n = parseInt(m[1], 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const BG = '#0B0C0E';
/** The gym's colour is the accent when it reads on black; dark brand colours fall back to a volt green. */
const ACCENT = contrast(BRAND.primaryColor, BG) >= 4.5 ? BRAND.primaryColor : '#C8F04A';
/** Text on the accent: whichever of black or white reads better. */
const ON_ACCENT = contrast(ACCENT, '#000000') >= contrast(ACCENT, '#FFFFFF') ? '#0B0C0E' : '#FFFFFF';

const dark = {
  bg: BG,
  surface: '#141619',
  field: '#1B1E22',
  border: '#2A2E34',
  text: '#F5F6F7',
  textSecondary: '#A1A8B0', // 8:1 on BG
  textMuted: '#7D848C', // 4.9:1 on BG
  error: '#FF7A85', // 6.6:1 on BG
  errorSoft: 'rgba(255,122,133,0.10)',
  accent: ACCENT,
  onAccent: ON_ACCENT,
} as const;

// ---------- Screen ----------

export default function Login() {
  const router = useRouter();
  const { login } = useSession();
  const { height, width } = useWindowDimensions();
  const compact = height < 700; // small phones, or landscape
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);

  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showForgot, setShowForgot] = useState(false);

  async function submit() {
    if (busy) return;
    const normalized = normalizePhone(phone);
    setPhoneError(normalized ? null : t.login.invalidPhone);
    setPasswordError(password ? null : t.login.passwordRequired);
    setError(null);
    if (!normalized || !password) return;
    setBusy(true);
    try {
      const user = await login(normalized, password, remember);
      router.replace(homeFor(user.role));
    } catch (e) {
      // One message for wrong number or wrong password (spec §4.1, §11).
      if (e instanceof ApiError && e.status === 401) setError(t.login.wrong);
      else setError(e instanceof Error ? e.message : t.common.networkError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <Backdrop width={width} />
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        {/* Expo apps are edge-to-edge on Android, so the window no longer resizes for the keyboard: pad on both platforms. */}
        <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
          <ScrollView
            contentContainerStyle={[styles.scroll, compact && { paddingTop: space.xl }]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.column}>
              {/* Brand */}
              <View style={styles.brandRow}>
                <View style={styles.logo}>
                  <Text style={styles.logoText}>{BRAND.short}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.brandName} numberOfLines={1}>
                    {BRAND.name}
                  </Text>
                  <Text style={styles.brandCity} numberOfLines={1}>
                    {BRAND.city}
                  </Text>
                </View>
              </View>

              <Pulse height={compact ? 36 : 56} style={{ marginVertical: compact ? space.md : space.lg }} />

              {/* Heading */}
              <View style={{ gap: space.sm, marginBottom: compact ? space.xl : space.xxl }}>
                <Text accessibilityRole="header" style={[styles.heading, compact && { fontSize: 40, lineHeight: 42 }]}>
                  {t.login.welcome}
                </Text>
                <Text style={styles.subtitle}>{t.login.subtitle}</Text>
              </View>

              {/* Form */}
              <View style={{ gap: space.lg }}>
                <DarkField
                  label={t.login.phone}
                  icon="call-outline"
                  prefix="+92"
                  value={phone}
                  onChangeText={(v) => {
                    setPhone(v);
                    setPhoneError(null);
                  }}
                  placeholder={t.login.phonePlaceholder}
                  keyboardType="phone-pad"
                  textContentType="telephoneNumber"
                  autoComplete="tel"
                  maxLength={16}
                  returnKeyType="next"
                  onSubmitEditing={() => passwordRef.current?.focus()}
                  submitBehavior="submit"
                  error={phoneError}
                />
                <DarkField
                  inputRef={passwordRef}
                  label={t.login.password}
                  icon="lock-closed-outline"
                  value={password}
                  onChangeText={(v) => {
                    setPassword(v);
                    setPasswordError(null);
                  }}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  textContentType="password"
                  autoComplete="current-password"
                  onSubmitEditing={submit}
                  returnKeyType="go"
                  error={passwordError}
                  right={
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={showPassword ? t.login.hide : t.login.show}
                      onPress={() => setShowPassword((s) => !s)}
                      hitSlop={8}
                      style={styles.eye}
                    >
                      <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={21} color={dark.textSecondary} />
                    </Pressable>
                  }
                />

                <View style={styles.optionsRow}>
                  <Checkbox label={t.login.remember} checked={remember} onToggle={() => setRemember((r) => !r)} />
                  <Pressable
                    accessibilityRole="link"
                    accessibilityState={{ expanded: showForgot }}
                    onPress={() => setShowForgot((s) => !s)}
                    hitSlop={6}
                    style={styles.linkHit}
                  >
                    <Text style={styles.link}>{t.login.forgot}</Text>
                  </Pressable>
                </View>

                {showForgot ? (
                  <Notice icon="information-circle-outline" color={dark.textSecondary} bg={dark.surface} text={t.login.forgotBody} />
                ) : null}
                {error ? <Notice icon="alert-circle-outline" color={dark.error} bg={dark.errorSoft} text={error} /> : null}

                <LoginButton busy={busy} onPress={submit} />
              </View>

              {USE_MOCK_API ? (
                <View style={styles.demo}>
                  <Text style={styles.demoTitle}>{t.login.demoTitle}</Text>
                  <Text style={styles.demoBody}>{t.login.demoBody}</Text>
                  {MOCK_ACCOUNTS.map((a) => (
                    <Pressable
                      key={a.phone}
                      accessibilityRole="button"
                      onPress={() => {
                        setPhone(formatPhone(a.phone));
                        setPassword(a.phone.slice(-6));
                        setPhoneError(null);
                        setPasswordError(null);
                        setError(null);
                      }}
                      style={({ pressed }) => [styles.demoRow, pressed && { opacity: 0.6 }]}
                    >
                      <Text style={styles.demoName} numberOfLines={1}>
                        {a.name}
                      </Text>
                      <Text style={styles.demoMeta} numberOfLines={1}>
                        {a.role} · {formatPhone(a.phone)}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

// ---------- Pieces ----------

/** Soft accent glow in the top corner. Decorative only. */
function Backdrop({ width }: { width: number }) {
  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={[styles.glow, { right: -Math.max(width, 320) * 0.35 }]} />
    </View>
  );
}

/** A faint heart-rate line used as a divider under the brand. Takes its own space, so it never runs under text. */
const PULSE_POINTS = '0,24 52,24 58,18 64,34 72,2 80,30 85,24 100,24';
function Pulse({ height, style }: { height: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ height }, style]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width="100%" height="100%" viewBox="0 0 100 36" preserveAspectRatio="none">
        <Polyline
          points={PULSE_POINTS}
          fill="none"
          stroke={dark.accent}
          strokeOpacity={0.35}
          strokeWidth={1.75}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </Svg>
    </View>
  );
}

function DarkField({
  label,
  icon,
  prefix,
  right,
  error,
  inputRef,
  ...input
}: TextInputProps & {
  label: string;
  icon: ComponentProps<typeof Ionicons>['name'];
  prefix?: string;
  right?: ReactNode;
  error?: string | null;
  inputRef?: Ref<ComponentRef<typeof TextInput>>;
}) {
  const [focused, setFocused] = useState(false);
  const borderColor = error ? dark.error : focused ? dark.accent : dark.border;
  return (
    <View style={{ gap: space.sm }}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.field, { borderColor }]}>
        <Ionicons name={icon} size={20} color={focused ? dark.accent : dark.textMuted} />
        {prefix ? (
          <View style={styles.prefix}>
            <Text style={styles.prefixText}>{prefix}</Text>
          </View>
        ) : null}
        <TextInput
          ref={inputRef}
          accessibilityLabel={label}
          placeholderTextColor={dark.textMuted}
          selectionColor={dark.accent}
          cursorColor={dark.accent}
          keyboardAppearance="dark"
          style={styles.fieldText}
          {...input}
          onFocus={(e) => {
            setFocused(true);
            input.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            input.onBlur?.(e);
          }}
        />
        {right}
      </View>
      {error ? (
        <Text accessibilityLiveRegion="polite" style={styles.fieldError}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

function Checkbox({ label, checked, onToggle }: { label: string; checked: boolean; onToggle: () => void }) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      onPress={onToggle}
      hitSlop={6}
      style={styles.checkRow}
    >
      <View style={[styles.checkBox, checked && { backgroundColor: dark.accent, borderColor: dark.accent }]}>
        {checked ? <Ionicons name="checkmark" size={15} color={dark.onAccent} /> : null}
      </View>
      <Text style={styles.checkLabel}>{label}</Text>
    </Pressable>
  );
}

function Notice({ icon, color, bg, text }: { icon: ComponentProps<typeof Ionicons>['name']; color: string; bg: string; text: string }) {
  return (
    <View accessibilityLiveRegion="polite" style={[styles.notice, { backgroundColor: bg }]}>
      <Ionicons name={icon} size={20} color={color} />
      <Text style={[styles.noticeText, { color: color === dark.error ? dark.error : dark.text }]}>{text}</Text>
    </View>
  );
}

function LoginButton({ busy, onPress }: { busy: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={busy ? t.login.loggingIn : t.login.submit}
      accessibilityState={{ disabled: busy, busy }}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        busy && { opacity: 0.75 },
        pressed && { opacity: 0.88, transform: [{ scale: 0.985 }] },
      ]}
    >
      {busy ? (
        <>
          <ActivityIndicator color={dark.onAccent} />
          <Text style={styles.buttonText}>{t.login.loggingIn}</Text>
        </>
      ) : (
        <>
          <Text style={styles.buttonText}>{t.login.submit}</Text>
          <Ionicons name="arrow-forward" size={20} color={dark.onAccent} />
        </>
      )}
    </Pressable>
  );
}

// ---------- Styles ----------

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: dark.bg },
  glow: {
    position: 'absolute',
    top: -180,
    width: 420,
    height: 420,
    borderRadius: 210,
    backgroundColor: dark.accent,
    opacity: 0.07,
  },
  scroll: { flexGrow: 1, paddingHorizontal: space.xl, paddingTop: 56, paddingBottom: space.xxl },
  column: { width: '100%', maxWidth: 440, alignSelf: 'center' },

  brandRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  logo: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: dark.surface,
    borderWidth: 1,
    borderColor: dark.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoText: { fontFamily: fonts.display, fontSize: 24, color: dark.accent, letterSpacing: 0.5 },
  brandName: { fontFamily: fonts.semibold, fontSize: 16, color: dark.text },
  brandCity: { fontFamily: fonts.regular, fontSize: 13, color: dark.textSecondary, marginTop: 2 },

  heading: {
    fontFamily: fonts.display,
    fontSize: 48,
    lineHeight: 50,
    color: dark.text,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  subtitle: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 22, color: dark.textSecondary },

  label: { fontFamily: fonts.medium, fontSize: 14, color: dark.textSecondary, letterSpacing: 0.2 },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 56,
    paddingLeft: space.lg,
    paddingRight: space.sm,
    borderRadius: radius.input,
    borderWidth: 1.5,
    backgroundColor: dark.field,
  },
  prefix: { paddingRight: space.md, borderRightWidth: 1, borderRightColor: dark.border },
  prefixText: { fontFamily: fonts.semibold, fontSize: 16, color: dark.text },
  fieldText: { flex: 1, minHeight: 52, fontFamily: fonts.regular, fontSize: 17, color: dark.text, paddingVertical: 0 },
  fieldError: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: dark.error },
  eye: { minWidth: TOUCH, minHeight: TOUCH, alignItems: 'center', justifyContent: 'center' },

  optionsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: space.sm },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: TOUCH },
  checkBox: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: dark.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkLabel: { fontFamily: fonts.medium, fontSize: 15, color: dark.text },
  linkHit: { minHeight: TOUCH, justifyContent: 'center' },
  link: { fontFamily: fonts.semibold, fontSize: 15, color: dark.accent },

  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, padding: space.lg, borderRadius: radius.input },
  noticeText: { flex: 1, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },

  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    minHeight: 58,
    marginTop: space.sm,
    borderRadius: radius.input,
    backgroundColor: dark.accent,
  },
  buttonText: { fontFamily: fonts.bold, fontSize: 17, color: dark.onAccent, letterSpacing: 0.3 },

  demo: {
    marginTop: space.xxl,
    padding: space.lg,
    gap: space.xs,
    borderRadius: radius.card,
    backgroundColor: dark.surface,
    borderWidth: 1,
    borderColor: dark.border,
  },
  demoTitle: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: dark.textSecondary,
  },
  demoBody: { fontFamily: fonts.regular, fontSize: 13, color: dark.textMuted, marginBottom: space.xs },
  demoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: TOUCH,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: dark.border,
  },
  demoName: { flex: 1, fontFamily: fonts.semibold, fontSize: 14, color: dark.text },
  demoMeta: { fontFamily: fonts.regular, fontSize: 13, color: dark.textSecondary },
});
