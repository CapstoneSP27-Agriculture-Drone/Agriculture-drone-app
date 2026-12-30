import { Ionicons } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
    Keyboard,
    KeyboardAvoidingView,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    View,
} from 'react-native';
import { Button, HelperText, Text, TextInput } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AuthBackgroundVideo } from '../../features/auth/components/AuthBackgroundVideo';
import {
    AppleLogoIcon,
    GoogleLogoIcon,
} from '../../features/auth/components/SocialBrandIcons';
import {
    loginEmailSchema,
    mapSupabaseAuthError,
    type LoginEmailFormValues,
} from '../../features/auth/schema';
import { supabase, supabaseConfigured } from '../../lib/supabase';
import { toast } from '../../ui/feedback';

const SHOW_APPLE_ON_ANDROID = true;
const ACCENT_COLOR = '#0F766E';
const ACCENT_LINK_LIGHT = '#2DD4BF';
type SignupRole = 'FARMER' | 'PARTNER';

export default function LoginScreen() {
    const router = useRouter();
    const showAppleButton = Platform.OS === 'ios' || SHOW_APPLE_ON_ANDROID;
    const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
    const [signupRole, setSignupRole] = useState<SignupRole>('FARMER');

    useEffect(() => {
        const showEvent =
            Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
        const hideEvent =
            Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

        const showSub = Keyboard.addListener(showEvent, () => {
            setIsKeyboardVisible(true);
        });
        const hideSub = Keyboard.addListener(hideEvent, () => {
            setIsKeyboardVisible(false);
        });

        return () => {
            showSub.remove();
            hideSub.remove();
        };
    }, []);

    const {
        control,
        handleSubmit,
        watch,
        formState: { errors, isSubmitting },
    } = useForm<LoginEmailFormValues>({
        resolver: zodResolver(loginEmailSchema),
        defaultValues: {
            email: '',
            acceptedTerms: false,
        },
        mode: 'onTouched',
    });

    const acceptedTerms = watch('acceptedTerms');
    const isSubmitDisabled = !acceptedTerms || isSubmitting;

    const onSubmit = async (values: LoginEmailFormValues) => {
        if (!supabaseConfigured) {
            toast.error('Chưa cấu hình Supabase', 'Kiểm tra biến môi trường trong mobile/.env.');
            return;
        }

        const normalizedEmail = values.email.trim().toLowerCase();
        try {
            const { error } = await supabase.auth.signInWithOtp({
                email: normalizedEmail,
                options: {
                    shouldCreateUser: true,
                    data: { signup_role: signupRole },
                },
            });

            if (error) {
                toast.error('Không thể gửi mã xác nhận', mapSupabaseAuthError(error));
                return;
            }

            toast.success('Đã gửi mã xác nhận', `Kiểm tra mã OTP 6 số tại ${normalizedEmail}.`);

            router.push({
                pathname: '/(auth)/verify-otp' as never,
                params: { email: normalizedEmail, signupRole },
            } as never);
        } catch {
            toast.error('Lỗi kết nối', 'Không thể kết nối máy chủ. Thử lại sau.');
        }
    };

    const handleForgotPassword = () => {
        toast.info('Quên mật khẩu', 'Tính năng đặt lại mật khẩu đang được kết nối.');
    };

    const handleOAuthPlaceholder = (provider: 'Google' | 'Apple') => {
        toast.info(`Đăng nhập bằng ${provider}`, 'Tính năng sẽ sớm ra mắt.');
    };

    const handleOpenLegal = (title: string) => {
        toast.info(title, 'Nội dung pháp lý sẽ sớm được cập nhật.');
    };

    return (
        <View style={styles.root}>
            <StatusBar style="light" />
            <AuthBackgroundVideo />

            <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
                <KeyboardAvoidingView
                    style={styles.keyboardView}
                    behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                    keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 12}>
                    <ScrollView
                        contentContainerStyle={[
                            styles.scrollContent,
                            isKeyboardVisible ? styles.scrollContentKeyboard : null,
                        ]}
                        keyboardShouldPersistTaps="handled"
                        showsVerticalScrollIndicator={false}
                        bounces={false}>
                        {/* Top section: Title + Email Form */}
                        <View style={styles.topSection}>
                            <Text variant="headlineMedium" style={styles.title}>
                                Đăng nhập hoặc đăng ký
                            </Text>
                            <Text variant="bodyLarge" style={styles.subtitle}>
                                Chọn vai trò tài khoản và nhập email
                            </Text>

                            <View style={styles.roleSegmentWrap}>
                                <Pressable
                                    accessibilityRole="radio"
                                    accessibilityState={{ selected: signupRole === 'FARMER' }}
                                    onPress={() => setSignupRole('FARMER')}
                                    style={[
                                        styles.roleSegmentBtn,
                                        signupRole === 'FARMER' && styles.roleSegmentBtnActive,
                                    ]}
                                >
                                    <Ionicons
                                        name="leaf-outline"
                                        size={16}
                                        color={signupRole === 'FARMER' ? '#FFFFFF' : 'rgba(255,255,255,0.75)'}
                                    />
                                    <Text
                                        style={[
                                            styles.roleSegmentText,
                                            signupRole === 'FARMER' && styles.roleSegmentTextActive,
                                        ]}
                                    >
                                        Khách hàng
                                    </Text>
                                </Pressable>

                                <Pressable
                                    accessibilityRole="radio"
                                    accessibilityState={{ selected: signupRole === 'PARTNER' }}
                                    onPress={() => setSignupRole('PARTNER')}
                                    style={[
                                        styles.roleSegmentBtn,
                                        signupRole === 'PARTNER' && styles.roleSegmentBtnActive,
                                    ]}
                                >
                                    <Ionicons
                                        name="airplane-outline"
                                        size={16}
                                        color={signupRole === 'PARTNER' ? '#FFFFFF' : 'rgba(255,255,255,0.75)'}
                                    />
                                    <Text
                                        style={[
                                            styles.roleSegmentText,
                                            signupRole === 'PARTNER' && styles.roleSegmentTextActive,
                                        ]}
                                    >
                                        Phi công
                                    </Text>
                                </Pressable>
                            </View>

                            <View style={styles.formBlock}>
                                <Controller
                                    control={control}
                                    name="email"
                                    render={({ field: { onChange, onBlur, value } }) => (
                                        <TextInput
                                            value={value}
                                            onChangeText={onChange}
                                            onBlur={onBlur}
                                            placeholder="Email"
                                            placeholderTextColor="rgba(255, 255, 255, 0.68)"
                                            textColor="#FFFFFF"
                                            cursorColor="#FFFFFF"
                                            selectionColor={ACCENT_LINK_LIGHT}
                                            mode="flat"
                                            underlineColor="transparent"
                                            activeUnderlineColor="transparent"
                                            autoCapitalize="none"
                                            autoCorrect={false}
                                            autoComplete="email"
                                            keyboardType="email-address"
                                            textContentType="emailAddress"
                                            returnKeyType="done"
                                            onSubmitEditing={() => {
                                                void handleSubmit(onSubmit)();
                                            }}
                                            accessibilityLabel="Địa chỉ email"
                                            style={[
                                                styles.emailInput,
                                                errors.email ? styles.emailInputError : null,
                                            ]}
                                            contentStyle={styles.emailInputContent}
                                            theme={{
                                                colors: {
                                                    primary: ACCENT_LINK_LIGHT,
                                                    onSurfaceVariant: 'rgba(255, 255, 255, 0.68)',
                                                },
                                            }}
                                        />
                                    )}
                                />

                                {errors.email?.message ? (
                                    <HelperText type="error" visible style={styles.errorText}>
                                        {errors.email.message}
                                    </HelperText>
                                ) : null}

                                <Button
                                    mode="contained"
                                    onPress={() => {
                                        void handleSubmit(onSubmit)();
                                    }}
                                    loading={isSubmitting}
                                    disabled={isSubmitDisabled}
                                    buttonColor={ACCENT_COLOR}
                                    textColor="#FFFFFF"
                                    theme={{
                                        colors: {
                                            surfaceDisabled: 'rgba(100,193,185,0.52)',
                                            onSurfaceDisabled: 'rgba(255, 255, 255, 0.78)',
                                        },
                                    }}
                                    style={[
                                        styles.submitButton,
                                        isSubmitDisabled ? styles.submitButtonDisabled : null,
                                    ]}
                                    contentStyle={styles.submitButtonContent}
                                    labelStyle={styles.submitButtonLabel}>
                                    Tiếp theo
                                </Button>

                                <View style={styles.forgotRow}>
                                    <Pressable
                                        onPress={handleForgotPassword}
                                        hitSlop={8}
                                        accessibilityRole="button"
                                        accessibilityLabel="Quên mật khẩu"
                                        style={({ pressed }) => [
                                            styles.forgotButton,
                                            pressed ? styles.pressedOpacity : null,
                                        ]}>
                                        <Text style={styles.forgotText}>Quên mật khẩu?</Text>
                                        <Ionicons
                                            name="chevron-forward"
                                            size={16}
                                            color="#FFFFFF"
                                            style={styles.forgotIcon}
                                        />
                                    </Pressable>
                                </View>
                            </View>
                        </View>

                        {/* Bottom section: Social OAuth (hidden when typing) + Terms Consent */}
                        <View
                            style={[
                                styles.bottomSection,
                                isKeyboardVisible ? styles.bottomSectionKeyboard : null,
                            ]}>
                            {!isKeyboardVisible ? (
                                <>
                                    <Text style={styles.socialHeading}>Đăng nhập bằng</Text>

                                    <View style={styles.socialRow}>
                                        <Pressable
                                            onPress={() => handleOAuthPlaceholder('Google')}
                                            accessibilityRole="button"
                                            accessibilityLabel="Đăng nhập bằng Google"
                                            style={({ pressed }) => [
                                                styles.socialCircle,
                                                pressed ? styles.pressedOpacity : null,
                                            ]}>
                                            <GoogleLogoIcon size={22} />
                                        </Pressable>

                                        {showAppleButton ? (
                                            <Pressable
                                                onPress={() => handleOAuthPlaceholder('Apple')}
                                                accessibilityRole="button"
                                                accessibilityLabel="Đăng nhập bằng Apple"
                                                style={({ pressed }) => [
                                                    styles.socialCircle,
                                                    pressed ? styles.pressedOpacity : null,
                                                ]}>
                                                <AppleLogoIcon size={22} />
                                            </Pressable>
                                        ) : null}
                                    </View>
                                </>
                            ) : null}

                            <Controller
                                control={control}
                                name="acceptedTerms"
                                render={({ field: { value, onChange } }) => (
                                    <View style={styles.consentRow}>
                                        <Pressable
                                            onPress={() => onChange(!value)}
                                            hitSlop={10}
                                            accessibilityRole="checkbox"
                                            accessibilityState={{ checked: value }}
                                            accessibilityLabel="Đồng ý điều khoản sử dụng và chính sách quyền riêng tư của AgriDrone"
                                            style={styles.checkboxHitTarget}>
                                            <View
                                                style={[
                                                    styles.checkboxBox,
                                                    value ? styles.checkboxBoxChecked : null,
                                                ]}>
                                                {value ? (
                                                    <Ionicons name="checkmark" size={14} color="#FFFFFF" />
                                                ) : null}
                                            </View>
                                        </Pressable>

                                        <Text style={styles.consentText}>
                                            Tôi đồng ý với những nội dung sau của AgriDrone:{' '}
                                            <Text
                                                style={styles.consentLink}
                                                onPress={() => handleOpenLegal('Điều khoản sử dụng')}>
                                                Điều khoản sử dụng
                                            </Text>{' '}
                                            và{' '}
                                            <Text
                                                style={styles.consentLink}
                                                onPress={() => handleOpenLegal('Chính sách quyền riêng tư')}>
                                                Chính sách quyền riêng tư
                                            </Text>
                                        </Text>
                                    </View>
                                )}
                            />
                        </View>
                    </ScrollView>
                </KeyboardAvoidingView>
            </SafeAreaView>
        </View>
    );
}

const styles = StyleSheet.create({
    root: {
        flex: 1,
        backgroundColor: '#1B3B2B',
    },
    safeArea: {
        flex: 1,
    },
    keyboardView: {
        flex: 1,
    },
    scrollContent: {
        flexGrow: 1,
        justifyContent: 'space-between',
        paddingHorizontal: 20,
        paddingTop: 72,
        paddingBottom: 16,
    },
    scrollContentKeyboard: {
        paddingTop: 40,
    },
    topSection: {
        width: '100%',
    },
    title: {
        color: '#FFFFFF',
        fontSize: 28,
        lineHeight: 36,
        fontWeight: '700',
        letterSpacing: -0.3,
    },
    subtitle: {
        color: 'rgba(255, 255, 255, 0.9)',
        fontSize: 16,
        lineHeight: 22,
        marginTop: 10,
    },
    formBlock: {
        marginTop: 18,
    },
    roleSegmentWrap: {
        marginTop: 18,
        flexDirection: 'row',
        gap: 10,
    },
    roleSegmentBtn: {
        flex: 1,
        minHeight: 44,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.28)',
        backgroundColor: 'rgba(15, 23, 42, 0.42)',
        paddingHorizontal: 10,
    },
    roleSegmentBtnActive: {
        borderColor: ACCENT_LINK_LIGHT,
        backgroundColor: ACCENT_COLOR,
    },
    roleSegmentText: {
        fontSize: 14,
        fontWeight: '600',
        color: 'rgba(255, 255, 255, 0.8)',
    },
    roleSegmentTextActive: {
        color: '#FFFFFF',
        fontWeight: '700',
    },
    emailInput: {
        backgroundColor: 'rgba(157,159,168,0.62)',
        borderRadius: 6,
        borderTopLeftRadius: 6,
        borderTopRightRadius: 6,
        borderWidth: 1.2,
        borderColor: 'rgba(255, 255, 255, 0.45)',
        height: 48,
        overflow: 'hidden',
    },
    emailInputError: {
        borderColor: '#F87171',
    },
    emailInputContent: {
        fontSize: 16,
        fontWeight: '500',
        paddingHorizontal: 14,
    },
    errorText: {
        color: '#FECACA',
        fontSize: 13,
        paddingHorizontal: 2,
        marginTop: 2,
    },
    submitButton: {
        marginTop: 20,
        borderRadius: 6,
    },
    submitButtonDisabled: {
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.32)',
    },
    submitButtonContent: {
        height: 48,
    },
    submitButtonLabel: {
        fontSize: 16,
        fontWeight: '700',
        letterSpacing: 0.2,
    },
    forgotRow: {
        alignItems: 'flex-end',
        marginTop: 8,
    },
    forgotButton: {
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: 44,
        paddingLeft: 8,
    },
    forgotText: {
        color: '#FFFFFF',
        fontSize: 14,
        fontWeight: '600',
    },
    forgotIcon: {
        marginLeft: 2,
    },
    bottomSection: {
        width: '100%',
        alignItems: 'center',
        paddingTop: 32,
    },
    bottomSectionKeyboard: {
        paddingTop: 12,
    },
    socialHeading: {
        color: 'rgba(255, 255, 255, 0.92)',
        fontSize: 15,
        fontWeight: '500',
        marginBottom: 16,
    },
    socialRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 24,
        marginBottom: 28,
    },
    socialCircle: {
        width: 48,
        height: 48,
        borderRadius: 24,
        backgroundColor: '#FFFFFF',
        alignItems: 'center',
        justifyContent: 'center',
        shadowColor: '#000000',
        shadowOpacity: 0.22,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 2 },
        elevation: 4,
    },
    consentRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        width: '100%',
        gap: 8,
        paddingHorizontal: 2,
    },
    checkboxHitTarget: {
        minWidth: 32,
        minHeight: 32,
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: -4,
        marginLeft: -6,
    },
    checkboxBox: {
        width: 18,
        height: 18,
        borderRadius: 3,
        borderWidth: 1.5,
        borderColor: 'rgba(255, 255, 255, 0.85)',
        backgroundColor: 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
    },
    checkboxBoxChecked: {
        borderColor: ACCENT_COLOR,
        backgroundColor: ACCENT_COLOR,
    },
    consentText: {
        flex: 1,
        color: 'rgba(255, 255, 255, 0.9)',
        fontSize: 13,
        lineHeight: 19,
    },
    consentLink: {
        color: ACCENT_LINK_LIGHT,
        fontWeight: '600',
    },
    pressedOpacity: {
        opacity: 0.75,
    },
});