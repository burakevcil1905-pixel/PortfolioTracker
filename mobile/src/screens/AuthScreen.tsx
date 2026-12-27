import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../theme/theme';
import { useAuth } from '../context/AuthContext';
import { API_BASE_URL } from '../services/api';

type AuthMode = 'login' | 'register';

export const AuthScreen: React.FC = () => {
  const { login, register, providers } = useAuth();

  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [seedDemo, setSeedDemo] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [oauthNotice, setOauthNotice] = useState<{ provider: 'Google' | 'Apple'; message: string } | null>(null);

  const passwordChecks = useMemo(
    () => ({
      length: password.length >= 8,
      upper: /[A-Z]/.test(password),
      lower: /[a-z]/.test(password),
      digit: /[0-9]/.test(password),
    }),
    [password]
  );

  const strengthScore =
    Number(passwordChecks.length) +
    Number(passwordChecks.upper) +
    Number(passwordChecks.lower) +
    Number(passwordChecks.digit);

  const handleSubmit = async () => {
    setError(null);
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanEmail || !password) {
      setError('Lütfen e-posta ve şifrenizi girin.');
      return;
    }

    if (mode === 'register') {
      if (name.trim().length < 2) {
        setError('Lütfen ad soyad girin (en az 2 karakter).');
        return;
      }
      if (strengthScore < 4) {
        setError('Şifreniz en az 8 karakter, bir büyük harf, bir küçük harf ve bir rakam içermelidir.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(cleanEmail, password);
      } else {
        await register({
          name: name.trim(),
          email: cleanEmail,
          password,
          seedDemoPortfolio: seedDemo,
        });
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'İşlem gerçekleştirilemedi.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGooglePress = () => {
    if (providers.googleWebFlow && Platform.OS === 'web' && typeof window !== 'undefined') {
      window.location.href = `${API_BASE_URL}/api/auth/google/start`;
      return;
    }
    if (providers.googleWebFlow) {
      void Linking.openURL(`${API_BASE_URL}/api/auth/google/start`);
      return;
    }
    setOauthNotice({
      provider: 'Google',
      message:
        `Google OAuth 2.0 + JWKS doğrulaması backend'de hazırdır. Aktifleştirmek için Google Cloud Console'dan ücretsiz OAuth Client oluşturup Render → Environment bölümüne GOOGLE_CLIENT_ID ve GOOGLE_CLIENT_SECRET ekleyin.\n\nAuthorized Redirect URI:\n${API_BASE_URL}/api/auth/google/callback`,
    });
  };

  const handleApplePress = () => {
    if (providers.appleWebFlow && Platform.OS === 'web' && typeof window !== 'undefined') {
      window.location.href = `${API_BASE_URL}/api/auth/apple/start`;
      return;
    }
    if (providers.appleWebFlow) {
      void Linking.openURL(`${API_BASE_URL}/api/auth/apple/start`);
      return;
    }
    setOauthNotice({
      provider: 'Apple',
      message:
        `Apple Sign-In (Web + iOS) backend tarafında Apple JWKS RS256 doğrulamasıyla hazırdır. Aktifleştirmek için Apple Developer Services ID değerini Render ortam değişkenlerine APPLE_CLIENT_ID olarak ekleyin.\n\nReturn URL:\n${API_BASE_URL}/api/auth/apple/callback`,
    });
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Brand Header */}
          <View style={styles.brandBlock}>
            <LinearGradient
              colors={['#10B981', '#059669']}
              style={styles.logoCircle}
            >
              <Ionicons name="pulse" size={30} color="#062016" />
            </LinearGradient>
            <Text style={styles.brandName}>VarlıkPulse</Text>
            <Text style={styles.brandTagline}>
              Kişisel, İzole & Şifreli Çoklu Varlık Yönetimi
            </Text>
          </View>

          {/* Main Auth Card */}
          <View style={styles.card}>
            {/* Mode Switcher */}
            <View style={styles.modeTabs}>
              <TouchableOpacity
                style={[styles.modeTab, mode === 'login' && styles.modeTabActive]}
                onPress={() => {
                  setMode('login');
                  setError(null);
                }}
              >
                <Text style={[styles.modeTabText, mode === 'login' && styles.modeTabTextActive]}>
                  Giriş Yap
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modeTab, mode === 'register' && styles.modeTabActive]}
                onPress={() => {
                  setMode('register');
                  setError(null);
                }}
              >
                <Text style={[styles.modeTabText, mode === 'register' && styles.modeTabTextActive]}>
                  Hesap Oluştur
                </Text>
              </TouchableOpacity>
            </View>

            {/* Social Login Buttons (Google & Apple) */}
            <View style={styles.socialGroup}>
              <TouchableOpacity
                style={styles.googleBtn}
                onPress={handleGooglePress}
                activeOpacity={0.85}
              >
                <Ionicons name="logo-google" size={18} color="#0F172A" />
                <Text style={styles.googleBtnText}>Google ile Devam Et</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.appleBtn}
                onPress={handleApplePress}
                activeOpacity={0.85}
              >
                <Ionicons name="logo-apple" size={19} color="#FFFFFF" />
                <Text style={styles.appleBtnText}>Apple ile Devam Et</Text>
              </TouchableOpacity>
            </View>

            {/* Divider */}
            <View style={styles.dividerRow}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>veya e-posta ile</Text>
              <View style={styles.dividerLine} />
            </View>

            {/* Form Fields */}
            {mode === 'register' && (
              <View style={styles.fieldGroup}>
                <Text style={styles.label}>Ad Soyad</Text>
                <View style={styles.inputBox}>
                  <Ionicons name="person-outline" size={17} color={theme.colors.textMuted} />
                  <TextInput
                    style={styles.input}
                    value={name}
                    onChangeText={setName}
                    placeholder="Örn: Burak Yılmaz"
                    placeholderTextColor={theme.colors.textMuted}
                    autoCapitalize="words"
                  />
                </View>
              </View>
            )}

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>E-posta Adresi</Text>
              <View style={styles.inputBox}>
                <Ionicons name="mail-outline" size={17} color={theme.colors.textMuted} />
                <TextInput
                  style={styles.input}
                  value={email}
                  onChangeText={setEmail}
                  placeholder="ornek@eposta.com"
                  placeholderTextColor={theme.colors.textMuted}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Şifre</Text>
              <View style={styles.inputBox}>
                <Ionicons name="lock-closed-outline" size={17} color={theme.colors.textMuted} />
                <TextInput
                  style={styles.input}
                  value={password}
                  onChangeText={setPassword}
                  placeholder={mode === 'register' ? 'En az 8 karakter, güçlü şifre' : '••••••••'}
                  placeholderTextColor={theme.colors.textMuted}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                />
                <TouchableOpacity onPress={() => setShowPassword((s) => !s)}>
                  <Ionicons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={18}
                    color={theme.colors.textMuted}
                  />
                </TouchableOpacity>
              </View>
            </View>

            {/* Password Strength Meter (Register only) */}
            {mode === 'register' && (
              <View style={styles.strengthBox}>
                <View style={styles.strengthBars}>
                  {[1, 2, 3, 4].map((lvl) => (
                    <View
                      key={lvl}
                      style={[
                        styles.strengthBar,
                        {
                          backgroundColor:
                            strengthScore >= lvl
                              ? strengthScore === 4
                                ? theme.colors.primary
                                : strengthScore >= 2
                                ? theme.colors.gold
                                : theme.colors.danger
                              : 'rgba(255,255,255,0.08)',
                        },
                      ]}
                    />
                  ))}
                </View>
                <View style={styles.checksGrid}>
                  <Text style={[styles.checkItem, passwordChecks.length && styles.checkPass]}>
                    {passwordChecks.length ? '✓' : '○'} 8+ karakter
                  </Text>
                  <Text style={[styles.checkItem, passwordChecks.upper && styles.checkPass]}>
                    {passwordChecks.upper ? '✓' : '○'} Büyük harf
                  </Text>
                  <Text style={[styles.checkItem, passwordChecks.lower && styles.checkPass]}>
                    {passwordChecks.lower ? '✓' : '○'} Küçük harf
                  </Text>
                  <Text style={[styles.checkItem, passwordChecks.digit && styles.checkPass]}>
                    {passwordChecks.digit ? '✓' : '○'} Rakam
                  </Text>
                </View>

                <View style={styles.demoRow}>
                  <View style={{ flex: 1, marginRight: 10 }}>
                    <Text style={styles.demoTitle}>Örnek portföy ile başla</Text>
                    <Text style={styles.demoSub}>
                      Uygulamayı keşfetmek için başlangıç varlıkları eklenir (istediğiniz an silebilirsiniz)
                    </Text>
                  </View>
                  <Switch
                    value={seedDemo}
                    onValueChange={setSeedDemo}
                    trackColor={{ false: '#334155', true: theme.colors.primary }}
                    thumbColor="#FFFFFF"
                  />
                </View>
              </View>
            )}

            {error && (
              <View style={styles.errorBox}>
                <Ionicons name="shield-outline" size={16} color={theme.colors.danger} />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            )}

            <TouchableOpacity
              style={[styles.submitBtn, submitting && { opacity: 0.65 }]}
              onPress={() => void handleSubmit()}
              disabled={submitting}
              activeOpacity={0.85}
            >
              {submitting ? (
                <ActivityIndicator color="#062016" />
              ) : (
                <Text style={styles.submitText}>
                  {mode === 'login' ? 'Güvenli Giriş Yap' : 'Kişisel Hesabımı Oluştur'}
                </Text>
              )}
            </TouchableOpacity>
          </View>

          {/* Security Trust Footer */}
          <View style={styles.trustBox}>
            <Ionicons name="shield-checkmark" size={16} color={theme.colors.primary} />
            <Text style={styles.trustText}>
              scrypt şifreleme • AES-256 veri koruması • Kullanıcı bazlı tam izolasyon • Brute-force koruması
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Transparent OAuth Info Modal */}
      <Modal
        visible={Boolean(oauthNotice)}
        transparent
        animationType="fade"
        onRequestClose={() => setOauthNotice(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalIconWrap}>
              <Ionicons
                name={oauthNotice?.provider === 'Google' ? 'logo-google' : 'logo-apple'}
                size={24}
                color={theme.colors.primary}
              />
            </View>
            <Text style={styles.modalTitle}>{oauthNotice?.provider} ile Giriş</Text>
            <Text style={styles.modalBody}>{oauthNotice?.message}</Text>
            <TouchableOpacity
              style={styles.modalBtn}
              onPress={() => setOauthNotice(null)}
            >
              <Text style={styles.modalBtnText}>Anladım</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: theme.colors.bg,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 24,
  },
  brandBlock: {
    alignItems: 'center',
    marginBottom: 22,
    width: '100%',
    maxWidth: 440,
  },
  logoCircle: {
    width: 60,
    height: 60,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  brandName: {
    color: theme.colors.text,
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  brandTagline: {
    color: theme.colors.textSecondary,
    fontSize: 12.5,
    marginTop: 4,
    textAlign: 'center',
  },
  card: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.xl,
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.09)',
  },
  modeTabs: {
    flexDirection: 'row',
    backgroundColor: theme.colors.bgSecondary,
    borderRadius: theme.radius.md,
    padding: 4,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  modeTab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: 'center',
  },
  modeTabActive: {
    backgroundColor: theme.colors.primary,
  },
  modeTabText: {
    color: theme.colors.textSecondary,
    fontSize: 13.5,
    fontWeight: '700',
  },
  modeTabTextActive: {
    color: '#062016',
    fontWeight: '800',
  },
  socialGroup: {
    gap: 10,
  },
  googleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#F8FAFC',
    borderRadius: theme.radius.md,
    paddingVertical: 12,
  },
  googleBtnText: {
    color: '#0F172A',
    fontSize: 14,
    fontWeight: '800',
  },
  appleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#000000',
    borderRadius: theme.radius.md,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  appleBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginVertical: 16,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: theme.colors.border,
  },
  dividerText: {
    color: theme.colors.textMuted,
    fontSize: 11.5,
    fontWeight: '600',
  },
  fieldGroup: {
    marginBottom: 12,
  },
  label: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.bgSecondary,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 12,
    gap: 9,
  },
  input: {
    flex: 1,
    color: theme.colors.text,
    height: 46,
    fontSize: 14,
    minWidth: 0,
  },
  strengthBox: {
    marginBottom: 12,
  },
  strengthBars: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 8,
  },
  strengthBar: {
    flex: 1,
    height: 4,
    borderRadius: 2,
  },
  checksGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 12,
  },
  checkItem: {
    color: theme.colors.textMuted,
    fontSize: 11,
    fontWeight: '600',
  },
  checkPass: {
    color: theme.colors.primary,
  },
  demoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.bgSecondary,
    borderRadius: 12,
    padding: 11,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  demoTitle: {
    color: theme.colors.text,
    fontSize: 12.5,
    fontWeight: '700',
  },
  demoSub: {
    color: theme.colors.textMuted,
    fontSize: 10.5,
    marginTop: 2,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: theme.colors.dangerSoft,
    borderWidth: 1,
    borderColor: 'rgba(244,63,94,0.35)',
    borderRadius: 10,
    padding: 10,
    marginBottom: 12,
  },
  errorText: {
    color: theme.colors.danger,
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  submitBtn: {
    backgroundColor: theme.colors.primary,
    borderRadius: theme.radius.md,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  submitText: {
    color: '#062016',
    fontSize: 15,
    fontWeight: '800',
  },
  trustBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 18,
    paddingHorizontal: 10,
  },
  trustText: {
    color: theme.colors.textMuted,
    fontSize: 11,
    flexShrink: 1,
    textAlign: 'center',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.lg,
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
  },
  modalIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: theme.colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  modalTitle: {
    color: theme.colors.text,
    fontSize: 17,
    fontWeight: '800',
    marginBottom: 8,
  },
  modalBody: {
    color: theme.colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginBottom: 16,
  },
  modalBtn: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 28,
    paddingVertical: 11,
    borderRadius: theme.radius.md,
  },
  modalBtnText: {
    color: '#062016',
    fontSize: 14,
    fontWeight: '800',
  },
});
